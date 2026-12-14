import {
  buildCanonicalUrl,
  DEFAULT_OG_IMAGE,
  SITE_AUTHOR,
  SITE_DESCRIPTION,
  SITE_NAME,
  toIsoDate,
} from '~/utils/seo'

type MaybeGetter<T> = T | (() => T)

function resolveGetter<T>(value: MaybeGetter<T>): T {
  return typeof value === 'function' ? (value as () => T)() : value
}

export interface PageSeoOptions {
  title: MaybeGetter<string>
  description?: MaybeGetter<string | undefined>
  /** 若省略则默认取当前 route.path */
  path?: MaybeGetter<string>
  ogTitle?: MaybeGetter<string | undefined>
  ogType?: 'website' | 'article' | 'profile'
  image?: MaybeGetter<string | undefined>
  robots?: MaybeGetter<string | undefined>
  article?: {
    publishedTime?: MaybeGetter<string | null | undefined>
    modifiedTime?: MaybeGetter<string | null | undefined>
    section?: MaybeGetter<string | null | undefined>
    tags?: MaybeGetter<string[] | undefined>
  }
  jsonLd?: MaybeGetter<Record<string, unknown> | null | undefined>
}

export function usePageSeo(options: PageSeoOptions) {
  const route = useRoute()

  const canonicalUrl = computed(() =>
    buildCanonicalUrl(options.path ? resolveGetter(options.path) : route.path),
  )

  const resolvedTitle = computed(() => resolveGetter(options.title))
  const resolvedOgTitle = computed(() =>
    (options.ogTitle ? resolveGetter(options.ogTitle) : undefined) || resolvedTitle.value,
  )
  const resolvedDescription = computed(() =>
    (options.description ? resolveGetter(options.description) : undefined) || SITE_DESCRIPTION,
  )
  const resolvedImage = computed(() =>
    (options.image ? resolveGetter(options.image) : undefined) || DEFAULT_OG_IMAGE,
  )

  useSeoMeta({
    title: () => resolvedTitle.value,
    description: () => resolvedDescription.value,
    author: SITE_AUTHOR,
    robots: () => (options.robots ? resolveGetter(options.robots) : undefined),
    ogSiteName: SITE_NAME,
    ogLocale: 'zh_CN',
    ogType: options.ogType ?? 'website',
    ogUrl: () => canonicalUrl.value,
    ogTitle: () => resolvedOgTitle.value,
    ogDescription: () => resolvedDescription.value,
    ogImage: () => resolvedImage.value,
    twitterCard: 'summary',
    twitterTitle: () => resolvedOgTitle.value,
    twitterDescription: () => resolvedDescription.value,
    twitterImage: () => resolvedImage.value,
    ...(options.article
      ? {
          articleAuthor: [SITE_AUTHOR],
          articlePublishedTime: () => toIsoDate(resolveGetter(options.article?.publishedTime)),
          articleModifiedTime: () => toIsoDate(resolveGetter(options.article?.modifiedTime)),
          articleSection: () => resolveGetter(options.article?.section) || undefined,
          articleTag: () => resolveGetter(options.article?.tags) || [],
        }
      : {}),
  })

  useHead(() => {
    const ld = options.jsonLd ? resolveGetter(options.jsonLd) : null
    return {
      link: [
        { rel: 'canonical', href: canonicalUrl.value },
      ],
      ...(ld
        ? {
            script: [
              {
                key: 'ld-json',
                type: 'application/ld+json',
                innerHTML: JSON.stringify(ld),
              },
            ],
          }
        : {}),
    }
  })
}
