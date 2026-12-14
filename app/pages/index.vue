<script setup lang="ts">
import { buildWebsiteJsonLd, SITE_DESCRIPTION, SITE_NAME } from '~/utils/seo'

usePageSeo({
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
  path: '/',
  jsonLd: buildWebsiteJsonLd(),
})

const route = useRoute()
const router = useRouter()

// 页码进 URL（?page=N），刷新/分享不丢；非法或越界回第 1 页
const currentPage = computed(() => {
  const n = Number(route.query.page)
  return Number.isInteger(n) && n >= 1 && n <= totalPages.value ? n : 1
})
const postsPerPage = 9

const { posts } = useBlogData()

const totalPages = computed(() => Math.ceil(posts.value.length / postsPerPage))

const currentPosts = computed(() => {
  const start = (currentPage.value - 1) * postsPerPage
  return posts.value.slice(start, start + postsPerPage)
})

const goToPage = (page: number) => {
  if (page >= 1 && page <= totalPages.value) {
    router.push({ query: { ...route.query, page: page > 1 ? String(page) : undefined } })
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    // 换页后旧按钮随列表重建，焦点移回列表容器，读屏从列表重新开始
    nextTick(() => postList.value?.focus())
  }
}

const postList = ref<HTMLElement | null>(null)

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
</script>

<template>
  <div class="space-y-3">
    <h1 class="sr-only">最新文章</h1>
    <ul ref="postList" id="post-list" class="space-y-3 outline-none" tabindex="-1">
      <li v-for="post in currentPosts" :key="post.path">
        <article
          class="card-base px-4 py-3.5 sm:px-7 sm:py-5 hover:-translate-y-0.5 transition-all duration-200">
          <div>
            <NuxtLink :to="post.path" class="block mb-1.5 sm:mb-2">
              <h2 class="text-lg sm:text-xl font-bold leading-snug text-[var(--txt-90)] hover:text-[var(--primary)] transition-colors">
                {{ post.title }}
              </h2>
            </NuxtLink>

            <div class="flex flex-wrap items-center justify-between sm:justify-start gap-x-3 gap-y-1 text-xs sm:text-sm text-[var(--txt-30)] mb-2 sm:mb-2.5">
              <PostTimestamps :date="post.date" :updated="post.updated" compact />
              <NuxtLink
                :to="`/categories/${post.categories || '默认'}`"
                class="shrink-0 hover:text-[var(--primary)] transition-colors"
              >
                {{ post.categories || '默认' }}
              </NuxtLink>
            </div>

            <p v-if="post.description" class="text-[var(--txt-50)] text-sm leading-relaxed line-clamp-2">
              {{ post.description }}
            </p>

            <ul v-if="post.tags?.length" class="flex flex-wrap gap-1.5 mt-2.5 sm:mt-3">
              <li v-for="tag in post.tags" :key="tag">
                <NuxtLink
                  :to="`/tags/${tag}`"
                  class="chip px-2.5 py-0.5 text-xs rounded-full"
                >
                  {{ tag }}
                </NuxtLink>
              </li>
            </ul>
          </div>
        </article>
      </li>
    </ul>

    <nav v-if="totalPages > 1" aria-label="分页" class="flex justify-center items-center gap-2 pt-6">
      <button
        @click="goToPage(currentPage - 1)"
        :disabled="currentPage === 1"
        class="px-3 py-1.5 rounded-lg text-sm transition-all disabled:opacity-30 disabled:cursor-not-allowed text-[var(--txt-30)] hover:text-[var(--txt-90)]"
      >
        ← 上一页
      </button>

      <template v-for="page in totalPages" :key="page">
        <button
          v-if="page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1"
          @click="goToPage(page)"
          :aria-current="currentPage === page ? 'page' : undefined"
          :aria-label="`第 ${page} 页`"
          :class="[
            'w-8 h-8 rounded-lg text-sm transition-all',
            currentPage === page
              ? 'bg-[var(--btn-solid-bg)] text-[var(--btn-solid-fg)]'
              : 'text-[var(--txt-30)] hover:text-[var(--txt-90)] hover:bg-[var(--panel-bg-hover)]',
          ]"
        >
          {{ page }}
        </button>
        <span
          v-else-if="Math.abs(page - currentPage) === 2"
          class="text-[var(--txt-25)]"
          aria-hidden="true"
        >
          …
        </span>
      </template>

      <button
        @click="goToPage(currentPage + 1)"
        :disabled="currentPage === totalPages"
        class="px-3 py-1.5 rounded-lg text-sm transition-all disabled:opacity-30 disabled:cursor-not-allowed text-[var(--txt-30)] hover:text-[var(--txt-90)]"
      >
        下一页 →
      </button>
    </nav>
  </div>
</template>
