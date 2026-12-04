import fs from 'node:fs'
import path from 'node:path'

const KNOWN_ABBREV_NOISE = new Set([
  'AI', 'AGI', 'GPT', 'LLM', 'LLMS', 'GPU', 'CPU', 'API', 'RL', 'KV', 'HBM', 'HBM3',
  'TP', 'FP8', 'NVFP4', 'QSA', 'GDN', 'SM', 'SRAM', 'MB', 'GB', 'TB', 'KB', 'NB',
  'MS', 'CUDA', 'NCCL', 'ROI', 'SXM', 'FLOP', 'FLOPS', 'TFLOPS', 'MFLOP', 'GFLOP',
  'PPO', 'GRPO', 'RWKV', 'QK', 'SFT', 'MCP', 'RAG', 'PDF', 'URL', 'HTTP', 'JSON',
  'ID', 'UI', 'UX', 'RLHF', 'SSM', 'MoE', 'RoPE', 'LoRA', 'KDA', 'FFN', 'MHA',
])

const ALLOWED_GP_LAYOUTS = new Set(['both', 'tab', 'staff'])
const ALLOWED_GP_TRACK_MODES = new Set(['singleTrack', 'multiTrack'])
const ALLOWED_INLINE_BEFORE_RE = /^[\s(\["'*_>~—–-]$/

let cachedKatex
let cachedMicromark

async function loadPnpmDep(prefix, relEntry) {
  const pnpmDir = path.join(process.cwd(), 'node_modules/.pnpm')
  if (!fs.existsSync(pnpmDir)) return null
  const hit = fs.readdirSync(pnpmDir).find(d => d.startsWith(prefix))
  if (!hit) return null
  const target = path.join(pnpmDir, hit, relEntry)
  if (!fs.existsSync(target)) return null
  return import('file://' + target)
}

async function getKatex() {
  if (cachedKatex !== undefined) return cachedKatex
  const mod = await loadPnpmDep('katex@', 'node_modules/katex/dist/katex.mjs')
  cachedKatex = mod?.default ?? null
  return cachedKatex
}

async function getMicromark() {
  if (cachedMicromark !== undefined) return cachedMicromark
  const mod = await loadPnpmDep('micromark@', 'node_modules/micromark/dev/index.js')
  cachedMicromark = mod?.micromark ?? null
  return cachedMicromark
}

export function pascalToKebab(name) {
  return name
    .replace(/\.vue$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
}

export function discoverMdcComponents(rootDir) {
  const dir = path.join(rootDir, 'app/components/content')
  if (!fs.existsSync(dir)) return new Set()
  const names = fs
    .readdirSync(dir)
    .filter(f => f.endsWith('.vue'))
    .map(pascalToKebab)
  return new Set(names)
}

export function parseFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, '\n')
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)
  if (!match) {
    return { hasFrontmatter: false, fm: {}, keys: new Set(), body: normalized, headerLen: 0 }
  }
  const block = match[1]
  const body = normalized.slice(match[0].length)
  const fm = {}
  const keys = new Set()
  for (const line of block.split('\n')) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/)
    if (kv) {
      keys.add(kv[1])
      fm[kv[1]] = kv[2].trim()
    }
  }
  return { hasFrontmatter: true, fm, keys, body, headerLen: match[0].length }
}

export function stripQuotes(str) {
  if (!str) return ''
  if ((str.startsWith("'") && str.endsWith("'")) || (str.startsWith('"') && str.endsWith('"'))) {
    return str.slice(1, -1)
  }
  return str
}

export function parseDateString(value) {
  const clean = stripQuotes(value).trim()
  if (!clean) return Number.NaN
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(clean) ? clean.replace(' ', 'T') : clean
  return Date.parse(normalized)
}

export function parseMdcAttrs(attrStr) {
  const attrs = {}
  if (!attrStr) return attrs
  for (const m of attrStr.matchAll(/([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+))/g)) {
    attrs[m[1]] = m[2] ?? m[3] ?? m[4] ?? ''
  }
  for (const flag of attrStr.replace(/[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s}]+)/g, '').matchAll(/\b([a-zA-Z0-9_-]+)\b/g)) {
    if (!(flag[1] in attrs)) attrs[flag[1]] = true
  }
  return attrs
}

