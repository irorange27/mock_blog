/**
 * 渲染后 DOM 增强的共享观察器（CodeCopy / CodeRunner / CodeFold / ImageLightbox 共用）。
 * 全站只维护单个 MutationObserver 并用 requestAnimationFrame 合批调度：
 * 避免 4 个组件各自监听 document.body 并在文章切换插入大量节点时重复同步扫描全文档。
 */
interface EnhancerEntry {
  enhance: () => void
  hasTarget: (el: Element) => boolean
}

const listeners = new Set<EnhancerEntry>()
const pending = new Set<EnhancerEntry>()
let sharedObserver: MutationObserver | null = null
let rafId = 0

function flushPending() {
  rafId = 0
  if (pending.size === 0) return
  const tasks = [...pending]
  pending.clear()
  for (const entry of tasks) {
    if (listeners.has(entry)) entry.enhance()
  }
}

function scheduleFlush() {
  if (rafId || typeof requestAnimationFrame === 'undefined') return
  rafId = requestAnimationFrame(flushPending)
}

function ensureObserver() {
  if (sharedObserver || typeof MutationObserver === 'undefined') return
  sharedObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue
        const el = node as Element
        for (const entry of listeners) {
          if (!pending.has(entry) && entry.hasTarget(el)) {
            pending.add(entry)
          }
        }
        if (pending.size === listeners.size) {
          scheduleFlush()
          return
        }
      }
    }
    if (pending.size > 0) scheduleFlush()
  })
  sharedObserver.observe(document.body, { childList: true, subtree: true })
}

function cleanupObserverIfIdle() {
  if (listeners.size > 0) return
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
  pending.clear()
  sharedObserver?.disconnect()
  sharedObserver = null
}

export function usePreEnhancer(
  enhance: () => void,
  hasTarget: (el: Element) => boolean = el =>
    el.tagName === 'PRE' || el.querySelector('pre') !== null,
) {
  // 在 setup 同步段捕获 appContext，供 setButtonIcon 在应用上下文外渲染图标
  setIconAppContext(getCurrentInstance()?.appContext ?? null)

  onMounted(() => {
    const entry: EnhancerEntry = { enhance, hasTarget }
    listeners.add(entry)
    enhance()
    ensureObserver()

    onUnmounted(() => {
      listeners.delete(entry)
      pending.delete(entry)
      cleanupObserverIfIdle()
    })
  })
}
