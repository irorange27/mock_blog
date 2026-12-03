import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MiniJieba } from '~/utils/miniJieba'
import { BlogSearchEngine, type SearchIndexPayload } from '~/utils/searchEngine'

describe('MiniJieba', () => {
  const jieba = new MiniJieba({
    total: 60101967,
    words: [
      ['南京', 7228],
      ['南京市', 2046],
      ['京市', 2],
      ['市长', 8782],
      ['长江', 18930],
      ['长江大桥', 3858],
      ['大桥', 3288],
      ['南', 24296],
      ['京', 6583],
      ['市', 40141],
      ['长', 40281],
      ['江', 6083],
      ['大', 144099],
      ['桥', 8499],
    ],
  })

  it('精确模式通过 DAG + DP 切出最大概率路径', () => {
    expect(jieba.cut('南京市长江大桥')).toEqual(['南京市', '长江大桥'])
  })

  it('搜索引擎模式对长词做 2-gram / 3-gram 二次切分且不产生跨界错词', () => {
    const tokens = jieba.cutForSearch('南京市长江大桥')
    expect(tokens).toContain('南京')
    expect(tokens).toContain('南京市')
    expect(tokens).toContain('长江')
    expect(tokens).toContain('大桥')
    expect(tokens).toContain('长江大桥')
    expect(tokens).not.toContain('市长')
  })
})

describe('BlogSearchEngine (real public/search-index.json)', () => {
  const indexPath = path.resolve(process.cwd(), 'public/search-index.json')
  const payload = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as SearchIndexPayload
  const engine = new BlogSearchEngine(payload)

  it('支持整句话精确命中并排在首位', () => {
    const res = engine.search('南京市长江大桥')
    expect(res.hits.length).toBeGreaterThan(0)
    expect(res.hits[0]!.exactPhraseHit).toBe(true)
    expect(res.hits[0]!.doc.path).toBe('/posts/the-beauty-of-gold-era')
  })

  it('支持关键词与英文技术术语检索', () => {
    const res = engine.search('viterbi')
    expect(res.hits.length).toBeGreaterThan(0)
    expect(res.hits[0]!.doc.path).toBe('/posts/the-beauty-of-gold-era')
  })

  it('支持 tag: 与 cat: 过滤语法', () => {
    const res = engine.search('tag:NLP 分词')
    expect(res.hits.length).toBeGreaterThan(0)
    for (const hit of res.hits) {
      expect(hit.doc.tags.some(t => t.toLowerCase().includes('nlp'))).toBe(true)
    }
  })
})
