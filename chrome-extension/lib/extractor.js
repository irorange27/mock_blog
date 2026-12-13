/**
 * 网页正文与元信息提取器。
 *
 * 注意：chrome.scripting.executeScript({ func: extractPageSnapshot }) 只会序列化
 * 该函数本体到目标页面的 isolated world，不会携带模块顶层辅助函数；
 * 因此所有内部辅助逻辑都内联在 extractPageSnapshot 内部，保证既可直接注入页面，
 * 也可在 Vitest / happy-dom 中直接 import 做单元测试。
 */
export function extractPageSnapshot(doc = document, win = window) {
  const getMeta = (selectors) => {
    for (const sel of selectors) {
      const el = doc.querySelector(sel)
      const val = el?.getAttribute('content')?.trim()
      if (val) return val
    }
    return ''
  }

  const findMainContainer = () => {
    const candidates = [
      ...doc.querySelectorAll('article, main, [role="main"], .post-content, .article-content, .entry-content, .markdown-body'),
    ]
    let best = null
    let bestScore = 0

    for (const el of candidates) {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim()
      const pCount = el.querySelectorAll('p').length
      const score = text.length + pCount * 80
      if (score > bestScore) {
        bestScore = score
        best = el
      }
    }

    return best || doc.body
  }

  const extractCleanText = (container) => {
    if (!container) return ''
    const clone = container.cloneNode(true)
    const noiseSelectors = [
      'script',
      'style',
      'noscript',
      'nav',
      'header',
      'footer',
      'aside',
      'form',
      'button',
      'svg',
      'iframe',
      '[aria-hidden="true"]',
      '.comments',
      '#comments',
    ]
    for (const node of clone.querySelectorAll(noiseSelectors.join(','))) {
      node.remove()
    }

    const paragraphs = [...clone.querySelectorAll('p, li, blockquote')]
      .map(p => (p.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(t => t.length >= 20)

    if (paragraphs.length >= 2) {
      return paragraphs.join('\n\n')
    }
    return (clone.textContent || '').replace(/\s+/g, ' ').trim()
  }

  const estimateMinutes = (text) => {
    if (!text) return 0
    const cjkChars = (text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length
    const latinWords = (text.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length
    const totalMinutes = cjkChars / 350 + latinWords / 220
    if (totalMinutes < 0.4) return 0
    return Math.max(1, Math.min(180, Math.round(totalMinutes)))
  }

  const extractSuggestedTags = () => {
    const raw = []
    const kw = doc.querySelector('meta[name="keywords"]')?.getAttribute('content') || ''
    if (kw) raw.push(...kw.split(/[,，、;；]+/))

    for (const tagMeta of doc.querySelectorAll('meta[property="article:tag"]')) {
      const val = tagMeta.getAttribute('content')
      if (val) raw.push(val)
    }

    const seen = new Set()
    const out = []
    for (const item of raw) {
      const cleaned = item.trim().replace(/^#+/, '').slice(0, 24)
      if (!cleaned || cleaned.length < 2) continue
      const key = cleaned.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(cleaned)
      if (out.length >= 4) break
    }
    return out
  }

  const canonicalHref = doc.querySelector('link[rel="canonical"]')?.getAttribute('href')?.trim() || ''
  let rawUrl = win.location?.href || ''
  if (canonicalHref) {
    try {
      const resolved = new URL(canonicalHref, rawUrl)
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        if (!rawUrl || resolved.origin === new URL(rawUrl).origin) {
          rawUrl = resolved.toString()
        }
      }
    } catch {
      // 忽略无效 canonical
    }
  }

  const ogTitle = getMeta(['meta[property="og:title"]', 'meta[name="twitter:title"]'])
  const h1Title = doc.querySelector('article h1, main h1, h1')?.textContent?.replace(/\s+/g, ' ').trim() || ''
  const docTitle = (doc.title || '').replace(/\s+/g, ' ').trim()
  const title = (ogTitle || h1Title || docTitle || rawUrl).slice(0, 300)

  const siteName = (
    getMeta(['meta[property="og:site_name"]', 'meta[name="application-name"]'])
    || (win.location?.hostname || '').replace(/^www\./i, '')
  ).slice(0, 120)

  let author = getMeta([
    'meta[name="author"]',
    'meta[property="article:author"]',
    'meta[name="twitter:creator"]',
  ])
  if (!author) {
    author = doc.querySelector('[rel="author"], .author-name, [itemprop="author"]')?.textContent?.replace(/\s+/g, ' ').trim() || ''
  }
  if (!author) {
    const ldScripts = doc.querySelectorAll('script[type="application/ld+json"]')
    for (const script of ldScripts) {
      try {
        const parsed = JSON.parse(script.textContent || '')
        const list = Array.isArray(parsed) ? parsed : [parsed]
        for (const node of list) {
          const a = node?.author
          if (typeof a === 'string' && a.trim()) {
            author = a.trim()
            break
          }
          if (a && typeof a === 'object') {
            const first = Array.isArray(a) ? a[0] : a
            if (typeof first?.name === 'string' && first.name.trim()) {
              author = first.name.trim()
              break
            }
          }
        }
        if (author) break
      } catch {
        // 忽略非法 JSON-LD
      }
    }
  }
  author = author.slice(0, 120)

  const mainEl = findMainContainer()
  const mainText = extractCleanText(mainEl)
  const metaDesc = getMeta([
    'meta[name="description"]',
    'meta[property="og:description"]',
    'meta[name="twitter:description"]',
  ])

  const excerptSource = mainText.length >= 80 ? mainText : (metaDesc || mainText)
  const excerpt = excerptSource.slice(0, 420).trim() + (excerptSource.length > 420 ? '…' : '')
  const readingMinutes = estimateMinutes(mainText || metaDesc)

  const selection = (win.getSelection?.()?.toString() || '')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, 1000)

  const suggestedTags = extractSuggestedTags()

  return {
    url: rawUrl,
    title,
    siteName,
    author,
    excerpt,
    readingMinutes,
    selection,
    suggestedTags,
  }
}

export function estimateReadingMinutes(text) {
  if (!text) return 0
  const cjkChars = (text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length
  const latinWords = (text.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length
  const totalMinutes = cjkChars / 350 + latinWords / 220
  if (totalMinutes < 0.4) return 0
  return Math.max(1, Math.min(180, Math.round(totalMinutes)))
}
