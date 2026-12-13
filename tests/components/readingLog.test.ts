import { describe, it, expect, vi, afterEach } from 'vitest'
import katex from 'katex'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ReadingCard from '~/components/ReadingCard.vue'
import ReadingLog from '~/components/ReadingLog.vue'
import RecentReadings from '~/components/RecentReadings.vue'
import type { ReadingItem } from '~/types/reading'

const mockItems: ReadingItem[] = [
  {
    id: 'r-100',
    url: 'https://example.com/feynman',
    title: '如何用费曼法做技术阅读笔记',
    siteName: 'example.com',
    author: 'Niina',
    excerpt: '自动摘录的原文段落',
    highlights: [{ text: '输出倒逼输入是最有效的学习回路。' }],
    tldr: '读完合上原文用自己的话讲一遍，卡壳处就是盲区。',
    summary: '### 关键步骤\n- 选定主题\n- 用大白话复述',
    takeaway: '- 读完先合上页面再动笔总结',
    questions: '长论文怎么拆分复述粒度？',
    tags: ['费曼学习法', '效率'],
    mastery: 'teachable',
    status: 'published',
    readingMinutes: 5,
    readAt: Date.UTC(2026, 11, 10),
    createdAt: Date.UTC(2026, 11, 10),
    updatedAt: Date.UTC(2026, 11, 10),
  },
  {
    id: 'r-200',
    url: 'https://example.com/kv',
    title: 'LLM Serving 显存带宽分析',
    siteName: 'ml.dev',
    author: '',
    excerpt: '',
    highlights: [],
    tldr: 'Decode 阶段主要是 memory-bound，算术强度远低于 Prefill。',
    summary: '',
    takeaway: '- 批大小受限于 KV Cache 显存占用 $O(B \\cdot L)$',
    questions: '',
    tags: ['LLM'],
    mastery: 'spark',
    status: 'published',
    readingMinutes: 12,
    readAt: Date.UTC(2026, 10, 11),
    createdAt: Date.UTC(2026, 10, 11),
    updatedAt: Date.UTC(2026, 10, 11),
  },
]

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ReadingCard 组件', () => {
  it('展示费曼总结、掌握度、卡壳点与折叠原文参考，点击标签向外派发事件', async () => {
    const wrapper = await mountSuspended(ReadingCard, {
      props: { item: mockItems[0]! },
    })

    expect(wrapper.find('article.reading-card').exists()).toBe(true)
    expect(wrapper.text()).toContain('如何用费曼法做技术阅读笔记')
    expect(wrapper.text()).toContain('读完合上原文用自己的话讲一遍')
    expect(wrapper.text()).toContain('Takeaway')
    expect(wrapper.text()).toContain('读完先合上页面再动笔总结')
    expect(wrapper.text()).toContain('可复述')
    expect(wrapper.text()).toContain('长论文怎么拆分复述粒度？')
    expect(wrapper.find('details').text()).toContain('1 条划线')

    const tagButtons = wrapper.findAll('button.chip')
    expect(tagButtons.length).toBe(2)
    await tagButtons[0]!.trigger('click')
    expect(wrapper.emitted('select-tag')?.[0]).toEqual(['费曼学习法'])
  })

  it('支持 KaTeX 数学公式渲染与速览紧凑模式展开', async () => {
    const renderMath = (expr: string, displayMode: boolean) =>
      katex.renderToString(expr, { displayMode, throwOnError: false, strict: 'ignore', trust: false })

    const wrapper = await mountSuspended(ReadingCard, {
      props: { item: mockItems[1]!, compact: true, renderMath },
    })

    // 速览模式默认收起 Takeaway 区块，点击「展开费曼笔记」后完整展示并渲染 KaTeX
    expect(wrapper.text()).toContain('展开费曼笔记')
    expect(wrapper.text()).not.toContain('Takeaway')

    await wrapper.findAll('button').find(b => b.text().includes('展开费曼笔记'))!.trigger('click')
    expect(wrapper.text()).toContain('Takeaway')
    expect(wrapper.html()).toContain('class="katex"')
  })
})

describe('ReadingLog 组件', () => {
  it('拉取 /api/readings 后展示列表，并支持按掌握度与关键词筛选', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          items: mockItems,
          total: mockItems.length,
          tags: [
            { name: 'LLM', count: 1 },
            { name: '费曼学习法', count: 1 },
          ],
          stats: { publishedCount: 2 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const wrapper = await mountSuspended(ReadingLog)
    await new Promise(resolve => setTimeout(resolve, 20))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('section.reading-log').exists()).toBe(true)
    expect(wrapper.findAll('article.reading-card')).toHaveLength(2)

    // 按关键词过滤
    const search = wrapper.find('input[type="search"]')
    await search.setValue('memory-bound')
    expect(wrapper.findAll('article.reading-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('LLM Serving 显存带宽分析')

    // 清空后切换速览模式并验证跨月分组标题存在
    await search.setValue('')
    expect(wrapper.text()).toContain('2026 年 12 月')
    expect(wrapper.text()).toContain('2026 年 11 月')

    const compactBtn = wrapper.findAll('button').find(b => b.text() === '速览')!
    await compactBtn.trigger('click')
    expect(wrapper.text()).toContain('展开费曼笔记')
  })

  it('Worker API 不可用（404/501）时温和降级提示而不报错', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }))

    const wrapper = await mountSuspended(ReadingLog)
    await new Promise(resolve => setTimeout(resolve, 20))
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('阅读笔记服务暂未连接')
  })
})

describe('RecentReadings 首页侧栏组件', () => {
  it('有已发布笔记时渲染最新条目与锚点链接；无数据时仍保留可见入口与温和空态', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ items: mockItems }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const wrapper = await mountSuspended(RecentReadings)
    await new Promise(resolve => setTimeout(resolve, 20))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('section.recent-readings').exists()).toBe(true)
    expect(wrapper.text()).toContain('如何用费曼法做技术阅读笔记')
    expect(wrapper.html()).toContain('#r-r-100')

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 404 }))
    const emptyWrapper = await mountSuspended(RecentReadings)
    await new Promise(resolve => setTimeout(resolve, 20))
    await emptyWrapper.vm.$nextTick()
    expect(emptyWrapper.find('section.recent-readings').exists()).toBe(true)
    expect(emptyWrapper.text()).toContain('最近阅读')
    expect(emptyWrapper.text()).toContain('前往最近阅读')
  })
})
