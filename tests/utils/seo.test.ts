import { describe, it, expect } from 'vitest'
import {
  buildArticleJsonLd,
  buildCanonicalUrl,
  buildProfilePageJsonLd,
  buildWebsiteJsonLd,
  escapeXml,
  SITE_AUTHOR,
  SITE_AUTHOR_ALT,
  SITE_AUTHOR_GITHUB,
  SITE_NAME,
  SITE_URL,
  toIsoDate,
} from '~/utils/seo'

describe('SEO utils', () => {
  it('buildCanonicalUrl 规范化根路径、收尾斜杠、中文与空格且不双重编码', () => {
    expect(buildCanonicalUrl('/')).toBe(`${SITE_URL}/`)
    expect(buildCanonicalUrl('')).toBe(`${SITE_URL}/`)
    expect(buildCanonicalUrl('/posts/')).toBe(`${SITE_URL}/posts`)
    expect(buildCanonicalUrl('/posts/foo/?page=2#top')).toBe(`${SITE_URL}/posts/foo`)
    expect(buildCanonicalUrl('/posts/GPT-6.3-Astra 扒谱能力的简单评测')).toBe(
      `${SITE_URL}/posts/GPT-6.3-Astra%20%E6%89%92%E8%B0%B1%E8%83%BD%E5%8A%9B%E7%9A%84%E7%AE%80%E5%8D%95%E8%AF%84%E6%B5%8B`,
    )
    // 已编码的路径不会二次编码
    expect(
      buildCanonicalUrl('/categories/%E6%9C%80%E8%BF%91%E9%98%85%E8%AF%BB'),
    ).toBe(`${SITE_URL}/categories/%E6%9C%80%E8%BF%91%E9%98%85%E8%AF%BB`)
  })

  it('escapeXml 转义 XML 保留字符', () => {
    expect(escapeXml('a&b<c>"\'')).toBe('a&amp;b&lt;c&gt;&quot;&apos;')
  })

  it('toIsoDate 将常见日期格式转换为 ISO 8601', () => {
    expect(toIsoDate('2026-12-13')).toBe('2026-12-13T00:00:00+08:00')
    expect(toIsoDate('2026-12-13 15:30:00')).toBe('2026-12-13T15:30:00+08:00')
    expect(toIsoDate('2026-12-13T15:30:00Z')).toBe('2026-12-13T15:30:00Z')
    expect(toIsoDate('2026-12-13T15:30:00+09:00')).toBe('2026-12-13T15:30:00+09:00')
    expect(toIsoDate('')).toBeUndefined()
    expect(toIsoDate(null)).toBeUndefined()
  })

  it('buildWebsiteJsonLd 与 buildProfilePageJsonLd 包含站点和作者实体关联', () => {
    const website = buildWebsiteJsonLd()
    expect(website['@context']).toBe('https://schema.org')
    expect(website['@graph']).toHaveLength(2)
    expect(website['@graph'][0]).toMatchObject({
      '@type': 'WebSite',
      name: SITE_NAME,
      url: `${SITE_URL}/`,
    })
    expect(website['@graph'][1]).toMatchObject({
      '@type': 'Person',
      name: SITE_AUTHOR,
      alternateName: SITE_AUTHOR_ALT,
      sameAs: [SITE_AUTHOR_GITHUB],
    })

    const profile = buildProfilePageJsonLd()
    expect(profile['@type']).toBe('ProfilePage')
    expect(profile.mainEntity.sameAs).toContain(SITE_AUTHOR_GITHUB)
  })

  it('buildArticleJsonLd 生成 BlogPosting 与 BreadcrumbList', () => {
    const ld = buildArticleJsonLd({
      title: '测试文章',
      description: '简介',
      path: '/posts/测试 文章',
      datePublished: '2026-12-01 10:00:00',
      dateModified: '2026-12-10 12:00:00',
      category: '技术',
      tags: ['LLM', 'SEO'],
    })
    const [article, breadcrumb] = ld['@graph']
    expect(article).toMatchObject({
      '@type': 'BlogPosting',
      headline: '测试文章',
      description: '简介',
      datePublished: '2026-12-01T10:00:00+08:00',
      dateModified: '2026-12-10T12:00:00+08:00',
      articleSection: '技术',
      keywords: 'LLM, SEO',
      url: `${SITE_URL}/posts/%E6%B5%8B%E8%AF%95%20%E6%96%87%E7%AB%A0`,
    })
    expect(breadcrumb).toMatchObject({
      '@type': 'BreadcrumbList',
    })
    expect((breadcrumb as { itemListElement: unknown[] }).itemListElement).toHaveLength(3)
  })
})
