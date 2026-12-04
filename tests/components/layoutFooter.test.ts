import { describe, it, expect, vi } from 'vitest'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import DefaultLayout from '~/layouts/default.vue'

const currentPath = vi.hoisted(() => ({ value: '/posts/demo-post' }))

mockNuxtImport('useRoute', () => () => ({
  get path() {
    return currentPath.value
  },
}))

describe('DefaultLayout 页脚', () => {
  it('非首页在 footer 同行展示「返回主页」药丸，首页不展示', async () => {
    currentPath.value = '/posts/demo-post'
    const postWrapper = await mountSuspended(DefaultLayout, {
      global: { stubs: { ClientOnly: true } },
    })
    const footer = postWrapper.find('footer')
    expect(footer.exists()).toBe(true)
    const backPill = footer.find('a[href="/"][class*="rounded-full"]')
    expect(backPill.exists()).toBe(true)
    expect(backPill.classes()).toContain('md:hidden')
    expect(backPill.text()).toContain('返回主页')
    expect(footer.find('a[href="/rss.xml"]').exists()).toBe(true)

    currentPath.value = '/'
    const homeWrapper = await mountSuspended(DefaultLayout, {
      global: { stubs: { ClientOnly: true } },
    })
    expect(homeWrapper.find('footer a[href="/"][class*="rounded-full"]').exists()).toBe(false)
  })
})
