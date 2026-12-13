import type {
  MasteryLevel,
  ReadingHighlight,
  ReadingItem,
  ReadingStats,
  ReadingStatus,
  ReadingTagCount,
  ReadingUpsertPayload,
} from '~/types/reading'

/**
 * 「最近阅读」读写 composable。
 *
 * 与 useComments 保持相同的静默降级策略：
 * 本地 pnpm dev 没有 Worker API 时，不抛未捕获异常，而是标出 unavailable，
 * 让页面给出温和提示；部署到 Cloudflare Workers 或运行 pnpm cf:dev 时实时读写 DO。
 */
export function useReadings() {
  const items = ref<ReadingItem[]>([])
  const tags = ref<ReadingTagCount[]>([])
  const stats = ref<ReadingStats>({ publishedCount: 0 })
  const loading = ref(false)
  const submitting = ref(false)
  const unavailable = ref(false)
  const error = ref('')

  async function refresh(options: { status?: ReadingStatus | 'all'; token?: string } = {}) {
    if (!import.meta.client) return

    loading.value = true
    error.value = ''
    unavailable.value = false

    try {
      const params = new URLSearchParams()
      if (options.status && options.status !== 'published') {
        params.set('status', options.status)
      }
      const headers: Record<string, string> = {}
      if (options.token) {
        headers['X-Reading-Token'] = options.token
      }

      const query = params.toString()
      const res = await fetch(`/api/readings${query ? `?${query}` : ''}`, { headers })

      if (res.status === 404 || res.status === 501) {
        unavailable.value = true
        return
      }
      if (res.status === 403) {
        error.value = '管理令牌不正确，无法读取待整理列表'
        return
      }
      if (!res.ok) {
        error.value = '暂时无法加载阅读记录'
        return
      }

      const data = (await res.json()) as {
        items?: unknown
        tags?: unknown
        stats?: ReadingStats
      }
      if (!Array.isArray(data.items)) {
        unavailable.value = true
        return
      }

      items.value = data.items.filter(isReadingItem).map(normalizeClientItem)
      tags.value = Array.isArray(data.tags) ? data.tags.filter(isTagCount) : []
      if (data.stats && typeof data.stats.publishedCount === 'number') {
        stats.value = data.stats
      } else {
        stats.value = { publishedCount: items.value.filter(i => i.status === 'published').length }
      }
    } catch {
      unavailable.value = true
    } finally {
      loading.value = false
    }
  }

  async function create(
    payload: ReadingUpsertPayload,
    token: string,
  ): Promise<{ item?: ReadingItem; error?: string }> {
    submitting.value = true
    try {
      const res = await fetch('/api/readings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Reading-Token': token,
        },
        body: JSON.stringify(payload),
      })
      const data = (await res.json().catch(() => ({}))) as { item?: unknown; error?: unknown }
      if (!res.ok) {
        return { error: typeof data.error === 'string' ? data.error : '保存失败' }
      }
      if (isReadingItem(data.item)) {
        const normalized = normalizeClientItem(data.item)
        const idx = items.value.findIndex(i => i.id === normalized.id)
        if (idx >= 0) {
          items.value = items.value.map(i => (i.id === normalized.id ? normalized : i))
        } else {
          items.value = [normalized, ...items.value]
        }
        return { item: normalized }
      }
      return {}
    } catch {
      return { error: '网络异常，保存未生效' }
    } finally {
      submitting.value = false
    }
  }

  async function update(
    id: string,
    patch: Partial<ReadingUpsertPayload>,
    token: string,
  ): Promise<{ item?: ReadingItem; error?: string }> {
    submitting.value = true
    try {
      const res = await fetch(`/api/readings/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Reading-Token': token,
        },
        body: JSON.stringify(patch),
      })
      const data = (await res.json().catch(() => ({}))) as { item?: unknown; error?: unknown }
      if (!res.ok) {
        return { error: typeof data.error === 'string' ? data.error : '更新失败' }
      }
      if (isReadingItem(data.item)) {
        const normalized = normalizeClientItem(data.item)
        items.value = items.value.map(i => (i.id === id ? normalized : i))
        return { item: normalized }
      }
      return {}
    } catch {
      return { error: '网络异常，更新未生效' }
    } finally {
      submitting.value = false
    }
  }

  async function remove(id: string, token: string): Promise<string | null> {
    submitting.value = true
    try {
      const res = await fetch(`/api/readings/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'X-Reading-Token': token },
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: unknown }
        return typeof data.error === 'string' ? data.error : '删除失败'
      }
      items.value = items.value.filter(i => i.id !== id)
      return null
    } catch {
      return '网络异常，删除未生效'
    } finally {
      submitting.value = false
    }
  }

  return {
    items,
    tags,
    stats,
    loading,
    submitting,
    unavailable,
    error,
    refresh,
    create,
    update,
    remove,
  }
}

function isReadingHighlight(value: unknown): value is ReadingHighlight {
  if (!value || typeof value !== 'object') return false
  const h = value as Record<string, unknown>
  return typeof h.text === 'string'
}

function isMastery(value: unknown): value is MasteryLevel {
  return value === 'spark' || value === 'solid' || value === 'teachable'
}

function isReadingItem(value: unknown): value is ReadingItem {
  if (!value || typeof value !== 'object') return false
  const r = value as Record<string, unknown>
  return typeof r.id === 'string'
    && typeof r.url === 'string'
    && typeof r.title === 'string'
    && Array.isArray(r.highlights)
    && r.highlights.every(isReadingHighlight)
    && Array.isArray(r.tags)
    && isMastery(r.mastery)
    && (r.status === 'published' || r.status === 'inbox')
}

function normalizeClientItem(item: ReadingItem): ReadingItem {
  return {
    ...item,
    takeaway: typeof item.takeaway === 'string' ? item.takeaway : '',
  }
}

function isTagCount(value: unknown): value is ReadingTagCount {
  if (!value || typeof value !== 'object') return false
  const t = value as Record<string, unknown>
  return typeof t.name === 'string' && typeof t.count === 'number'
}
