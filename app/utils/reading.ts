import type { MasteryLevel, ReadingItem } from '~/types/reading'

export const READING_CATEGORY_NAME = '最近阅读'

export const FEYNMAN_TEMPLATE = `### 核心观点
- 

### 用自己的话讲明白（原理与类比）


### 反直觉或启发
- `

export interface MasteryMeta {
  value: MasteryLevel
  label: string
  hint: string
}

export const MASTERY_OPTIONS: MasteryMeta[] = [
  { value: 'teachable', label: '可复述', hint: '能用大白话讲给别人听懂' },
  { value: 'solid', label: '已消化', hint: '核心脉络已经理顺' },
  { value: 'spark', label: '待重读', hint: '初识灵感，值得回头再啃' },
]

export const MASTERY_MAP: Record<MasteryLevel, MasteryMeta> = {
  teachable: MASTERY_OPTIONS[0]!,
  solid: MASTERY_OPTIONS[1]!,
  spark: MASTERY_OPTIONS[2]!,
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false
  try {
    const u = new URL(raw)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function formatReadingDate(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return ''
  try {
    return new Date(timestamp).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  } catch {
    return ''
  }
}

export function formatReadingDateTime(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return ''
  const d = new Date(timestamp)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export type MathRenderer = (expr: string, displayMode: boolean) => string

export interface RenderMarkdownOptions {
  renderMath?: MathRenderer | null
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderMathFragment(expr: string, displayMode: boolean, renderMath?: MathRenderer | null): string {
  const cleaned = expr.trim()
  if (!cleaned) return ''
  if (renderMath) {
    try {
      return renderMath(cleaned, displayMode)
    } catch {
      // KaTeX 失败时回退到安全转义代码展示
    }
  }
  const safe = escapeHtml(cleaned)
  return displayMode
    ? `<div class="my-2.5 px-3 py-2 rounded-lg bg-[var(--pre-bg)] text-[var(--pre-fg)] text-xs font-mono overflow-x-auto text-center">${safe}</div>`
    : `<code class="px-1 py-0.5 rounded bg-[var(--inline-code-bg)] text-[0.9em] font-mono">${safe}</code>`
}

/**
 * 探测文本中是否包含 LaTeX 数学公式（忽略代码块与行内代码中的 `$`）。
 */
export function hasMathSyntax(text: string | null | undefined): boolean {
  if (!text) return false
  const stripped = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]+`/g, ' ')
    .replace(/\\\$/g, ' ')

  return (
    /\$\$[\s\S]+?\$\$/.test(stripped)
    || /\\\[[\s\S]+?\\\]/.test(stripped)
    || /\\\([^)\n]+?\\\)/.test(stripped)
    || /(?<!\$)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$(?!\$)/.test(stripped)
  )
}

/**
 * 渲染行内 Markdown + 数学公式（先抽离行内代码与数学公式，再转义正文，链接只放行 http/https）。
 */
function renderInline(raw: string, renderMath?: MathRenderer | null): string {
  const codeSlots: string[] = []
  const mathSlots: string[] = []

  // 1. 先抽出行内代码段，避免代码里的 $ / * / [] 被误解析
  let text = raw.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    const idx = codeSlots.length
    codeSlots.push(`<code class="px-1.5 py-0.5 rounded bg-[var(--inline-code-bg)] text-[0.9em] font-mono">${escapeHtml(code)}</code>`)
    return `\u0000CODE${idx}\u0000`
  })

  // 2. 保护转义美元符号 \$
  text = text.replace(/\\\$/g, '\u0000DOLLAR\u0000')

  // 3. 抽出行内公式（$$...$$、\(...\)、$...$），直接把原始 LaTeX 交给 KaTeX
  const pushMath = (expr: string, displayMode: boolean) => {
    const idx = mathSlots.length
    mathSlots.push(renderMathFragment(expr, displayMode, renderMath))
    return `\u0000MATH${idx}\u0000`
  }

  text = text.replace(/\$\$([^$\n]+?)\$\$/g, (_m, expr: string) => pushMath(expr, true))
  text = text.replace(/\\\((.+?)\\\)/g, (_m, expr: string) => pushMath(expr, false))
  text = text.replace(
    /(?<!\$)\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\$)/g,
    (_m, expr: string) => pushMath(expr, false),
  )

  // 4. 转义剩余正文 HTML
  text = escapeHtml(text)

  // 5. Markdown 链接 [label](url)：只允许 http/https
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
    const decodedUrl = url.replace(/&amp;/g, '&')
    if (!isSafeHttpUrl(decodedUrl)) return label
    const safeHref = escapeHtml(decodedUrl)
    return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-[var(--primary)] underline underline-offset-2 hover:opacity-80">${label}</a>`
  })

  // 6. 粗体与斜体
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong class="font-semibold text-[var(--txt-90)]">$1</strong>')
  text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>')

  // 7. 还原美元符、行内代码与数学公式
  text = text.replace(/\u0000DOLLAR\u0000/g, '$')
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => codeSlots[Number(idx)] ?? '')
  text = text.replace(/\u0000MATH(\d+)\u0000/g, (_m, idx: string) => mathSlots[Number(idx)] ?? '')
  return text
}

