import { MiniJieba, type MiniJiebaDict } from './miniJieba'

export interface SearchDoc {
  id: number
  title: string
  path: string
  date: string
  category: string
  tags: string[]
  description: string
  /** 清洗后的纯文本正文，用于整句精确匹配与上下文摘要高亮 */
  content: string
  len: number
}

/** 倒排项：[docId, titleFreq, tagFreq, bodyFreq] */
export type PostingEntry = [number, number, number, number]

export interface SearchIndexPayload {
  version: number
  generatedAt: string
  avgDocLen: number
  dict: MiniJiebaDict
  docs: SearchDoc[]
  postings: Record<string, PostingEntry[]>
}

export interface SearchHit {
  doc: SearchDoc
  score: number
  snippet: string
  matchedTerms: string[]
  exactPhraseHit: boolean
}

export interface SearchResponse {
  hits: SearchHit[]
  tokens: string[]
  elapsedMs: number
}

const BM25_K1 = 1.5
const BM25_B = 0.75

/** 解析高级筛选语法：tag:xxx / cat:xxx，其余部分作为搜索词 */
function parseQuery(raw: string): {
  text: string
  tagFilter: string | null
  catFilter: string | null
} {
  let tagFilter: string | null = null
  let catFilter: string | null = null

  const cleaned = raw
    .replace(/(?:^|\s)tag:([^\s]+)/gi, (_, val: string) => {
      tagFilter = val.toLowerCase()
      return ' '
    })
    .replace(/(?:^|\s)cat:([^\s]+)/gi, (_, val: string) => {
      catFilter = val.toLowerCase()
      return ' '
    })
    .trim()

  return { text: cleaned, tagFilter, catFilter }
}

/** 在正文中围绕最靠前的精确短语或关键词截取上下文摘要 */
function buildSnippet(doc: SearchDoc, phrase: string, terms: string[]): string {
  const text = doc.content || doc.description || ''
  if (!text) return ''

  const lowerText = text.toLowerCase()
  const lowerPhrase = phrase.toLowerCase()

  let anchor = lowerPhrase.length >= 2 ? lowerText.indexOf(lowerPhrase) : -1
  if (anchor === -1) {
    for (const term of terms) {
      if (term.length < 1) continue
      const idx = lowerText.indexOf(term.toLowerCase())
      if (idx !== -1 && (anchor === -1 || idx < anchor)) {
        anchor = idx
      }
    }
  }

  if (anchor === -1) {
    return text.slice(0, 110) + (text.length > 110 ? '…' : '')
  }

  const start = Math.max(0, anchor - 36)
  const end = Math.min(text.length, anchor + 96)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${text.slice(start, end)}${suffix}`
}

export class BlogSearchEngine {
  private readonly tokenizer: MiniJieba
  private readonly docs: SearchDoc[]
  private readonly postings: Record<string, PostingEntry[]>
  private readonly postingKeys: string[]
  private readonly avgDocLen: number

  constructor(payload: SearchIndexPayload) {
    this.tokenizer = new MiniJieba(payload.dict)
    this.docs = payload.docs
    this.postings = payload.postings
    this.postingKeys = Object.keys(payload.postings)
    this.avgDocLen = Math.max(payload.avgDocLen, 1)
  }

  search(rawQuery: string, limit = 12): SearchResponse {
    const t0 = performance.now()
    const { text, tagFilter, catFilter } = parseQuery(rawQuery)

    if (!text && !tagFilter && !catFilter) {
      return { hits: [], tokens: [], elapsedMs: 0 }
    }

    const totalDocs = this.docs.length
    const rawTokens = text ? this.tokenizer.cutForSearch(text) : []
    const uniqueTokens = Array.from(new Set(rawTokens)).filter(Boolean)
    const lowerPhrase = text.toLowerCase()

    const scores = new Map<number, number>()
    const matchedMap = new Map<number, Set<string>>()

    const addScore = (docId: number, delta: number, term?: string) => {
      scores.set(docId, (scores.get(docId) ?? 0) + delta)
      if (term) {
        let set = matchedMap.get(docId)
        if (!set) {
          set = new Set<string>()
          matchedMap.set(docId, set)
        }
        set.add(term)
      }
    }

    // 1. 倒排索引 + BM25 评分（标题/标签/正文加权）
    for (const token of uniqueTokens) {
      const list = this.postings[token]
      if (list) {
        const df = list.length
        const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5))

        for (const [docId, titleTf, tagTf, bodyTf] of list) {
          const doc = this.docs[docId]
          if (!doc) continue
          const weightedTf = titleTf * 4.5 + tagTf * 3.0 + bodyTf
          const denom = weightedTf + BM25_K1 * (1 - BM25_B + BM25_B * (doc.len / this.avgDocLen))
          const bm25 = idf * ((weightedTf * (BM25_K1 + 1)) / Math.max(denom, 1e-6))
          addScore(docId, bm25, token)
        }
      } else if (token.length >= 2) {
        // 2. 前缀联想兜底：用户还没打完词或输入英文前缀时仍可召回
        let matchedPrefixCount = 0
        for (const key of this.postingKeys) {
          if (!key.startsWith(token)) continue
          matchedPrefixCount++
          const list = this.postings[key]!
          for (const [docId, titleTf, tagTf] of list) {
            const boost = titleTf > 0 ? 1.8 : tagTf > 0 ? 1.2 : 0.6
            addScore(docId, boost, token)
          }
          if (matchedPrefixCount >= 12) break
        }
      }
    }

    // 3. 整句话 / 精确连续短语加权（以及纯筛选模式下的全量遍历）
    const exactPhraseSet = new Set<number>()
    if (lowerPhrase.length >= 2 || (!text && (tagFilter || catFilter))) {
      for (const doc of this.docs) {
        const inTitle = lowerPhrase.length >= 2 && doc.title.toLowerCase().includes(lowerPhrase)
        const inDesc = lowerPhrase.length >= 2 && doc.description.toLowerCase().includes(lowerPhrase)
        const inBody = lowerPhrase.length >= 2 && doc.content.toLowerCase().includes(lowerPhrase)

        if (inTitle || inDesc || inBody) {
          exactPhraseSet.add(doc.id)
          const phraseBoost = (inTitle ? 14 : 0) + (inDesc ? 6 : 0) + (inBody ? 8 : 0)
          addScore(doc.id, phraseBoost, text)
        } else if (!text && (tagFilter || catFilter)) {
          addScore(doc.id, 1)
        }
      }
    }

    // 4. 应用 tag: / cat: 过滤并排序
    const hits: SearchHit[] = []
    for (const [docId, score] of scores.entries()) {
      const doc = this.docs[docId]
      if (!doc) continue
      if (tagFilter && !doc.tags.some(t => t.toLowerCase().includes(tagFilter))) continue
      if (catFilter && !doc.category.toLowerCase().includes(catFilter)) continue

      const matchedTerms = Array.from(matchedMap.get(docId) ?? [])
      hits.push({
        doc,
        score,
        snippet: buildSnippet(doc, text, matchedTerms),
        matchedTerms,
        exactPhraseHit: exactPhraseSet.has(docId),
      })
    }

    hits.sort((a, b) => {
      if (a.exactPhraseHit !== b.exactPhraseHit) return a.exactPhraseHit ? -1 : 1
      return b.score - a.score
    })

    return {
      hits: hits.slice(0, limit),
      tokens: uniqueTokens,
      elapsedMs: performance.now() - t0,
    }
  }
}
