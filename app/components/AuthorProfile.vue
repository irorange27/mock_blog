<script setup lang="ts">
defineProps<{
  avatar: string
  github?: string
  name: string
  compact?: boolean
}>()

const { categories } = useBlogData()
</script>

<template>
  <!-- 平铺无卡片：头像 + 名字 + GitHub，下方附带全站分类入口，信息密度优先 -->
  <div class="author-profile" :class="compact ? '' : 'py-1'">
    <div class="flex items-center gap-3">
      <img
        :src="avatar"
        :alt="name"
        class="rounded-full object-cover shrink-0 ring-1 ring-[var(--line-color)]"
        :class="compact ? 'w-9 h-9' : 'w-12 h-12'"
        decoding="async"
        fetchpriority="high"
        width="80"
        height="80"
      >
      <div class="min-w-0">
        <h2 class="text-sm font-bold text-[var(--txt-90)] whitespace-nowrap leading-tight">
          {{ name }}
        </h2>
        <a
          v-if="github"
          :href="github"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 text-xs text-[var(--txt-30)] hover:text-[var(--primary)] transition-colors mt-0.5"
          aria-label="GitHub（新窗口打开）"
        >
          <Icon name="mdi:github" class="w-3.5 h-3.5" aria-hidden="true" />
          <span class="truncate">{{ github.replace('https://github.com/', '') }}</span>
        </a>
      </div>
    </div>

    <ul
      v-if="categories.length"
      aria-label="文章分类"
      class="flex flex-wrap gap-1.5"
      :class="compact ? 'mt-2.5' : 'mt-3'"
    >
      <li v-for="category in categories" :key="category.name">
        <NuxtLink
          :to="`/categories/${category.name}`"
          class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-[var(--panel-bg)] text-[var(--txt-75)] hover:bg-[var(--panel-bg-hover)] hover:text-[var(--primary)] transition-colors"
        >
          <span>{{ category.name }}</span>
          <span class="text-[var(--txt-30)] tabular-nums">{{ category.count }}</span>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
