<script setup lang="ts">
// 与 CodeCopy / CodeRunner 同构：共用 usePreEnhancer 观察器，
// 所有按钮与遮罩挂在 pre 内部（不改动 pre 的兄弟节点，也不污染 <code> 文本），
// 保证与 CodeCopy 的复制和 CodeRunner 的输出面板互不干扰。
const FOLD_LINE_THRESHOLD = 22
const FOLD_HEIGHT_THRESHOLD = 400

usePreEnhancer(() => {
  const candidates = [...document.querySelectorAll<HTMLPreElement>('.prose pre:not([data-fold-done])')]
  if (candidates.length === 0) return

  // 先读后写（避免每个 <pre> 交替读 scrollHeight 和写属性造成多次强制同步重排）
  const toFold: Array<{ pre: HTMLPreElement; lines: number }> = []
  for (const pre of candidates) {
    const code = pre.querySelector('code')
    if (!code) continue
    const lines = (code.textContent || '').replace(/\n$/, '').split('\n').length
    if (lines > FOLD_LINE_THRESHOLD || pre.scrollHeight > FOLD_HEIGHT_THRESHOLD) {
      toFold.push({ pre, lines })
    }
  }

  for (const pre of candidates) {
    pre.setAttribute('data-fold-done', 'true')
  }

  for (const { pre, lines } of toFold) {
    pre.style.position = 'relative'
    pre.setAttribute('data-foldable', 'true')
    pre.setAttribute('data-folded', 'true')

    const bar = document.createElement('div')
    bar.className = 'code-fold-bar'

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'code-fold-btn'
    btn.setAttribute('aria-expanded', 'false')
    btn.textContent = `展开全部（共 ${lines} 行）`

    btn.onclick = () => {
      const isFolded = pre.getAttribute('data-folded') === 'true'
      if (isFolded) {
        pre.setAttribute('data-folded', 'false')
        btn.setAttribute('aria-expanded', 'true')
        btn.textContent = '收起代码'
      } else {
        pre.setAttribute('data-folded', 'true')
        btn.setAttribute('aria-expanded', 'false')
        btn.textContent = `展开全部（共 ${lines} 行）`
        const rect = pre.getBoundingClientRect()
        if (rect.top < 0) {
          pre.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }
      }
    }

    bar.appendChild(btn)
    pre.appendChild(bar)
  }
})
</script>

<template><div /></template>

<style>
.prose pre[data-foldable][data-folded="true"] {
  max-height: 22rem;
  overflow: hidden;
}

.prose pre[data-foldable][data-folded="false"] {
  padding-bottom: 2.75rem;
}

.code-fold-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: center;
  align-items: flex-end;
  pointer-events: none;
  border-radius: 0 0 0.375rem 0.375rem;
}

.prose pre[data-folded="true"] .code-fold-bar {
  height: 5.5rem;
  padding-bottom: 0.625rem;
  background: linear-gradient(to bottom, transparent 0%, var(--pre-bg) 72%);
}

.prose pre[data-folded="false"] .code-fold-bar {
  height: 2.25rem;
  padding-bottom: 0.5rem;
  background: transparent;
}

.code-fold-btn {
  pointer-events: auto;
  cursor: pointer;
  padding: 0.25rem 0.875rem;
  border-radius: 9999px;
  border: 1px solid var(--line-color);
  background-color: var(--pre-bg);
  color: var(--txt-75);
  font-family: var(--font-sans);
  font-size: 0.75rem;
  line-height: 1.4;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.code-fold-btn:hover {
  color: var(--primary);
  border-color: var(--line-strong);
}
</style>
