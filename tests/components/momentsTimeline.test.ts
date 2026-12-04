import { describe, it, expect, vi, afterEach } from 'vitest'
import { ref } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import MomentsTimeline from '~/components/MomentsTimeline.vue'

mockNuxtImport('useAsyncData', () => () => ({
  data: ref([
    { path: '/moments/long', title: '长动态', date: '2026-12-04 09:29:00', body: {} },
    { path: '/moments/short', title: '短动态', date: '2026-12-01 09:00:00', body: {} },
  ]),
  status: ref('success'),
  error: ref(null),
  refresh: vi.fn(),
}))

describe('MomentsTimeline 组件', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('开启 collapseLong 时对溢出长动态折叠并支持点击展开/收起', async () => {
    const scrollProto = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.parentElement?.textContent?.includes('长动态') ? 320 : 60
    })
    const clientProto = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.className.includes('max-h-24')) return 96
      return this.parentElement?.textContent?.includes('长动态') ? 320 : 60
    })

    const wrapper = await mountSuspended(MomentsTimeline, {
      props: { limit: 5, collapseLong: true },
    })
    await wrapper.vm.$nextTick()

    const items = wrapper.findAll('ol.moments-timeline > li')
    expect(items).toHaveLength(2)

    const longToggle = items[0].find('button')
    expect(longToggle.exists()).toBe(true)
    expect(longToggle.text()).toBe('展开')
    expect(longToggle.attributes('aria-expanded')).toBe('false')
    expect(items[0].find('.max-h-24').exists()).toBe(true)

    expect(items[1].find('button').exists()).toBe(false)

    await longToggle.trigger('click')
    expect(longToggle.text()).toBe('收起')
    expect(longToggle.attributes('aria-expanded')).toBe('true')
    expect(items[0].find('.max-h-24').exists()).toBe(false)

    scrollProto.mockRestore()
    clientProto.mockRestore()
  })
})
