import type { DurableObjectState, Env } from './types'

// 「最近阅读」独立 Durable Object（SQLite 存储）：
// 与评论共用一套单实例串行写入架构，支持：
// - 公开读取已发布（published）的费曼阅读笔记；
// - 博主通过 READING_ADMIN_TOKEN 写入/编辑/删除、管理「待整理（inbox）」草稿；
// - URL 归一化与去重（自动剥离 utm_* 等追踪参数），重读同一篇文章时无缝更新笔记。

const URL_MAX = 2000
const TITLE_MAX = 300
const SITE_MAX = 120
const AUTHOR_MAX = 120
const EXCERPT_MAX = 2000
const TLDR_MAX = 500
const SUMMARY_MAX = 20000
const TAKEAWAY_MAX = 3000
const QUESTIONS_MAX = 3000
const HIGHLIGHT_TEXT_MAX = 1000
const HIGHLIGHT_NOTE_MAX = 500
const HIGHLIGHTS_MAX = 20
const TAG_MAX = 30
const TAGS_MAX = 10
const LIST_LIMIT_DEFAULT = 50
const LIST_LIMIT_MAX = 200

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'spm',
  'igshid',
  'mc_cid',
  'mc_eid',
  'ref_src',
  'ref_url',
  'vd_source',
  'share_source',
  'share_medium',
  'share_session_id',
  'share_from',
])

export type ReadingStatus = 'published' | 'inbox'
export type MasteryLevel = 'spark' | 'solid' | 'teachable'

export interface ReadingHighlight {
  text: string
  note?: string
}

export interface ReadingRecord {
  id: string
  url: string
  title: string
  siteName: string
  author: string
  excerpt: string
  highlights: ReadingHighlight[]
  tldr: string
  summary: string
  takeaway: string
  questions: string
  tags: string[]
  mastery: MasteryLevel
  status: ReadingStatus
  readingMinutes: number
  readAt: number
  createdAt: number
  updatedAt: number
}

interface ReadingRow {
  id: string
  url: string
  title: string
  site_name: string
  author: string
  excerpt: string
  highlights: string
  tldr: string
  summary: string
  takeaway?: string
  questions: string
  tags: string
  mastery: string
  status: string
  reading_minutes: number
  read_at: number
  created_at: number
  updated_at: number
}

interface NormalizedCreateInput {
  url: string
  title: string
  siteName: string
  author: string
  excerpt: string
  highlights: ReadingHighlight[]
  tldr: string
  summary: string
  takeaway: string
  questions: string
  tags: string[]
  mastery: MasteryLevel
  status: ReadingStatus
  readingMinutes: number
  readAt: number
  upsert: boolean
}

export class ReadingStore {
  private readonly sql: DurableObjectState['storage']['sql']

