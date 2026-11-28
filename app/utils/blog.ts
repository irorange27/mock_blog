import type { Post } from '~/types/post'

/**
 * 把路由的 catch-all 参数归一成文章 slug。
 *
 * /posts/foo 与 /posts/foo/ 分别解析成 'foo' 与 'foo/'，而 Worker 的 isValidSlug
 * 只认前者——带收尾斜杠会被判非法（400）。评论读写都吃这个值，
 * 所以统一在这里去掉收尾斜杠，页面里不再各写一份。
 */
export const normalizeSlug = (param: string | string[] | undefined | null): string => {
  const raw = Array.isArray(param) ? param.join('/') : param ?? ''
  return raw.replace(/\/+$/, '')
}

export interface PostDateLike {
  date: string
  updated?: string | null
}

/**
 * 将日期字符串解析为 Date（兼容 "YYYY-MM-DD HH:mm:ss" 在 Safari 下的解析）
 */
export const parseDate = (date: string | Date): Date => {
  if (date instanceof Date) return date
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(date) ? date.replace(' ', 'T') : date
  return new Date(normalized)
}

/**
 * 将原始文章数据规范化为 Post 类型
 */
export const normalizePost = (post: Record<string, unknown>): Post => {
  const date = (post.date as string) || new Date().toISOString()
  const rawUpdated = typeof post.updated === 'string' ? post.updated.trim() : ''
  return {
    path: (post.path as string) || '',
    draft: (post.draft as boolean) || false,
    categories: (post.categories as string) || '默认',
    tags: Array.isArray(post.tags) ? (post.tags as string[]) : [],
    date,
    updated: rawUpdated || date,
    title: (post.title as string) || 'Untitled',
    description: (post.description as string) || '',
    body: post.body as Post['body'],
  }
}

/**
 * 获取文章用于排序与归档的生效时间（优先更新时间，缺省回退到创建时间）
 */
export const getPostSortDate = (post: PostDateLike): string =>
  post.updated || post.date

/**
 * 按更新时间倒序比较两篇文章；更新时间相同时回退到创建时间倒序
 */
export const comparePostsByUpdated = (a: PostDateLike, b: PostDateLike): number => {
  const diff = parseDate(getPostSortDate(b)).getTime() - parseDate(getPostSortDate(a)).getTime()
  if (diff !== 0) return diff
  return parseDate(b.date).getTime() - parseDate(a.date).getTime()
}

/**
 * 格式化日期
 */
export const formatDate = (date: string | Date | null | undefined, locale: string = 'zh-CN'): string => {
  if (!date) return ''

  const dateObj = parseDate(date)

  try {
    return dateObj.toLocaleDateString(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
  } catch (error) {
    console.error('Error formatting date:', error)
    return ''
  }
}

/**
 * 判断文章是否有区别于创建日期的更新时间（同一天的更新不重复展示日期）
 */
export const isPostUpdated = (post: PostDateLike | null | undefined): boolean => {
  if (!post?.updated || !post.date || post.updated === post.date) return false
  return formatDate(post.updated) !== formatDate(post.date)
}

/**
 * 获取日期的天数
 */
export const formatDay = (date: string | Date | null | undefined, locale: string = 'zh-CN'): string => {
  if (!date) return ''

  const dateObj = parseDate(date)

  try {
    return dateObj.toLocaleDateString(locale, {
      day: 'numeric'
    })
  } catch (error) {
    console.error('Error formatting day:', error)
    return ''
  }
}

/**
 * 按年月分组文章，整体按更新时间倒序（最新在最上）。
 *
 * 不用对象做分组结果：年/月是整数型字符串键，JS 规范规定这类键
 * 恒按数值升序枚举，无法体现倒序，所以返回有序数组。
 */
export interface MonthGroup {
  month: string
  posts: Post[]
}

export interface YearGroup {
  year: string
  months: MonthGroup[]
}

export const groupPostsByYearAndMonth = (posts: Post[]): YearGroup[] => {
  const grouped: Record<string, Record<string, Post[]>> = {}

  posts.forEach(post => {
    const sortDate = getPostSortDate(post)
    if (!sortDate) return

    const date = parseDate(sortDate)
    const year = date.getFullYear().toString()
    const month = (date.getMonth() + 1).toString()

    if (!grouped[year]) {
      grouped[year] = {}
    }

    if (!grouped[year][month]) {
      grouped[year][month] = []
    }

    grouped[year][month].push(post)
  })

  return Object.entries(grouped)
    .sort(([a], [b]) => Number(b) - Number(a))
    .map(([year, months]) => ({
      year,
      months: Object.entries(months)
        .sort(([a], [b]) => Number(b) - Number(a))
        .map(([month, list]) => ({
          month,
          posts: list.sort(comparePostsByUpdated),
        })),
    }))
}
