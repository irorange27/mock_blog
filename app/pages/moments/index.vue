<script setup lang="ts">
usePageSeo({
  title: "动态 | Niina's Blog",
  description: 'Niina 的碎碎念与日常短记录，按时间排列。',
  path: '/moments',
})
</script>

<template>
  <div class="card-base p-4 sm:p-8">
    <h1 class="text-lg font-bold text-[var(--txt-90)] mb-4 sm:mb-8 border-b border-[var(--line-color)] pb-4">动态</h1>

    <MomentsTimeline />
  </div>
</template>
