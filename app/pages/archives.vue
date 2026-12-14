<script setup lang="ts">
usePageSeo({
  title: "归档 | Niina's Blog",
  description: 'Niina 的博客文章时间线归档，按年份与更新时间整理。',
  path: '/archives',
})

import type { Post } from '~/types/post'

const { posts, status, error, refresh } = useBlogData()

// 按更新时间所属年份分组，条目日期显示“M月D日”
const groupedPosts = computed(() => {
  const groups: { year: string; posts: Post[] }[] = []
  for (const post of posts.value) {
    const year = parseDate(getPostSortDate(post)).getFullYear().toString()
    let g = groups.find(x => x.year === year)
    if (!g) {
      g = { year, posts: [] }
      groups.push(g)
    }
    g.posts.push(post)
  }
  return groups
})

const formatMonthDay = (date: string | Date) => {
  const d = parseDate(date)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}
</script>

<template>
  <div class="card-base p-4 sm:p-8">
    <div class="flex items-baseline justify-between mb-6 sm:mb-8 border-b border-[var(--line-color)] pb-4">
      <h1 class="text-2xl font-bold text-[var(--txt-90)]">归档</h1>
      <span class="text-xs sm:text-sm text-[var(--txt-30)]">按更新时间排序</span>
    </div>

    <DataState :status="status" :error="error" large @retry="refresh">
      <div v-if="groupedPosts.length > 0" class="space-y-8 sm:space-y-10">
        <section v-for="yearGroup in groupedPosts" :key="yearGroup.year" :aria-label="`${yearGroup.year} 年`">
          <div class="archive-year-row">
            <h2 class="archive-year-label">
              {{ yearGroup.year }}
            </h2>
            <div class="archive-year-marker" aria-hidden="true">
              <span class="archive-year-ring" />
            </div>
            <div class="archive-year-rule" aria-hidden="true" />
          </div>

          <ul>
            <li v-for="post in yearGroup.posts" :key="post.path" class="archive-item">
              <NuxtLink :to="post.path" class="archive-row">
                <time
                  :datetime="getPostSortDate(post)"
                  :title="`创建于 ${formatDate(post.date)} · 更新于 ${formatDate(getPostSortDate(post))}`"
                  class="archive-date"
                >
                  {{ formatMonthDay(getPostSortDate(post)) }}
                </time>
                <span class="archive-rail" aria-hidden="true">
                  <span class="archive-dot" />
                </span>
                <span class="archive-title">
                  {{ post.title }}
                  <span v-if="isPostUpdated(post)" class="archive-created-hint hidden sm:inline">
                    (创建于 {{ formatDate(post.date) }})
                  </span>
                </span>
              </NuxtLink>
            </li>
          </ul>
        </section>
      </div>

      <div v-else class="text-[var(--txt-50)] text-center py-8">
        暂无文章
      </div>
    </DataState>
  </div>
</template>

<style scoped>
/* 时间线三列轨道：日期右对齐贴轴线 · 竖线节点 · 左对齐标题 */
.archive-year-row,
.archive-row {
  display: grid;
  grid-template-columns: 3.75rem 1.75rem minmax(0, 1fr);
  padding: 0 0.5rem;
  margin: 0 -0.5rem;
}

.archive-year-row {
  align-items: stretch;
  padding-bottom: 0.35rem;
}

.archive-year-label {
  text-align: right;
  font-size: 1.25rem;
  line-height: 2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--txt-90);
}

.archive-year-marker {
  position: relative;
  min-height: 2rem;
}

.archive-year-ring {
  position: absolute;
  left: 50%;
  top: 1rem;
  transform: translate(-50%, -50%);
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 9999px;
  border: 2px solid var(--primary);
}

.archive-year-marker::after {
  content: '';
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  top: 1.55rem;
  bottom: 0;
  width: 1px;
  background-color: var(--line-color);
}

.archive-year-rule {
  height: 1px;
  margin-top: 1rem;
  margin-left: 0.25rem;
  background-color: var(--line-color);
  opacity: 0.65;
}

.archive-row {
  align-items: stretch;
  border-radius: 0.5rem;
  transition: background-color 0.15s ease;
}

.archive-row:hover,
.archive-row:focus-visible {
  background-color: var(--panel-bg-hover);
}

.archive-date {
  padding: 0.55rem 0;
  text-align: right;
  font-size: 0.8125rem;
  line-height: 1.5rem;
  font-variant-numeric: tabular-nums;
  color: var(--txt-30);
  transition: color 0.15s ease;
}

.archive-row:hover .archive-date,
.archive-row:focus-visible .archive-date {
  color: var(--txt-75);
}

.archive-rail {
  position: relative;
}

/* 轨道竖线按节点中心留出上下 5px 透明间隙，避免悬停底色与节点描边打架 */
.archive-rail::before,
.archive-rail::after {
  content: '';
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: 1px;
  background-color: var(--line-color);
}

.archive-rail::before {
  top: 0;
  height: 0.8rem;
}

.archive-rail::after {
  top: 1.8rem;
  bottom: 0;
}

.archive-item:last-child .archive-rail::after {
  background: linear-gradient(to bottom, var(--line-color), transparent);
}

.archive-dot {
  position: absolute;
  left: 50%;
  top: 1.3rem;
  transform: translate(-50%, -50%);
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 9999px;
  background-color: var(--line-strong);
  transition: height 0.15s ease, background-color 0.15s ease;
}

.archive-row:hover .archive-dot,
.archive-row:focus-visible .archive-dot {
  height: 0.875rem;
  background-color: var(--primary);
}

.archive-title {
  min-width: 0;
  padding: 0.55rem 0.25rem 0.55rem 0;
  font-size: 0.9375rem;
  line-height: 1.5rem;
  font-weight: 500;
  color: var(--txt-90);
  transition: color 0.15s ease;
}

.archive-row:hover .archive-title,
.archive-row:focus-visible .archive-title {
  color: var(--primary);
}

.archive-created-hint {
  margin-left: 0.45rem;
  font-size: 0.75rem;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  color: var(--txt-30);
}

@media (min-width: 640px) {
  .archive-year-row,
  .archive-row {
    grid-template-columns: 4.5rem 2.25rem minmax(0, 1fr);
  }

  .archive-year-label {
    font-size: 1.5rem;
  }

  .archive-date {
    font-size: 0.875rem;
  }

  .archive-title {
    font-size: 1rem;
  }
}
</style>
