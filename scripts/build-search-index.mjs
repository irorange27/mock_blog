#!/usr/bin/env node
/**
 * 构建期离线搜索索引生成器（基于迷你 jieba 扁平前缀词典 + DAG + 逆向 DP + 搜索引擎模式）。
 *
 * 用法：node scripts/build-search-index.mjs
 * 产物：public/search-index.json（前端按需懒加载，首屏 0 KB）
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MiniJieba } from '../app/utils/miniJieba.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const POSTS_DIR = path.join(ROOT, 'content/posts')
const OUT_FILE = path.join(ROOT, 'public/search-index.json')
const JIEBA_DICT_PATH = path.join(ROOT, '.artifacts/jieba/jieba/dict.txt')

/** 解析简易 YAML frontmatter（不引入额外依赖） */
function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return { meta: {}, body: raw }

  const [, yamlText, body] = match
  const meta = {}
  let currentArrayKey = null

  for (const line of yamlText.split(/\r?\n/)) {
    const arrayItem = line.match(/^\s+-\s+(.*)$/)
    if (arrayItem && currentArrayKey) {
      meta[currentArrayKey].push(stripQuotes(arrayItem[1].trim()))
      continue
    }

    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/)
    if (!kv) {
      currentArrayKey = null
      continue
    }

    const [, key, rawVal] = kv
    const val = rawVal.trim()
    if (val === '') {
      meta[key] = []
      currentArrayKey = key
    } else if (val.startsWith('[') && val.endsWith(']')) {
      meta[key] = val
        .slice(1, -1)
        .split(',')
        .map(s => stripQuotes(s.trim()))
        .filter(Boolean)
      currentArrayKey = null
    } else if (val === 'true') {
      meta[key] = true
      currentArrayKey = null
    } else if (val === 'false') {
      meta[key] = false
      currentArrayKey = null
    } else {
      meta[key] = stripQuotes(val)
      currentArrayKey = null
    }
  }

  return { meta, body }
}

function stripQuotes(str) {
  if ((str.startsWith("'") && str.endsWith("'")) || (str.startsWith('"') && str.endsWith('"'))) {
    return str.slice(1, -1)
  }
  return str
}

/** 清洗 Markdown / MDC / 代码块 / 公式，保留可读正文用于索引与摘要 */
function cleanMarkdown(md) {
  return md
    // 去掉代码块内容（保留少量上下文容易产生代码符号噪声）
    .replace(/```[\s\S]*?```/g, ' ')
    // 去掉块级公式
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    // 行内公式去掉 $ 符号
    .replace(/\$([^$\n]+)\$/g, '$1')
    // 去掉 MDC 块级/行内组件标记
    .replace(/^::[a-z-]+(?:\{[^}]*\})?\s*$/gm, ' ')
    .replace(/^::\s*$/gm, ' ')
    .replace(/:[a-z-]+\{[^}]*\}/g, ' ')
    // 图片去掉，链接保留文字
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // 去掉 HTML 标签与 Markdown 装饰符
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_~#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 构建博客专属子集前缀词典：
 * - 若本地存在 .artifacts/jieba/jieba/dict.txt，仅抽取在全站文章中实际出现过的中文词及其真实词频；
 * - 否则回退到 Node 内置 Intl.Segmenter 统计全站词频，保证任何环境都能独立构建。
 */
function buildSubsetDict(allCorpusText) {
  const hanBlocks = allCorpusText.match(/[\u4e00-\u9fd5]+/g) || []
  // 收集全站出现过的 1~5 字候选中文片段（用于 O(1) 过滤 5MB 的 dict.txt）
  const candidateSubstrings = new Set()
  for (const block of hanBlocks) {
    const maxLen = Math.min(block.length, 5)
    for (let i = 0; i < block.length; i++) {
      for (let len = 1; len <= maxLen && i + len <= block.length; len++) {
        candidateSubstrings.add(block.slice(i, i + len))
      }
    }
  }

  if (fs.existsSync(JIEBA_DICT_PATH)) {
    const raw = fs.readFileSync(JIEBA_DICT_PATH, 'utf8')
    const words = []
    let total = 0

    for (const line of raw.split(/\r?\n/)) {
      if (!line) continue
      const parts = line.split(' ')
      const word = parts[0]
      const freq = Number.parseInt(parts[1], 10)
      if (!word || Number.isNaN(freq)) continue
      total += freq
      if (candidateSubstrings.has(word)) {
        words.push([word, freq])
      }
    }
    return { source: 'jieba/dict.txt (subset)', total, words }
  }

  // Fallback：无 dict.txt 时使用 Intl.Segmenter 自动统计全站词频
  const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })
  const freqMap = new Map()
  let total = 0
  for (const block of hanBlocks) {
    for (const { segment } of segmenter.segment(block)) {
      if (!segment.trim()) continue
      freqMap.set(segment, (freqMap.get(segment) ?? 0) + 1)
      total++
    }
  }
  return {
    source: 'Intl.Segmenter (fallback)',
    total: Math.max(total, 1),
    words: Array.from(freqMap.entries()),
  }
}

