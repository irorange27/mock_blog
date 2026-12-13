import { describe, it, expect } from 'vitest'
import katex from 'katex'
import {
  groupReadingsByMonth,
  hasMathSyntax,
  isSafeHttpUrl,
  readingToBlogMarkdown,
  readingsToBackupMarkdown,
  renderSafeInline,
  renderSafeMarkdown,
} from '~/utils/reading'
import type { ReadingItem } from '~/types/reading'
import { extractPageSnapshot, estimateReadingMinutes } from '../../chrome-extension/lib/extractor.js'
import { normalizeReadingUrl as extNormalizeUrl } from '../../chrome-extension/lib/url.js'
import { buildNoteMarkdown, renderPreviewMarkdown } from '../../chrome-extension/lib/markdown.js'

const sampleItem: ReadingItem = {
  id: 'r-1',
  url: 'https://example.com/feynman',
  title: '费曼学习法的本质',
  siteName: 'example.com',
  author: 'Richard',
  excerpt: '原文摘要片段',
  highlights: [{ text: '如果不能用简单的话讲清楚，说明还没有真正理解。', note: '核心判据' }],
  tldr: '逼自己用大白话教给外行，卡壳的地方就是知识漏洞。',
  summary: '### 核心要点\n- 用自己的语言重写\n- 找出**卡壳点**并回到原文\n\n参考 [原文](https://example.com/feynman)',
  takeaway: '- 每读完一篇长文，强迫自己写 3 句不看原文的复述\n- 把卡壳点单独列出来，隔天回头验证',
  questions: '如何避免简化过度导致丢失边界条件？',
  tags: ['学习方法', '费曼'],
  mastery: 'teachable',
  status: 'published',
  readingMinutes: 6,
  readAt: Date.UTC(2026, 11, 12, 2, 0, 0),
  createdAt: Date.UTC(2026, 11, 12, 2, 0, 0),
  updatedAt: Date.UTC(2026, 11, 12, 2, 0, 0),
}

describe('app/utils/reading', () => {
  it('renderSafeMarkdown 正确渲染结构并阻断 XSS 与 javascript: 链接', () => {
    const html = renderSafeMarkdown([
      '### 标题 <script>alert(1)</script>',
      '',
      '- 包含 **加粗** 与 `code` 与 [好链接](https://niina.pro)',
      '- 恶意链接 [点我](javascript:alert(1)) 与 <img src=x onerror=alert(1)>',
    ].join('\n'))

    expect(html).toContain('<h4')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).toContain('href="https://niina.pro"')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('<strong')
    expect(html).toContain('<code')
  })

  it('isSafeHttpUrl 只放行 http/https', () => {
    expect(isSafeHttpUrl('https://blog.niina.pro')).toBe(true)
    expect(isSafeHttpUrl('http://127.0.0.1:8787')).toBe(true)
    expect(isSafeHttpUrl('javascript:void(0)')).toBe(false)
    expect(isSafeHttpUrl('data:text/html,hi')).toBe(false)
  })

  it('readingToBlogMarkdown 生成符合博客 frontmatter 规范的草稿', () => {
    const { filename, content } = readingToBlogMarkdown(sampleItem)
    expect(filename).toMatch(/^reading-.*\.md$/)
    expect(content).toContain('categories: 最近阅读')
    expect(content).toContain('draft: true')
    expect(content).toContain('## 一句话总结')
    expect(content).toContain('## 费曼笔记')
    expect(content).toContain('## Takeaway')
    expect(content).toContain('强迫自己写 3 句')
    expect(content).toContain('## 还没完全想通的问题')
    expect(content).toContain('## 原文划线摘录')
  })

  it('readingsToBackupMarkdown 批量导出归档', () => {
    const md = readingsToBackupMarkdown([sampleItem])
    expect(md).toContain('# 最近阅读 · 费曼笔记归档')
    expect(md).toContain('共 1 篇')
    expect(md).toContain(sampleItem.title)
  })

  it('hasMathSyntax 准确识别公式并忽略代码块、行内代码与转义美元符', () => {
    expect(hasMathSyntax('复杂度为 $O(n^2)$')).toBe(true)
    expect(hasMathSyntax('$$\nE = mc^2\n$$')).toBe(true)
    expect(hasMathSyntax('行内 \\(x + y\\) 与 \\[a^2 + b^2 = c^2\\]')).toBe(true)
    expect(hasMathSyntax('价格 \\$100 到 \\$200')).toBe(false)
    expect(hasMathSyntax('命令行 `$HOME` 与 ```bash\necho $PATH\n```')).toBe(false)
  })

  it('renderSafeMarkdown 与 renderSafeInline 结合 KaTeX 正确渲染行内/块级公式且不破坏代码与 XSS 防护', () => {
    const renderMath = (expr: string, displayMode: boolean) =>
      katex.renderToString(expr, { displayMode, throwOnError: false, strict: 'ignore', trust: false })

    const md = [
      '把复杂度从 $O(n^2)$ 降到 $O(n)$，满足 $a < b$ 且 $x * y * z$ 不被误判斜体，价格 \\$100，代码 `$PATH`。',
      '',
      '$$',
      '\\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V',
      '$$',
      '',
      '<script>alert(1)</script>',
    ].join('\n')

    const html = renderSafeMarkdown(md, { renderMath })
    expect(html).toContain('class="katex"')
    expect(html).toContain('class="katex-display"')
    expect(html).toContain('Attention')
    expect(html).not.toContain('<em>')
    expect(html).toContain('$100')
    expect(html).toContain('$PATH')
    expect(html).not.toContain('<script>')

    const inlineHtml = renderSafeInline('核心关系 $E = mc^2$', { renderMath })
    expect(inlineHtml).toContain('class="katex"')
  })

  it('groupReadingsByMonth 按年月分组并保持顺序', () => {
    const groups = groupReadingsByMonth([
      { ...sampleItem, id: 'a', readAt: Date.UTC(2026, 11, 12) },
      { ...sampleItem, id: 'b', readAt: Date.UTC(2026, 11, 5) },
      { ...sampleItem, id: 'c', readAt: Date.UTC(2026, 10, 20) },
    ])
    expect(groups).toHaveLength(2)
    expect(groups[0]!.key).toBe('2026-12')
    expect(groups[0]!.items).toHaveLength(2)
    expect(groups[1]!.key).toBe('2026-11')
    expect(groups[1]!.items).toHaveLength(1)
  })
})

