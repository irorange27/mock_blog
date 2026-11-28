<script setup lang="ts">
const props = defineProps<{
  date?: string | null
  updated?: string | null
}>()

const effectiveUpdated = computed(() => props.updated || props.date || '')
const hasDistinctUpdate = computed(() =>
  props.date ? isPostUpdated({ date: props.date, updated: props.updated }) : false
)
</script>

<template>
  <span v-if="date" class="post-timestamps inline-flex flex-wrap items-center gap-x-3 gap-y-1">
    <time
      :datetime="date"
      :title="`创建于 ${date}`"
      class="inline-flex items-center gap-1"
    >
      <Icon name="mdi:calendar-outline" class="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
      <span>创建于 {{ formatDate(date) }}</span>
    </time>
    <time
      :datetime="effectiveUpdated"
      :title="`更新于 ${effectiveUpdated}`"
      class="inline-flex items-center gap-1"
      :class="hasDistinctUpdate ? 'text-[var(--txt-75)]' : 'opacity-80'"
    >
      <Icon name="mdi:update" class="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
      <span>更新于 {{ formatDate(effectiveUpdated) }}</span>
    </time>
  </span>
</template>
