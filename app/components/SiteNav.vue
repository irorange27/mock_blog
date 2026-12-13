<script setup lang="ts">
const route = useRoute()
const { open: openSearch } = useSiteSearch()

// 首页内容铺满视口（见 default.vue），导航随之去掉 max-w；其余页面保持 container
const isFullWidth = computed(() => route.path === '/')
const READING_PATH = '/categories/最近阅读'

const navItems = [
  { name: '首页', path: '/' },
  { name: '最近阅读', path: READING_PATH },
  { name: '分类', path: '/categories' },
  { name: '归档', path: '/archives' },
  { name: '友链', path: '/links' },
  { name: '关于', path: '/about' },
  // 只在 dev 出现。用 import.meta.env.DEV 而不是 import.meta.dev：后者在客户端是
  // undefined（Vite 只注入 import.meta.env），SSR 时为 true，于是首屏 HTML 带着这一项、
  // 水合后又被丢掉，看起来就是“闪一下就消失”。
  ...(import.meta.env.DEV ? [{ name: '草稿', path: '/drafts' }] : []),
]

const decodedRoutePath = computed(() => {
  try {
    return decodeURIComponent(route.path)
  } catch {
    return route.path
  }
})

const isActive = (path: string) => {
  const current = decodedRoutePath.value
  if (path === '/') return current === '/'
  if (path === '/categories') {
    return current.startsWith('/categories') && !current.startsWith(READING_PATH)
  }
  return current.startsWith(path)
}

// 窄屏单行放不下全部入口时，除「首页」外全部收进「分类 ▾」下拉里；把「全部分类」置顶，其余紧随其后
const collapsedNavItems = computed(() => {
  const others = navItems
    .filter(item => item.path !== '/')
    .map(item => ({
      ...item,
      label: item.path === '/categories' ? '全部分类' : item.name,
    }))
  const catIdx = others.findIndex(item => item.path === '/categories')
  if (catIdx > 0) {
    const [cat] = others.splice(catIdx, 1)
    others.unshift(cat!)
  }
  return others
})
const isCategoryMenuActive = computed(() =>
  collapsedNavItems.value.some(item => isActive(item.path)),
)

const isCategoryMenuOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)
const dropdownButtonRef = ref<HTMLButtonElement | null>(null)

const onDocumentPointerDown = (e: PointerEvent) => {
  if (!dropdownRef.value?.contains(e.target as Node)) {
    isCategoryMenuOpen.value = false
  }
}

const onDocumentKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    isCategoryMenuOpen.value = false
    dropdownButtonRef.value?.focus()
  }
}

watch(isCategoryMenuOpen, (open) => {
  if (open) {
    window.addEventListener('pointerdown', onDocumentPointerDown)
    window.addEventListener('keydown', onDocumentKeydown)
  } else {
    window.removeEventListener('pointerdown', onDocumentPointerDown)
    window.removeEventListener('keydown', onDocumentKeydown)
  }
})

onUnmounted(() => {
  window.removeEventListener('pointerdown', onDocumentPointerDown)
  window.removeEventListener('keydown', onDocumentKeydown)
})

watch(() => route.path, () => {
  isCategoryMenuOpen.value = false
})
</script>

