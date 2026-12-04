<script setup lang="ts">
// 动态时间线：倒序平铺。limit 控制条数（不传则全量），供侧栏与 /moments 页复用。
// 正文是 markdown body（frontmatter 之下），body 列随查询取出后交给 ContentRenderer 渲染
interface MomentItem {
  path: string
  title?: string
  date: string
  body: unknown
}

const props = defineProps<{ limit?: number; collapseLong?: boolean }>()

const { data, status, error, refresh } = useAsyncData(
  `moments-timeline-${props.limit ?? 'all'}`,
  () => {
    let q = queryCollection('moments')
      .select('path', 'title', 'date', 'body')
      .order('date', 'DESC')
    if (props.limit) q = q.limit(props.limit)
    return q.all()
  }
)

const moments = computed(() => data.value || [])

// 单条动态较长时默认折叠预览，避免在首页占据整屏
const expandedPaths = ref<Record<string, boolean>>({})
const overflowPaths = ref<Record<string, boolean>>({})
const listRef = ref<HTMLElement | null>(null)
const contentEls = new Map<string, HTMLElement>()
let resizeObserver: ResizeObserver | null = null
let rafId = 0

const setContentEl = (path: string, el: unknown) => {
  if (el instanceof HTMLElement) contentEls.set(path, el)
  else contentEls.delete(path)
}

const isCollapsed = (path: string) => Boolean(props.collapseLong && !expandedPaths.value[path])

const measureOverflow = () => {
  if (!props.collapseLong) return
  let changed = false
  const next = { ...overflowPaths.value }
  for (const [path, el] of contentEls.entries()) {
    if (el.clientHeight === 0 || expandedPaths.value[path]) continue
    const overflows = el.scrollHeight > el.clientHeight + 2
    if (next[path] !== overflows) {
      next[path] = overflows
      changed = true
    }
  }
  if (changed) overflowPaths.value = next
}

// 放到下一帧再测算：ResizeObserver 回调里同步触发按钮显隐改高度会报 ResizeObserver loop 警告
const scheduleMeasure = () => {
  if (!import.meta.client || !props.collapseLong) return
  cancelAnimationFrame(rafId)
  rafId = requestAnimationFrame(measureOverflow)
}

const toggleExpand = (path: string) => {
  expandedPaths.value = {
    ...expandedPaths.value,
    [path]: !expandedPaths.value[path],
  }
  nextTick(measureOverflow)
}

onMounted(() => {
  nextTick(measureOverflow)
  if (props.collapseLong && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(scheduleMeasure)
    if (listRef.value) resizeObserver.observe(listRef.value)
  }
})

watch([moments, listRef], () => {
  if (!import.meta.client || !props.collapseLong) return
  nextTick(() => {
    measureOverflow()
    if (resizeObserver && listRef.value) {
      resizeObserver.disconnect()
      resizeObserver.observe(listRef.value)
    }
  })
}, { flush: 'post' })

onUnmounted(() => {
  cancelAnimationFrame(rafId)
  resizeObserver?.disconnect()
})

// 示例文件的占位标题不展示
const showTitle = (m: MomentItem) => m.title && m.title !== '动态'

// 星期按 slice 出的年月日用 Date.UTC 手动算：date 是无时区的本地时间字符串，
// 经 new Date 解析再取星期会随构建机时区漂移，和展示的日期对不上
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const formatMomentDate = (date: string) => {
  const [year, month, day] = date.slice(0, 10).split('-')
  const weekday = WEEKDAYS[new Date(Date.UTC(+year, +month - 1, +day)).getUTCDay()]
  return year === String(new Date().getFullYear())
    ? `${Number(month)}月${Number(day)}日 ${weekday}`
    : `${year}年${Number(month)}月${Number(day)}日 ${weekday}`
}
const formatMomentTime = (date: string) => date.slice(11, 16)
</script>

<template>
  <DataState :status="status" :error="error" @retry="refresh">
    <ol v-if="moments.length > 0" ref="listRef" class="moments-timeline space-y-5">
      <li
        v-for="moment in moments"
        :key="moment.path"
      >
        <time :datetime="moment.date" class="block text-xs text-[var(--txt-30)] mb-1.5">
          {{ formatMomentDate(moment.date) }} {{ formatMomentTime(moment.date) }}
        </time>
        <p v-if="showTitle(moment)" class="text-sm font-semibold text-[var(--txt-75)] mb-1.5">
          {{ moment.title }}
        </p>
        <div
          :ref="(el) => setContentEl(moment.path, el)"
          :class="[
            isCollapsed(moment.path) ? 'max-h-24 overflow-hidden' : '',
            isCollapsed(moment.path) && overflowPaths[moment.path]
              ? '[mask-image:linear-gradient(to_bottom,#000_60%,transparent)] [-webkit-mask-image:linear-gradient(to_bottom,#000_60%,transparent)]'
              : '',
          ]"
        >
          <ContentRenderer
            :value="moment"
            class="text-sm text-[var(--txt-50)] leading-relaxed [&_p]:mb-1.5 [&_p:last-child]:mb-0"
          />
        </div>
        <button
          v-if="collapseLong && overflowPaths[moment.path]"
          type="button"
          class="mt-1 text-xs text-[var(--primary)] hover:underline"
          :aria-expanded="Boolean(expandedPaths[moment.path])"
          @click="toggleExpand(moment.path)"
        >
          {{ expandedPaths[moment.path] ? '收起' : '展开' }}
        </button>
      </li>
    </ol>

    <div v-else role="status" class="text-[var(--txt-50)] text-center py-8">
      暂无动态
    </div>
  </DataState>
</template>
