<script setup lang="ts">
// 通过事件委托为所有含公式页面（文章页、阅读笔记）提供点击复制 LaTeX 源码能力：
// 零 MutationObserver 开销、零初始 DOM 改写，仅在含公式时随 LazyKatexStyles 按需挂载。
const visible = ref(false)
const copiedFailed = ref(false)
const preview = ref('')

let hideTimer: ReturnType<typeof setTimeout> | null = null
let activeTarget: HTMLElement | null = null
let activeTimer: ReturnType<typeof setTimeout> | null = null

function resolveFormula(target: EventTarget | null): {
  host: HTMLElement
  latex: string
} | null {
  if (!(target instanceof Element)) return null
  // 链接、按钮或可编辑区域内放行原交互
  if (target.closest('a, button, input, textarea, [contenteditable="true"]')) return null

  const scope = target.closest('.prose, [data-math-copy-scope]')
  if (!scope) return null

  const displayEl = target.closest('.katex-display') as HTMLElement | null
  const katexEl = (displayEl?.querySelector('.katex') ?? target.closest('.katex')) as HTMLElement | null
  if (!katexEl || !scope.contains(katexEl)) return null

  const annotation = katexEl.querySelector('annotation[encoding="application/x-tex"]')
  const latex = annotation?.textContent?.trim()
  if (!latex) return null

  return { host: displayEl ?? katexEl, latex }
}

async function writeClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    }
    catch {
      // 非 HTTPS 或权限受限时退回 execCommand
    }
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  textarea.style.pointerEvents = 'none'
  document.body.appendChild(textarea)
  textarea.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  }
  catch {
    ok = false
  }
  document.body.removeChild(textarea)
  return ok
}

function showToast(latex: string, ok: boolean) {
  if (hideTimer) clearTimeout(hideTimer)
  copiedFailed.value = !ok
  const oneLine = latex.replace(/\s+/g, ' ')
  preview.value = oneLine.length > 42 ? `${oneLine.slice(0, 42)}…` : oneLine
  visible.value = true
  hideTimer = setTimeout(() => {
    visible.value = false
    hideTimer = null
  }, 1800)
}

function markCopied(host: HTMLElement) {
  if (activeTarget && activeTarget !== host) {
    activeTarget.removeAttribute('data-math-copied')
  }
  if (activeTimer) clearTimeout(activeTimer)
  activeTarget = host
  host.setAttribute('data-math-copied', 'true')
  activeTimer = setTimeout(() => {
    host.removeAttribute('data-math-copied')
    if (activeTarget === host) activeTarget = null
    activeTimer = null
  }, 900)
}

const onMouseOver = (e: MouseEvent) => {
  const hit = resolveFormula(e.target)
  if (!hit) return
  if (!hit.host.hasAttribute('title')) {
    hit.host.setAttribute('title', '点击复制 LaTeX 源码')
  }
}

const onClick = async (e: MouseEvent) => {
  // 划词选中时不触发复制，避免干扰正常阅读与摘录
  const selection = window.getSelection()?.toString()
  if (selection && selection.trim().length > 0) return

  const hit = resolveFormula(e.target)
  if (!hit) return

  const ok = await writeClipboard(hit.latex)
  if (ok) markCopied(hit.host)
  showToast(hit.latex, ok)
}

onMounted(() => {
  document.addEventListener('mouseover', onMouseOver, { passive: true })
  document.addEventListener('click', onClick)
})

onUnmounted(() => {
  document.removeEventListener('mouseover', onMouseOver)
  document.removeEventListener('click', onClick)
  if (hideTimer) clearTimeout(hideTimer)
  if (activeTimer) clearTimeout(activeTimer)
  activeTarget?.removeAttribute('data-math-copied')
})
</script>

<template>
  <Teleport to="body">
    <div
      class="math-copy pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 z-50 transition-all duration-200 max-w-[90vw]"
      :class="visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'"
      role="status"
      aria-live="polite"
    >
      <div
        v-show="visible"
        class="inline-flex items-center gap-2 rounded-full border border-[var(--line-color)] bg-[var(--card-bg)] px-3.5 py-1.5 text-xs text-[var(--txt-90)] shadow-md"
      >
        <Icon
          :name="copiedFailed ? 'mdi:alert-circle-outline' : 'mdi:check'"
          class="h-3.5 w-3.5 shrink-0"
          :class="copiedFailed ? 'text-red-500' : 'text-[var(--primary)]'"
          aria-hidden="true"
        />
        <span class="shrink-0 font-medium">{{ copiedFailed ? '复制失败' : '已复制 LaTeX' }}</span>
        <code
          v-if="!copiedFailed && preview"
          class="max-w-[52vw] truncate font-mono text-[11px] text-[var(--txt-50)]"
        >{{ preview }}</code>
      </div>
    </div>
  </Teleport>
</template>