/** 渲染带换行的轻量行内文本（供 TL;DR 与单段说明渲染行内公式/加粗/代码） */
export function renderSafeInline(text: string, options: RenderMarkdownOptions = {}): string {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ''
  return normalized
    .split('\n')
    .map(line => renderInline(line, options.renderMath))
    .join('<br>')
}

/**
 * 轻量安全 Markdown + LaTeX 数学公式渲染器（供费曼阅读笔记展示，无 XSS 风险）。
 * 支持：标题（## / ###）、段落、无序/有序列表、引用块、围栏代码块、
 * 块级公式（$$...$$ / \[...\]）、行内公式（$...$ / \(...\)）、加粗/斜体/行内代码/安全链接。
 */
export function renderSafeMarkdown(markdown: string, options: RenderMarkdownOptions = {}): string {
  const normalized = markdown.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ''

  const renderMath = options.renderMath
  const lines = normalized.split('\n')
  const blocks: string[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]!

    // 空行跳过
    if (!line.trim()) {
      i++
      continue
    }

    // 围栏代码块
    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i]!.trimStart().startsWith('```')) {
        codeLines.push(lines[i]!)
        i++
      }
      if (i < lines.length) i++
      blocks.push(
        `<pre class="my-2.5 p-3 rounded-lg bg-[var(--pre-bg)] text-[var(--pre-fg)] text-xs overflow-x-auto leading-relaxed"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`,
      )
      continue
    }

    // 块级数学公式：$$...$$（单行或多行）
    const trimmed = line.trim()
    if (trimmed.startsWith('$$')) {
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const expr = trimmed.slice(2, -2)
        blocks.push(renderMathFragment(expr, true, renderMath))
        i++
        continue
      }
      const mathLines: string[] = []
      const rest = trimmed.slice(2).trim()
      if (rest) mathLines.push(rest)
      i++
      while (i < lines.length) {
        const cur = lines[i]!.trim()
        if (cur.endsWith('$$')) {
          const before = cur.slice(0, -2).trim()
          if (before) mathLines.push(before)
          i++
          break
        }
        mathLines.push(lines[i]!)
        i++
      }
      blocks.push(renderMathFragment(mathLines.join('\n'), true, renderMath))
      continue
    }

    // 块级数学公式：\[...\]（单行或多行）
    if (trimmed.startsWith('\\[')) {
      if (trimmed.length > 4 && trimmed.endsWith('\\]')) {
        const expr = trimmed.slice(2, -2)
        blocks.push(renderMathFragment(expr, true, renderMath))
        i++
        continue
      }
      const mathLines: string[] = []
      const rest = trimmed.slice(2).trim()
      if (rest) mathLines.push(rest)
      i++
      while (i < lines.length) {
        const cur = lines[i]!.trim()
        if (cur.endsWith('\\]')) {
          const before = cur.slice(0, -2).trim()
          if (before) mathLines.push(before)
          i++
          break
        }
        mathLines.push(lines[i]!)
        i++
      }
      blocks.push(renderMathFragment(mathLines.join('\n'), true, renderMath))
      continue
    }

    // 标题（统一渲染为 h4，避免破坏卡片内 h2/h3 的文档大纲层级）
    const headingMatch = line.match(/^#{1,6}\s+(.+)$/)
    if (headingMatch) {
      blocks.push(`<h4 class="text-sm font-bold text-[var(--txt-90)] mt-3.5 mb-1.5 first:mt-0">${renderInline(headingMatch[1]!.trim(), renderMath)}</h4>`)
      i++
      continue
    }

    // 引用块
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i]!)) {
        quoteLines.push(lines[i]!.replace(/^\s*>\s?/, ''))
        i++
      }
      blocks.push(
        `<blockquote class="my-2.5 pl-3 border-l-2 border-[var(--line-strong)] text-[var(--txt-50)] italic">${quoteLines.map(l => renderInline(l, renderMath)).join('<br>')}</blockquote>`,
      )
      continue
    }

    // 无序列表
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]!)) {
        items.push(`<li>${renderInline(lines[i]!.replace(/^\s*[-*+]\s+/, '').trim(), renderMath)}</li>`)
        i++
      }
      blocks.push(`<ul class="my-2 pl-5 list-disc space-y-1">${items.join('')}</ul>`)
      continue
    }

    // 有序列表
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i]!)) {
        items.push(`<li>${renderInline(lines[i]!.replace(/^\s*\d+\.\s+/, '').trim(), renderMath)}</li>`)
        i++
      }
      blocks.push(`<ol class="my-2 pl-5 list-decimal space-y-1">${items.join('')}</ol>`)
      continue
    }

    // 普通段落
    const paraLines: string[] = []
    while (
      i < lines.length
      && lines[i]!.trim()
      && !lines[i]!.trimStart().startsWith('```')
      && !lines[i]!.trim().startsWith('$$')
      && !lines[i]!.trim().startsWith('\\[')
      && !/^#{1,6}\s+/.test(lines[i]!)
      && !/^\s*>\s?/.test(lines[i]!)
      && !/^\s*[-*+]\s+/.test(lines[i]!)
      && !/^\s*\d+\.\s+/.test(lines[i]!)
    ) {
      paraLines.push(lines[i]!.trim())
      i++
    }
    blocks.push(`<p class="my-2 first:mt-0 last:mb-0 leading-relaxed">${paraLines.map(l => renderInline(l, renderMath)).join('<br>')}</p>`)
  }

  return blocks.join('\n')
}

