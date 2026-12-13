<script setup lang="ts">
import type { MasteryLevel, ReadingItem } from '~/types/reading'
import type { MathRenderer } from '~/utils/reading'
import {
  formatReadingDate,
  isSafeHttpUrl,
  MASTERY_MAP,
  renderSafeInline,
  renderSafeMarkdown,
} from '~/utils/reading'

const props = defineProps<{
  item: ReadingItem
  showAdmin?: boolean
  activeTag?: string
  compact?: boolean
  renderMath?: MathRenderer | null
}>()

const emit = defineEmits<{
  'select-tag': [tag: string]
  edit: [item: ReadingItem]
  publish: [item: ReadingItem]
  export: [item: ReadingItem]
  delete: [item: ReadingItem]
}>()

const copied = ref(false)
const expandedSummary = ref(false)
const expandedCompact = ref(false)

watch(() => props.compact, () => {
  expandedCompact.value = false
})

const showFullCard = computed(() => !props.compact || expandedCompact.value)
const safeUrl = computed(() => (isSafeHttpUrl(props.item.url) ? props.item.url : ''))
const masteryInfo = computed(() => MASTERY_MAP[props.item.mastery] ?? MASTERY_MAP.solid)

const mathOpts = computed(() => ({ renderMath: props.renderMath ?? null }))
const tldrHtml = computed(() => renderSafeInline(props.item.tldr || '', mathOpts.value))
const summaryHtml = computed(() => renderSafeMarkdown(props.item.summary || '', mathOpts.value))
const takeawayHtml = computed(() => renderSafeMarkdown(props.item.takeaway || '', mathOpts.value))
const questionsHtml = computed(() => renderSafeMarkdown(props.item.questions || '', mathOpts.value))
const compactPreviewHtml = computed(() => {
  const source = props.item.tldr || props.item.takeaway || props.item.summary || props.item.excerpt || ''
  const firstLine = source.split('\n').find(l => l.trim()) ?? ''
  return renderSafeInline(firstLine.replace(/^#+\s+/, '').replace(/^[-*+]\s+/, ''), mathOpts.value)
})

const isLongSummary = computed(() => props.item.summary.length > 680)
const hasReferenceMaterial = computed(
  () => props.item.highlights.length > 0 || Boolean(props.item.excerpt),
)
const hasExpandableDetail = computed(() =>
  Boolean(props.item.summary || props.item.takeaway || props.item.questions || hasReferenceMaterial.value),
)

const mathContainerClass = '[&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1.5 [&_.katex-display]:my-2 [&_.katex-display>.katex]:min-w-full [&_.katex-display>.katex]:w-max'

const masteryBadgeClass = computed(() => {
  const map: Record<MasteryLevel, string> = {
    teachable: 'text-[var(--adm-tip)] border-[color-mix(in_oklch,var(--adm-tip)_35%,transparent)] bg-[color-mix(in_oklch,var(--adm-tip)_10%,transparent)]',
    solid: 'text-[var(--primary)] border-[color-mix(in_oklch,var(--primary)_30%,transparent)] bg-[var(--chip-bg)]',
    spark: 'text-[var(--adm-warning)] border-[color-mix(in_oklch,var(--adm-warning)_35%,transparent)] bg-[color-mix(in_oklch,var(--adm-warning)_10%,transparent)]',
  }
  return map[props.item.mastery] ?? map.solid
})

async function copyShareLink() {
  if (!import.meta.client) return
  const anchorUrl = `${window.location.origin}${window.location.pathname}#r-${props.item.id}`
  try {
    await navigator.clipboard.writeText(anchorUrl)
    copied.value = true
    window.setTimeout(() => {
      copied.value = false
    }, 1800)
  } catch {
    // 剪贴板不可用时静默跳过
  }
}
</script>

<template>
  <article
    :id="`r-${item.id}`"
    class="reading-card border-b border-[var(--line-color)] last:border-b-0 last:pb-0 scroll-mt-20"
    :class="showFullCard ? 'pb-7' : 'pb-4'"
  >
    <!-- 速览紧凑模式：一屏看清 8~10 篇，点击原地展开完整笔记 -->
    <template v-if="!showFullCard">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--txt-30)]">
            <time :datetime="new Date(item.readAt || item.createdAt).toISOString()">
              {{ formatReadingDate(item.readAt || item.createdAt) }}
            </time>
            <template v-if="item.siteName">
              <span aria-hidden="true">·</span>
              <span class="truncate max-w-[12rem]">{{ item.siteName }}</span>
            </template>
            <span
              v-if="item.status === 'inbox'"
              class="px-1.5 py-0 rounded-full text-[11px] border border-[var(--line-strong)] bg-[var(--panel-bg)] text-[var(--txt-75)]"
            >
              待整理
            </span>
            <span
              class="px-1.5 py-0 rounded-full text-[11px] border"
              :class="masteryBadgeClass"
              :title="masteryInfo.hint"
            >
              {{ masteryInfo.label }}
            </span>
          </div>

          <h2 class="text-base font-bold leading-snug text-[var(--txt-90)]">
            <a
              v-if="safeUrl"
              :href="safeUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-baseline gap-1 hover:text-[var(--primary)] transition-colors"
            >
              <span>{{ item.title }}</span>
              <Icon name="mdi:open-in-new" class="w-3 h-3 shrink-0 translate-y-0.5 text-[var(--txt-30)]" aria-hidden="true" />
            </a>
            <span v-else>{{ item.title }}</span>
          </h2>

          <p
            v-if="compactPreviewHtml"
            class="text-xs sm:text-sm text-[var(--txt-50)] leading-relaxed line-clamp-2"
            :class="mathContainerClass"
            v-html="compactPreviewHtml"
          />

          <div class="flex flex-wrap items-center gap-2 pt-0.5">
            <ul v-if="item.tags.length" class="flex flex-wrap gap-1.5">
              <li v-for="tag in item.tags" :key="tag">
                <button
                  type="button"
                  class="chip px-2 py-0 text-[11px] rounded-full transition-colors"
                  :class="activeTag === tag ? 'ring-1 ring-[var(--primary)] font-semibold' : ''"
                  @click="emit('select-tag', tag)"
                >
                  {{ tag }}
                </button>
              </li>
            </ul>
            <button
              v-if="hasExpandableDetail"
              type="button"
              class="text-xs text-[var(--primary)] hover:underline"
              @click="expandedCompact = true"
            >
              展开费曼笔记
            </button>
          </div>
        </div>

        <button
          type="button"
          class="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--txt-30)] hover:text-[var(--primary)] hover:bg-[var(--panel-bg)] transition-colors"
          :title="copied ? '已复制分享链接' : '复制单条分享链接'"
          :aria-label="copied ? '已复制分享链接' : '复制单条分享链接'"
          @click="copyShareLink"
        >
          <Icon :name="copied ? 'mdi:check' : 'mdi:link-variant'" class="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </template>

    <!-- 精读完整模式 -->
    <template v-else>
      <!-- 顶行元信息：日期 · 来源 · 时长 · 费曼掌握度 · 分享锚点 -->
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--txt-30)] mb-2">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <time :datetime="new Date(item.readAt || item.createdAt).toISOString()">
            {{ formatReadingDate(item.readAt || item.createdAt) }}
          </time>
          <template v-if="item.siteName">
            <span aria-hidden="true">·</span>
            <span>{{ item.siteName }}</span>
          </template>
          <template v-if="item.author">
            <span aria-hidden="true">·</span>
            <span>{{ item.author }}</span>
          </template>
          <template v-if="item.readingMinutes > 0">
            <span aria-hidden="true">·</span>
            <span class="inline-flex items-center gap-0.5">
              <Icon name="mdi:clock-outline" class="w-3.5 h-3.5" aria-hidden="true" />
              约 {{ item.readingMinutes }} 分钟
            </span>
          </template>
        </div>

        <div class="flex items-center gap-1.5">
          <span
            v-if="item.status === 'inbox'"
            class="px-2 py-0.5 rounded-full text-[11px] font-medium border border-[var(--line-strong)] bg-[var(--panel-bg)] text-[var(--txt-75)]"
          >
            待整理
          </span>
          <span
            class="px-2 py-0.5 rounded-full text-[11px] font-medium border"
            :class="masteryBadgeClass"
            :title="masteryInfo.hint"
          >
            {{ masteryInfo.label }}
          </span>
          <button
            v-if="compact"
            type="button"
            class="text-[11px] text-[var(--txt-30)] hover:text-[var(--primary)] px-1"
            @click="expandedCompact = false"
          >
            收起
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--txt-30)] hover:text-[var(--primary)] hover:bg-[var(--panel-bg)] transition-colors"
            :title="copied ? '已复制分享链接' : '复制单条分享链接'"
            :aria-label="copied ? '已复制分享链接' : '复制单条分享链接'"
            @click="copyShareLink"
          >
            <Icon :name="copied ? 'mdi:check' : 'mdi:link-variant'" class="w-3.5 h-3.5" aria-hidden="true" />
            <span v-if="copied" class="text-[11px]">已复制</span>
          </button>
        </div>
      </div>

      <!-- 原文标题与外链 -->
      <h2 class="text-lg font-bold leading-snug text-[var(--txt-90)] mb-3">
        <a
          v-if="safeUrl"
          :href="safeUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-baseline gap-1.5 hover:text-[var(--primary)] transition-colors"
        >
          <span>{{ item.title }}</span>
          <Icon name="mdi:open-in-new" class="w-3.5 h-3.5 shrink-0 translate-y-0.5 text-[var(--txt-30)]" aria-hidden="true" />
        </a>
        <span v-else>{{ item.title }}</span>
      </h2>

      <!-- 一句话费曼核心概括（支持行内数学公式） -->
      <p
        v-if="tldrHtml"
        class="pl-3.5 py-1.5 mb-3 border-l-2 border-[var(--primary)] bg-[var(--panel-bg)] rounded-r-md text-sm leading-relaxed text-[var(--txt-90)]"
        :class="mathContainerClass"
        v-html="tldrHtml"
      />

      <!-- 费曼笔记正文（安全 Markdown + KaTeX 数学公式渲染；长文支持展开/收起） -->
      <div v-if="summaryHtml" class="mb-3">
        <div
          class="text-sm text-[var(--txt-75)] leading-relaxed break-words"
          :class="[
            mathContainerClass,
            isLongSummary && !expandedSummary
              ? 'max-h-56 overflow-hidden [mask-image:linear-gradient(to_bottom,#000_68%,transparent)] [-webkit-mask-image:linear-gradient(to_bottom,#000_68%,transparent)]'
              : '',
          ]"
          v-html="summaryHtml"
        />
        <button
          v-if="isLongSummary"
          type="button"
          class="mt-1.5 text-xs text-[var(--primary)] hover:underline"
          :aria-expanded="expandedSummary"
          @click="expandedSummary = !expandedSummary"
        >
          {{ expandedSummary ? '收起笔记' : '展开完整费曼笔记' }}
        </button>
      </div>

      <!-- Takeaway（可带走的收获 / 行动启示，支持安全 Markdown 列表与公式） -->
      <div
        v-if="takeawayHtml"
        class="mb-3 px-3.5 py-2.5 rounded-lg border border-[color-mix(in_oklch,var(--adm-tip)_30%,transparent)] bg-[color-mix(in_oklch,var(--adm-tip)_8%,var(--card-bg))] text-xs sm:text-sm text-[var(--txt-75)]"
      >
        <div class="flex items-center gap-1.5 font-semibold text-[var(--txt-90)] mb-1 text-xs">
          <Icon name="mdi:lightbulb-on-outline" class="w-3.5 h-3.5 text-[var(--adm-tip)]" aria-hidden="true" />
          <span>Takeaway</span>
        </div>
        <div class="leading-relaxed break-words" :class="mathContainerClass" v-html="takeawayHtml" />
      </div>

      <!-- 待深挖 / 卡壳点（费曼法识别盲区，支持公式） -->
      <div
        v-if="questionsHtml"
        class="mb-3 px-3.5 py-2.5 rounded-lg border border-[var(--line-color)] bg-[var(--panel-bg)] text-xs sm:text-sm text-[var(--txt-75)]"
      >
        <div class="flex items-center gap-1.5 font-semibold text-[var(--txt-90)] mb-1 text-xs">
          <Icon name="mdi:help-circle-outline" class="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
          <span>待深挖 / 还没完全想通</span>
        </div>
        <div class="leading-relaxed text-[var(--txt-50)] break-words" :class="mathContainerClass" v-html="questionsHtml" />
      </div>

      <!-- 原文划线与摘录（默认折叠，让你的理解当主角、原文做参考） -->
      <details
        v-if="hasReferenceMaterial"
        class="group mb-3 rounded-lg border border-[var(--line-color)] bg-[var(--card-bg)]"
      >
        <summary class="cursor-pointer select-none px-3.5 py-2 text-xs text-[var(--txt-50)] hover:text-[var(--txt-90)] transition-colors flex items-center gap-1.5">
          <Icon name="mdi:format-quote-open" class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            原文参考
            <template v-if="item.highlights.length">（{{ item.highlights.length }} 条划线）</template>
            <template v-else>（自动摘录）</template>
          </span>
        </summary>
        <div class="px-3.5 pb-3 pt-1 space-y-2.5 border-t border-[var(--line-color)]">
          <ul v-if="item.highlights.length" class="space-y-2">
            <li
              v-for="(h, idx) in item.highlights"
              :key="idx"
              class="pl-3 border-l-2 border-[var(--line-strong)] text-xs sm:text-sm text-[var(--txt-50)] leading-relaxed"
            >
              <p class="whitespace-pre-line">{{ h.text }}</p>
              <p v-if="h.note" class="mt-1 text-xs text-[var(--txt-75)]">
                批注：{{ h.note }}
              </p>
            </li>
          </ul>
          <p
            v-if="item.excerpt"
            class="text-xs text-[var(--txt-30)] leading-relaxed whitespace-pre-line"
          >
            {{ item.excerpt }}
          </p>
        </div>
      </details>

      <!-- 底部：标签 + 管理操作 -->
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <ul v-if="item.tags.length" class="flex flex-wrap gap-1.5">
          <li v-for="tag in item.tags" :key="tag">
            <button
              type="button"
              class="chip px-2.5 py-0.5 text-xs rounded-full transition-colors"
              :class="activeTag === tag ? 'ring-1 ring-[var(--primary)] font-semibold' : ''"
              @click="emit('select-tag', tag)"
            >
              {{ tag }}
            </button>
          </li>
        </ul>
        <span v-else />

        <div v-if="showAdmin" class="flex flex-wrap items-center gap-2 text-xs">
          <button
            v-if="item.status === 'inbox' && (item.tldr || item.summary || item.takeaway)"
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--btn-solid-bg)] text-[var(--btn-solid-fg)] hover:bg-[var(--btn-solid-bg-hover)] transition-colors"
            @click="emit('publish', item)"
          >
            <Icon name="mdi:send-outline" class="w-3.5 h-3.5" aria-hidden="true" />
            <span>发布</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line-color)] text-[var(--txt-75)] hover:border-[var(--line-strong)] hover:text-[var(--txt-90)] transition-colors"
            @click="emit('edit', item)"
          >
            <Icon name="mdi:pencil-outline" class="w-3.5 h-3.5" aria-hidden="true" />
            <span>编辑</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line-color)] text-[var(--txt-75)] hover:border-[var(--line-strong)] hover:text-[var(--txt-90)] transition-colors"
            title="导出为 content/posts/*.md 博客草稿"
            @click="emit('export', item)"
          >
            <Icon name="mdi:download-outline" class="w-3.5 h-3.5" aria-hidden="true" />
            <span>导出 .md</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line-color)] text-[var(--danger)] hover:bg-[var(--panel-bg)] transition-colors"
            @click="emit('delete', item)"
          >
            <Icon name="mdi:delete-outline" class="w-3.5 h-3.5" aria-hidden="true" />
            <span>删除</span>
          </button>
        </div>
      </div>
    </template>
  </article>
</template>