function maskInlineCode(line) {
  return line.replace(/`[^`\n]*`/g, '\u0000')
}

function publicAssetExists(rootDir, assetPath) {
  if (!assetPath || !assetPath.startsWith('/')) return true
  const withoutQuery = assetPath.split('#')[0].split('?')[0]
  const decoded = decodeURIComponent(withoutQuery).replace(/^\/+/, '')
  return fs.existsSync(path.join(rootDir, 'public', decoded))
}

function checkFrontmatter(parsed, { kind, filePath }) {
  const errors = []
  const notes = []
  const { hasFrontmatter, fm, keys } = parsed
  if (!hasFrontmatter) {
    errors.push('缺少 YAML frontmatter（--- 块）')
    return { errors, notes }
  }
  if (kind === 'moment') {
    if (!keys.has('date') || !stripQuotes(fm.date)) errors.push('frontmatter 缺 date')
    else if (Number.isNaN(parseDateString(fm.date))) errors.push(`frontmatter date 格式无法解析: ${fm.date}`)
    if (fm.path) {
      const cleanPath = stripQuotes(fm.path)
      if (!cleanPath.startsWith('/moments/') || /\.(md|mdx)$/i.test(cleanPath)) {
        errors.push(`frontmatter path 格式异常: ${fm.path}（应为 /moments/YYYY-MM-DD-<slug>）`)
      }
    }
    return { errors, notes }
  }

  for (const req of ['title', 'date', 'categories', 'description']) {
    if (!keys.has(req)) errors.push(`frontmatter 缺 ${req}`)
  }
  if (keys.has('title') && !stripQuotes(fm.title)) errors.push('frontmatter title 不能为空')
  if (keys.has('date')) {
    if (!stripQuotes(fm.date)) errors.push('frontmatter date 不能为空')
    else if (Number.isNaN(parseDateString(fm.date))) errors.push(`frontmatter date 格式无法解析: ${fm.date}`)
  }
  if (fm.updated) {
    const cleanUpdated = stripQuotes(fm.updated)
    if (cleanUpdated && Number.isNaN(parseDateString(cleanUpdated))) {
      errors.push(`frontmatter updated 格式无法解析: ${fm.updated}（应为 YYYY-MM-DD HH:mm:ss）`)
    }
  }
  const isDraft = stripQuotes(fm.draft).toLowerCase() === 'true'
  if (!isDraft && keys.has('categories') && !stripQuotes(fm.categories)) {
    errors.push('已发布文章（draft 非 true）的 categories 不能为空')
  }
  if (fm.path) {
    const cleanPath = stripQuotes(fm.path)
    if (!cleanPath.startsWith('/posts/') || cleanPath === '/posts/' || cleanPath.includes('/content/posts/') || /\.(md|mdx)$/i.test(cleanPath)) {
      errors.push(`frontmatter path 格式异常: ${fm.path}（应为 /posts/<slug>，不带 content/posts/ 或 .md）`)
    }
  } else if (filePath && /[^\x00-\x7F]/.test(path.basename(filePath))) {
    notes.push('非 ASCII 文件名未显式写 path，依赖 content:file:afterParse 兜底路由')
  }
  if (fm.draft !== undefined) notes.push(`draft: ${fm.draft}`)
  return { errors, notes }
}

/**
 * 硬正确性与渲染检查（用于 CI、pre-commit 与单篇严格检查）。
 * 跳过围栏代码块，所有规则均有确定语义，避免文风主观误报。
 */
export async function checkMarkdownHard(raw, { filePath = '', rootDir = process.cwd(), allowedMdc, kind = 'post' } = {}) {
  const mdcSet = allowedMdc ?? discoverMdcComponents(rootDir)
  const parsed = parseFrontmatter(raw)
  const { errors, notes } = checkFrontmatter(parsed, { kind, filePath })
  const { body, fm } = parsed

  const lines = body.split('\n')
  const nonFenceLines = []
  let fenceChar = null
  let fenceLen = 0
  let fenceLang = ''
  let mdcDepth = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineNo = i + 1
    const fenceMatch = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fenceMatch) {
      const marker = fenceMatch[1]
      if (!fenceChar) {
        fenceChar = marker[0]
        fenceLen = marker.length
        fenceLang = fenceMatch[2].trim().split(/\s+/)[0]?.toLowerCase() || ''
      } else if (fenceChar === marker[0] && marker.length >= fenceLen && fenceMatch[2].trim() === '') {
        fenceChar = null
        fenceLen = 0
        fenceLang = ''
      }
      continue
    }
    if (fenceChar) {
      if (['python', 'py', 'python3'].includes(fenceLang) && /\b(?:import|from)\s+(torch|tensorflow|jax)\b/.test(line)) {
        errors.push(`Pyodide 不支持原生扩展重库 @L${lineNo}: ${line.trim()}`)
      }
      continue
    }

    nonFenceLines.push({ lineNo, line })
    const trimmed = line.trim()

    // MDC 块组件开闭语法检查
    if (/^::\s*$/.test(trimmed)) {
      if (mdcDepth === 0) {
        errors.push(`多余的 MDC 闭合标记 "::" @L${lineNo}（没有对应的开块）`)
      } else {
        mdcDepth--
      }
      continue
    }

    const blockMatch = trimmed.match(/^::([a-zA-Z][a-zA-Z0-9-]*)(?:\{([^}]*)\})?(?:\s+.*)?$/)
    if (blockMatch) {
      const [, comp, attrStr = ''] = blockMatch
      mdcDepth++
      if (!mdcSet.has(comp)) {
        errors.push(`未知 MDC 块组件 ::${comp} @L${lineNo}`)
      } else {
        validateMdcUsage(comp, attrStr, { lineNo, rootDir, errors, isBlock: true })
      }
    }

    // 单行 $$...$$
    if (/^[ \t]*\$\$.+\$\$[ \t]*$/.test(line)) {
      errors.push(`行间公式 @L${lineNo}: 单行 $$…$$ 会被当成行内公式（不居中），请让两个 $$ 各自独占一行`)
    }

    // 行内 MDC（:comp{...} 与 :comp[...]）与本地图片资产检查（剔除行内代码）
    const clean = maskInlineCode(line)
    for (const m of clean.matchAll(/(?<!:):([a-zA-Z][a-zA-Z0-9-]*)(?:\{([^}]*)\}|\[([^\]]*)\])/g)) {
      const [full, comp, attrStr, bracketSlot] = m
      const idx = m.index ?? 0
      const prevChar = idx > 0 ? clean[idx - 1] : ''
      if (idx > 0 && !ALLOWED_INLINE_BEFORE_RE.test(prevChar)) {
        errors.push(`行内 MDC 前缺空格 @L${lineNo}: 「${prevChar}${full}」的 ":" 前必须留空格`)
      }
      if (!mdcSet.has(comp)) {
        errors.push(`未知 MDC 行内组件 :${comp} @L${lineNo}`)
      } else if (attrStr !== undefined) {
        validateMdcUsage(comp, attrStr, { lineNo, rootDir, errors, isBlock: false })
      } else if (comp === 'spoiler' && !bracketSlot?.trim()) {
        errors.push(`spoiler @L${lineNo} 插槽文本不能为空`)
      }
    }

    for (const img of clean.matchAll(/!\[[^\]]*\]\((\/[^)\s"]+)(?:\s+"[^"]*")?\)/g)) {
      const target = img[1]
      if (!publicAssetExists(rootDir, target)) {
        errors.push(`图片资源不存在 @L${lineNo}: public${target}`)
      }
    }
  }

  if (mdcDepth > 0) {
    errors.push(`有 ${mdcDepth} 个 "::" MDC 块组件未闭合`)
  }

  const strippedBody = nonFenceLines.map(x => x.line).join('\n')
  if ((strippedBody.match(/\$\$/g) || []).length % 2 !== 0) {
    errors.push('$$ 数量是奇数，有块级公式未闭合')
  }

  // KaTeX 渲染验证（剔除行内代码和转义 \$）
  const katex = await getKatex()
  if (katex) {
    const spans = []
    let work = strippedBody.replace(/`[^`\n]*`/g, '\u0000')
    work = work.replace(/\$\$([\s\S]+?)\$\$/g, (_, b) => (spans.push(['display', b]), '\u0000'))
    work.replace(/(?<!\\)\$([^\n$]+?)\$/g, (_, b) => (spans.push(['inline', b]), '\u0000'))
    let failed = 0
    for (const [mathKind, src] of spans) {
      try {
        katex.renderToString(src, { throwOnError: true, displayMode: mathKind === 'display' })
      } catch (e) {
        failed++
        errors.push(`公式渲染失败 [${mathKind}]: ${src.slice(0, 60).replace(/\n/g, ' ')} => ${e.message.slice(0, 60)}`)
      }
    }
    notes.push(`公式 ${spans.length} 条（display ${spans.filter(s => s[0] === 'display').length}）全部渲染通过${failed ? `，失败 ${failed}` : ''}`)
  } else {
    notes.push('未找到 katex，跳过公式渲染检查')
  }

  // Markdown 加粗闭合验证（屏蔽围栏与行内代码，再用真实 micromark 检残留 **）
  const micromark = await getMicromark()
  const blocks = []
  let curBlock = []
  let blockStartLine = 0
  const flushBlock = () => {
    if (curBlock.length) {
      blocks.push({ startLine: blockStartLine, text: curBlock.map(x => x.line).join('\n') })
      curBlock = []
    }
  }
  let prevLine = 0
  for (const item of nonFenceLines) {
    if (item.lineNo !== prevLine + 1 || item.line.trim() === '') {
      flushBlock()
    }
    if (item.line.trim() !== '') {
      if (curBlock.length === 0) blockStartLine = item.lineNo
      curBlock.push(item)
    }
    prevLine = item.lineNo
  }
  flushBlock()

  for (const [i, blk] of blocks.entries()) {
    const noInlineCode = blk.text.replace(/`[^`\n]*`/g, '')
    const starCount = (noInlineCode.match(/\*\*/g) || []).length
    if (starCount % 2 === 1) {
      errors.push(`块 #${i} @L${blk.startLine} 的 ** 数量是奇数（加粗被切断）: ${blk.text.slice(0, 40).replace(/\n/g, ' ')}`)
    }
    if (/^[”』」）)]/.test(blk.text)) {
      errors.push(`块 #${i} @L${blk.startLine} 以闭合引号/括号开头（断句切错）: ${blk.text.slice(0, 40)}`)
    }
    if (micromark && blk.text.includes('**')) {
      const rendered = (micromark(blk.text) || '').replace(/<code>[\s\S]*?<\/code>/g, '')
      const bad = (rendered.match(/\*\*/g) || []).length
      if (bad > 0) {
        errors.push(`加粗未闭合 @L${blk.startLine}: 本段残留 ${bad} 处字面 ** …${blk.text.slice(0, 36).replace(/\n/g, ' ')}…`)
      }
    }
  }

  return { errors, notes, fm, body, parsed }
}