describe('chrome-extension/lib 工具集', () => {
  it('插件 URL 归一化与 Worker 保持一致', () => {
    expect(extNormalizeUrl('https://blog.niina.pro/posts/a/?utm_medium=share&k=1#h')).toBe(
      'https://blog.niina.pro/posts/a?k=1',
    )
  })

  it('extractPageSnapshot 可在隔离函数环境中独立运行（模拟 chrome.scripting.executeScript）', () => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(
      `<!doctype html>
      <html>
        <head>
          <title>Page Title | Demo</title>
          <meta property="og:title" content="深入理解 Attention" />
          <meta property="og:site_name" content="AI Notes" />
          <meta name="author" content="Niina" />
          <meta name="keywords" content="LLM, Transformer, Attention" />
        </head>
        <body>
          <nav>导航栏噪音链接</nav>
          <article>
            <h1>深入理解 Attention</h1>
            <p>注意力机制允许模型在生成每个词元时动态聚焦于输入序列中最相关的上下文片段，而不是把所有历史信息压缩进固定长度的隐藏向量里。</p>
            <p>通过查询、键和值的点积缩放计算权重分布，Transformer 得以在训练阶段高度并行化并有效捕捉长距离语义依赖关系。</p>
          </article>
        </body>
      </html>`,
      'text/html',
    )
    const fakeWin = {
      location: { href: 'https://notes.example.com/attention?utm_source=x', hostname: 'notes.example.com' },
      getSelection: () => ({ toString: () => '动态聚焦于输入序列中最相关的上下文片段' }),
    }

    // 关键：模拟 chrome.scripting.executeScript 仅序列化函数体，确保不依赖外部顶层函数
    const isolatedFn = new Function(`return (${extractPageSnapshot.toString()})`)() as typeof extractPageSnapshot
    const snap = isolatedFn(doc, fakeWin as unknown as Window)

    expect(snap.title).toBe('深入理解 Attention')
    expect(snap.siteName).toBe('AI Notes')
    expect(snap.author).toBe('Niina')
    expect(snap.excerpt).toContain('注意力机制')
    expect(snap.excerpt).not.toContain('导航栏噪音链接')
    expect(snap.selection).toBe('动态聚焦于输入序列中最相关的上下文片段')
    expect(snap.suggestedTags).toEqual(['LLM', 'Transformer', 'Attention'])
    expect(estimateReadingMinutes('中文测试'.repeat(200))).toBeGreaterThanOrEqual(2)
  })

  it('插件 Markdown 导出与预览输出安全内容', () => {
    const md = buildNoteMarkdown(sampleItem)
    expect(md).toContain('categories: 最近阅读')
    expect(md).toContain('费曼笔记')
    expect(md).toContain('## Takeaway')

    const preview = renderPreviewMarkdown('<script>boom()</script>\n\n**安全文本** 与 $a * b * c$\n\n$$\nE = mc^2\n$$')
    expect(preview).not.toContain('<script>')
    expect(preview).toContain('<strong>安全文本</strong>')
    expect(preview).toContain('class="math-inline"')
    expect(preview).toContain('class="math-block"')
    expect(preview).not.toContain('<em>')
  })
})
