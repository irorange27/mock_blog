import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import Spoiler from '~/components/content/Spoiler.vue'

describe('Spoiler MDC 组件', () => {
  it('通过 :spoiler{text="..."} 属性正确渲染隐藏文本并支持点击切换', async () => {
    const wrapper = await mountSuspended(Spoiler, {
      props: { text: '剧透内容' },
    })
    const btn = wrapper.find('button.spoiler')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toBe('剧透内容')
    expect(btn.attributes('aria-pressed')).toBe('false')
    expect(btn.classes()).not.toContain('revealed')

    await btn.trigger('click')
    expect(btn.attributes('aria-pressed')).toBe('true')
    expect(btn.classes()).toContain('revealed')
  })

  it('通过默认插槽也能渲染内容', async () => {
    const wrapper = await mountSuspended(Spoiler, {
      slots: { default: () => '插槽内容' },
    })
    expect(wrapper.find('button.spoiler').text()).toBe('插槽内容')
  })
})