  constructor(state: DurableObjectState, _env: Env) {
    this.sql = state.storage.sql
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS readings (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        site_name TEXT NOT NULL DEFAULT '',
        author TEXT NOT NULL DEFAULT '',
        excerpt TEXT NOT NULL DEFAULT '',
        highlights TEXT NOT NULL DEFAULT '[]',
        tldr TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        takeaway TEXT NOT NULL DEFAULT '',
        questions TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        mastery TEXT NOT NULL DEFAULT 'solid',
        status TEXT NOT NULL DEFAULT 'published',
        reading_minutes INTEGER NOT NULL DEFAULT 0,
        read_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `)
    // 兼容已建表的 DO 实例：缺 takeaway 列时幂等补齐
    const columns = this.sql.exec<{ name: string }>('PRAGMA table_info(readings)').toArray()
    if (!columns.some(col => col.name === 'takeaway')) {
      this.sql.exec("ALTER TABLE readings ADD COLUMN takeaway TEXT NOT NULL DEFAULT ''")
    }
    this.sql.exec('CREATE INDEX IF NOT EXISTS readings_status_read_at ON readings (status, read_at DESC)')
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const { pathname } = url

    try {
      if (pathname === '/list' && request.method === 'GET') {
        return this.list(url)
      }
      if (pathname === '/lookup' && request.method === 'GET') {
        return this.lookup(url)
      }
      if (pathname === '/stats' && request.method === 'GET') {
        return this.stats()
      }
      if (pathname === '/create' && request.method === 'POST') {
        return await this.create(request)
      }
      if (pathname === '/update' && request.method === 'POST') {
        return await this.update(request)
      }
      if (pathname === '/delete' && request.method === 'POST') {
        return await this.remove(request)
      }
      return json({ error: 'not found' }, 404)
    } catch {
      return json({ error: 'storage failure' }, 500)
    }
  }

  private stats(): Response {
    const rows = this.sql
      .exec<{ status: string; cnt: number }>('SELECT status, COUNT(*) AS cnt FROM readings GROUP BY status')
      .toArray()
    let published = 0
    let inbox = 0
    for (const row of rows) {
      if (row.status === 'published') published = Number(row.cnt) || 0
      else if (row.status === 'inbox') inbox = Number(row.cnt) || 0
    }
    return json({ ok: true, stats: { published, inbox } })
  }

  private lookup(url: URL): Response {
    const rawUrl = url.searchParams.get('url') ?? ''
    const normalized = normalizeReadingUrl(rawUrl)
    if (!normalized) return json({ error: 'invalid url' }, 400)

    const includeInbox = url.searchParams.get('includeInbox') === '1'
    const rows = includeInbox
      ? this.sql.exec<ReadingRow>('SELECT * FROM readings WHERE url = ? LIMIT 1', normalized).toArray()
      : this.sql.exec<ReadingRow>("SELECT * FROM readings WHERE url = ? AND status = 'published' LIMIT 1", normalized).toArray()

    return json({ item: rows[0] ? rowToRecord(rows[0]) : null })
  }

  private list(url: URL): Response {
    const statusParam = url.searchParams.get('status') ?? 'published'
    const statusFilter = statusParam === 'inbox' || statusParam === 'all' ? statusParam : 'published'
    const summaryOnly = url.searchParams.get('summary') === '1'
    const includeInboxCount = url.searchParams.get('includeInboxCount') === '1'

    const countRows = this.sql
      .exec<{ status: string; cnt: number }>('SELECT status, COUNT(*) AS cnt FROM readings GROUP BY status')
      .toArray()
    let publishedCount = 0
    let inboxCount = 0
    for (const row of countRows) {
      if (row.status === 'published') publishedCount = Number(row.cnt) || 0
      else if (row.status === 'inbox') inboxCount = Number(row.cnt) || 0
    }

    if (summaryOnly) {
      return json({
        stats: includeInboxCount ? { publishedCount, inboxCount } : { publishedCount },
      })
    }

    const rows = statusFilter === 'all'
      ? this.sql.exec<ReadingRow>('SELECT * FROM readings ORDER BY read_at DESC, created_at DESC').toArray()
      : this.sql.exec<ReadingRow>('SELECT * FROM readings WHERE status = ? ORDER BY read_at DESC, created_at DESC', statusFilter).toArray()

    const allRecords = rows.map(rowToRecord)

    // 统计标签与掌握度分布（基于当前视图的完整集合，便于筛选器展示计数）
    const tagMap = new Map<string, number>()
    const masteryCounts: Record<MasteryLevel, number> = { spark: 0, solid: 0, teachable: 0 }
    for (const rec of allRecords) {
      masteryCounts[rec.mastery] = (masteryCounts[rec.mastery] || 0) + 1
      for (const tag of rec.tags) {
        tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1)
      }
    }
    const tags = [...tagMap.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

    const tagFilter = (url.searchParams.get('tag') ?? '').trim().toLowerCase()
    const masteryFilter = (url.searchParams.get('mastery') ?? '').trim()
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()

    const filtered = allRecords.filter((item) => {
      if (tagFilter && !item.tags.some(t => t.toLowerCase() === tagFilter)) return false
      if (isMasteryLevel(masteryFilter) && item.mastery !== masteryFilter) return false
      if (q) {
        const haystack = [
          item.title,
          item.siteName,
          item.author,
          item.tldr,
          item.summary,
          item.takeaway,
          item.questions,
          item.tags.join(' '),
          item.highlights.map(h => `${h.text} ${h.note ?? ''}`).join(' '),
        ].join('\n').toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })

    const limit = clampInt(url.searchParams.get('limit'), LIST_LIMIT_DEFAULT, 1, LIST_LIMIT_MAX)
    const offset = clampInt(url.searchParams.get('offset'), 0, 0, 100000)
    const items = filtered.slice(offset, offset + limit)

    return json({
      items,
      total: filtered.length,
      tags,
      stats: {
        publishedCount,
        ...(includeInboxCount ? { inboxCount } : {}),
        masteryCounts,
      },
    })
  }

  private async create(request: Request): Promise<Response> {
    const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!payload) return json({ error: 'invalid payload' }, 400)

    const input = normalizeCreateInput(payload)
    if (typeof input === 'string') return json({ error: input }, 400)

    const existingRows = this.sql
      .exec<ReadingRow>('SELECT * FROM readings WHERE url = ? LIMIT 1', input.url)
      .toArray()
    const existing = existingRows[0] ? rowToRecord(existingRows[0]) : null

    if (existing) {
      if (!input.upsert) {
        return json({ error: '该文章已记录', item: existing }, 409)
      }
      const now = Date.now()
      const mergedHighlights = payload.highlights !== undefined
        ? input.highlights
        : existing.highlights
      const nextTldr = payload.tldr !== undefined ? input.tldr : existing.tldr
      const nextSummary = payload.summary !== undefined ? input.summary : existing.summary
      const nextTakeaway = payload.takeaway !== undefined ? input.takeaway : existing.takeaway
      const nextStatus = payload.status !== undefined ? input.status : existing.status

      if (nextStatus === 'published' && !nextTldr && !nextSummary && !nextTakeaway) {
        return json({ error: '发布前请至少填写「一句话概括」、「费曼笔记」或「Takeaway」，或先存为「待整理」' }, 400)
      }

      const updated: ReadingRecord = {
        ...existing,
        title: input.title || existing.title,
        siteName: payload.siteName !== undefined ? input.siteName : existing.siteName,
        author: payload.author !== undefined ? input.author : existing.author,
        excerpt: payload.excerpt !== undefined ? input.excerpt : existing.excerpt,
        highlights: mergedHighlights,
        tldr: nextTldr,
        summary: nextSummary,
        takeaway: nextTakeaway,
        questions: payload.questions !== undefined ? input.questions : existing.questions,
        tags: payload.tags !== undefined ? input.tags : existing.tags,
        mastery: payload.mastery !== undefined ? input.mastery : existing.mastery,
        status: nextStatus,
        readingMinutes: payload.readingMinutes !== undefined ? input.readingMinutes : existing.readingMinutes,
        readAt: payload.readAt !== undefined ? input.readAt : existing.readAt,
        updatedAt: now,
      }

      this.saveUpdate(updated)
      return json({ item: updated, updated: true }, 200)
    }

    const now = Date.now()
    const record: ReadingRecord = {
      id: crypto.randomUUID(),
      url: input.url,
      title: input.title,
      siteName: input.siteName,
      author: input.author,
      excerpt: input.excerpt,
      highlights: input.highlights,
      tldr: input.tldr,
      summary: input.summary,
      takeaway: input.takeaway,
      questions: input.questions,
      tags: input.tags,
      mastery: input.mastery,
      status: input.status,
      readingMinutes: input.readingMinutes,
      readAt: input.readAt || now,
      createdAt: now,
      updatedAt: now,
    }

    this.sql.exec(
      `INSERT INTO readings (
        id, url, title, site_name, author, excerpt, highlights,
        tldr, summary, takeaway, questions, tags, mastery, status,
        reading_minutes, read_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      record.id,
      record.url,
      record.title,
      record.siteName,
      record.author,
      record.excerpt,
      JSON.stringify(record.highlights),
      record.tldr,
      record.summary,
      record.takeaway,
      record.questions,
      JSON.stringify(record.tags),
      record.mastery,
      record.status,
      record.readingMinutes,
      record.readAt,
      record.createdAt,
      record.updatedAt,
    )

    return json({ item: record, created: true }, 201)
  }

  private async update(request: Request): Promise<Response> {
    const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!payload) return json({ error: 'invalid payload' }, 400)

    const id = str(payload.id).trim()
    if (!id || id.length > 64) return json({ error: 'invalid id' }, 400)

    const rows = this.sql.exec<ReadingRow>('SELECT * FROM readings WHERE id = ? LIMIT 1', id).toArray()
    if (!rows[0]) return json({ error: 'not found' }, 404)

    const current = rowToRecord(rows[0])

    let nextUrl = current.url
    if (payload.url !== undefined) {
      const normalized = normalizeReadingUrl(str(payload.url))
      if (!normalized) return json({ error: '文章链接无效，需以 http:// 或 https:// 开头' }, 400)
      if (normalized !== current.url) {
        const conflict = this.sql
          .exec<{ id: string }>('SELECT id FROM readings WHERE url = ? AND id != ? LIMIT 1', normalized, id)
          .toArray()
        if (conflict.length > 0) return json({ error: '目标链接已存在另一条阅读记录' }, 409)
      }
      nextUrl = normalized
    }

    const nextTitle = payload.title !== undefined ? str(payload.title).trim() : current.title
    if (!nextTitle) return json({ error: '文章标题不能为空' }, 400)
    if (nextTitle.length > TITLE_MAX) return json({ error: `标题不能超过 ${TITLE_MAX} 个字符` }, 400)

    const nextSiteName = payload.siteName !== undefined ? str(payload.siteName).trim().slice(0, SITE_MAX) : current.siteName
    const nextAuthor = payload.author !== undefined ? str(payload.author).trim().slice(0, AUTHOR_MAX) : current.author
    const nextExcerpt = payload.excerpt !== undefined ? str(payload.excerpt).trim().slice(0, EXCERPT_MAX) : current.excerpt
    const nextHighlights = payload.highlights !== undefined ? normalizeHighlights(payload.highlights) : current.highlights
    const nextTldr = payload.tldr !== undefined ? str(payload.tldr).trim() : current.tldr
    const nextSummary = payload.summary !== undefined ? str(payload.summary).trim() : current.summary
    const nextTakeaway = payload.takeaway !== undefined ? str(payload.takeaway).trim() : current.takeaway
    const nextQuestions = payload.questions !== undefined ? str(payload.questions).trim() : current.questions
    const nextTags = payload.tags !== undefined ? normalizeTags(payload.tags) : current.tags
    const nextMastery = payload.mastery !== undefined
      ? (isMasteryLevel(payload.mastery) ? payload.mastery : null)
      : current.mastery
    const nextStatus = payload.status !== undefined
      ? (isReadingStatus(payload.status) ? payload.status : null)
      : current.status

    if (!nextMastery) return json({ error: '无效的掌握度等级' }, 400)
    if (!nextStatus) return json({ error: '无效的发布状态' }, 400)
    if (nextTldr.length > TLDR_MAX) return json({ error: `一句话概括不能超过 ${TLDR_MAX} 个字符` }, 400)
    if (nextSummary.length > SUMMARY_MAX) return json({ error: `费曼笔记不能超过 ${SUMMARY_MAX} 个字符` }, 400)
    if (nextTakeaway.length > TAKEAWAY_MAX) return json({ error: `Takeaway 不能超过 ${TAKEAWAY_MAX} 个字符` }, 400)
    if (nextQuestions.length > QUESTIONS_MAX) return json({ error: `待深挖问题不能超过 ${QUESTIONS_MAX} 个字符` }, 400)

    if (nextStatus === 'published' && !nextTldr && !nextSummary && !nextTakeaway) {
      return json({ error: '发布前请至少填写「一句话概括」、「费曼笔记」或「Takeaway」，或先存为「待整理」' }, 400)
    }

    const nextReadingMinutes = payload.readingMinutes !== undefined
      ? normalizeMinutes(payload.readingMinutes)
      : current.readingMinutes
    const nextReadAt = payload.readAt !== undefined
      ? normalizeTimestamp(payload.readAt, current.readAt)
      : current.readAt

    const updated: ReadingRecord = {
      ...current,
      url: nextUrl,
      title: nextTitle,
      siteName: nextSiteName,
      author: nextAuthor,
      excerpt: nextExcerpt,
      highlights: nextHighlights,
      tldr: nextTldr,
      summary: nextSummary,
      takeaway: nextTakeaway,
      questions: nextQuestions,
      tags: nextTags,
      mastery: nextMastery,
      status: nextStatus,
      readingMinutes: nextReadingMinutes,
      readAt: nextReadAt,
      updatedAt: Date.now(),
    }

    this.saveUpdate(updated)
    return json({ item: updated })
  }

