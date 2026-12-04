<script setup lang="ts">
// 仅在包含数学公式的文章页挂载：让 Vite 将 ~38.5KB 的 KaTeX CSS 拆为独立异步样式包，
// 首页与不含公式的文章不再阻塞下载 KaTeX CSS；含公式文章在 SSR 预渲染时仍会自动注入 <link>。
import 'katex/dist/katex.min.css'
</script>

<template>
  <span class="katex-styles hidden" aria-hidden="true" />
</template>
