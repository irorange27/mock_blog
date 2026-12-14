export const SITE_URL = 'https://blog.niina.pro'
export const SITE_NAME = "Niina's Blog"
export const SITE_AUTHOR = 'Niina'
export const SITE_AUTHOR_ALT = 'irorange27'
export const SITE_AUTHOR_GITHUB = 'https://github.com/irorange27'
export const SITE_DESCRIPTION = 'Niina（irorange27）的个人博客，记录大语言模型、强化学习、软件工程、音乐与随笔思考。'
export const DEFAULT_OG_IMAGE = `${SITE_URL}/avatar.png`

/**
 * 将站内路径规范化为符合 RFC 3986 的绝对 URL：
 * - 先安全解码再按路径段 percent-encode，避免双重编码或残留空格/未编码中文
 * - 去掉非根路径的收尾斜杠，确保 canonical 与 sitemap 完全一致
 */
export function buildCanonicalUrl(rawPath: string, baseUrl: string = SITE_URL): string {
  const origin = baseUrl.replace(/\/+$/, '')
  const trimmed = rawPath.split(/[?#]/)[0]?.trim() ?? ''
  if (!trimmed || trimmed === '/') {
    return `${origin}/`
  }

  const normalized = trimmed.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!normalized) {
    return `${origin}/`
  }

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

  return `${origin}/${encoded}`
}

/**
 * XML 文本节点转义（用于 sitemap.xml 等）
 */
export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * 将文章 frontmatter 日期转为 ISO 8601（Open Graph 与 Schema.org 要求）。
 * 博客写作时间为北京时间（+08:00）；若原串已带 Z 或偏移量则保留。
 */
export function toIsoDate(value?: string | null): string | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T00:00:00+08:00`
  }

  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(' ', 'T')
    : trimmed

  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized)) {
    return normalized
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(normalized)) {
    return `${normalized}+08:00`
  }

  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString()
}

export function buildPersonSchema() {
  return {
    '@type': 'Person',
    '@id': `${SITE_URL}/#person`,
    name: SITE_AUTHOR,
    alternateName: SITE_AUTHOR_ALT,
    url: `${SITE_URL}/about`,
    image: DEFAULT_OG_IMAGE,
    sameAs: [SITE_AUTHOR_GITHUB],
  }
}

export function buildWebsiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: 'zh-CN',
        author: { '@id': `${SITE_URL}/#person` },
        publisher: { '@id': `${SITE_URL}/#person` },
      },
      buildPersonSchema(),
    ],
  }
}

export function buildProfilePageJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': `${SITE_URL}/about#profile`,
    url: `${SITE_URL}/about`,
    name: `关于我 | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    inLanguage: 'zh-CN',
    mainEntity: buildPersonSchema(),
  }
}

export interface ArticleJsonLdInput {
  title: string
  description?: string | null
  path: string
  datePublished?: string | null
  dateModified?: string | null
  category?: string | null
  tags?: string[] | null
  image?: string | null
}

export function buildArticleJsonLd(input: ArticleJsonLdInput) {
  const url = buildCanonicalUrl(input.path)
  const category = input.category?.trim() || '默认'
  const categoryUrl = buildCanonicalUrl(`/categories/${category}`)
  const published = toIsoDate(input.datePublished)
  const modified = toIsoDate(input.dateModified || input.datePublished)

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting',
        '@id': `${url}#article`,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': url,
        },
        headline: input.title,
        description: input.description || input.title,
        image: input.image || DEFAULT_OG_IMAGE,
        url,
        inLanguage: 'zh-CN',
        ...(published ? { datePublished: published } : {}),
        ...(modified ? { dateModified: modified } : {}),
        articleSection: category,
        ...(input.tags?.length ? { keywords: input.tags.join(', ') } : {}),
        author: buildPersonSchema(),
        publisher: buildPersonSchema(),
        isPartOf: {
          '@type': 'WebSite',
          '@id': `${SITE_URL}/#website`,
          name: SITE_NAME,
          url: `${SITE_URL}/`,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: '首页',
            item: `${SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: category,
            item: categoryUrl,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: input.title,
            item: url,
          },
        ],
      },
    ],
  }
}
