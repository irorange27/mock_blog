import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PostTimestamps from '~/components/PostTimestamps.vue'

describe('PostTimestamps 组件', () => {
  it('默认（文章详情页）始终同时显示创建与更新时间', async () => {
    const wrapper = await mountSuspended(PostTimestamps, {
      props: { date: '2026-12-04 08:00:00', updated: '2026-12-04 20:00:00' },
    })
    expect(wrapper.findAll('time')).toHaveLength(2)
    expect(wrapper.text()).toContain('创建于 2026年12月4日')
    expect(wrapper.text()).toContain('更新于 2026年12月4日')
    expect(wrapper.findAll('svg')).toHaveLength(0)
  })

  it('compact 模式同天只显示一次日期，跨天更新追加更新日期', async () => {
    const sameDay = await mountSuspended(PostTimestamps, {
      props: { date: '2026-12-04 08:00:00', updated: '2026-12-04 20:00:00', compact: true },
    })
    expect(sameDay.findAll('time')).toHaveLength(1)
    expect(sameDay.text()).toBe('2026年12月4日')

    const updated = await mountSuspended(PostTimestamps, {
      props: { date: '2026-12-04 08:00:00', updated: '2026-12-05 10:00:00', compact: true },
    })
    expect(updated.findAll('time')).toHaveLength(2)
    expect(updated.text()).toContain('2026年12月4日')
    expect(updated.text()).toContain('更新于 2026年12月5日')
  })
})
