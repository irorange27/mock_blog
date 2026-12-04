<script setup lang="ts">
const props = defineProps<{
  date?: string | null
  updated?: string | null
  compact?: boolean
}>()

const effectiveUpdated = computed(() => props.updated || props.date || '')
const hasDistinctUpdate = computed(() =>
  props.date ? isPostUpdated({ date: props.date, updated: props.updated }) : false
)
</script>

<template>
  <span v-if="date" class="post-timestamps inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
    <time
      :datetime="date"
      :title="`创建于 ${date}`"
      class="whitespace-nowrap"
    >
      <template v-if="compact">{{ formatDate(date) }}</template>
      <template v-else>创建于 {{ formatDate(date) }}</template>
    </time>
    <template v-if="!compact || hasDistinctUpdate">
      <span aria-hidden="true" class="opacity-60">·</span>
      <time
        :datetime="effectiveUpdated"
        :title="`更新于 ${effectiveUpdated}`"
        class="whitespace-nowrap"
        :class="hasDistinctUpdate ? 'text-[var(--txt-75)]' : ''"
      >
        更新于 {{ formatDate(effectiveUpdated) }}
      </time>
    </template>
  </span>
</template>
