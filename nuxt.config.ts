// https://nuxt.com/docs/api/configuration/nuxt-config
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
  // 静态站点部署在 Cloudflare Assets 上没有 /api/_nuxt_icon 运行时接口：
  // 服务端预渲染走本地集合，客户端只用本地打包好的小体量 clientBundle，彻底消除对 api.iconify.design 的外部请求。
  icon: {
    collections: ['mdi'],
    provider: { server: 'server', client: 'none' },
    clientBundle: {
      scan: true,
      // 动态拼名或通过 setButtonIcon 注入的图标显式兜底，避免静态扫描漏掉
      icons: [
        'mdi:alert-octagon-outline',
        'mdi:alert-outline',
        'mdi:arrow-left',
        'mdi:book-open-page-variant-outline',
        'mdi:check',
        'mdi:chevron-down',
        'mdi:chevron-up',
        'mdi:clock-outline',
        'mdi:close',
        'mdi:content-copy',
        'mdi:delete-outline',
        'mdi:download-outline',
        'mdi:format-list-bulleted',
        'mdi:format-quote-open',
        'mdi:fullscreen',
        'mdi:fullscreen-exit',
        'mdi:github',
        'mdi:headphones',
        'mdi:help-circle-outline',
        'mdi:information-outline',
        'mdi:lightbulb-on-outline',
        'mdi:link-variant',
        'mdi:loading',
        'mdi:magnify',
        'mdi:metronome',
        'mdi:minus',
        'mdi:music-note',
        'mdi:open-in-new',
        'mdi:pause',
        'mdi:pencil-outline',
        'mdi:play',
        'mdi:plus',
        'mdi:reload',
        'mdi:repeat',
        'mdi:rss',
        'mdi:send-outline',
        'mdi:star',
        'mdi:star-four-points-outline',
        'mdi:stop',
        'mdi:timer-play-outline',
        'mdi:update',
        'mdi:volume-off',
        'mdi:weather-night',
        'mdi:white-balance-sunny',
      ],
    },
  },
  // 首屏避免全页可见 NuxtLink 同时预取十几个 _payload.json 抢占带宽；
  // 改为交互预取（悬停/聚焦/轻触时立即预取目标文章 payload），兼顾首屏与点击切页速度。
  experimental: {
    defaults: {
      nuxtLink: {
        prefetchOn: { visibility: false, interaction: true },
      },
    },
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
    // python3：shiki 内置只有 python/py；之前把整份 python TextMate 语法对象塞进 highlight.langs，
    // 会被 @nuxtjs/mdc 序列化进每个页面的 window.__NUXT__.config（每页白增 ~65 KB）。
    // 在解析前把 ```python3 围栏归一成 ```python，高亮完全一致且 CodeRunner 也能直接运行。
    'content:file:beforeParse'(ctx) {
      if (typeof ctx.file.body === 'string' && ctx.file.body.includes('python3')) {
        ctx.file.body = ctx.file.body.replace(/^([ \t]*`{3,})python3(?=\s|$)/gm, '$1python')
      }
    },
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
          // langs 覆盖 shiki 默认语言集 = v3 默认 ∪ v2 preload 全部语言
          langs: [
            'js', 'jsx', 'json', 'ts', 'tsx', 'vue', 'css', 'html', 'bash', 'md', 'mdc', 'yaml', 'shell', 'python', 'py',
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
  // 显式声明静态路由的 prerender: true：
  // Nuxt 客户端 payload 查找用 percent-encoded pathname 比对 builds/meta 的未编码中文路径会失配，
  // 导致点击中文 slug 文章（及中文分类/标签）跳过 _payload.json、回退下载 ~1.5MB SQLite WASM + sql_dump。
  // 走 routeRules 后 shouldLoadPayload 同步命中，直接读十几 KB 的 _payload.json。
  routeRules: {
    '/': { prerender: true },
    '/archives': { prerender: true },
    '/about': { prerender: true },
    '/links': { prerender: true },
    '/moments': { prerender: true },
    '/posts': { prerender: true },
    '/posts/**': { prerender: true },
    '/categories': { prerender: true },
    '/categories/**': { prerender: true },
    '/tags/**': { prerender: true },
    // /tags 的汇总在 /categories（分类与标签同页），把直觉 URL 接住
    '/tags': { redirect: '/categories' },
    // /reading 作为「最近阅读」的短链别名，便于分享与 Chrome 插件跳转
    '/reading': { redirect: '/categories/%E6%9C%80%E8%BF%91%E9%98%85%E8%AF%BB' },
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
        { rel: 'alternate', type: 'application/rss+xml', title: "Niina's Blog RSS", href: 'https://blog.niina.pro/rss.xml' },
        // 主拉丁正文字体提前并行拉取，不必等 entry.css 解析完才发现
        { rel: 'preload', as: 'font', type: 'font/woff2', href: '/fonts/CrimsonText-latin-400-normal.woff2', crossorigin: 'anonymous' },
        { rel: 'preconnect', href: 'https://fonts.loli.net' },
        { rel: 'preconnect', href: 'https://gstatic.loli.net', crossorigin: '' },
        // 第三方中文字体改为非阻塞异步加载（media=print + onload 切回 all），避免阻塞首屏 FCP/LCP
        {
          rel: 'stylesheet',
          href: 'https://fonts.loli.net/css2?family=Noto+Serif+SC:wght@400;600;700&display=swap',
          media: 'print',
          onload: "this.media='all'",
        },
      ],
      noscript: [
        {
          innerHTML: '<link rel="stylesheet" href="https://fonts.loli.net/css2?family=Noto+Serif+SC:wght@400;600;700&display=swap">',
        },
      ],
      htmlAttrs: {
        lang: 'zh-CN',
      },
    }
  },
  // KaTeX CSS（~38.5KB）不再全局阻塞加载，改为仅在含数学公式的文章页按需引入（见 pages/posts/[...slug].vue）
  css: ['@/assets/css/main.css'],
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
