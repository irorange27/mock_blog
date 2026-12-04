<script setup lang="ts">
// 只做类型导入：真正打开搜索框时才动态加载 searchEngine 与 miniJieba，避免进首屏 JS
import type { BlogSearchEngine, SearchHit, SearchIndexPayload } from '~/utils/searchEngine'

const { isOpen, close } = useSiteSearch()
const router = useRouter()

const query = ref('')
const activeIndex = ref(0)
const isLoading = ref(false)
const loadError = ref<string | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)

// 索引与引擎实例做成模块级单例，懒加载一次后全站复用
let enginePromise: Promise<BlogSearchEngine> | null = null
const engineRef = shallowRef<BlogSearchEngine | null>(null)

const ensureEngine = async () => {
  if (engineRef.value) return engineRef.value
  if (!enginePromise) {
    isLoading.value = true
    loadError.value = null
    enginePromise = Promise.all([
      import('~/utils/searchEngine'),
      fetch('/search-index.json').then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<SearchIndexPayload>
      }),
    ])
      .then(([{ BlogSearchEngine }, payload]) => {
        const engine = new BlogSearchEngine(payload)
        engineRef.value = engine
        return engine
      })
      .catch((err) => {
        enginePromise = null
        loadError.value = `索引加载失败（${err?.message ?? '未知错误'}）`
        throw err
      })
      .finally(() => {
        isLoading.value = false
      })
  }
  return enginePromise
}

const searchResult = computed(() => {
  if (!engineRef.value || !query.value.trim()) {
    return { hits: [] as SearchHit[], tokens: [] as string[], elapsedMs: 0 }
  }
  return engineRef.value.search(query.value)
})

watch(query, () => {
  activeIndex.value = 0
})

watch(isOpen, (val) => {
  if (val) {
    ensureEngine().catch(() => {})
    nextTick(() => inputRef.value?.focus())
  } else {
    query.value = ''
    activeIndex.value = 0
  }
}, { immediate: true })

const selectHit = (hit: SearchHit) => {
  close()
  router.push(hit.doc.path)
}

const applyExample = (text: string) => {
  query.value = text
  nextTick(() => inputRef.value?.focus())
}

