import Database from 'better-sqlite3'
import { describe, it, expect, beforeEach } from 'vitest'
import { ReadingStore, normalizeReadingUrl } from '../../worker/readings'
import type { DurableObjectState, Env, SqlStorage, SqlStorageCursor } from '../../worker/types'

/** 用真实内存 SQLite 承接 ReadingStore 的全部 SQL 语句，直接验证表结构与查询语义 */
class SqliteStorage implements SqlStorage {
  private readonly db = new Database(':memory:')

  exec<T = Record<string, unknown>>(sql: string, ...args: unknown[]): SqlStorageCursor<T> {
    const trimmed = sql.trim()
    const stmt = this.db.prepare(trimmed)
    if (stmt.reader) {
      const rows = stmt.all(...args) as T[]
      return { toArray: () => rows }
    }
    stmt.run(...args)
    return { toArray: () => [] }
  }
}

function createStore() {
  const state: DurableObjectState = {
    storage: { sql: new SqliteStorage() },
  }
  const env = {} as Env
  return new ReadingStore(state, env)
}

async function call(store: ReadingStore, path: string, init: RequestInit = {}) {
  const res = await store.fetch(new Request(`https://readings${path}`, init))
  const data = await res.json().catch(() => null)
  return { status: res.status, data }
}

describe('normalizeReadingUrl', () => {
  it('剥离常见追踪参数、hash 与非根路径末尾斜杠', () => {
    expect(
      normalizeReadingUrl('https://Example.com/posts/feynman/?utm_source=x&b=2&a=1&fbclid=abc#section'),
    ).toBe('https://example.com/posts/feynman?a=1&b=2')
  })

  it('拒绝非 http/https 协议', () => {
    expect(normalizeReadingUrl('javascript:alert(1)')).toBe('')
    expect(normalizeReadingUrl('chrome://extensions')).toBe('')
  })
})

