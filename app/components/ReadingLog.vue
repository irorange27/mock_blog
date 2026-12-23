<script setup lang="ts">
import type { MasteryLevel, ReadingItem, ReadingStatus } from '~/types/reading'
import {
  FEYNMAN_TEMPLATE,
  groupReadingsByMonth,
  hasMathSyntax,
  MASTERY_OPTIONS,
  readingsToBackupMarkdown,
  readingToBlogMarkdown,
} from '~/utils/reading'

const isDev = import.meta.env.DEV
const ADMIN_QUERY = 'admin'
const TOKEN_KEY = 'reading-admin-token'
const PAGE_SIZE = 15
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000
const MASTERY_RANK: Record<MasteryLevel, number> = {
  teachable: 0,
  solid: 1,
  spark: 2,
}

const {
  items,
  tags,
  stats,
  loading,
  submitting,
  unavailable,
  error,
  refresh,
  create,
  update,
  remove,
} = useReadings()

const { renderer: katexRenderer, ensureLoaded: loadKatex } = useKatexRenderer()

// 公开浏览与筛选状态
const searchQuery = ref('')
const activeMastery = ref<MasteryLevel | 'all'>('all')
const activeTag = ref('')
const activeMonth = ref('')
const viewMode = ref<'detailed' | 'compact'>('detailed')
const sortBy = ref<'recent' | 'mastery'>('recent')
const visibleLimit = ref(PAGE_SIZE)

// 管理态（沿用评论区 ?admin=1 + sessionStorage 约定，普通读者看不到任何管理入口）
const showAdmin = ref(false)
const token = ref('')
const statusTab = ref<ReadingStatus | 'all'>('published')
const adminNotice = ref('')
const adminError = ref('')

// 编辑 / 新建抽屉表单
const editorOpen = ref(false)
const editingId = ref<string | null>(null)
const form = reactive({
  url: '',
  title: '',
  siteName: '',
  author: '',
  tldr: '',
  summary: '',
  takeaway: '',
  questions: '',
  tagsInput: '',
  mastery: 'solid' as MasteryLevel,
  status: 'published' as ReadingStatus,
})

if (import.meta.client) {
  const fromQuery = new URLSearchParams(window.location.search).has(ADMIN_QUERY)
  let remembered = ''
  try {
    remembered = sessionStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    // 存储不可用时跳过
  }
  token.value = remembered
  showAdmin.value = fromQuery || Boolean(remembered)
}

watch(token, (value) => {
  if (!import.meta.client) return
  try {
    if (value) sessionStorage.setItem(TOKEN_KEY, value)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // 静默跳过
  }
})

async function loadReadings() {
  const targetStatus = showAdmin.value && token.value.trim() ? statusTab.value : 'published'
  await refresh({
    status: targetStatus,
    token: showAdmin.value ? token.value.trim() : undefined,
  })
}

onMounted(() => {
  void loadReadings()
})

watch(statusTab, () => {
  if (showAdmin.value && token.value.trim()) {
    void loadReadings()
  }
})

// 任意笔记含数学公式时，按需懒加载 KaTeX JS 与 CSS（不含公式则零额外开销）
const hasAnyMath = computed(() =>
  items.value.some(item =>
    hasMathSyntax(item.tldr)
    || hasMathSyntax(item.summary)
    || hasMathSyntax(item.takeaway)
    || hasMathSyntax(item.questions),
  ),
)

watch(hasAnyMath, (needed) => {
  if (needed) void loadKatex()
}, { immediate: true })

// 筛选变化时重置渐进加载条数
watch([searchQuery, activeMastery, activeTag, activeMonth, sortBy], () => {
  visibleLimit.value = PAGE_SIZE
})

// 月份列表（基于当前全量集合，方便按时间跨度快速跳转）
const allMonths = computed(() =>
  groupReadingsByMonth(items.value).map(g => ({
    key: g.key,
    label: g.label,
    count: g.items.length,
  })),
)

// 近期阅读脉络：近 30 天阅读篇数 + 近期关注 Top 4 主题
const recentPulse = computed(() => {
  const now = Date.now()
  const published = items.value.filter(i => i.status === 'published')
  const last30d = published.filter(i => now - (i.readAt || i.createdAt) <= THIRTY_DAYS_MS)
  const sample = last30d.length > 0 ? last30d : published.slice(0, 12)
  const topicMap = new Map<string, number>()
  for (const item of sample) {
    for (const tag of item.tags) {
      topicMap.set(tag, (topicMap.get(tag) ?? 0) + 1)
    }
  }
  const topTopics = [...topicMap.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([name, count]) => ({ name, count }))

  return {
    last30dCount: last30d.length,
    topTopics,
  }
})

