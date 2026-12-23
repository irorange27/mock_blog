import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick } from 'vue'
import MathCopy from '~/components/MathCopy.vue'

describe('MathCopy 组件', () => {
  let writeText: ReturnType<typeof vi.fn>
  let container: HTMLDivElement

  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    container = document.createElement('div')
    container.className = 'prose'
    container.innerHTML = `
      <p>
        行内
        <span class="katex" id="inline-math">
          <span class="katex-mathml"><math><semantics><mrow>x</mrow><annotation encoding="application/x-tex">h_o^\\top h_u &gt; 0</annotation></semantics></math></span>
          <span class="katex-html" aria-hidden="true"><span class="base">h</span></span>
        </span>
      </p>
      <span class="katex-display" id="display-math">
        <span class="katex">
          <span class="katex-mathml"><math><semantics><mrow>y</mrow><annotation encoding="application/x-tex">\\Delta z_o \\approx \\eta K_t(o, u) f_u \\tag{4}</annotation></semantics></math></span>
          <span class="katex-html" aria-hidden="true"><span class="base">Δz</span></span>
        </span>
      </span>
      <a href="/foo">
        <span class="katex" id="link-math">
          <span class="katex-mathml"><math><semantics><mrow>z</mrow><annotation encoding="application/x-tex">a + b</annotation></semantics></math></span>
        </span>
      </a>
    `
    document.body.appendChild(container)
    vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => '' } as Selection)
  })

  afterEach(() => {
    container.remove()
    vi.restoreAllMocks()
  })

  it('点击行内公式复制解码后的 LaTeX 源码并高亮', async () => {
    const wrapper = await mountSuspended(MathCopy)
    const target = container.querySelector('#inline-math .base') as HTMLElement
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    await Promise.resolve()

    expect(writeText).toHaveBeenCalledWith('h_o^\\top h_u > 0')
    expect(container.querySelector('#inline-math')?.getAttribute('data-math-copied')).toBe('true')
    expect(document.body.textContent).toContain('已复制 LaTeX')
    wrapper.unmount()
  })

  it('点击行间公式空白区也能复制带 \\tag 的 LaTeX 源码', async () => {
    const wrapper = await mountSuspended(MathCopy)
    const displayEl = container.querySelector('#display-math') as HTMLElement
    displayEl.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    await Promise.resolve()

    expect(writeText).toHaveBeenCalledWith('\\Delta z_o \\approx \\eta K_t(o, u) f_u \\tag{4}')
    expect(displayEl.getAttribute('data-math-copied')).toBe('true')
    wrapper.unmount()
  })

  it('划词选中或点击链接内公式时不触发复制', async () => {
    const wrapper = await mountSuspended(MathCopy)

    ;(container.querySelector('#link-math') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(writeText).not.toHaveBeenCalled()

    vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => '选中文本' } as Selection)
    ;(container.querySelector('#inline-math .base') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(writeText).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