  private async remove(request: Request): Promise<Response> {
    const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const id = str(payload?.id).trim()
    if (!id || id.length > 64) return json({ error: 'invalid id' }, 400)

    this.sql.exec('DELETE FROM readings WHERE id = ?', id)
    return json({ deleted: true })
  }

  private saveUpdate(record: ReadingRecord): void {
    this.sql.exec(
      `UPDATE readings SET
        url = ?, title = ?, site_name = ?, author = ?, excerpt = ?, highlights = ?,
        tldr = ?, summary = ?, takeaway = ?, questions = ?, tags = ?, mastery = ?, status = ?,
        reading_minutes = ?, read_at = ?, updated_at = ?
      WHERE id = ?`,
      record.url,
      record.title,
      record.siteName,
      record.author,
      record.excerpt,
      JSON.stringify(record.highlights),
      record.tldr,
      record.summary,
      record.takeaway,
      record.questions,
      JSON.stringify(record.tags),
      record.mastery,
      record.status,
      record.readingMinutes,
      record.readAt,
      record.updatedAt,
      record.id,
    )
  }
}

/** 归一化文章 URL：只允许 http/https，移除追踪参数与 hash，统一非根路径末尾斜杠 */
export function normalizeReadingUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > URL_MAX) return ''

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return ''
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''

  parsed.hash = ''
  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase()
    if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
      parsed.searchParams.delete(key)
    }
  }
  parsed.searchParams.sort()

  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '')
  }

  const normalized = parsed.toString()
  return normalized.length <= URL_MAX ? normalized : ''
}

