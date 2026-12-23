<script setup lang="ts">
const route = useRoute()
// route.path 是百分号编码的（中文 slug 会变成 %E4%BD%A0…），Content 数据库里存的是解码后的原文
const decodedPath = decodeURIComponent(route.path)
const { data } = await useAsyncData(`content-${decodedPath}`, () =>
  queryCollection('posts')
    .select('id', 'path', 'title', 'description', 'date', 'updated', 'categories', 'tags', 'body')
    .path(decodedPath)
    .first()
)

// 递归检查文章 AST 是否含 KaTeX 公式节点，命中即短路；
// 仅含公式的文章才挂载 LazyKatexStyles，避免首页与普通文章下载 38.5KB KaTeX CSS。
function hasMathNode(node: unknown): boolean {
  if (!node) return false
  if (Array.isArray(node)) {
    const props = node[1]
    if (props && typeof props === 'object' && !Array.isArray(props)) {
      const cls = (props as Record<string, unknown>).className ?? (props as Record<string, unknown>).class
      if (typeof cls === 'string' && cls.includes('katex')) return true
      if (Array.isArray(cls) && cls.some(c => typeof c === 'string' && c.includes('katex'))) return true
    }
    for (let i = 0; i < node.length; i++) {
      if (hasMathNode(node[i])) return true
    }
    return false
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>
    if (Array.isArray(obj.value)) return hasMathNode(obj.value)
    if (Array.isArray(obj.children)) return hasMathNode(obj.children)
  }
  return false
}

const hasMath = computed(() => hasMathNode(data.value?.body))

// 评论区位于文章最底部：滚动接近视口（提前 400px）时再挂载并拉取 /api/comments，
// 避免点进长文瞬间抢占首帧渲染与网络带宽；带 #comments 锚点或 ?admin 时立即加载。
const commentsAnchor = ref<HTMLElement | null>(null)
const shouldLoadComments = ref(false)
let commentsObserver: IntersectionObserver | null = null

onMounted(() => {
  if (
    typeof IntersectionObserver === 'undefined'
    || route.hash === '#comments-heading'
    || 'admin' in route.query
  ) {
    shouldLoadComments.value = true
    return
  }
  const el = commentsAnchor.value
  if (!el) {
    shouldLoadComments.value = true
    return
  }
  commentsObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some(e => e.isIntersecting)) {
        shouldLoadComments.value = true
        commentsObserver?.disconnect()
        commentsObserver = null
      }
    },
    { rootMargin: '400px 0px' },
  )
  commentsObserver.observe(el)
})

onUnmounted(() => {
  commentsObserver?.disconnect()
  commentsObserver = null
})

const slug = computed(() => {
  if (!data.value) return ''
  // normalizeSlug 负责去掉 catch-all 参数的收尾斜杠（见 utils/blog.ts）
  return normalizeSlug(route.params.slug)
})

const { posts } = useBlogData()
const adjacent = computed(() => {
  const idx = posts.value.findIndex(p => p.path === decodedPath)
  if (idx === -1) return { prev: null, next: null }
  return {
    prev: idx < posts.value.length - 1 ? posts.value[idx + 1] : null,
    next: idx > 0 ? posts.value[idx - 1] : null,
  }
})

import { buildArticleJsonLd, SITE_NAME } from '~/utils/seo'

usePageSeo({
  title: () => data.value?.title ? `${data.value.title} | ${SITE_NAME}` : SITE_NAME,
  ogTitle: () => data.value?.title || SITE_NAME,
  description: () => data.value?.description || data.value?.title || '',
  path: () => data.value?.path || decodedPath,
  ogType: 'article',
  article: {
    publishedTime: () => data.value?.date,
    modifiedTime: () => data.value?.updated || data.value?.date,
    section: () => data.value?.categories || '默认',
    tags: () => data.value?.tags || [],
  },
  jsonLd: () => data.value?.title
    ? buildArticleJsonLd({
        title: data.value.title,
        description: data.value.description,
        path: data.value.path || decodedPath,
        datePublished: data.value.date,
        dateModified: data.value.updated || data.value.date,
        category: data.value.categories,
        tags: data.value.tags,
      })
    : null,
})
</script>

<template>
  <article class="card-base p-4 sm:p-8 max-w-full">
    <header class="mb-6 sm:mb-8 pb-6 sm:pb-8 border-b border-[var(--line-color)]">
      <h1 class="text-2xl text-[var(--txt-90)] font-bold mb-4">{{ data?.title }}</h1>
      <div class="flex flex-wrap items-center gap-y-1.5 text-[var(--txt-50)] text-sm">
        <PostTimestamps :date="data?.date" :updated="data?.updated" />
        <span class="mx-2" aria-hidden="true">·</span>
        <NuxtLink
          :to="`/categories/${data?.categories || '默认'}`"
          class="hover:text-[var(--primary)] transition-colors"
        >
          {{ data?.categories || '默认' }}
        </NuxtLink>
        <template v-if="data?.tags?.length">
          <span class="mx-2" aria-hidden="true">·</span>
          <ul class="flex flex-wrap gap-2">
            <li v-for="tag in data.tags" :key="tag">
              <NuxtLink
                :to="`/tags/${tag}`"
                class="chip px-2.5 py-0.5 text-xs rounded-full"
              >
                {{ tag }}
              </NuxtLink>
            </li>
          </ul>
        </template>
      </div>
    </header>

    <TableOfContents v-if="data?.body?.toc?.links?.length" :toc="data.body.toc.links" />

    <LazyKatexStyles v-if="hasMath" />
    <ClientOnly>
      <LazyMathCopy v-if="hasMath" />
    </ClientOnly>

    <div class="prose max-w-4xl">
      <ContentRenderer v-if="data" :value="data" />
    </div>

    <nav v-if="adjacent.prev || adjacent.next" aria-label="文章导航" class="mt-10 pt-6 border-t border-[var(--line-color)] grid grid-cols-1 sm:grid-cols-2 gap-4">
      <NuxtLink
        v-if="adjacent.prev"
        :to="adjacent.prev.path"
        class="group p-4 rounded-lg border border-[var(--line-color)] hover:border-[var(--line-strong)] transition-colors"
      >
        <span class="text-xs text-[var(--txt-30)]">← 上一篇</span>
        <p class="mt-1 text-sm font-medium text-[var(--txt-75)] group-hover:text-[var(--primary)] transition-colors line-clamp-1">
          {{ adjacent.prev.title }}
        </p>
      </NuxtLink>
      <NuxtLink
        v-if="adjacent.next"
        :to="adjacent.next.path"
        class="group p-4 rounded-lg border border-[var(--line-color)] hover:border-[var(--line-strong)] transition-colors sm:text-right"
      >
        <span class="text-xs text-[var(--txt-30)]">下一篇 →</span>
        <p class="mt-1 text-sm font-medium text-[var(--txt-75)] group-hover:text-[var(--primary)] transition-colors line-clamp-1">
          {{ adjacent.next.title }}
        </p>
      </NuxtLink>
    </nav>

    <!-- 评论区只在客户端且接近视口时按需挂载：静态产物不占位，也不拖慢点击文章时的首帧渲染 -->
    <div ref="commentsAnchor">
      <ClientOnly>
        <LazyPostComments v-if="shouldLoadComments && slug" :slug="slug" class="comments-section" />
      </ClientOnly>
    </div>
  </article>
</template>
