export const FEYNMAN_TEMPLATE = `### 核心观点
- 

### 用自己的话讲明白（原理与类比）


### 反直觉或启发
- `

export const MASTERY_LABELS = {
  teachable: '可复述',
  solid: '已消化',
  spark: '待重读',
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(raw)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

function renderInline(raw) {
  const codeSlots = []
  const mathSlots = []
  let text = String(raw).replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeSlots.length
    codeSlots.push(`<code>${escapeHtml(code)}</code>`)
    return `\u0000CODE${idx}\u0000`
  })

  text = text.replace(/\\\$/g, '\u0000DOLLAR\u0000')
  const pushMath = (expr, isBlock) => {
    const idx = mathSlots.length
    mathSlots.push(
      isBlock
        ? `<div class="math-block">${escapeHtml(expr.trim())}</div>`
        : `<span class="math-inline">${escapeHtml(expr.trim())}</span>`,
    )
    return `\u0000MATH${idx}\u0000`
  }

  text = text.replace(/\$\$([^$\n]+?)\$\$/g, (_m, expr) => pushMath(expr, true))
  text = text.replace(/\\\((.+?)\\\)/g, (_m, expr) => pushMath(expr, false))
  text = text.replace(/(?<!\$)\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\$)/g, (_m, expr) => pushMath(expr, false))

  text = escapeHtml(text)

  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
    const decoded = url.replace(/&amp;/g, '&')
    if (!isSafeHttpUrl(decoded)) return label
    return `<a href="${escapeHtml(decoded)}" target="_blank" rel="noopener noreferrer">${label}</a>`
  })

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>')
  text = text.replace(/\u0000DOLLAR\u0000/g, '$')
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codeSlots[Number(idx)] ?? '')
  text = text.replace(/\u0000MATH(\d+)\u0000/g, (_m, idx) => mathSlots[Number(idx)] ?? '')
  return text
}

/** 轻量安全预览渲染（与博客端保持一致，防止 XSS） */
export function renderPreviewMarkdown(markdown) {
  const normalized = String(markdown || '').replace(/\r\n/g, '\n').trim()
  if (!normalized) return '<p class="empty-preview">还没有填写费曼笔记内容。</p>'

  const lines = normalized.split('\n')
  const blocks = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    if (line.trimStart().startsWith('```')) {
      const code = []
      i++
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        code.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }
    const trimmed = line.trim()
    if (trimmed.startsWith('$$')) {
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        blocks.push(`<div class="math-block">${escapeHtml(trimmed.slice(2, -2).trim())}</div>`)
        i++
        continue
      }
      const math = []
      const rest = trimmed.slice(2).trim()
      if (rest) math.push(rest)
      i++
      while (i < lines.length) {
        const cur = lines[i].trim()
        if (cur.endsWith('$$')) {
          const before = cur.slice(0, -2).trim()
          if (before) math.push(before)
          i++
          break
        }
        math.push(lines[i])
        i++
      }
      blocks.push(`<div class="math-block">${escapeHtml(math.join('\n').trim())}</div>`)
      continue
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/)
    if (heading) {
      blocks.push(`<h4>${renderInline(heading[1].trim())}</h4>`)
      i++
      continue
    }
    if (/^\s*>\s?/.test(line)) {
      const q = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        q.push(lines[i].replace(/^\s*>\s?/, ''))
        i++
      }
      blocks.push(`<blockquote>${q.map(renderInline).join('<br>')}</blockquote>`)
      continue
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, '').trim())}</li>`)
        i++
      }
      blocks.push(`<ul>${items.join('')}</ul>`)
      continue
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, '').trim())}</li>`)
        i++
      }
      blocks.push(`<ol>${items.join('')}</ol>`)
      continue
    }
    const para = []
    while (
      i < lines.length
      && lines[i].trim()
      && !lines[i].trimStart().startsWith('```')
      && !lines[i].trim().startsWith('$$')
      && !/^#{1,6}\s+/.test(lines[i])
      && !/^\s*>\s?/.test(lines[i])
      && !/^\s*[-*+]\s+/.test(lines[i])
      && !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i].trim())
      i++
    }
    blocks.push(`<p>${para.map(renderInline).join('<br>')}</p>`)
  }
  return blocks.join('\n')
}

export function formatDateTime(ts = Date.now()) {
  const d = new Date(ts)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** 生成可离线复制或放入 content/posts/ 的费曼阅读 Markdown */
export function buildNoteMarkdown(note) {
  const title = (note.title || '未命名文章').trim()
  const url = (note.url || '').trim()
  const now = formatDateTime(note.readAt || Date.now())
  const slug = `reading-${title.replace(/[\\/:*?"<>|#%?]+/g, '').replace(/\s+/g, '-').slice(0, 48) || Date.now()}`
  const tags = Array.isArray(note.tags) ? note.tags.filter(Boolean) : []
  const tagsBlock = tags.length ? `\n${tags.map(t => `  - ${JSON.stringify(t)}`).join('\n')}` : ''

  const lines = [
    '---',
    `title: ${JSON.stringify(`读《${title}》`)}`,
    `date: ${now}`,
    `updated: ${now}`,
    `path: /posts/${slug}`,
    'categories: 最近阅读',
    `tags:${tagsBlock}`,
    `description: ${JSON.stringify((note.tldr || note.excerpt || '').slice(0, 140))}`,
    'draft: true',
    '---',
    '',
    `> 原文：[${title}](${url})${note.siteName ? ` · ${note.siteName}` : ''}${note.author ? ` · ${note.author}` : ''}`,
    `> 掌握度：${MASTERY_LABELS[note.mastery] || '已消化'}`,
    '',
  ]

  if (note.tldr) lines.push('## 一句话总结', '', note.tldr.trim(), '')
  if (note.summary) lines.push('## 费曼笔记', '', note.summary.trim(), '')
  if (note.takeaway) lines.push('## Takeaway', '', note.takeaway.trim(), '')
  if (note.questions) lines.push('## 待深挖的问题', '', note.questions.trim(), '')

  const highlights = Array.isArray(note.highlights) ? note.highlights : []
  if (highlights.length) {
    lines.push('## 原文划线摘录', '')
    for (const h of highlights) {
      const text = typeof h === 'string' ? h : h?.text
      if (!text) continue
      lines.push(`> ${text.replace(/\r?\n/g, '\n> ')}`)
      if (h?.note) lines.push('', `批注：${h.note}`)
      lines.push('')
    }
  } else if (note.excerpt) {
    lines.push('## 原文摘录', '', `> ${note.excerpt.replace(/\r?\n/g, '\n> ')}`, '')
  }

  return lines.join('\n').trimEnd() + '\n'
}
