export type ReadingStatus = 'published' | 'inbox'

export type MasteryLevel = 'spark' | 'solid' | 'teachable'

export interface ReadingHighlight {
  text: string
  note?: string
}

export interface ReadingItem {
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

export interface ReadingTagCount {
  name: string
  count: number
}

export interface ReadingStats {
  publishedCount: number
  inboxCount?: number
  masteryCounts?: Record<MasteryLevel, number>
}

export interface ReadingUpsertPayload {
  url: string
  title: string
  siteName?: string
  author?: string
  excerpt?: string
  highlights?: ReadingHighlight[]
  tldr?: string
  summary?: string
  takeaway?: string
  questions?: string
  tags?: string[]
  mastery?: MasteryLevel
  status?: ReadingStatus
  readingMinutes?: number
  readAt?: number
  upsert?: boolean
}
