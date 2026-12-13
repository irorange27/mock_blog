<script setup lang="ts">
const currentYear = new Date().getFullYear()

// 只有首页挂侧栏（Profile + 动态）；文章页与其余页面都是单列，专注内容
const route = useRoute()
const hasSidebar = computed(() => route.path === '/')

// 站内搜索组件本身按需懒加载（点击搜索或按下 ⌘K/Ctrl+K 时才下载 SiteSearch + 分词/BM25 引擎）
const { isOpen: isSearchOpen, open: openSearch, close: closeSearch } = useSiteSearch()
const onGlobalKeydown = (e: KeyboardEvent) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (isSearchOpen.value) closeSearch()
    else openSearch()
  }
}
onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKeydown))
</script>

<template>
  <!-- 不要在这里加 overflow-hidden：它会让容器成为 sticky 后代的滚动容器，破坏全站 position:sticky（横向溢出已由 html 的 overflow-x:hidden 处理）。
       页面底色不挂这里：div 上的 100% 只覆盖文档本身，iOS 橡皮筋滚动会露白底，见 main.css 的 html 背景 -->
  <div class="app-shell min-h-dvh">
    <!-- 跳过导航直达主内容（WCAG 2.4.1）：默认不可见，键盘聚焦时显示 -->
    <a
      href="#main-content"
      class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[var(--btn-solid-bg)] focus:text-[var(--btn-solid-fg)]"
    >跳到主内容</a>
    <SiteNav />
    <!-- 首页跟随视口，但视口大于 1800px 时整体限宽 112.5rem 居中；其余页面保持 container 宽度 -->
    <main id="main-content" tabindex="-1" :class="hasSidebar
      ? 'mx-auto w-full max-w-[112.5rem] px-3 sm:px-6 py-6 sm:py-10'
      : 'container mx-auto max-w-7xl px-3 sm:px-6 py-6 sm:py-10'">
      <!-- 移动端：正文上方放紧凑版博主资料；首页时最近动态与最近阅读也在这里 -->
      <div class="lg:hidden mb-5">
        <AuthorProfile
          avatar="/avatar.webp"
          github="https://github.com/irorange27"
          name="Niina"
          compact
        />
        <RecentMoments v-if="hasSidebar" class="mt-6" />
        <RecentReadings v-if="hasSidebar" class="mt-6" />
      </div>

      <!-- 只有首页是侧栏 + 正文双栏（1 : φ≈1.618 黄金分割，fr 弹性不写死像素）；其余页面单列居中 -->
      <div :class="hasSidebar
        ? 'grid grid-cols-1 lg:grid-cols-[1fr_1.618fr] gap-8 lg:gap-12'
        : 'flex justify-center'">
        <aside v-if="hasSidebar" aria-label="侧栏" class="order-2 lg:order-1">
          <div class="space-y-6 lg:sticky lg:top-20">
            <div class="hidden lg:block">
              <AuthorProfile
                avatar="/avatar.webp"
                github="https://github.com/irorange27"
                name="Niina"
              />
            </div>
            <!-- 移动端的最近动态在上面渲染过了，这里只在桌面端显示，避免重复 -->
            <div class="hidden lg:block">
              <RecentMoments />
            </div>
            <!-- 最近阅读速览：与「动态」一致，始终在桌面侧栏展示入口与最新笔记 -->
            <div class="hidden lg:block">
              <RecentReadings />
            </div>
          </div>
        </aside>

        <!-- min-w-0：1fr 栅格列默认的最小尺寸是 min-content，而行间公式是 nowrap 的长行，
             不收缩就会把正文列整个顶宽、越过 max-w-6xl 撞上右侧固定目录。允许收缩后，
             列宽只由断点决定，超宽内容各自在列内滚动（见 main.css 的 .katex-display） -->
        <!-- paper：非首页的内容页不套卡片，纸面平铺（见 main.css 的 .paper）；
             max-w-2xl 约束阅读宽度（接近纸质书版心） -->
        <div :class="hasSidebar ? 'order-1 lg:order-2 min-w-0' : 'paper w-full max-w-2xl min-w-0'">
          <slot />
        </div>
      </div>
    </main>

    <!-- 移动端滚到底时底部预留给悬浮返回顶部按钮的空间，避免挡住页脚交互 -->
    <footer class="pt-6 pb-20 md:py-8 mt-4">
      <div :class="[
        hasSidebar ? 'mx-auto w-full max-w-[112.5rem] px-3 sm:px-6' : 'container mx-auto max-w-7xl px-4',
        'flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-3 gap-y-2 text-[var(--txt-30)] text-xs sm:text-sm',
      ]">
        <span>&copy; 2024 - {{ currentYear }} Niina's Blog</span>
        <span aria-hidden="true">·</span>
        <a href="/rss.xml" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 hover:text-[var(--txt-50)] transition-colors" aria-label="RSS 订阅（新窗口打开）">
          <Icon name="mdi:rss" class="w-3.5 h-3.5" aria-hidden="true" />
          <span>RSS</span>
        </a>
        <!-- 移动端顶栏非吸顶，在非首页页脚同行附带返回主页药丸 -->
        <NuxtLink
          v-if="!hasSidebar"
          to="/"
          class="md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--panel-bg)] text-[var(--txt-75)] border border-[var(--line-color)] hover:bg-[var(--panel-bg-hover)] hover:text-[var(--primary)] transition-colors"
        >
          <Icon name="mdi:arrow-left" class="w-3.5 h-3.5" aria-hidden="true" />
          <span>返回主页</span>
        </NuxtLink>
      </div>
    </footer>

    <ClientOnly>
      <!-- 代码增强与图片灯箱只在内容页（非首页）挂载并按需拆包，避免拖慢首页首屏 JS 加载与水合 -->
      <template v-if="!hasSidebar">
        <LazyCodeCopy />
        <LazyCodeRunner />
        <LazyCodeFold />
        <LazyImageLightbox />
      </template>
      <LazySiteSearch v-if="isSearchOpen" />
      <BackToTop />
    </ClientOnly>
  </div>
</template>
