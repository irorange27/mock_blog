<script setup lang="ts">
const route = useRoute()
const { open: openSearch } = useSiteSearch()

// 首页内容铺满视口（见 default.vue），导航随之去掉 max-w；其余页面保持 container
const isFullWidth = computed(() => route.path === '/')
const navItems = [
  { name: '首页', path: '/' },
  { name: '分类', path: '/categories' },
  { name: '归档', path: '/archives' },
  { name: '友链', path: '/links' },
  { name: '关于', path: '/about' },
  // 只在 dev 出现。用 import.meta.env.DEV 而不是 import.meta.dev：后者在客户端是
  // undefined（Vite 只注入 import.meta.env），SSR 时为 true，于是首屏 HTML 带着这一项、
  // 水合后又被丢掉，看起来就是“闪一下就消失”。
  ...(import.meta.env.DEV ? [{ name: '草稿', path: '/drafts' }] : []),
]

const isMobileMenuOpen = ref(false)

const isActive = (path: string) => {
  if (path === '/') return route.path === '/'
  return route.path.startsWith(path)
}

const toggleMobileMenu = () => {
  isMobileMenuOpen.value = !isMobileMenuOpen.value
}

// 菜单打开后焦点移入第一项，Esc 关闭并回到汉堡按钮（WCAG 2.1.2 / 2.4.3）
const mobileMenuRef = ref<HTMLElement | null>(null)
const menuButtonRef = ref<HTMLButtonElement | null>(null)

watch(isMobileMenuOpen, (open) => {
  if (open) {
    nextTick(() => mobileMenuRef.value?.querySelector('a')?.focus())
    window.addEventListener('keydown', onMenuKeydown)
  } else {
    window.removeEventListener('keydown', onMenuKeydown)
  }
})

const onMenuKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    isMobileMenuOpen.value = false
    menuButtonRef.value?.focus()
  }
}

onUnmounted(() => window.removeEventListener('keydown', onMenuKeydown))

watch(() => route.path, () => {
  isMobileMenuOpen.value = false
})
</script>

<template>
  <!-- 移动端保持静态流（md 起再粘性吸顶）：WebKit 在用户点击交互后会冻结贴顶 sticky 全宽栏的
       fixedContainerEdges 采样色直到刷新（Page::canSampleTopFixedContainerEdge），进而短路掉
       iOS Safari 顶/底栏对 body 背景的实时跟随；桌面端保留吸顶与毛玻璃。 -->
  <nav aria-label="主导航" class="site-nav relative md:sticky md:top-0 z-50">
    <!-- 移动端使用纯色背景（仅桌面端启用毛玻璃），避免 iOS Safari 对 sticky + backdrop-filter 缓存旧色调 -->
    <div class="site-nav-bar bg-[var(--page-bg)] md:bg-[var(--nav-bg)] md:backdrop-blur-md">
      <div :class="isFullWidth ? 'mx-auto w-full max-w-[112.5rem] px-3 sm:px-6' : 'container mx-auto max-w-6xl px-4 sm:px-6'">
      <div class="flex items-center justify-between h-14">
        <!-- 品牌即返回首页入口：字号配色与导航项一致（text-sm + 同套颜色变量）。
             内容页用导航「当前项」的主题色 + 左箭头强调回去的引导 -->
        <NuxtLink
          to="/"
          class="inline-flex items-center gap-1 text-sm font-bold transition-colors"
          :class="isFullWidth
            ? 'text-[var(--txt-90)] hover:text-[var(--primary)]'
            : 'text-[var(--primary)] hover:opacity-80'"
          :aria-label="isFullWidth ? undefined : '返回首页'"
        >
          <Icon
            v-if="!isFullWidth"
            name="mdi:arrow-left"
            class="w-4 h-4"
            aria-hidden="true"
          />
          Niina's Blog
        </NuxtLink>

        <!-- Desktop navigation -->
        <div class="hidden md:flex items-center space-x-5">
          <NuxtLink
            v-for="item in navItems"
            :key="item.path"
            :to="item.path"
            class="text-sm transition-colors"
            :aria-current="isActive(item.path) ? 'page' : undefined"
            :class="isActive(item.path)
              ? 'text-[var(--primary)] font-bold'
              : 'text-[var(--txt-30)] hover:text-[var(--txt-90)]'"
          >
            {{ item.name }}
          </NuxtLink>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--line-color)] text-xs text-[var(--txt-30)] hover:text-[var(--txt-90)] hover:border-[var(--line-strong)] transition-colors"
            aria-label="搜索文章"
            title="搜索文章 (⌘K)"
            @click="openSearch"
          >
            <Icon name="mdi:magnify" class="w-3.5 h-3.5" aria-hidden="true" />
            <kbd class="font-sans text-[11px]">⌘K</kbd>
          </button>
          <ColorModeSwitch />
        </div>

        <!-- Mobile controls -->
        <div class="md:hidden flex items-center space-x-2">
          <button
            type="button"
            class="inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--txt-30)] hover:text-[var(--txt-90)] hover:bg-[var(--panel-bg-hover)] transition-all"
            aria-label="搜索文章"
            @click="openSearch"
          >
            <Icon name="mdi:magnify" class="w-4 h-4" aria-hidden="true" />
          </button>
          <ColorModeSwitch />
          <button
            ref="menuButtonRef"
            @click="toggleMobileMenu"
            class="p-2 text-[var(--txt-30)]"
            aria-label="菜单"
            :aria-expanded="isMobileMenuOpen"
            aria-controls="mobile-menu"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>
      </div>
    </div>

    <!-- Mobile menu -->
    <div
      v-if="isMobileMenuOpen"
      id="mobile-menu"
      ref="mobileMenuRef"
      class="md:hidden bg-[var(--card-bg)] border-t border-[var(--line-color)]"
    >
      <NuxtLink
        v-for="item in navItems"
        :key="item.path"
        :to="item.path"
        class="block px-4 py-3 text-sm transition-colors"
        :aria-current="isActive(item.path) ? 'page' : undefined"
        :class="isActive(item.path)
          ? 'text-[var(--primary)] font-bold bg-[var(--panel-bg)]'
          : 'text-[var(--txt-30)] hover:text-[var(--txt-90)]'"
        @click="isMobileMenuOpen = false"
      >
        {{ item.name }}
      </NuxtLink>
      </div>
    </div>
  </nav>
</template>
