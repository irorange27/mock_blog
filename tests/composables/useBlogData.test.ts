import { describe, it, expect, vi } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { normalizePost } from '~/utils/blog'
import { useBlogData } from '~/composables/useBlogData'

const { queryCollectionMock } = vi.hoisted(() => ({
  queryCollectionMock: vi.fn(),
}))

mockNuxtImport('queryCollection', () => queryCollectionMock)

const rawPosts = [
  {
    path: '/posts/vue-guide',
    title: 'Vue Guide',
    date: '2024-01-02T00:00:00.000Z',
    categories: '技术',
    tags: ['vue', 'nuxt'],
    description: 'guide',
    draft: false,
  },
  {
    path: '/posts/daily',
    title: 'Daily',
    date: '2024-01-01T00:00:00.000Z',
    updated: '2024-01-05T00:00:00.000Z',
    categories: '生活',
    tags: ['vue'],
    description: 'daily',
    draft: false,
  },
  {
    path: '/posts/wip',
    title: 'WIP',
    date: '2024-01-03T00:00:00.000Z',
    categories: '技术',
    tags: [],
    description: 'wip',
    draft: true,
  },
]

const mockQueryCollection = () =>
  queryCollectionMock.mockImplementation(() => {
    // 生产构建的查询链会多一层 where('draft', '=', false)，这里按真实语义过滤
    const rows = [...rawPosts]
    const builder = {
      where: (field: string, _op: string, value: unknown) => ({
        order: () => ({
          all: async () => rows.filter(row => (row as Record<string, unknown>)[field] === value),
        }),
      }),
      select: () => builder,
      order: () => ({
        all: async () => rows,
      }),
    }
    return builder
  })

describe('normalizePost', () => {
  it('should fill defaults for missing fields', () => {
    const result = normalizePost({ path: '/test', title: 'Test', date: '2024-01-01 00:00:00' })
    expect(result.categories).toBe('默认')
    expect(result.tags).toEqual([])
    expect(result.draft).toBe(false)
    expect(result.updated).toBe('2024-01-01 00:00:00')
  })

  it('should preserve existing fields including updated', () => {
    const result = normalizePost(rawPosts[1])
    expect(result.categories).toBe('生活')
    expect(result.tags).toEqual(['vue'])
    expect(result.updated).toBe('2024-01-05T00:00:00.000Z')
  })

  it('should normalize non-array tags to empty array', () => {
    const result = normalizePost({ tags: 'single-tag' })
    expect(result.tags).toEqual([])
  })
})

// 直接测真实的 useBlogData composable（queryCollection 已 mock）
describe('useBlogData', () => {
  it('should filter drafts and derive categories/tags', async () => {
    mockQueryCollection()

    const { posts, drafts, categories, tags, getPostsByCategory, getPostsByTag } = useBlogData()
    // useAsyncData 的 handler 异步执行，等它 resolve
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(queryCollectionMock).toHaveBeenCalledWith('posts')
    // Daily 创建时间更早但 updated 更新（2024-01-05 > 2024-01-02），按更新时间倒序应排在前面
    expect(posts.value.map(p => p.path)).toEqual(['/posts/daily', '/posts/vue-guide'])
    // vitest 跑在 dev 模式，import.meta.env.DEV 为 true，所以 drafts 能列出草稿。
    // 生产构建走另一分支（查询层 where('draft','=',false)），草稿不进 payload，
    // 由 scripts/typecheck-ci.mjs 与 nuxt generate 的产物检查覆盖。
    expect(drafts.value.map(p => p.path)).toEqual(['/posts/wip'])

    expect(categories.value).toEqual([
      { name: '生活', count: 1 },
      { name: '技术', count: 1 },
    ])
    expect(tags.value).toEqual([
      { name: 'vue', count: 2 },
      { name: 'nuxt', count: 1 },
    ])

    expect(getPostsByCategory(() => '技术').value.map(p => p.path)).toEqual(['/posts/vue-guide'])
    expect(getPostsByTag(() => 'nuxt').value.map(p => p.path)).toEqual(['/posts/vue-guide'])
  })
})
