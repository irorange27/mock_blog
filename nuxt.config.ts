// https://nuxt.com/docs/api/configuration/nuxt-config
// python3：shiki 内置只有 python/py，把 python 语法改名注册，```python3 代码块才能高亮
const __pyGrammar = (await import('@shikijs/langs/python')).default
const python3 = { ...(Array.isArray(__pyGrammar) ? __pyGrammar[0] : __pyGrammar), name: 'python3', displayName: 'Python 3' }

// alphaTab 靠 Web Worker / AudioWorklet 渲染和发声，Vite 会拆散 worker 入口，
// 官方插件负责接住。字体和 soundfont 不让它拷贝，走 public/ 自托管（见 public/fonts/alphatab、public/soundfont）
import { alphaTab } from '@coderline/alphatab-vite'

export default defineNuxtConfig({
  compatibilityDate: '2024-12-31',
  srcDir: 'app/',
  // Nuxt DevTools 会在页面底部正中注入 position:fixed 的 #nuxt-devtools-anchor / frame（50%, bottom:0），
  // 命中 WebKit BoxSide::Bottom 边缘采样并锁死底栏颜色；需要时可通过 NUXT_DEVTOOLS=1 pnpm dev 临时开启
  devtools: { enabled: process.env.NUXT_DEVTOOLS === '1' },
  modules: [
    '@nuxt/content',
    '@nuxtjs/tailwindcss',
    '@nuxt/icon',
    '@nuxt/test-utils/module',
    '@nuxtjs/color-mode',
  ],
  icon: {
    collections: ['mdi'],
  },
  // Nuxt 4.6 的 vite-builder 改用原生 import() 解析 postcss 插件，tailwindcss v3
  // 没有 exports map，'tailwindcss/nesting' 会被当成目录导入而报 NUXT_B7027。
  // 本站 CSS 不用 & 嵌套语法，直接关掉这个插件（false 会被 @nuxtjs/tailwindcss
  // 的 ?? {} 保留，从而在 resolveCSSOptions 里被跳过）。
  postcss: {
    plugins: {
      'tailwindcss/nesting': false,
    },
  },
  // color-mode v4 去掉了默认的 '-mode' 后缀（类名从 dark-mode 变成 dark），
  // 而 main.css 全部按 html.dark-mode 写，必须显式钉住旧后缀
  colorMode: {
    classSuffix: '-mode',
  },
  // comments/ 只是组织方式，不是命名空间：默认 Nuxt 会把目录名拼进组件名
  // （components/comments/PostComments.vue → <CommentsPostComments>），
  // 模板里写 <PostComments> 就只会渲染成一个空的自定义元素。
  components: [
    { path: '~/components', pathPrefix: true },
    { path: '~/components/comments', pathPrefix: false },
  ],
  hooks: {
    // @nuxt/content v3 的 path-meta 用 slugify 生成 path，会剥离中文等非 ASCII 字符；
    // 纯中文文件名若未在 frontmatter 显式写 path，会退化成 "/posts"（撞上文章列表页）。
    // 这里兜底：对 posts 集合中含非 ASCII 字符且 frontmatter 未显式声明 path 的文件，
    // 按解码后的 stem 保留原文路径（空白归一成连字符），同时不影响已有英文文章的小写 slug。
    'content:file:afterParse'(ctx) {
      if (ctx.collection.name !== 'posts') return
      // 未声明 updated 时回退到创建时间，保证 SQLite 按 updated 倒序查询时旧文不会因 NULL 沉底
      const rawUpdated = typeof ctx.content.updated === 'string' ? ctx.content.updated.trim() : ''
      if (!rawUpdated && typeof ctx.content.date === 'string') {
        ctx.content.updated = ctx.content.date
      }
      const stem = typeof ctx.content.stem === 'string' ? ctx.content.stem : ''
      if (!/[^\x00-\x7F]/.test(stem)) return
      const raw = typeof ctx.file.body === 'string' ? ctx.file.body : ''
      const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
      if (fmMatch && /^path\s*:/m.test(fmMatch[1])) return
      ctx.content.path = '/' + stem.replace(/\s+/g, '-')
    },
  },
  content: {
    build: {
      markdown: {
        toc: { depth: 3 },
        // GFM（表格/删除线/任务列表）v3 由 @nuxtjs/mdc 内置，无需 remark-gfm
        remarkPlugins: { 'remark-math': {} },
        rehypePlugins: { 'rehype-katex': {} },
        // 高亮配置的规范位置：v3 会把它转发给 @nuxtjs/mdc 并在渲染管线读取。
        // （content.build.highlight 是死配置，运行时不读，别往那里写）
        highlight: {
          theme: {
            default: 'github-light',
            dark: 'github-dark',
          },
          // langs 覆盖 shiki 默认语言集 = v3 默认 ∪ v2 preload 全部语言。
          // python3：shiki 内置只有 python/py，把 python 语法改名注册，
          // 文章里 ```python3 的代码块才能高亮
          langs: [
            'js', 'jsx', 'json', 'ts', 'tsx', 'vue', 'css', 'html', 'bash', 'md', 'mdc', 'yaml', 'shell', 'python', 'py',
            python3,
          ],
        },
      },
    },
  },
  nitro: {
    prerender: {
      routes: ['/rss.xml', '/sitemap.xml'],
      failOnError: false,
    },
  },
  // /tags 的汇总在 /categories（分类与标签同页），把直觉 URL 接住
  routeRules: {
    '/tags': { redirect: '/categories' },
    // 草稿预览页只在 dev 用。预渲染插件会把 pages 目录里所有静态路由都排进
    // 队列（crawlLinks 开着，不看有没有链接），不显式关掉就会生成 /drafts/index.html
    '/drafts': { prerender: false },
  },
  app: {
    head: {
      // 不加 viewport-fit=cover 与 meta[name="theme-color"]：
      // iOS Safari 在存在 theme-color 时会停用自动背景采样，并缓存首次加载的
      // theme-color 直到页面刷新；去掉两者后 Safari 会直接跟随 html/body 底色实时重染工具栏。
      viewport: 'width=device-width, initial-scale=1',
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        { rel: 'preconnect', href: 'https://fonts.loli.net' },
        { rel: 'preconnect', href: 'https://gstatic.loli.net', crossorigin: '' },
        { rel: 'stylesheet', href: 'https://fonts.loli.net/css2?family=Noto+Serif+SC:wght@400;600;700&display=swap' },
      ],
      htmlAttrs: {
        lang: 'zh-CN',
      },
    }
  },
  css: ['@/assets/css/main.css', 'katex/dist/katex.min.css'],
  vite: {
    plugins: [alphaTab({ assetOutputDir: false })],
    optimizeDeps: {
      include: ['vue-easy-lightbox'],
      // alphatab 不走预打包：预打包会把它的 worker chunk 拆成裸文件名，
      // alphatab-vite 插件在 dev 下按磁盘路径解析不到，会去找 server 环境的
      // deps metadata（Nuxt 不生成）直接 500。直接吃 dist ESM 无此问题。
      exclude: ['@coderline/alphatab'],
    },
  },
})
