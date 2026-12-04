import { describe, it, expect, vi } from 'vitest'
import { computed } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import AuthorProfile from '~/components/AuthorProfile.vue'

mockNuxtImport('useBlogData', () => () => ({
  categories: computed(() => [
    { name: '技术', count: 7 },
    { name: '音乐', count: 1 },
  ]),
}))

describe('AuthorProfile 组件', () => {
  it('展示博主信息与分类胶囊及文章数量', async () => {
    const wrapper = await mountSuspended(AuthorProfile, {
      props: { avatar: '/avatar.jpg', name: 'Niina', github: 'irorange27' },
    })
    expect(wrapper.find('.author-profile').exists()).toBe(true)
    expect(wrapper.text()).toContain('Niina')
    const links = wrapper.findAll('ul[aria-label="文章分类"] a')
    expect(links).toHaveLength(2)
    expect(links[0].text()).toContain('技术')
    expect(links[0].text()).toContain('7')
    expect(links[1].text()).toContain('音乐')
    expect(links[1].text()).toContain('1')
  })
})
