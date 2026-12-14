import { queryCollection } from '@nuxt/content/server'

const BASE_URL = 'https://blog.niina.pro'

function buildAbsoluteUrl(rawPath: string): string {
  const trimmed = rawPath.split(/[?#]/)[0]?.trim() ?? ''
  if (!trimmed || trimmed === '/') return `${BASE_URL}/`
  const normalized = trimmed.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!normalized) return `${BASE_URL}/`
  const encoded = normalized
    .split('/')
    .map((segment) => {
      try {
        return encodeURIComponent(decodeURIComponent(segment))
      } catch {
        return encodeURIComponent(segment)
      }
    })
    .join('/')
  return `${BASE_URL}/${encoded}`
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export default defineEventHandler(async (event) => {
  const [allDocs, latestMoment] = await Promise.all([
    queryCollection(event, 'posts')
      .select('path', 'date', 'updated', 'categories', 'tags', 'draft')
      .order('updated', 'DESC')
      .all(),
    queryCollection(event, 'moments')
      .select('date')
      .order('date', 'DESC')
      .first(),
  ])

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

  const formatLastmod = (value?: string | null): string | null => {
    if (!value) return null
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/)
    return match?.[1] ?? null
  }

  const latestPostLastmod = docs.length ? formatLastmod(docs[0]?.updated || docs[0]?.date) : null
  const latestMomentLastmod = formatLastmod(latestMoment?.date)

  const staticEntries: { loc: string; lastmod?: string | null }[] = [
    { loc: buildAbsoluteUrl('/'), lastmod: latestPostLastmod },
    { loc: buildAbsoluteUrl('/about') },
    { loc: buildAbsoluteUrl('/archives'), lastmod: latestPostLastmod },
    { loc: buildAbsoluteUrl('/categories'), lastmod: latestPostLastmod },
    { loc: buildAbsoluteUrl('/links') },
    { loc: buildAbsoluteUrl('/moments'), lastmod: latestMomentLastmod },
    { loc: buildAbsoluteUrl('/posts'), lastmod: latestPostLastmod },
  ]

  const postEntries = docs.map(doc => ({
    loc: buildAbsoluteUrl(doc.path),
    lastmod: formatLastmod(doc.updated || doc.date),
  }))

  // 分类/标签页取该分组下最新一篇文章的日期作为 lastmod（docs 已按更新时间倒序，首次写入即最新）
  const categoryLastmod = new Map<string, string | null>([['最近阅读', null]])
  const tagLastmod = new Map<string, string | null>()

  for (const doc of docs) {
    const lm = formatLastmod(doc.updated || doc.date)
    if (doc?.categories && !categoryLastmod.get(doc.categories)) {
      categoryLastmod.set(doc.categories, lm)
    }
    if (doc?.tags?.length) {
      for (const tag of doc.tags as string[]) {
        if (!tagLastmod.has(tag)) {
          tagLastmod.set(tag, lm)
        }
      }
    }
  }

  const categoryEntries = [...categoryLastmod.entries()].map(([cat, lastmod]) => ({
    loc: buildAbsoluteUrl(`/categories/${cat}`),
    lastmod,
  }))

  const tagEntries = [...tagLastmod.entries()].map(([tag, lastmod]) => ({
    loc: buildAbsoluteUrl(`/tags/${tag}`),
    lastmod,
  }))

  const allEntries: { loc: string; lastmod?: string | null }[] = [
    ...staticEntries,
    ...postEntries,
    ...categoryEntries,
    ...tagEntries,
  ]

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allEntries.map(({ loc, lastmod }) => lastmod
  ? `  <url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod></url>`
  : `  <url><loc>${escapeXml(loc)}</loc></url>`).join('\n')}
</urlset>`

  event.node.res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  event.node.res.end(xml)
})
