import fs from 'node:fs'
import path from 'node:path'
import { checkMarkdownHard, discoverMdcComponents, pascalToKebab, stripQuotes } from './contentChecks.mjs'

// 无需挂身份 class 的组件：纯 DOM 注入增强器、Teleport 浮层、Admonition 薄包装
const ROOT_CLASS_EXEMPT = new Set([
  'CodeCopy.vue',
  'CodeFold.vue',
  'CodeRunner.vue',
  'SiteSearch.vue',
  'content/Caution.vue',
  'content/Important.vue',
  'content/Note.vue',
  'content/Tip.vue',
  'content/Warning.vue',
])

// 组件文件名到预期身份 class 的显式映射（其余组件按 PascalCase -> kebab-case 自动推导）
const IDENTITY_CLASS_OVERRIDES = {
  'content/Github.vue': 'github-card',
  'comments/PostComment.vue': 'comment-item',
  'comments/PostComments.vue': 'comments',
}

// 历史样式类允许同时兼任身份 class 并被 CSS 选择器引用；其余组件身份 class 一律禁止写 CSS 规则
const STYLE_MOUNT_ALLOWLIST = new Set([
  'admonition',
  'github-card',
  'table-of-contents',
  'music-player',
  'abc-score',
  'poly-score',
  'gp-score',
  'spoiler',
  'comment-item',
])

function walkFiles(dir, ext) {
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full, ext))
    else if (entry.name.endsWith(ext)) out.push(full)
  }
  return out.sort()
}

function extractCssSelectors(rootDir) {
  const hits = []
  const scan = (file, cssText) => {
    const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of clean.matchAll(/\.([a-z][a-z0-9-]*)/g)) {
      const cls = m[1]
      const line = clean.slice(0, m.index).split('\n').length
      hits.push({ cls, file, line })
    }
  }
  const mainCss = path.join(rootDir, 'app/assets/css/main.css')
  if (fs.existsSync(mainCss)) scan('app/assets/css/main.css', fs.readFileSync(mainCss, 'utf8'))
  for (const dir of ['app/components', 'app/pages', 'app/layouts']) {
    for (const full of walkFiles(path.join(rootDir, dir), '.vue')) {
      const txt = fs.readFileSync(full, 'utf8')
      for (const sm of txt.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
        scan(path.relative(rootDir, full), sm[1])
      }
    }
  }
  return hits
}

export function checkComponentNaming(rootDir) {
  const errors = []
  const pureIdentityClasses = new Set()
  const compDir = path.join(rootDir, 'app/components')
  const vueFiles = walkFiles(compDir, '.vue')

  for (const full of vueFiles) {
    const rel = path.relative(compDir, full).replace(/\\/g, '/')
    if (ROOT_CLASS_EXEMPT.has(rel)) continue
    const expected = IDENTITY_CLASS_OVERRIDES[rel] ?? pascalToKebab(path.basename(rel))
    const src = fs.readFileSync(full, 'utf8')
    const tplMatch = src.match(/<template>([\s\S]*?)<\/template>/)
    if (!tplMatch) {
      errors.push(`组件缺少 <template>: app/components/${rel}`)
      continue
    }
    const tpl = tplMatch[1].replace(/<!--[\s\S]*?-->/g, '')
    const hasExpected = new RegExp(`class="[^"]*\\b${expected}\\b`).test(tpl)
    if (!hasExpected) {
      errors.push(`组件根部/主容器缺少语义身份 class "${expected}": app/components/${rel}`)
    }
    if (!STYLE_MOUNT_ALLOWLIST.has(expected)) {
      pureIdentityClasses.add(expected)
    }
  }

  for (const { cls, file, line } of extractCssSelectors(rootDir)) {
    if (pureIdentityClasses.has(cls)) {
      errors.push(`身份 class ".${cls}" 禁止出现在 CSS 选择器中（身份与样式分离）: ${file}:${line}`)
    }
  }
  return errors
}

export function checkArchitectureAndConfig(rootDir) {
  const errors = []

  // pnpm-workspace.yaml 与 package.json
  const wsPath = path.join(rootDir, 'pnpm-workspace.yaml')
  if (fs.existsSync(wsPath)) {
    const ws = fs.readFileSync(wsPath, 'utf8')
    for (const pkg of ['@parcel/watcher', 'esbuild', 'vue-demi', 'workerd']) {
      if (!ws.includes(pkg)) errors.push(`pnpm-workspace.yaml allowBuilds 缺少 ${pkg}`)
    }
  }
  const pkgPath = path.join(rootDir, 'package.json')
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    if (pkg.pnpm?.onlyBuiltDependencies) {
      errors.push('package.json 不应残留 pnpm.onlyBuiltDependencies（pnpm 11+ 请改用 pnpm-workspace.yaml）')
    }
  }

  // nuxt.config.ts 关键不变量（剥除注释后再检查实际配置项）
  const nuxtPath = path.join(rootDir, 'nuxt.config.ts')
  if (fs.existsSync(nuxtPath)) {
    const ncRaw = fs.readFileSync(nuxtPath, 'utf8')
    const nc = ncRaw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^[ \t]*\/\/.*$/gm, '')
    if (!nc.includes("'tailwindcss/nesting': false")) errors.push("nuxt.config.ts 缺少 postcss `'tailwindcss/nesting': false`")
    if (!nc.includes("classSuffix: '-mode'")) errors.push("nuxt.config.ts 缺少 colorMode `classSuffix: '-mode'`")
    if (!nc.includes('~/components/comments') || !nc.includes('pathPrefix: false')) {
      errors.push('nuxt.config.ts 缺少 comments 组件 `pathPrefix: false`')
    }
    if (!nc.includes("'/drafts': { prerender: false }")) errors.push("nuxt.config.ts 缺少 `'/drafts': { prerender: false }`")
    if (/viewport-fit=cover/.test(nc) || /name:\s*['"]theme-color['"]/.test(nc)) {
      errors.push('nuxt.config.ts 不得重新引入 viewport-fit=cover 或 theme-color（会锁死 iOS Safari 浏览器底栏背景采样）')
    }
  }

  return errors
}

export async function checkRepo(rootDir, { onlyFiles = null } = {}) {
  const errors = []
  const allowedMdc = discoverMdcComponents(rootDir)
  const seenPaths = new Map()

  const postFiles = walkFiles(path.join(rootDir, 'content/posts'), '.md')
  const momentFiles = walkFiles(path.join(rootDir, 'content/moments'), '.md')
  const filterSet = onlyFiles ? new Set(onlyFiles.map(f => path.resolve(rootDir, f))) : null

  for (const [kind, list] of [['post', postFiles], ['moment', momentFiles]]) {
    for (const full of list) {
      const rel = path.relative(rootDir, full)
      const raw = fs.readFileSync(full, 'utf8')
      const { errors: fileErrs, fm } = await checkMarkdownHard(raw, { filePath: full, rootDir, allowedMdc, kind })
      const p = stripQuotes(fm.path)
      if (p) {
        if (seenPaths.has(p)) {
          errors.push(`[${rel}] frontmatter path 重复 "${p}"（已存在于 ${seenPaths.get(p)}）`)
        } else {
          seenPaths.set(p, rel)
        }
      }
      if (!filterSet || filterSet.has(path.resolve(full))) {
        for (const err of fileErrs) errors.push(`[${rel}] ${err}`)
      }
    }
  }

  errors.push(...checkComponentNaming(rootDir))
  errors.push(...checkArchitectureAndConfig(rootDir))
  return { errors, checkedPosts: postFiles.length, checkedMoments: momentFiles.length }
}