function validateMdcUsage(comp, attrStr, { lineNo, rootDir, errors, isBlock }) {
  const attrs = parseMdcAttrs(attrStr)
  if (comp === 'gp-score') {
    if (typeof attrs.layout === 'string' && !ALLOWED_GP_LAYOUTS.has(attrs.layout)) {
      errors.push(`gp-score @L${lineNo} layout="${attrs.layout}" 非法（可选: both | tab | staff）`)
    }
    if (typeof attrs.tracks === 'string' && !ALLOWED_GP_TRACK_MODES.has(attrs.tracks)) {
      errors.push(`gp-score @L${lineNo} tracks="${attrs.tracks}" 非法（可选: singleTrack | multiTrack）`)
    }
    if (typeof attrs.src === 'string' && !publicAssetExists(rootDir, attrs.src)) {
      errors.push(`gp-score @L${lineNo} src 不存在: public${attrs.src}`)
    }
    if (typeof attrs.audio === 'string' && !publicAssetExists(rootDir, attrs.audio)) {
      errors.push(`gp-score @L${lineNo} audio 不存在: public${attrs.audio}`)
    }
  } else if (comp === 'music-player') {
    if (typeof attrs.src !== 'string' || !attrs.src.trim()) {
      errors.push(`music-player @L${lineNo} 缺少必填属性 src`)
    } else if (!publicAssetExists(rootDir, attrs.src)) {
      errors.push(`music-player @L${lineNo} 音频文件不存在: public${attrs.src}`)
    }
    if (typeof attrs.cover === 'string' && attrs.cover.startsWith('/') && !publicAssetExists(rootDir, attrs.cover)) {
      errors.push(`music-player @L${lineNo} cover 不存在: public${attrs.cover}`)
    }
  } else if (comp === 'github') {
    if (typeof attrs.repo !== 'string' || !attrs.repo.trim()) {
      errors.push(`github @L${lineNo} 缺少必填属性 repo`)
    }
  } else if (comp === 'spoiler' && !isBlock) {
    if (typeof attrs.text !== 'string' || !attrs.text.trim()) {
      errors.push(`spoiler @L${lineNo} 缺少非空属性 text`)
    }
  }
}