function normalizeCreateInput(payload: Record<string, unknown>): NormalizedCreateInput | string {
  const url = normalizeReadingUrl(str(payload.url))
  if (!url) return '文章链接无效，需以 http:// 或 https:// 开头'

  const title = str(payload.title).trim()
  if (!title) return '文章标题不能为空'
  if (title.length > TITLE_MAX) return `标题不能超过 ${TITLE_MAX} 个字符`

  const rawSite = str(payload.siteName).trim()
  const siteName = (rawSite || extractHostname(url)).slice(0, SITE_MAX)
  const author = str(payload.author).trim().slice(0, AUTHOR_MAX)
  const excerpt = str(payload.excerpt).trim().slice(0, EXCERPT_MAX)
  const highlights = normalizeHighlights(payload.highlights)
  const tldr = str(payload.tldr).trim()
  const summary = str(payload.summary).trim()
  const takeaway = str(payload.takeaway).trim()
  const questions = str(payload.questions).trim()
  const tags = normalizeTags(payload.tags)

  if (tldr.length > TLDR_MAX) return `一句话概括不能超过 ${TLDR_MAX} 个字符`
  if (summary.length > SUMMARY_MAX) return `费曼笔记不能超过 ${SUMMARY_MAX} 个字符`
  if (takeaway.length > TAKEAWAY_MAX) return `Takeaway 不能超过 ${TAKEAWAY_MAX} 个字符`
  if (questions.length > QUESTIONS_MAX) return `待深挖问题不能超过 ${QUESTIONS_MAX} 个字符`

  const mastery = payload.mastery === undefined
    ? 'solid'
    : (isMasteryLevel(payload.mastery) ? payload.mastery : null)
  if (!mastery) return '无效的掌握度等级'

  const status = payload.status === undefined
    ? 'published'
    : (isReadingStatus(payload.status) ? payload.status : null)
  if (!status) return '无效的发布状态'

  if (status === 'published' && !tldr && !summary && !takeaway) {
    return '发布前请至少填写「一句话概括」、「费曼笔记」或「Takeaway」，或先存为「待整理」'
  }

  const readingMinutes = normalizeMinutes(payload.readingMinutes)
  const readAt = normalizeTimestamp(payload.readAt, Date.now())

  return {
    url,
    title,
    siteName,
    author,
    excerpt,
    highlights,
    tldr,
    summary,
    takeaway,
    questions,
    tags,
    mastery,
    status,
    readingMinutes,
    readAt,
    upsert: payload.upsert === true,
  }
}

