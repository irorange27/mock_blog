<script setup lang="ts">
import { buildProfilePageJsonLd, SITE_DESCRIPTION } from '~/utils/seo'

usePageSeo({
  title: "关于我 | Niina's Blog",
  description: SITE_DESCRIPTION,
  path: '/about',
  ogType: 'profile',
  jsonLd: buildProfilePageJsonLd(),
})

const { data: page } = await useAsyncData('about-page', () =>
  queryCollection('about').path('/about').first()
)
</script>

<template>
  <div class="card-base p-4 sm:p-8">
    <ContentRenderer v-if="page" :value="page" class="prose max-w-none" />
  </div>
</template>