const onKeydown = (e: KeyboardEvent) => {
  if (!isOpen.value) return

  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    const total = searchResult.value.hits.length
    if (total > 0) activeIndex.value = (activeIndex.value + 1) % total
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    const total = searchResult.value.hits.length
    if (total > 0) activeIndex.value = (activeIndex.value - 1 + total) % total
  } else if (e.key === 'Enter') {
    const target = searchResult.value.hits[activeIndex.value]
    if (target) {
      e.preventDefault()
      selectHit(target)
    }
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

/** 将命中词切分为纯文本片段数组（用 Vue 渲染而非 v-html，杜绝 XSS） */
function splitHighlight(text: string, terms: string[]): Array<{ text: string; hit: boolean }> {
  if (!text || terms.length === 0) return [{ text, hit: false }]
  const sorted = [...new Set(terms.filter(Boolean))].sort((a, b) => b.length - a.length)
  if (sorted.length === 0) return [{ text, hit: false }]

  const escaped = sorted.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')
  const parts = text.split(regex)
  const lowerSet = new Set(sorted.map(t => t.toLowerCase()))

  return parts
    .filter(p => p.length > 0)
    .map(p => ({ text: p, hit: lowerSet.has(p.toLowerCase()) }))
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="site-search fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="站内搜索"
    >
      <!-- 遮罩 -->
      <div
        class="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
        @click="close"
      />

      <!-- 面板 -->
      <div class="relative z-10 w-full max-w-2xl rounded-xl border border-[var(--line-color)] bg-[var(--card-bg)] shadow-2xl overflow-hidden">
        <!-- 输入栏 -->
        <div class="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--line-color)]">
          <Icon name="mdi:magnify" class="w-5 h-5 shrink-0 text-[var(--txt-30)]" aria-hidden="true" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            placeholder="搜索文章关键词、整句话，或输入 tag:jieba / cat:技术"
            class="w-full bg-transparent text-sm text-[var(--txt-90)] placeholder:text-[var(--txt-30)] focus:outline-none"
          >
          <button
            v-if="query"
            type="button"
            class="text-xs px-1.5 py-0.5 rounded text-[var(--txt-50)] hover:text-[var(--txt-90)]"
            aria-label="清空"
            @click="query = ''"
          >
            清空
          </button>
          <kbd class="hidden sm:inline-block px-1.5 py-0.5 text-[11px] rounded border border-[var(--line-color)] text-[var(--txt-30)]">
            ESC
          </kbd>
        </div>

        <!-- 分词状态条 -->
        <div
          v-if="query.trim() && engineRef"
          class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs bg-[var(--panel-bg)] border-b border-[var(--line-color)] text-[var(--txt-50)]"
        >
          <div class="flex flex-wrap items-center gap-1.5">
            <span>分词：</span>
            <span
              v-for="tok in searchResult.tokens.slice(0, 10)"
              :key="tok"
              class="px-1.5 py-0.5 rounded bg-[var(--chip-bg)] text-[var(--txt-75)] font-mono text-[11px]"
            >
              {{ tok }}
            </span>
          </div>
          <span class="shrink-0 tabular-nums">
            {{ searchResult.hits.length }} 篇 · {{ searchResult.elapsedMs.toFixed(1) }} ms
          </span>
        </div>

        <!-- 结果区 -->
        <div class="max-h-[60vh] overflow-y-auto">
          <div v-if="isLoading" class="px-4 py-10 text-center text-sm text-[var(--txt-50)]">
            正在加载离线索引与前缀词典…
          </div>

          <div v-else-if="loadError" class="px-4 py-10 text-center text-sm text-[var(--danger)]">
            {{ loadError }}
          </div>

          <div v-else-if="!query.trim()" class="px-4 py-6 text-xs text-[var(--txt-50)] space-y-3">
            <p>基于迷你 jieba（前缀词典 + DAG + DP + 搜索引擎模式）与 BM25 离线检索。</p>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[var(--txt-30)]">试试搜：</span>
              <button
                v-for="example in ['agent', 'AI', 'harness', 'tag:NLP', 'cat:技术']"
                :key="example"
                type="button"
                class="px-2 py-1 rounded-md bg-[var(--chip-bg)] text-[var(--txt-75)] hover:bg-[var(--chip-bg-hover)] hover:text-[var(--primary)] transition-colors"
                @click="applyExample(example)"
              >
                {{ example }}
              </button>
            </div>
          </div>

          <div v-else-if="searchResult.hits.length === 0" class="px-4 py-10 text-center text-sm text-[var(--txt-50)]">
            没有找到匹配「{{ query }}」的文章
          </div>

          <ul v-else class="divide-y divide-[var(--line-color)]">
            <li
              v-for="(hit, idx) in searchResult.hits"
              :key="hit.doc.path"
              class="px-4 py-3 cursor-pointer transition-colors"
              :class="idx === activeIndex ? 'bg-[var(--panel-bg)]' : 'hover:bg-[var(--panel-bg)]'"
              @mouseenter="activeIndex = idx"
              @click="selectHit(hit)"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="text-sm font-semibold text-[var(--txt-90)] truncate">
                  <template v-for="(seg, i) in splitHighlight(hit.doc.title, hit.matchedTerms)" :key="i">
                    <mark v-if="seg.hit" class="site-search-mark">{{ seg.text }}</mark>
                    <template v-else>{{ seg.text }}</template>
                  </template>
                </div>
                <div class="flex items-center gap-1.5 shrink-0 text-[11px] text-[var(--txt-30)]">
                  <span
                    v-if="hit.exactPhraseHit"
                    class="px-1.5 py-0.5 rounded bg-[var(--chip-bg)] text-[var(--primary)]"
                  >
                    整句命中
                  </span>
                  <span v-if="hit.doc.category">{{ hit.doc.category }}</span>
                  <span v-if="hit.doc.date" class="tabular-nums">{{ hit.doc.date }}</span>
                </div>
              </div>

              <p v-if="hit.snippet" class="mt-1 text-xs leading-relaxed text-[var(--txt-50)] line-clamp-2">
                <template v-for="(seg, i) in splitHighlight(hit.snippet, hit.matchedTerms)" :key="i">
                  <mark v-if="seg.hit" class="site-search-mark">{{ seg.text }}</mark>
                  <template v-else>{{ seg.text }}</template>
                </template>
              </p>
            </li>
          </ul>
        </div>

        <!-- 底部提示 -->
        <div class="hidden sm:flex items-center justify-between px-4 py-2 text-[11px] text-[var(--txt-30)] border-t border-[var(--line-color)] bg-[var(--panel-bg)]">
          <span>↑↓ 切换 · Enter 打开 · Esc 关闭</span>
          <span>MiniJieba + BM25</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.site-search-mark {
  background-color: var(--selection-bg);
  color: var(--primary);
  border-radius: 2px;
  padding: 0 2px;
}
</style>
