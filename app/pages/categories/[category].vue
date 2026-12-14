<script setup lang="ts">
import { READING_CATEGORY_NAME } from '~/utils/reading'

const route = useRoute()
const { getPostsByCategory } = useBlogData()

const categoryName = computed(() => String(route.params.category ?? ''))
const isReadingCategory = computed(() => categoryName.value === READING_CATEGORY_NAME)
const filteredPosts = getPostsByCategory(() => categoryName.value)

usePageSeo({
  title: () => `${categoryName.value} | Niina's Blog`,
  description: () => isReadingCategory.value
    ? 'Niina 的日常阅读网页文章与费曼式复盘笔记。'
    : `Niina's Blog 分类「${categoryName.value}」下的所有文章。`,
  path: () => `/categories/${categoryName.value}`,
})
</script>

<template>
  <div class="card-base p-4 sm:p-8">
    <template v-if="isReadingCategory">
      <ClientOnly>
        <ReadingLog />
        <template #fallback>
          <header class="pb-5 border-b border-[var(--line-color)]">
            <h1 class="text-xl sm:text-2xl font-bold text-[var(--txt-90)] mb-2">
              {{ READING_CATEGORY_NAME }}
            </h1>
            <p class="text-sm text-[var(--txt-50)]">
              读完并用自己的话讲清楚，才是真正吸收。正在加载最近阅读笔记…
            </p>
          </header>
        </template>
      </ClientOnly>

      <section
        v-if="filteredPosts.length > 0"
        aria-labelledby="reading-posts-heading"
        class="mt-10 pt-8 border-t border-[var(--line-color)]"
      >
        <h2 id="reading-posts-heading" class="text-base font-bold text-[var(--txt-90)] mb-5">
          延伸长文（{{ filteredPosts.length }} 篇）
        </h2>
        <ul class="space-y-6">
          <li v-for="post in filteredPosts" :key="post.path">
            <article class="pb-6 border-b border-[var(--line-color)] last:border-0">
              <NuxtLink :to="post.path">
                <h3 class="text-lg font-bold text-[var(--txt-90)] mb-2 hover:text-[var(--primary)] transition-colors">
                  {{ post.title }}
                </h3>
              </NuxtLink>
              <div class="flex flex-wrap items-center gap-y-1 text-[var(--txt-50)] text-sm">
                <PostTimestamps :date="post.date" :updated="post.updated" compact />
                <template v-if="post.tags?.length">
                  <span class="mx-2" aria-hidden="true">·</span>
                  <ul class="flex flex-wrap gap-2">
                    <li v-for="tag in post.tags" :key="tag">
                      <NuxtLink :to="`/tags/${tag}`" class="chip px-2 py-1 rounded-full">
                        {{ tag }}
                      </NuxtLink>
                    </li>
                  </ul>
                </template>
              </div>
              <p class="text-[var(--txt-50)] text-sm leading-relaxed line-clamp-2 mt-2">
                {{ post.description || post.title }}
              </p>
            </article>
          </li>
        </ul>
      </section>
    </template>

    <template v-else>
      <header class="mb-4 sm:mb-8">
        <h1 class="text-lg font-bold mb-2 text-[var(--txt-90)]">
          分类: {{ categoryName }}
        </h1>
        <p class="text-[var(--txt-50)]">
          共 {{ filteredPosts.length }} 篇文章
        </p>
      </header>

      <ul class="space-y-6">
        <li v-for="post in filteredPosts" :key="post.path">
          <article class="pb-6 border-b border-[var(--line-color)] last:border-0">
            <NuxtLink :to="post.path">
              <h2 class="text-lg font-bold text-[var(--txt-90)] mb-2 hover:text-[var(--primary)] transition-colors">
                {{ post.title }}
              </h2>
            </NuxtLink>

            <div class="flex flex-wrap items-center gap-y-1 text-[var(--txt-50)] text-sm">
              <PostTimestamps :date="post.date" :updated="post.updated" compact />
              <template v-if="post.tags?.length">
                <span class="mx-2" aria-hidden="true">·</span>
                <ul class="flex flex-wrap gap-2">
                  <li v-for="tag in post.tags" :key="tag">
                    <NuxtLink
                      :to="`/tags/${tag}`"
                      class="chip px-2 py-1 rounded-full"
                    >
                      {{ tag }}
                    </NuxtLink>
                  </li>
                </ul>
              </template>
            </div>

            <p class="text-[var(--txt-50)] text-sm leading-relaxed line-clamp-2 mt-2">
              {{ post.description || post.title }}
            </p>
          </article>
        </li>
      </ul>
    </template>
  </div>
</template>
