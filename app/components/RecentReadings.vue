<script setup lang="ts">
import type { ReadingItem } from '~/types/reading'
import { MASTERY_MAP, READING_CATEGORY_NAME } from '~/utils/reading'

// 首页「最近阅读」速览（对标 RecentMoments）：
// 始终展示区块标题与入口，让访客打开首页就能看到「最近阅读」；
// 有已发布笔记时展示最新 3 条（移动端用 CSS 隐藏第 3 条起），暂无数据时展示温和空态。
const headingId = useId()
const items = ref<ReadingItem[]>([])
const loading = ref(true)

function formatShortDate(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return ''
  const d = new Date(ts)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

function getPreview(item: ReadingItem): string {
  const raw = item.tldr || item.takeaway || item.summary || ''
  return raw.split('\n').find(l => l.trim())?.replace(/^#+\s+/, '').replace(/^[-*+]\s+/, '').trim() ?? ''
}

onMounted(async () => {
  try {
    const res = await fetch('/api/readings?limit=3')
    if (!res.ok) return
    const data = (await res.json()) as { items?: unknown }
    if (!Array.isArray(data.items)) return
    items.value = (data.items as ReadingItem[]).filter(
      item => item && typeof item.id === 'string' && typeof item.title === 'string',
    ).slice(0, 3)
  } catch {
    // Worker 不可用时静默回退为空态
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section
    :aria-labelledby="headingId"
    class="recent-readings"
  >
    <h2 :id="headingId" class="text-sm font-bold mb-3 text-[var(--txt-90)]">
      <NuxtLink
        :to="`/categories/${READING_CATEGORY_NAME}`"
        class="hover:text-[var(--primary)] transition-colors"
      >
        最近阅读
      </NuxtLink>
    </h2>

    <!-- 桌面端最多 3 条；移动端隐藏第 3 条起（数据同源，断点切换无需重拉） -->
    <ol
      v-if="items.length > 0"
      class="space-y-3.5 [&>li:nth-child(n+3)]:hidden lg:[&>li:nth-child(n+3)]:block"
    >
      <li v-for="item in items" :key="item.id">
        <div class="flex items-center gap-1.5 text-[11px] text-[var(--txt-30)] mb-0.5">
          <time :datetime="new Date(item.readAt || item.createdAt).toISOString()">
            {{ formatShortDate(item.readAt || item.createdAt) }}
          </time>
          <template v-if="item.siteName">
            <span aria-hidden="true">·</span>
            <span class="truncate">{{ item.siteName }}</span>
          </template>
          <span aria-hidden="true">·</span>
          <span class="shrink-0">{{ MASTERY_MAP[item.mastery]?.label ?? '已消化' }}</span>
        </div>
        <NuxtLink
          :to="`/categories/${READING_CATEGORY_NAME}#r-${item.id}`"
          class="block text-sm font-medium leading-snug text-[var(--txt-75)] hover:text-[var(--primary)] transition-colors line-clamp-2"
        >
          {{ item.title }}
        </NuxtLink>
        <p
          v-if="getPreview(item)"
          class="mt-0.5 text-xs text-[var(--txt-50)] leading-relaxed line-clamp-2"
        >
          {{ getPreview(item) }}
        </p>
      </li>
    </ol>

    <p v-else-if="loading" class="text-xs text-[var(--txt-30)]">
      正在加载最近阅读…
    </p>

    <p v-else class="text-xs text-[var(--txt-50)] leading-relaxed">
      记录日常阅读的网页与费曼笔记，持续更新中。
    </p>

    <NuxtLink
      :to="`/categories/${READING_CATEGORY_NAME}`"
      class="block text-xs text-[var(--txt-30)] hover:text-[var(--primary)] transition-colors mt-3"
    >
      {{ items.length > 0 ? '查看全部' : '前往最近阅读' }} <span aria-hidden="true">→</span>
    </NuxtLink>
  </section>
</template>
