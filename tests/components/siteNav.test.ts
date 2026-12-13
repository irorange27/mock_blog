import { describe, it, expect, beforeEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SiteNav from '~/components/SiteNav.vue'

describe('SiteNav 组件', () => {
  beforeEach(() => {
    const { close } = useSiteSearch()
    close()
  })

  it('桌面端非功能性栏目居中、功能性控件靠右，不渲染第二行或汉堡菜单', async () => {
    const wrapper = await mountSuspended(SiteNav)

    const nav = wrapper.find('nav.site-nav')
    expect(nav.exists()).toBe(true)

    const desktopCenter = nav.find('.hidden.md\\:flex.justify-self-center')
    expect(desktopCenter.exists()).toBe(true)
    for (const label of ['首页', '最近阅读', '分类', '归档', '友链', '关于']) {
      expect(desktopCenter.text()).toContain(label)
    }

    const actionsRight = nav.find('.justify-self-end')
    expect(actionsRight.exists()).toBe(true)

    const searchBtn = actionsRight.find('button[aria-label="搜索文章"]')
    expect(searchBtn.exists()).toBe(true)
    expect(searchBtn.classes()).toContain('border')
    expect(searchBtn.classes()).toContain('rounded-md')
    expect(searchBtn.text()).toContain('搜索')
    expect(searchBtn.text()).toContain('⌘K')
    expect(actionsRight.find('button.color-mode-switch').exists()).toBe(true)

    expect(nav.find('#mobile-menu').exists()).toBe(false)
    expect(nav.find('button[aria-label="菜单"]').exists()).toBe(false)
  })

  it('窄屏单行居中只保留「首页」与「分类 ▾」，其余栏目收进下拉菜单且支持搜索弹窗', async () => {
    const wrapper = await mountSuspended(SiteNav)
    const { isOpen } = useSiteSearch()

    const mobileCenter = wrapper.find('.flex.md\\:hidden.justify-self-center')
    expect(mobileCenter.exists()).toBe(true)
    expect(mobileCenter.text()).toContain('首页')

    const trigger = mobileCenter.find('button[aria-controls="nav-category-dropdown"]')
    expect(trigger.exists()).toBe(true)
    expect(trigger.text()).toContain('分类')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#nav-category-dropdown').exists()).toBe(false)

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const dropdown = wrapper.find('#nav-category-dropdown')
    expect(dropdown.exists()).toBe(true)
    for (const label of ['全部分类', '最近阅读', '归档', '友链', '关于']) {
      expect(dropdown.text()).toContain(label)
    }

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('#nav-category-dropdown').exists()).toBe(false)

    await wrapper.find('button[aria-label="搜索文章"]').trigger('click')
    expect(isOpen.value).toBe(true)
  })
})