const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const matched = items.value.filter((item) => {
    if (activeMastery.value !== 'all' && item.mastery !== activeMastery.value) return false
    if (activeTag.value && !item.tags.includes(activeTag.value)) return false
    if (activeMonth.value) {
      const ts = item.readAt || item.createdAt
      const d = Number.isFinite(ts) && ts > 0 ? new Date(ts) : new Date()
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      if (key !== activeMonth.value) return false
    }
    if (q) {
      const hay = [
        item.title,
        item.siteName,
        item.author,
        item.tldr,
        item.summary,
        item.takeaway,
        item.questions,
        item.tags.join(' '),
        item.highlights.map(h => `${h.text} ${h.note ?? ''}`).join(' '),
      ].join('\n').toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  if (sortBy.value === 'mastery') {
    return [...matched].sort((a, b) => {
      const diff = MASTERY_RANK[a.mastery] - MASTERY_RANK[b.mastery]
      if (diff !== 0) return diff
      return (b.readAt || b.createdAt) - (a.readAt || a.createdAt)
    })
  }
  return matched
})

const visibleItems = computed(() => filteredItems.value.slice(0, visibleLimit.value))
const remainingCount = computed(() => Math.max(0, filteredItems.value.length - visibleItems.value.length))
const groupedVisibleItems = computed(() => groupReadingsByMonth(visibleItems.value))

const masterySummary = computed(() => {
  const counts: Record<MasteryLevel, number> = { teachable: 0, solid: 0, spark: 0 }
  for (const item of items.value) {
    if (item.status === 'published') {
      counts[item.mastery] = (counts[item.mastery] || 0) + 1
    }
  }
  return counts
})

const hasActiveFilter = computed(
  () => Boolean(searchQuery.value.trim() || activeMastery.value !== 'all' || activeTag.value || activeMonth.value),
)

function clearFilters() {
  searchQuery.value = ''
  activeMastery.value = 'all'
  activeTag.value = ''
  activeMonth.value = ''
}

function toggleTag(tag: string) {
  activeTag.value = activeTag.value === tag ? '' : tag
}

function openCreateEditor() {
  editingId.value = null
  form.url = ''
  form.title = ''
  form.siteName = ''
  form.author = ''
  form.tldr = ''
  form.summary = ''
  form.takeaway = ''
  form.questions = ''
  form.tagsInput = ''
  form.mastery = 'solid'
  form.status = 'published'
  adminError.value = ''
  adminNotice.value = ''
  editorOpen.value = true
}

function openEditEditor(item: ReadingItem) {
  editingId.value = item.id
  form.url = item.url
  form.title = item.title
  form.siteName = item.siteName
  form.author = item.author
  form.tldr = item.tldr
  form.summary = item.summary
  form.takeaway = item.takeaway || ''
  form.questions = item.questions
  form.tagsInput = item.tags.join(', ')
  form.mastery = item.mastery
  form.status = item.status
  adminError.value = ''
  adminNotice.value = ''
  editorOpen.value = true
}

function insertFeynmanTemplate() {
  if (!form.summary.trim()) {
    form.summary = FEYNMAN_TEMPLATE
  } else {
    form.summary = `${form.summary.trimEnd()}\n\n${FEYNMAN_TEMPLATE}`
  }
}

function parseTagsInput(raw: string): string[] {
  return raw
    .split(/[,，、\n]+/)
    .map(s => s.trim().replace(/^#+/, ''))
    .filter(Boolean)
}

async function onSaveEditor(targetStatus?: ReadingStatus) {
  adminError.value = ''
  adminNotice.value = ''
  if (!token.value.trim()) {
    adminError.value = '请先填写 READING_ADMIN_TOKEN'
    return
  }

  const finalStatus = targetStatus ?? form.status
  const payload = {
    url: form.url.trim(),
    title: form.title.trim(),
    siteName: form.siteName.trim(),
    author: form.author.trim(),
    tldr: form.tldr.trim(),
    summary: form.summary.trim(),
    takeaway: form.takeaway.trim(),
    questions: form.questions.trim(),
    tags: parseTagsInput(form.tagsInput),
    mastery: form.mastery,
    status: finalStatus,
    upsert: true,
  }

  const result = editingId.value
    ? await update(editingId.value, payload, token.value.trim())
    : await create(payload, token.value.trim())

  if (result.error) {
    adminError.value = result.error
    return
  }

  editorOpen.value = false
  adminNotice.value = finalStatus === 'published' ? '已发布到最近阅读' : '已存入待整理'
  await loadReadings()
}

async function onQuickPublish(item: ReadingItem) {
  adminError.value = ''
  adminNotice.value = ''
  if (!token.value.trim()) {
    adminError.value = '请先填写 READING_ADMIN_TOKEN'
    return
  }
  const result = await update(item.id, { status: 'published' }, token.value.trim())
  if (result.error) {
    adminError.value = result.error
    return
  }
  adminNotice.value = `已发布《${item.title}》`
  await loadReadings()
}

async function onDeleteItem(item: ReadingItem) {
  adminError.value = ''
  adminNotice.value = ''
  if (!token.value.trim()) {
    adminError.value = '请先填写 READING_ADMIN_TOKEN'
    return
  }
  if (import.meta.client && !window.confirm(`确认删除《${item.title}》？`)) return
  const failure = await remove(item.id, token.value.trim())
  if (failure) {
    adminError.value = failure
    return
  }
  adminNotice.value = '已删除'
  await loadReadings()
}

function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8') {
  if (!import.meta.client) return
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function onExportSingle(item: ReadingItem) {
  const { filename, content } = readingToBlogMarkdown(item)
  downloadTextFile(filename, content)
  adminNotice.value = `已导出 ${filename}（可直接放进 content/posts/）`
}

function onExportAllMarkdown() {
  const md = readingsToBackupMarkdown(items.value)
  const stamp = new Date().toISOString().slice(0, 10)
  downloadTextFile(`niina-readings-${stamp}.md`, md)
}

function onExportAllJson() {
  const stamp = new Date().toISOString().slice(0, 10)
  downloadTextFile(
    `niina-readings-${stamp}.json`,
    JSON.stringify({ exportedAt: new Date().toISOString(), items: items.value }, null, 2),
    'application/json;charset=utf-8',
  )
}
</script>

<template>
  <section class="reading-log space-y-6" data-math-copy-scope aria-labelledby="reading-log-heading">
    <!-- 仅在存在数学公式时按需挂载 KaTeX 样式表与点击复制能力 -->
    <LazyKatexStyles v-if="hasAnyMath" />
    <ClientOnly>
      <LazyMathCopy v-if="hasAnyMath" />
    </ClientOnly>

    <!-- 页头：理念 + 近期阅读速览（3 秒看懂最近在读什么、读了多少） -->
    <header class="pb-5 border-b border-[var(--line-color)] space-y-3">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h1 id="reading-log-heading" class="text-xl sm:text-2xl font-bold text-[var(--txt-90)] inline-flex items-center gap-2">
          <Icon name="mdi:book-open-page-variant-outline" class="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
          <span>最近阅读</span>
        </h1>
        <span v-if="!loading && !unavailable" class="text-xs text-[var(--txt-30)]">
          共 {{ stats.publishedCount }} 篇费曼笔记
          <template v-if="showAdmin && typeof stats.inboxCount === 'number'">
            · {{ stats.inboxCount }} 篇待整理
          </template>
        </span>
      </div>
      <p class="text-sm text-[var(--txt-50)] leading-relaxed">
        读完并用自己的话讲清楚，才是真正吸收。这里记录日常阅读的网页文章、费曼笔记与 Takeaway。
      </p>

      <!-- 近期阅读脉络条：近 30 天节奏 + 近期关注主题 + 掌握度分布 -->
      <div
        v-if="!loading && !unavailable && items.length > 0"
        class="rounded-lg border border-[var(--line-color)] bg-[var(--panel-bg)] px-3.5 py-2.5 text-xs space-y-2"
      >
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[var(--txt-50)]">
          <span>
            近 30 天记录
            <strong class="font-semibold text-[var(--txt-90)]">{{ recentPulse.last30dCount }}</strong> 篇
          </span>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span v-for="m in MASTERY_OPTIONS" :key="m.value">
              {{ m.label }} <strong class="font-semibold text-[var(--txt-75)]">{{ masterySummary[m.value] }}</strong>
            </span>
          </div>
        </div>

        <div v-if="recentPulse.topTopics.length > 0" class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--line-color)]">
          <span class="text-[var(--txt-30)]">近期关注：</span>
          <button
            v-for="topic in recentPulse.topTopics"
            :key="topic.name"
            type="button"
            class="chip px-2 py-0.5 rounded-full text-[11px] transition-colors"
            :class="activeTag === topic.name ? 'ring-1 ring-[var(--primary)] font-semibold' : ''"
            @click="toggleTag(topic.name)"
          >
            {{ topic.name }}
            <span class="opacity-65 ml-0.5">{{ topic.count }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- 博主管理工具条（仅 ?admin=1 或已存令牌时出现，与评论区一致） -->
    <div v-if="showAdmin" class="p-3.5 rounded-lg border border-[var(--line-strong)] bg-[var(--panel-bg)] space-y-3 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <label class="inline-flex items-center gap-1.5 text-[var(--txt-75)]">
          <span>令牌</span>
          <input
            v-model="token"
            type="password"
            autocomplete="off"
            aria-label="最近阅读管理令牌"
            placeholder="READING_ADMIN_TOKEN"
            class="px-2.5 py-1 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] w-48 focus:outline-none focus:border-[var(--primary)]"
            @keyup.enter="loadReadings"
          >
        </label>
        <button
          type="button"
          class="px-2.5 py-1 rounded bg-[var(--btn-solid-bg)] text-[var(--btn-solid-fg)] hover:bg-[var(--btn-solid-bg-hover)] transition-colors"
          @click="loadReadings"
        >
          加载
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-75)] hover:text-[var(--txt-90)] transition-colors"
          @click="openCreateEditor"
        >
          <Icon name="mdi:plus" class="w-3.5 h-3.5" aria-hidden="true" />
          <span>手动记一篇</span>
        </button>
        <button
          v-if="items.length > 0"
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-50)] hover:text-[var(--txt-90)] transition-colors"
          @click="onExportAllMarkdown"
        >
          <Icon name="mdi:download-outline" class="w-3.5 h-3.5" aria-hidden="true" />
          <span>备份 .md</span>
        </button>
        <button
          v-if="items.length > 0"
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-50)] hover:text-[var(--txt-90)] transition-colors"
          @click="onExportAllJson"
        >
          <span>备份 JSON</span>
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="inline-flex rounded-md border border-[var(--line-color)] bg-[var(--card-bg)] p-0.5">
          <button
            v-for="tab in ([
              { key: 'published', label: '已发布' },
              { key: 'inbox', label: '待整理 (Inbox)' },
              { key: 'all', label: '全部' },
            ] as const)"
            :key="tab.key"
            type="button"
            class="px-2.5 py-1 rounded transition-colors"
            :class="statusTab === tab.key
              ? 'bg-[var(--btn-solid-bg)] text-[var(--btn-solid-fg)] font-medium'
              : 'text-[var(--txt-50)] hover:text-[var(--txt-90)]'"
            @click="statusTab = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>

        <span v-if="adminError" class="text-[var(--danger)]" role="alert">{{ adminError }}</span>
        <span v-else-if="adminNotice" class="text-[var(--primary)]" role="status">{{ adminNotice }}</span>
      </div>

      <!-- 内联费曼笔记编辑器 -->
      <form
        v-if="editorOpen"
        class="pt-3 border-t border-[var(--line-color)] space-y-2.5"
        @submit.prevent="onSaveEditor()"
      >
        <div class="flex items-center justify-between">
          <strong class="text-sm text-[var(--txt-90)]">{{ editingId ? '编辑阅读笔记' : '新建阅读笔记' }}</strong>
          <button
            type="button"
            class="text-[var(--txt-30)] hover:text-[var(--txt-90)]"
            aria-label="关闭编辑器"
            @click="editorOpen = false"
          >
            <Icon name="mdi:close" class="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div class="grid gap-2 sm:grid-cols-2">
          <input
            v-model="form.title"
            type="text"
            required
            placeholder="文章标题 *"
            class="px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm"
          >
          <input
            v-model="form.url"
            type="url"
            required
            placeholder="原文链接 https://... *"
            class="px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm"
          >
          <input
            v-model="form.siteName"
            type="text"
            placeholder="来源站点（可选，默认自动取域名）"
            class="px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm"
          >
          <input
            v-model="form.tagsInput"
            type="text"
            placeholder="标签，逗号分隔（如 LLM, 系统设计）"
            class="px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm"
          >
        </div>

        <textarea
          v-model="form.tldr"
          rows="2"
          placeholder="一句话用自己的话讲明白（TL;DR，支持 $...$ 行内公式）…"
          class="w-full px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm"
        />

        <div>
          <div class="flex items-center justify-between mb-1">
            <span class="text-[var(--txt-50)]">费曼笔记（支持 Markdown 与 $...$ / $$...$$ 数学公式）</span>
            <button
              type="button"
              class="text-[var(--primary)] hover:underline"
              @click="insertFeynmanTemplate"
            >
              插入费曼引导模板
            </button>
          </div>
          <textarea
            v-model="form.summary"
            rows="6"
            placeholder="把读完的核心原理、类比、反直觉点用自己的话写下来…"
            class="w-full px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm font-mono"
          />
        </div>

        <textarea
          v-model="form.takeaway"
          rows="3"
          placeholder="Takeaway：读完最值得带走的收获、可复用原则或行动（支持 - 列表与公式）…"
          class="w-full px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm"
        />

        <textarea
          v-model="form.questions"
          rows="2"
          placeholder="还有哪些没完全想通的问题 / 待深挖线索？（可选）"
          class="w-full px-2.5 py-1.5 rounded border border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-90)] text-sm"
        />

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div class="flex items-center gap-1.5">
            <span class="text-[var(--txt-50)]">掌握度：</span>
            <button
              v-for="m in MASTERY_OPTIONS"
              :key="m.value"
              type="button"
              class="px-2 py-0.5 rounded-full border transition-colors"
              :class="form.mastery === m.value
                ? 'border-[var(--primary)] bg-[var(--chip-bg)] text-[var(--primary)] font-medium'
                : 'border-[var(--line-color)] bg-[var(--card-bg)] text-[var(--txt-50)]'"
              @click="form.mastery = m.value"
            >
              {{ m.label }}
            </button>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              :disabled="submitting"
              class="px-3 py-1.5 rounded border border-[var(--line-strong)] bg-[var(--card-bg)] text-[var(--txt-75)] hover:text-[var(--txt-90)] disabled:opacity-50"
              @click="onSaveEditor('inbox')"
            >
              存为待整理
            </button>
            <button
              type="submit"
              :disabled="submitting"
              class="px-3 py-1.5 rounded bg-[var(--btn-solid-bg)] text-[var(--btn-solid-fg)] hover:bg-[var(--btn-solid-bg-hover)] disabled:opacity-50"
              @click.prevent="onSaveEditor('published')"
            >
              {{ submitting ? '保存中…' : '发布到博客' }}
            </button>
          </div>
        </div>
      </form>
    </div>

    <!-- 筛选与视图控制栏：搜索 + 精读/速览视图 + 排序 + 掌握度 + 月份 + 标签 -->
    <div v-if="!unavailable && (items.length > 0 || hasActiveFilter)" class="space-y-3">
      <div class="flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
        <div class="relative flex-1 max-w-sm">
          <Icon
            name="mdi:magnify"
            class="w-4 h-4 text-[var(--txt-30)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="搜索标题、费曼笔记、Takeaway 或标签…"
            aria-label="筛选最近阅读"
            class="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-[var(--line-color)] bg-[var(--panel-bg)] text-[var(--txt-90)] placeholder:text-[var(--txt-30)] focus:outline-none focus:border-[var(--primary)] transition-colors"
          >
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- 精读 / 速览双视图切换 -->
          <div
            class="inline-flex rounded-lg border border-[var(--line-color)] bg-[var(--panel-bg)] p-0.5 text-xs"
            role="group"
            aria-label="阅读视图模式"
          >
            <button
              type="button"
              class="px-2.5 py-1 rounded-md transition-colors"
              :class="viewMode === 'detailed'
                ? 'bg-[var(--card-bg)] text-[var(--txt-90)] font-medium shadow-sm'
                : 'text-[var(--txt-50)] hover:text-[var(--txt-90)]'"
              @click="viewMode = 'detailed'"
            >
              精读
            </button>
            <button
              type="button"
              class="px-2.5 py-1 rounded-md transition-colors"
              :class="viewMode === 'compact'
                ? 'bg-[var(--card-bg)] text-[var(--txt-90)] font-medium shadow-sm'
                : 'text-[var(--txt-50)] hover:text-[var(--txt-90)]'"
              @click="viewMode = 'compact'"
            >
              速览
            </button>
          </div>

          <!-- 排序切换：最新 / 精华优先 -->
          <div
            class="inline-flex rounded-lg border border-[var(--line-color)] bg-[var(--panel-bg)] p-0.5 text-xs"
            role="group"
            aria-label="排序方式"
          >
            <button
              type="button"
              class="px-2.5 py-1 rounded-md transition-colors"
              :class="sortBy === 'recent'
                ? 'bg-[var(--card-bg)] text-[var(--txt-90)] font-medium shadow-sm'
                : 'text-[var(--txt-50)] hover:text-[var(--txt-90)]'"
              @click="sortBy = 'recent'"
            >
              最新
            </button>
            <button
              type="button"
              class="px-2.5 py-1 rounded-md transition-colors"
              :class="sortBy === 'mastery'
                ? 'bg-[var(--card-bg)] text-[var(--txt-90)] font-medium shadow-sm'
                : 'text-[var(--txt-50)] hover:text-[var(--txt-90)]'"
              title="优先展示已消化到「可复述」程度的精华笔记"
              @click="sortBy = 'mastery'"
            >
              精华优先
            </button>
          </div>
        </div>
      </div>

      <!-- 掌握度筛选 + 月份快筛 -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="按费曼掌握度筛选">
          <button
            type="button"
            class="px-2.5 py-1 rounded-full text-xs transition-colors"
            :class="activeMastery === 'all'
              ? 'bg-[var(--btn-solid-bg)] text-[var(--btn-solid-fg)] font-medium'
              : 'bg-[var(--panel-bg)] text-[var(--txt-50)] hover:text-[var(--txt-90)]'"
            @click="activeMastery = 'all'"
          >
            全部
          </button>
          <button
            v-for="m in MASTERY_OPTIONS"
            :key="m.value"
            type="button"
            class="px-2.5 py-1 rounded-full text-xs transition-colors"
            :class="activeMastery === m.value
              ? 'bg-[var(--btn-solid-bg)] text-[var(--btn-solid-fg)] font-medium'
              : 'bg-[var(--panel-bg)] text-[var(--txt-50)] hover:text-[var(--txt-90)]'"
            :title="m.hint"
            @click="activeMastery = m.value"
          >
            {{ m.label }}
          </button>
        </div>

        <label v-if="allMonths.length > 1" class="inline-flex items-center gap-1.5 text-xs text-[var(--txt-50)]">
          <span class="sr-only">按月份筛选</span>
          <select
            v-model="activeMonth"
            aria-label="按月份筛选"
            class="px-2.5 py-1 rounded-lg border border-[var(--line-color)] bg-[var(--panel-bg)] text-[var(--txt-75)] text-xs focus:outline-none focus:border-[var(--primary)]"
          >
            <option value="">全部月份</option>
            <option v-for="m in allMonths" :key="m.key" :value="m.key">
              {{ m.label }}（{{ m.count }} 篇）
            </option>
          </select>
        </label>
      </div>

      <!-- 全部标签筛选 -->
      <ul v-if="tags.length > 0" class="flex flex-wrap items-center gap-1.5" aria-label="按阅读标签筛选">
        <li v-for="t in tags" :key="t.name">
          <button
            type="button"
            class="chip px-2.5 py-0.5 text-xs rounded-full transition-colors"
            :class="activeTag === t.name ? 'ring-1 ring-[var(--primary)] font-semibold' : ''"
            @click="toggleTag(t.name)"
          >
            {{ t.name }}
            <span class="opacity-65 ml-0.5">{{ t.count }}</span>
          </button>
        </li>
        <li v-if="hasActiveFilter">
          <button
            type="button"
            class="text-xs text-[var(--txt-30)] hover:text-[var(--primary)] px-2 py-0.5 transition-colors"
            @click="clearFilters"
          >
            清除筛选
          </button>
        </li>
      </ul>
    </div>

    <!-- 状态提示与列表 -->
    <p v-if="error" role="alert" class="text-sm text-[var(--danger)] py-4">
      {{ error }}
    </p>
    <div v-else-if="loading && items.length === 0" role="status" class="text-sm text-[var(--txt-50)] py-8 text-center">
      正在加载最近阅读…
    </div>
    <div v-else-if="unavailable" role="status" class="rounded-lg border border-[var(--line-color)] bg-[var(--panel-bg)] p-5 text-sm text-[var(--txt-50)] space-y-2">
      <p class="font-medium text-[var(--txt-75)]">
        {{ isDev || showAdmin ? '阅读笔记服务暂未连接' : '暂时无法加载阅读笔记' }}
      </p>
      <p v-if="isDev || showAdmin" class="text-xs leading-relaxed">
        本模块由 Cloudflare Worker 的 <code class="px-1 py-0.5 rounded bg-[var(--inline-code-bg)]">/api/readings</code> 驱动。本地开发请运行
        <code class="px-1 py-0.5 rounded bg-[var(--inline-code-bg)]">pnpm generate && pnpm cf:dev</code>，线上部署使用
        <code class="px-1 py-0.5 rounded bg-[var(--inline-code-bg)]">pnpm cf:deploy</code>。
      </p>
      <p v-else class="text-xs leading-relaxed">
        网络波动或服务正在更新中，请稍后点击重试。
      </p>
      <button
        type="button"
        class="text-xs text-[var(--primary)] hover:underline"
        @click="loadReadings"
      >
        重新加载
      </button>
    </div>
    <div v-else-if="filteredItems.length === 0" role="status" class="text-sm text-[var(--txt-50)] py-10 text-center space-y-2">
      <p v-if="hasActiveFilter">没有匹配当前筛选条件的阅读笔记。</p>
      <p v-else-if="statusTab === 'inbox'">待整理列表是空的，继续阅读发现好文章吧。</p>
      <p v-else>还没有发布的阅读笔记，打开 Chrome 插件记录第一篇费曼总结吧。</p>
      <button
        v-if="hasActiveFilter"
        type="button"
        class="text-xs text-[var(--primary)] hover:underline"
        @click="clearFilters"
      >
        重置筛选条件
      </button>
    </div>

    <!-- 按时间排序时：按年月分组呈现，长列表脉络清晰 -->
    <div v-else-if="sortBy === 'recent'" class="space-y-8">
      <section v-for="group in groupedVisibleItems" :key="group.key" class="space-y-5">
        <div
          v-if="groupedVisibleItems.length > 1 || allMonths.length > 1"
          class="flex items-center gap-3"
        >
          <h2 class="text-xs font-semibold tracking-wide text-[var(--txt-30)] shrink-0">
            {{ group.label }} · {{ group.items.length }} 篇
          </h2>
          <div class="h-px flex-1 bg-[var(--line-color)]" aria-hidden="true" />
        </div>

        <div :class="viewMode === 'compact' ? 'space-y-4' : 'space-y-7'">
          <ReadingCard
            v-for="item in group.items"
            :key="item.id"
            :item="item"
            :show-admin="showAdmin"
            :active-tag="activeTag"
            :compact="viewMode === 'compact'"
            :render-math="katexRenderer"
            @select-tag="toggleTag"
            @edit="openEditEditor"
            @publish="onQuickPublish"
            @export="onExportSingle"
            @delete="onDeleteItem"
          />
        </div>
      </section>
    </div>

    <!-- 按精华优先排序时：平铺展示 -->
    <div v-else :class="viewMode === 'compact' ? 'space-y-4' : 'space-y-7'">
      <ReadingCard
        v-for="item in visibleItems"
        :key="item.id"
        :item="item"
        :show-admin="showAdmin"
        :active-tag="activeTag"
        :compact="viewMode === 'compact'"
        :render-math="katexRenderer"
        @select-tag="toggleTag"
        @edit="openEditEditor"
        @publish="onQuickPublish"
        @export="onExportSingle"
        @delete="onDeleteItem"
      />
    </div>

    <!-- 渐进加载更多 -->
    <div v-if="remainingCount > 0" class="pt-2 text-center">
      <button
        type="button"
        class="px-4 py-2 rounded-lg text-xs font-medium border border-[var(--line-color)] bg-[var(--panel-bg)] text-[var(--txt-75)] hover:border-[var(--line-strong)] hover:text-[var(--txt-90)] transition-colors"
        @click="visibleLimit += PAGE_SIZE"
      >
        加载更多（还剩 {{ remainingCount }} 篇）
      </button>
    </div>
  </section>
</template>
