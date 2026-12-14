<script setup lang="ts">
import { READING_CATEGORY_NAME } from '~/utils/reading'

usePageSeo({
  title: "分类与标签 | Niina's Blog",
  description: '按分类和标签浏览 Niina 的博客文章与最近阅读笔记。',
  path: '/categories',
})

const { categories, tags } = useBlogData()

const readingNoteCount = ref<number | null>(null)

const staticReadingCount = computed(
  () => categories.value.find(c => c.name === READING_CATEGORY_NAME)?.count ?? 0,
)

const otherCategories = computed(() =>
  categories.value.filter(c => c.name !== READING_CATEGORY_NAME),
)

const readingCountLabel = computed(() => {
  const total = (readingNoteCount.value ?? 0) + staticReadingCount.value
  if (readingNoteCount.value === null && staticReadingCount.value === 0) return '费曼笔记'
  return `${total} 篇`
})

onMounted(async () => {
  try {
    const res = await fetch('/api/readings?summary=1')
    if (!res.ok) return
    const data = (await res.json()) as { stats?: { publishedCount?: unknown } }
    if (typeof data.stats?.publishedCount === 'number') {
      readingNoteCount.value = data.stats.publishedCount
    }
  } catch {
    // 本地 pnpm dev 无 Worker API 时保持静态回退文案
  }
})
</script>

<template>
  <div class="space-y-4 sm:space-y-8">
    <h1 class="sr-only">分类与标签</h1>
    <div class="card-base p-4 sm:p-8">
      <h2 class="text-2xl font-bold mb-6 text-[var(--txt-90)]">分类</h2>
      <ul class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <li>
          <NuxtLink
            :to="`/categories/${READING_CATEGORY_NAME}`"
            class="flex items-center justify-between gap-2 p-4 bg-[var(--panel-bg)] border border-[var(--line-color)] rounded-lg hover:bg-[var(--panel-bg-hover)] hover:border-[var(--line-strong)] transition"
          >
            <span class="inline-flex items-center gap-1.5 font-medium text-[var(--txt-90)] truncate">
              <Icon name="mdi:book-open-page-variant-outline" class="w-4 h-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              <span class="truncate">{{ READING_CATEGORY_NAME }}</span>
            </span>
            <span class="text-[var(--txt-50)] text-sm shrink-0">{{ readingCountLabel }}</span>
          </NuxtLink>
        </li>
        <li v-for="category in otherCategories" :key="category.name">
          <NuxtLink
            :to="`/categories/${category.name}`"
            class="flex items-center justify-between p-4 bg-[var(--panel-bg)] rounded-lg hover:bg-[var(--panel-bg-hover)] transition"
          >
            <span class="font-medium text-[var(--txt-90)] truncate">{{ category.name }}</span>
            <span class="text-[var(--txt-50)] shrink-0">{{ category.count }} 篇</span>
          </NuxtLink>
        </li>
      </ul>
    </div>

    <div class="card-base p-4 sm:p-8">
      <h2 class="text-2xl font-bold mb-6 text-[var(--txt-90)]">标签</h2>
      <ul class="flex flex-wrap gap-3">
        <li v-for="tag in tags" :key="tag.name">
          <NuxtLink
            :to="`/tags/${tag.name}`"
            class="inline-flex items-baseline px-4 py-2 bg-[var(--panel-bg)] rounded-full hover:bg-[var(--panel-bg-hover)] transition-colors"
          >
            <span class="text-[var(--txt-90)]">{{ tag.name }}</span>
            <span class="text-[var(--txt-50)] text-sm ml-1">({{ tag.count }})</span>
          </NuxtLink>
        </li>
      </ul>
    </div>
  </div>
</template>