<template>
  <!-- 移动端保持静态流（md 起再粘性吸顶）：WebKit 在用户点击交互后会冻结贴顶 sticky 全宽栏的
       fixedContainerEdges 采样色直到刷新（Page::canSampleTopFixedContainerEdge），进而短路掉
       iOS Safari 顶/底栏对 body 背景的实时跟随；桌面端保留吸顶与毛玻璃。 -->
  <nav aria-label="主导航" class="site-nav relative md:sticky md:top-0 z-50">
    <!-- 移动端使用纯色背景（仅桌面端启用毛玻璃），避免 iOS Safari 对 sticky + backdrop-filter 缓存旧色调 -->
    <div class="site-nav-bar bg-[var(--page-bg)] md:bg-[var(--nav-bg)] md:backdrop-blur-md">
      <div :class="isFullWidth ? 'mx-auto w-full max-w-[112.5rem] px-3 sm:px-6' : 'container mx-auto max-w-6xl px-3 sm:px-6'">
        <!-- 单行三栏布局：品牌左置，非功能性页面导航居中（窄屏收进分类下拉），功能性操作靠右 -->
        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 md:gap-4 h-14">
          <!-- 品牌即返回首页入口：字号配色与导航项一致（text-sm + 同套颜色变量）。
               内容页用导航「当前项」的主题色 + 左箭头强调回去的引导 -->
          <NuxtLink
            to="/"
            class="inline-flex items-center gap-1 text-sm font-bold transition-colors justify-self-start whitespace-nowrap"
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

          <!-- 桌面端居中：完整页面栏目导航 -->
          <div class="hidden md:flex items-center justify-center space-x-5 justify-self-center">
            <NuxtLink
              v-for="item in navItems"
              :key="item.path"
              :to="item.path"
              class="text-sm transition-colors whitespace-nowrap"
              :aria-current="isActive(item.path) ? 'page' : undefined"
              :class="isActive(item.path)
                ? 'text-[var(--primary)] font-bold'
                : 'text-[var(--txt-30)] hover:text-[var(--txt-90)]'"
            >
              {{ item.name }}
            </NuxtLink>
          </div>

          <!-- 移动端 / 窄屏居中：精简为「首页」+「分类 ▾」，其余栏目收进下拉菜单 -->
          <div class="flex md:hidden items-center justify-center gap-3 justify-self-center">
            <NuxtLink
              to="/"
              class="text-sm transition-colors whitespace-nowrap"
              :aria-current="isActive('/') ? 'page' : undefined"
              :class="isActive('/')
                ? 'text-[var(--primary)] font-bold'
                : 'text-[var(--txt-30)] hover:text-[var(--txt-90)]'"
            >
              首页
            </NuxtLink>

            <div ref="dropdownRef" class="relative">
              <button
                ref="dropdownButtonRef"
                type="button"
                class="inline-flex items-center gap-0.5 text-sm transition-colors whitespace-nowrap"
                aria-controls="nav-category-dropdown"
                :aria-expanded="isCategoryMenuOpen"
                :class="isCategoryMenuActive || isCategoryMenuOpen
                  ? 'text-[var(--primary)] font-bold'
                  : 'text-[var(--txt-30)] hover:text-[var(--txt-90)]'"
                @click="isCategoryMenuOpen = !isCategoryMenuOpen"
              >
                <span>分类</span>
                <Icon
                  name="mdi:chevron-down"
                  class="w-4 h-4 transition-transform duration-150"
                  :class="isCategoryMenuOpen ? 'rotate-180' : ''"
                  aria-hidden="true"
                />
              </button>

              <div
                v-if="isCategoryMenuOpen"
                id="nav-category-dropdown"
                class="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-36 rounded-lg bg-[var(--card-bg)] border border-[var(--line-color)] shadow-lg py-1.5 z-50"
              >
                <ul>
                  <li
                    v-for="(item, index) in collapsedNavItems"
                    :key="item.path"
                    :class="index === 1 ? 'mt-1 pt-1 border-t border-[var(--line-color)]' : ''"
                  >
                    <NuxtLink
                      :to="item.path"
                      class="block px-3.5 py-2 text-sm transition-colors"
                      :aria-current="isActive(item.path) ? 'page' : undefined"
                      :class="isActive(item.path)
                        ? 'text-[var(--primary)] font-bold bg-[var(--panel-bg)]'
                        : 'text-[var(--txt-75)] hover:text-[var(--txt-90)] hover:bg-[var(--panel-bg-hover)]'"
                      @click="isCategoryMenuOpen = false"
                    >
                      {{ item.label }}
                    </NuxtLink>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <!-- 功能性控件靠右：双端统一样式的搜索触发器 + 明暗切换 -->
          <div class="flex items-center space-x-1.5 sm:space-x-2 justify-self-end">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--line-color)] text-xs text-[var(--txt-30)] hover:text-[var(--txt-90)] hover:border-[var(--line-strong)] transition-colors whitespace-nowrap"
              aria-label="搜索文章"
              title="搜索文章 (⌘K)"
              @click="openSearch"
            >
              <Icon name="mdi:magnify" class="w-3.5 h-3.5" aria-hidden="true" />
              <span class="md:hidden">搜索</span>
              <kbd class="hidden md:inline font-sans text-[11px]">⌘K</kbd>
            </button>
            <ColorModeSwitch />
          </div>
        </div>
      </div>
    </div>
  </nav>
</template>
