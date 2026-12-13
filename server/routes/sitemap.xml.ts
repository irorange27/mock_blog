import { queryCollection } from '@nuxt/content/server'

const BASE_URL = 'https://blog.niina.pro'

export default defineEventHandler(async (event) => {
  const allDocs = await queryCollection(event, 'posts')
    .select('path', 'date', 'updated', 'categories', 'tags', 'draft')
    .order('updated', 'DESC')
    .all()

  const parseTimestamp = (value?: string | null) => {
    if (!value) return 0
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? value.replace(' ', 'T') : value
    return new Date(normalized).getTime() || 0
  }

  // 草稿页不进列表，也就没有任何页面链到它；nuxt generate 靠爬链接出静态文件，
  // 这些路径在产物里不存在。和 rss.xml 一样先滤掉，否则 sitemap 里挂着 404。
  // 分类/标签路由也从滤过的集合推，避免只存在于草稿里的分类变成死链。
  const docs = allDocs
    .filter(doc => !doc.draft)
    .sort((a, b) => {
      const diff = parseTimestamp(b.updated || b.date) - parseTimestamp(a.updated || a.date)
      return diff !== 0 ? diff : parseTimestamp(b.date) - parseTimestamp(a.date)
    })

  const formatLastmod = (value?: string | null) => {
    if (!value) return null
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/)
    return match ? match[1] : null
  }

  const staticRoutes = ['/', '/about', '/archives', '/categories', '/links', '/posts']

  const postEntries = docs.map(doc => ({
    loc: `${BASE_URL}${doc.path}`,
    lastmod: formatLastmod(doc.updated || doc.date),
  }))

  const categoryRoutes = [...new Set([
    `${BASE_URL}/categories/最近阅读`,
    ...docs
      .filter(doc => doc?.categories)
      .map(doc => `${BASE_URL}/categories/${doc.categories}`),
  ])]

  const tagRoutes = [...new Set(
    docs
      .filter(doc => doc?.tags?.length)
      .flatMap(doc => (doc.tags as string[]).map(tag => `${BASE_URL}/tags/${tag}`))
  )]

  const allEntries: { loc: string; lastmod?: string | null }[] = [
    ...staticRoutes.map(path => ({ loc: `${BASE_URL}${path}` })),
    ...postEntries,
    ...categoryRoutes.map(loc => ({ loc })),
    ...tagRoutes.map(loc => ({ loc })),
  ]

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allEntries.map(({ loc, lastmod }) => lastmod
  ? `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod></url>`
  : `  <url><loc>${loc}</loc></url>`).join('\n')}
</urlset>`

  event.node.res.setHeader('Content-Type', 'application/xml')
  event.node.res.end(xml)
})
