import type { MathRenderer } from '~/utils/reading'

let cachedRenderer: MathRenderer | null = null
let pendingLoad: Promise<MathRenderer | null> | null = null

/**
 * 按需懒加载 KaTeX 渲染器（全局单例缓存）。
 * 仅在阅读笔记中真正出现数学公式时触发，避免不含公式的页面下载 ~260KB KaTeX 运行时。
 */
export function useKatexRenderer() {
  const renderer = shallowRef<MathRenderer | null>(cachedRenderer)

  async function ensureLoaded(): Promise<MathRenderer | null> {
    if (cachedRenderer) {
      renderer.value = cachedRenderer
      return cachedRenderer
    }
    if (!import.meta.client) return null

    if (!pendingLoad) {
      pendingLoad = import('katex')
        .then((mod) => {
          const api = mod.default ?? mod
          const fn: MathRenderer = (expr, displayMode) =>
            api.renderToString(expr, {
              displayMode,
              throwOnError: false,
              strict: 'ignore',
              trust: false,
              output: 'htmlAndMathml',
            })
          cachedRenderer = fn
          return fn
        })
        .catch(() => null)
    }

    const loaded = await pendingLoad
    renderer.value = loaded
    return loaded
  }

  return { renderer, ensureLoaded }
}
