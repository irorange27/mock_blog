import { queryCollection } from '@nuxt/content/server'
import RSS from 'rss'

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

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img',
  'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
])

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// v3 的 body 是 minimark AST：元素为 [tag, props, ...children]，文本为 string
type MinimarkNode = string | [string, Record<string, unknown>, ...unknown[]]

function nodeToHtml(node: unknown): string {
  if (typeof node === 'string') return escapeHtml(node)
  if (!Array.isArray(node)) return ''
  const [tag, props, ...children] = node as [string, Record<string, unknown>, ...unknown[]]
  if (typeof tag !== 'string') return ''

  const attrs = props && typeof props === 'object'
    ? Object.entries(props)
      .map(([key, value]) => ` ${key}="${escapeHtml(String(value))}"`)
      .join('')
    : ''

  const inner = children.map(nodeToHtml).join('')

  if (VOID_ELEMENTS.has(tag.toLowerCase())) {
    return `<${tag}${attrs} />`
  }

  return `<${tag}${attrs}>${inner}</${tag}>`
}

function bodyToHtml(body: unknown): string {
  if (!body || typeof body !== 'object') return ''
  // MinimalTree = { type: 'minimal', value: MinimarkNode[] }，兼容裸数组形态
  const nodes = Array.isArray(body)
    ? body
    : (body as { value?: unknown[] }).value
  return Array.isArray(nodes) ? nodes.map(nodeToHtml).join('') : ''
}

export default defineEventHandler(async (event) => {
  const feed = new RSS({
    title: "Niina's Blog",
    description: 'Niina（irorange27）的个人博客，记录大语言模型、强化学习、软件工程、音乐与随笔思考。',
    site_url: BASE_URL,
    feed_url: `${BASE_URL}/rss.xml`,
    language: 'zh-CN',
  })

  const docs = await queryCollection(event, 'posts')
    .select('path', 'title', 'date', 'updated', 'description', 'draft', 'body')
    .order('updated', 'DESC')
    .all()

  const parseTimestamp = (value?: string | null) => {
    if (!value) return 0
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? value.replace(' ', 'T') : value
    return new Date(normalized).getTime() || 0
  }

  const blogPosts = docs
    .filter(doc => !doc.draft)
    .sort((a, b) => {
      const diff = parseTimestamp(b.updated || b.date) - parseTimestamp(a.updated || a.date)
      return diff !== 0 ? diff : parseTimestamp(b.date) - parseTimestamp(a.date)
    })

  for (const doc of blogPosts) {
    const effectiveDate = doc.updated || doc.date
    feed.item({
      title: doc.title ?? '-',
      url: buildAbsoluteUrl(doc.path),
      date: effectiveDate,
      description: doc.description,
      custom_elements: [
        { 'content:encoded': { _cdata: bodyToHtml(doc.body) } }
      ],
    })
  }

  const feedString = feed.xml({ indent: true })
  event.node.res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  event.node.res.end(feedString)
})