function normalizeHighlights(raw: unknown): ReadingHighlight[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: ReadingHighlight[] = []

  for (const item of raw) {
    if (out.length >= HIGHLIGHTS_MAX) break
    let text = ''
    let note = ''
    if (typeof item === 'string') {
      text = item.trim()
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>
      text = str(obj.text).trim()
      note = str(obj.note).trim()
    }
    if (!text) continue
    text = text.slice(0, HIGHLIGHT_TEXT_MAX)
    if (seen.has(text)) continue
    seen.add(text)
    const entry: ReadingHighlight = { text }
    if (note) entry.note = note.slice(0, HIGHLIGHT_NOTE_MAX)
    out.push(entry)
  }

  return out
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []

  for (const item of raw) {
    if (out.length >= TAGS_MAX) break
    const cleaned = str(item).trim().replace(/^#+/, '').trim().slice(0, TAG_MAX)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
  }

  return out
}

function normalizeMinutes(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(Math.round(n), 600)
}

function normalizeTimestamp(raw: unknown, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.round(n)
}

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

function isMasteryLevel(value: unknown): value is MasteryLevel {
  return value === 'spark' || value === 'solid' || value === 'teachable'
}

function isReadingStatus(value: unknown): value is ReadingStatus {
  return value === 'published' || value === 'inbox'
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function rowToRecord(row: ReadingRow): ReadingRecord {
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    siteName: row.site_name,
    author: row.author,
    excerpt: row.excerpt,
    highlights: safeParseJson<ReadingHighlight[]>(row.highlights, []),
    tldr: row.tldr,
    summary: row.summary,
    takeaway: typeof row.takeaway === 'string' ? row.takeaway : '',
    questions: row.questions,
    tags: safeParseJson<string[]>(row.tags, []),
    mastery: isMasteryLevel(row.mastery) ? row.mastery : 'solid',
    status: isReadingStatus(row.status) ? row.status : 'published',
    readingMinutes: Number(row.reading_minutes) || 0,
    readAt: Number(row.read_at) || 0,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
  }
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (raw === null || raw === '') return fallback
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}