export interface ReadingMonthGroup {
  key: string
  label: string
  items: ReadingItem[]
}

/** 按「年-月」分组阅读笔记（保留输入顺序，用于长列表时间脉络与月份快筛） */
export function groupReadingsByMonth(items: ReadingItem[]): ReadingMonthGroup[] {
  const map = new Map<string, ReadingMonthGroup>()
  for (const item of items) {
    const ts = item.readAt || item.createdAt
    const d = Number.isFinite(ts) && ts > 0 ? new Date(ts) : new Date()
    const year = d.getFullYear()
    const month = d.getMonth() + 1
    const key = `${year}-${String(month).padStart(2, '0')}`
    const label = `${year} 年 ${month} 月`
    let group = map.get(key)
    if (!group) {
      group = { key, label, items: [] }
      map.set(key, group)
    }
    group.items.push(item)
  }
  return [...map.values()]
}

function yamlQuote(value: string): string {
  return JSON.stringify(value.replace(/\r?\n/g, ' ').trim())
}

function slugifyTitle(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|#%?]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48)
  return cleaned || `reading-${Date.now()}`
}

/**
 * 把单条费曼阅读笔记导出为可直接放进 content/posts/ 的博客 Markdown（含完整 frontmatter）。
 */
export function readingToBlogMarkdown(item: ReadingItem): { filename: string; content: string } {
  const dateStr = formatReadingDateTime(item.readAt || item.createdAt || Date.now())
  const updatedStr = formatReadingDateTime(item.updatedAt || Date.now())
  const slug = `reading-${slugifyTitle(item.title)}`
  const tagsBlock = item.tags.length
    ? `\n${item.tags.map(t => `  - ${yamlQuote(t)}`).join('\n')}`
    : ''

  const sections: string[] = [
    `---`,
    `title: ${yamlQuote(`读《${item.title}》`)}`,
    `date: ${dateStr}`,
    `updated: ${updatedStr}`,
    `path: /posts/${slug}`,
    `categories: ${READING_CATEGORY_NAME}`,
    `tags:${tagsBlock}`,
    `description: ${yamlQuote(item.tldr || item.excerpt.slice(0, 140))}`,
    `draft: true`,
    `---`,
    '',
    `> 原文：[${item.title}](${item.url})${item.siteName ? ` · ${item.siteName}` : ''}${item.author ? ` · ${item.author}` : ''}`,
    `> 费曼掌握度：${MASTERY_MAP[item.mastery]?.label ?? item.mastery}`,
    '',
  ]

  if (item.tldr) {
    sections.push('## 一句话总结', '', item.tldr, '')
  }
  if (item.summary) {
    sections.push('## 费曼笔记', '', item.summary, '')
  }
  if (item.takeaway) {
    sections.push('## Takeaway', '', item.takeaway, '')
  }
  if (item.questions) {
    sections.push('## 还没完全想通的问题', '', item.questions, '')
  }
  if (item.highlights.length) {
    sections.push('## 原文划线摘录', '')
    for (const h of item.highlights) {
      sections.push(`> ${h.text.replace(/\r?\n/g, '\n> ')}`)
      if (h.note) sections.push('', `批注：${h.note}`)
      sections.push('')
    }
  } else if (item.excerpt) {
    sections.push('## 原文摘录', '', `> ${item.excerpt.replace(/\r?\n/g, '\n> ')}`, '')
  }

  return {
    filename: `${slug}.md`,
    content: sections.join('\n').trimEnd() + '\n',
  }
}