export function fixMarkdownSpacing(raw) {
  const parsed = parseFrontmatter(raw)
  const prefix = raw.replace(/\r\n/g, '\n').slice(0, parsed.headerLen)
  const protect = (line, fn) => {
    const stash = []
    const stashed = line.replace(/(`[^`]*`|\$\$[^$]*\$\$|\$[^$\n]*\$|\]\([^)]*\)|<[^>]+>|::?[\w-]+(?:\{[^}]*\})?|https?:\/\/[^\s)]+)/g, (seg) => {
      stash.push(seg)
      return `\u0000${stash.length - 1}\u0000`
    })
    return fn(stashed).replace(/\u0000(\d+)\u0000/g, (_, i) => stash[i])
  }
  const fixLine = line => protect(line, s => s
    .replace(/([\w`]|\p{Script=Han})([ \t]+)(?=[，。？！：；、）】」』》…％])/gu, '$1')
    .replace(/([（【「『《])[ \t]+/g, '$1')
    .replace(/(\p{Script=Han})([A-Za-z0-9])/gu, '$1 $2')
    .replace(/([A-Za-z0-9])(\p{Script=Han})/gu, '$1 $2'))

  const fixed = []
  let fence = null
  for (const line of parsed.body.split('\n')) {
    const fenceHit = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
    if (fenceHit) {
      const marker = fenceHit[1][0]
      if (!fence) fence = marker
      else if (fence === marker) fence = null
      fixed.push(line)
      continue
    }
    fixed.push(fence ? line : fixLine(line))
  }
  const nextBody = fixed.join('\n')
  return { changed: nextBody !== parsed.body, content: prefix + nextBody }
}

