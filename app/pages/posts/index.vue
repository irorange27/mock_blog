<script setup lang="ts">
usePageSeo({
  title: "全部文章 | Niina's Blog",
  description: 'Niina 的全部博客文章列表，按更新时间倒序排列。',
  path: '/posts',
})

const { posts } = useBlogData()
</script>

<template>
  <div class="card-base p-4 sm:p-8">
    <div class="flex items-baseline justify-between mb-4 sm:mb-6 border-b border-[var(--line-color)] pb-4">
      <h1 class="text-lg font-bold text-[var(--txt-90)]">全部文章</h1>
      <span class="text-sm text-[var(--txt-30)]">共 {{ posts.length }} 篇 · 按更新时间排序</span>
    </div>

    <ul class="space-y-0.5">
      <li v-for="post in posts" :key="post.path">
        <NuxtLink
          :to="post.path"
          class="group flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-[var(--panel-bg-hover)] transition"
        >
          <time
            :datetime="getPostSortDate(post)"
            :title="`创建于 ${formatDate(post.date)} · 更新于 ${formatDate(getPostSortDate(post))}`"
            class="inline-flex items-center gap-1 text-sm text-[var(--txt-30)] shrink-0 tabular-nums"
          >
            <Icon name="mdi:update" class="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
            <span>{{ formatDate(getPostSortDate(post)) }}</span>
          </time>
          <span class="text-[var(--txt-75)] group-hover:text-[var(--primary)] transition-colors truncate">
            {{ post.title }}
          </span>
          <span
            v-if="isPostUpdated(post)"
            class="text-xs text-[var(--txt-30)] opacity-75 shrink-0 hidden md:inline tabular-nums"
          >
            创建于 {{ formatDate(post.date) }}
          </span>
          <span class="ml-auto text-xs text-[var(--txt-30)] shrink-0 hidden sm:inline">
            {{ post.categories || '默认' }}
          </span>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