/**
 * 批量导出全部阅读笔记为单个 Markdown 归档，便于本地备份与复盘。
 */
export function readingsToBackupMarkdown(items: ReadingItem[]): string {
  const lines: string[] = [
    `# 最近阅读 · 费曼笔记归档`,
    '',
    `导出时间：${formatReadingDateTime(Date.now())}（共 ${items.length} 篇）`,
    '',
  ]

  for (const item of items) {
    lines.push('---', '')
    lines.push(`## [${item.title}](${item.url})`)
    lines.push('')
    const meta = [
      formatReadingDate(item.readAt || item.createdAt),
      item.siteName,
      item.author,
      `掌握度：${MASTERY_MAP[item.mastery]?.label ?? item.mastery}`,
      item.status === 'inbox' ? '状态：待整理' : '',
      item.tags.length ? `标签：${item.tags.join(', ')}` : '',
    ].filter(Boolean)
    lines.push(`_${meta.join(' · ')}_`, '')

    if (item.tldr) {
      lines.push(`**一句话概括**：${item.tldr}`, '')
    }
    if (item.summary) {
      lines.push(item.summary, '')
    }
    if (item.takeaway) {
      lines.push('**Takeaway**：', '', item.takeaway, '')
    }
    if (item.questions) {
      lines.push(`**待深挖问题**：${item.questions}`, '')
    }
    if (item.highlights.length) {
      lines.push('**原文划线**：', '')
      for (const h of item.highlights) {
        lines.push(`> ${h.text.replace(/\r?\n/g, '\n> ')}`)
        if (h.note) lines.push(`> — _${h.note}_`)
        lines.push('')
      }
    }
  }

  return lines.join('\n').trimEnd() + '\n'
}