/**
 * 写作风格与排版检查（交互式体检 / 稿件自查用，不阻断既有历史归档构建）。
 */
export function analyzePostStyle(body) {
  const problems = []
  const notes = []
  const dashes = [...body.matchAll(/——|—|–/g)]
  if (dashes.length) {
    for (const d of dashes.slice(0, 10)) {
      const line = body.slice(0, d.index).split('\n').length
      problems.push(`破折号 @L${line}: …${body.slice(Math.max(0, d.index - 20), d.index + 20).replace(/\n/g, ' ')}…`)
    }
    if (dashes.length > 10) problems.push(`…另有 ${dashes.length - 10} 处破折号`)
  }

  const PUNCT = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~\u00a1\u00bf\u2010-\u2027\u2030-\u205e\u3000-\u303f\uff01-\uff20\uff3b-\uff40\uff5b-\uff65·—–-]/
  let fence = null
  let lineNo = 0
  const hits = []
  let hanDigitTight = 0
  let hanDigitSpaced = 0
  const tightSample = []

  for (const line of body.split('\n')) {
    lineNo += 1
    const fenceHit = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
    if (fenceHit) {
      const marker = fenceHit[1][0]
      if (!fence) fence = marker
      else if (fence === marker) fence = null
      continue
    }
    if (fence) continue
    const text = line
      .replace(/`[^`]*`/g, '\u0000')
      .replace(/\$\$[^$]*\$\$|\$[^$\n]*\$/g, '\u0000')
      .replace(/\]\([^)]*\)/g, ']')
      .replace(/https?:\/\/[^\s)]+/g, '\u0000')
      .replace(/<[^>]+>/g, '\u0000')
      .replace(/::?[\w-]+(?:\{[^}]*\})?/g, '\u0000')
    for (const m of text.matchAll(/(?<![A-Za-z\u00c0-\u024f])([A-Za-z\u00c0-\u024f][A-Za-z\u00c0-\u024f'-]*[A-Za-z\u00c0-\u024f]|[A-Za-z\u00c0-\u024f])(?![A-Za-z\u00c0-\u024f])/g)) {
      const word = m[1]
      if (word.length < 2 && !/[A-Z]/.test(word)) continue
      const before = m.index > 0 ? text[m.index - 1] : ''
      const after = text[m.index + word.length] ?? ''
      if (before && !/[\s0-9\u0000]/.test(before) && !PUNCT.test(before)) hits.push([lineNo, word, '左', before])
      if (after && !/[\s0-9\u0000]/.test(after) && !PUNCT.test(after)) hits.push([lineNo, word, '右', after])
    }
    const cleanDigit = line.replace(/`[^`]*`/g, ' ').replace(/\]\([^)]*\)/g, ']')
    for (const m of cleanDigit.matchAll(/[\u4e00-\u9fff] ?[0-9]/g)) {
      if (m[0][1] === ' ') hanDigitSpaced++
      else {
        hanDigitTight++
        if (tightSample.length < 3) tightSample.push(m[0])
      }
    }
    const cleanPunct = maskInlineCode(line)
    for (const m of cleanPunct.matchAll(/[\w\u0000]([ \t]+)([，。？！：；、）】」』》…％])|([（【「『《])([ \t]+)(?=\w)/g)) {
      problems.push(`全角标点空格 @L${lineNo}: 「${m[0].replace(/ /g, '␣')}」——半角字符与全角标点 ${m[2] || m[3]} 之间不留空格`)
    }
  }

  const seen = new Set()
  for (const [l, word, side, ch] of hits) {
    const k = `${l}:${word}:${side}`
    if (seen.has(k)) continue
    seen.add(k)
    problems.push(`英文空格 @L${l}: 「${word}」${side}侧紧贴「${ch}」，缺空格`)
  }
  if (hanDigitTight && hanDigitSpaced) {
    problems.push(`中数空格风格混杂：紧贴 ${hanDigitTight} 处（如 ${tightSample.join(' ')}）vs 加空格 ${hanDigitSpaced} 处，全篇应统一`)
  } else if (hanDigitTight || hanDigitSpaced) {
    notes.push(`中文与数字全部${hanDigitTight ? '紧贴' : '加空格'}（${hanDigitTight + hanDigitSpaced} 处），风格统一`)
  }

  const blocks = body.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
  const prose = blocks.filter(s => !/^(#|\$\$|```|\||>|::|[-*+] |\d+\. )/.test(s))
  const lens = prose.map(s => s.length).sort((a, b) => b - a)
  if (lens.length) {
    const avg = Math.round(lens.reduce((a, b) => a + b, 0) / lens.length)
    const med = lens[Math.floor(lens.length / 2)]
    notes.push(`段落 总块 ${blocks.length}，文字段 ${prose.length}，段均 ${avg} 字符，中位 ${med}，最长 ${lens[0]}`)
    if (lens[0] > 400) problems.push(`最长段落 ${lens[0]} 字符，偏长`)
    notes.push(`汉字 ${(body.match(/[\u4e00-\u9fff]/g) || []).length}`)
  }

  const abbrevs = [
    ...new Set([
      ...[...body.matchAll(/\b([A-Z]{2,7})\b/g)].map(m => m[1]),
      ...[...body.matchAll(/\b(RoPE|MoE|LoRA|DeepSWE|CyberGym|TerminalBench|Alibi)\b/g)].map(m => m[1]),
    ]),
  ]
  const undefinedAbbrevs = []
  for (const a of abbrevs) {
    if (KNOWN_ABBREV_NOISE.has(a)) continue
    const first = body.indexOf(a)
    const after = body.slice(first + a.length, first + a.length + 26)
    if (!/^（[A-Za-z\u4e00-\u9fff]/.test(after)) undefinedAbbrevs.push(a)
  }

  return { problems, notes, undefinedAbbrevs }
}
