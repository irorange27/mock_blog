<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  open?: boolean
}>(), {
  title: '展开推导',
  open: false,
})
</script>

<template>
  <details
    class="fold group my-4 overflow-hidden rounded-xl border border-[var(--line-color)] bg-[var(--panel-bg)] transition-colors open:border-[var(--line-strong)]"
    :open="open"
  >
    <summary
      class="flex cursor-pointer select-none list-none items-center gap-2 px-4 py-2.5 text-sm font-medium text-[var(--txt-75)] transition-colors hover:bg-[var(--panel-bg-hover)] hover:text-[var(--txt-90)] [&::-webkit-details-marker]:hidden"
    >
      <Icon
        name="mdi:chevron-right"
        class="h-4 w-4 shrink-0 text-[var(--primary)] transition-transform duration-200 group-open:rotate-90"
        aria-hidden="true"
      />
      <span>{{ title }}</span>
    </summary>
    <div class="border-t border-[var(--line-color)] px-4 py-3 text-[0.95em] leading-relaxed [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <slot />
    </div>
  </details>
</template>