describe('ReadingStore', () => {
  let store: ReadingStore

  beforeEach(() => {
    store = createStore()
  })

  it('发布时要求至少填写一句话概括或费曼笔记；待整理允许先空笔记入库', async () => {
    const rejected = await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/a',
        title: '空笔记尝试发布',
        status: 'published',
      }),
    })
    expect(rejected.status).toBe(400)
    expect(rejected.data.error).toContain('一句话概括')

    const inbox = await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/a',
        title: '先收入待整理',
        excerpt: '这是一段原文摘录',
        status: 'inbox',
      }),
    })
    expect(inbox.status).toBe(201)
    expect(inbox.data.item.status).toBe('inbox')
    expect(inbox.data.item.siteName).toBe('example.com')
  })

  it('公开列表不泄露待整理（inbox）记录，支持按掌握度/标签/关键词筛选', async () => {
    await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://a.dev/kv-cache',
        title: 'KV Cache 深度解析',
        tldr: '用显存换算力，把自回归解码从 O(n^2) 降到线性',
        summary: '### 核心原理\n缓存历史 K/V 矩阵。',
        tags: ['LLM', '推理优化'],
        mastery: 'teachable',
        status: 'published',
      }),
    })
    await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://b.dev/draft-article',
        title: '私密待整理草稿',
        status: 'inbox',
      }),
    })

    const pub = await call(store, '/list?status=published')
    expect(pub.status).toBe(200)
    expect(pub.data.items).toHaveLength(1)
    expect(pub.data.items[0].title).toBe('KV Cache 深度解析')
    expect(pub.data.stats.publishedCount).toBe(1)
    expect(pub.data.stats.inboxCount).toBeUndefined()

    const byTag = await call(store, '/list?status=published&tag=llm')
    expect(byTag.data.items).toHaveLength(1)

    const byMastery = await call(store, '/list?status=published&mastery=spark')
    expect(byMastery.data.items).toHaveLength(0)

    const byQuery = await call(store, '/list?status=published&q=自回归')
    expect(byQuery.data.items).toHaveLength(1)

    const summary = await call(store, '/list?summary=1')
    expect(summary.data.stats.publishedCount).toBe(1)
    expect(summary.data.items).toBeUndefined()
  })

  it('支持仅填写 Takeaway 发布、检索 Takeaway，并兼容旧表结构自动补列', async () => {
    const created = await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/takeaway-only',
        title: '精简架构原则',
        takeaway: '- 优先减少状态源数量\n- 先写可验证的边界测试',
        status: 'published',
      }),
    })
    expect(created.status).toBe(201)
    expect(created.data.item.takeaway).toContain('减少状态源数量')

    const found = await call(store, '/list?status=published&q=边界测试')
    expect(found.data.items).toHaveLength(1)

    // 模拟已建好的旧表（不含 takeaway 列），构造新 ReadingStore 时应自动补齐该列
    const legacySql = new SqliteStorage()
    legacySql.exec(`
      CREATE TABLE readings (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        site_name TEXT NOT NULL DEFAULT '',
        author TEXT NOT NULL DEFAULT '',
        excerpt TEXT NOT NULL DEFAULT '',
        highlights TEXT NOT NULL DEFAULT '[]',
        tldr TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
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
    const migrated = new ReadingStore({ storage: { sql: legacySql } }, {} as Env)
    const afterMigrate = await call(migrated, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/migrated',
        title: '迁移验证',
        takeaway: '自动补列生效',
        status: 'published',
      }),
    })
    expect(afterMigrate.status).toBe(201)
    expect(afterMigrate.data.item.takeaway).toBe('自动补列生效')
  })

  it('相同归一化 URL 默认返回 409，开启 upsert 时更新既有记录', async () => {
    const first = await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/read/?utm_source=rss',
        title: '费曼学习法',
        tldr: '初版概括',
        highlights: [{ text: '划线 1' }],
        status: 'published',
      }),
    })
    expect(first.status).toBe(201)

    const dup = await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/read#top',
        title: '费曼学习法',
        tldr: '重复提交',
        status: 'published',
      }),
    })
    expect(dup.status).toBe(409)

    const updated = await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/read/',
        title: '费曼学习法（修订）',
        tldr: '用最直白的话教会外行，卡壳处就是知识盲区',
        mastery: 'teachable',
        status: 'published',
        upsert: true,
      }),
    })
    expect(updated.status).toBe(200)
    expect(updated.data.item.id).toBe(first.data.item.id)
    expect(updated.data.item.mastery).toBe('teachable')
    expect(updated.data.item.highlights).toEqual([{ text: '划线 1' }])
  })

  it('lookup 区分 includeInbox，并支持从待整理编辑发布与删除', async () => {
    const created = await call(store, '/create', {
      method: 'POST',
      body: JSON.stringify({
        url: 'https://example.com/inbox-item',
        title: '稍后精读',
        status: 'inbox',
      }),
    })
    const id = created.data.item.id

    const publicLookup = await call(store, `/lookup?url=${encodeURIComponent('https://example.com/inbox-item')}&includeInbox=0`)
    expect(publicLookup.data.item).toBeNull()

    const adminLookup = await call(store, `/lookup?url=${encodeURIComponent('https://example.com/inbox-item')}&includeInbox=1`)
    expect(adminLookup.data.item.id).toBe(id)

    const published = await call(store, '/update', {
      method: 'POST',
      body: JSON.stringify({
        id,
        tldr: '读完了，核心是把知识压缩成可复述的因果链',
        status: 'published',
        mastery: 'solid',
      }),
    })
    expect(published.status).toBe(200)
    expect(published.data.item.status).toBe('published')

    const removed = await call(store, '/delete', {
      method: 'POST',
      body: JSON.stringify({ id }),
    })
    expect(removed.status).toBe(200)

    const afterDelete = await call(store, '/list?status=all')
    expect(afterDelete.data.items).toHaveLength(0)
  })
})