function main() {
  const t0 = performance.now()
  const files = fs
    .readdirSync(POSTS_DIR)
    .filter(f => f.endsWith('.md'))
    .sort()

  const docs = []
  let allCorpus = ''

  for (const file of files) {
    const raw = fs.readFileSync(path.join(POSTS_DIR, file), 'utf8')
    const { meta, body } = parseFrontmatter(raw)
    if (meta.draft === true) continue

    const slug = file.replace(/\.md$/, '')
    const title = typeof meta.title === 'string' && meta.title ? meta.title : slug
    const docPath = typeof meta.path === 'string' && meta.path ? meta.path : `/posts/${slug}`
    const date = typeof meta.date === 'string' ? meta.date.slice(0, 10) : ''
    const category = typeof meta.categories === 'string'
      ? meta.categories
      : Array.isArray(meta.categories) ? (meta.categories[0] ?? '') : ''
    const tags = Array.isArray(meta.tags) ? meta.tags.filter(Boolean) : []
    const description = typeof meta.description === 'string' ? meta.description : ''
    const content = cleanMarkdown(body)

    const id = docs.length
    docs.push({
      id,
      title,
      path: docPath,
      date,
      category,
      tags,
      description,
      content,
      len: 0,
    })

    allCorpus += `\n${title}\n${description}\n${tags.join(' ')}\n${content}`
  }

  // 1. 生成博客专属子集前缀词典并初始化 MiniJieba
  const { source, total, words } = buildSubsetDict(allCorpus)
  const dict = { total, words }
  const tokenizer = new MiniJieba(dict)

  // 2. 用 MiniJieba 搜索引擎模式对每篇文章建倒排索引
  const postings = Object.create(null)
  let totalDocLen = 0

  for (const doc of docs) {
    const titleTokens = tokenizer.cutForSearch(doc.title)
    const tagTokens = tokenizer.cutForSearch(`${doc.category} ${doc.tags.join(' ')}`)
    const bodyTokens = tokenizer.cutForSearch(`${doc.description} ${doc.content}`)

    doc.len = titleTokens.length + tagTokens.length + bodyTokens.length
    totalDocLen += doc.len

    const docTermFreq = new Map()
    const bump = (term, fieldIdx) => {
      if (!term) return
      let counts = docTermFreq.get(term)
      if (!counts) {
        counts = [0, 0, 0]
        docTermFreq.set(term, counts)
      }
      counts[fieldIdx]++
    }

    for (const t of titleTokens) bump(t, 0)
    for (const t of tagTokens) bump(t, 1)
    for (const t of bodyTokens) bump(t, 2)

    for (const [term, [titleTf, tagTf, bodyTf]] of docTermFreq.entries()) {
      if (!postings[term]) postings[term] = []
      postings[term].push([doc.id, titleTf, tagTf, bodyTf])
    }
  }

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    avgDocLen: docs.length > 0 ? Number((totalDocLen / docs.length).toFixed(2)) : 0,
    dict,
    docs,
    postings,
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true })
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload))

  const sizeKB = (fs.statSync(OUT_FILE).size / 1024).toFixed(1)
  const elapsed = (performance.now() - t0).toFixed(0)
  console.log(
    `[search-index] 已索引 ${docs.length} 篇文章，词典来源: ${source}（${words.length} 词），` +
    `倒排词条 ${Object.keys(postings).length} 个，输出 ${sizeKB} KB（耗时 ${elapsed} ms）`,
  )
}

main()
