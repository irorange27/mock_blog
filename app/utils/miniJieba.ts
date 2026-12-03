/**
 * 迷你版 jieba 分词引擎（前缀词典 + DAG + 逆向 DP + 搜索引擎模式二次切分）。
 * 浏览器端搜索框与构建期索引脚本共享同一套算法实现。
 */

const RE_HAN = /([\u4e00-\u9fd5]+)/
const RE_ALNUM = /[a-z0-9]+(?:[._+-][a-z0-9]+)*/gi

export interface MiniJiebaDict {
  total: number
  /** [word, freq] 紧凑数组，减小 JSON 体积 */
  words: Array<[string, number]>
}

export class MiniJieba {
  private readonly prefixDict = new Map<string, number>()
  private readonly logTotal: number

  constructor(dict: MiniJiebaDict) {
    this.logTotal = Math.log(Math.max(dict.total, 1))
    for (const [word, freq] of dict.words) {
      this.prefixDict.set(word, freq)
      for (let end = 1; end < word.length; end++) {
        const prefix = word.slice(0, end)
        if (!this.prefixDict.has(prefix)) {
          this.prefixDict.set(prefix, 0)
        }
      }
    }
  }

  /** 对单个连续汉字块扫描构建 DAG 出边邻接表 */
  buildDag(sentence: string): number[][] {
    const n = sentence.length
    const dag: number[][] = new Array(n)

    for (let start = 0; start < n; start++) {
      const ends: number[] = []
      for (let end = start; end < n; end++) {
        const frag = sentence.slice(start, end + 1)
        const freq = this.prefixDict.get(frag)
        if (freq === undefined) break
        if (freq > 0) ends.push(end)
      }
      dag[start] = ends.length > 0 ? ends : [start]
    }
    return dag
  }

  /** 精确模式：对单个连续汉字块做 DAG + 逆向动态规划 */
  cutHanBlock(sentence: string): string[] {
    const n = sentence.length
    if (n === 0) return []
    if (n === 1) return [sentence]

    const dag = this.buildDag(sentence)
    const bestScore = new Float64Array(n + 1)
    const bestEnd = new Int32Array(n)

    for (let start = n - 1; start >= 0; start--) {
      let maxScore = -Infinity
      let chosenEnd = start
      const ends = dag[start]!

      for (let i = 0; i < ends.length; i++) {
        const end = ends[i]!
        const word = sentence.slice(start, end + 1)
        const freq = this.prefixDict.get(word) || 1
        const score = Math.log(freq) - this.logTotal + bestScore[end + 1]!
        if (score > maxScore) {
          maxScore = score
          chosenEnd = end
        }
      }

      bestScore[start] = maxScore
      bestEnd[start] = chosenEnd
    }

    const tokens: string[] = []
    let pos = 0
    while (pos < n) {
      const end = bestEnd[pos]!
      tokens.push(sentence.slice(pos, end + 1))
      pos = end + 1
    }
    return tokens
  }

  /** 精确模式：处理中英混排整段文本 */
  cut(text: string): string[] {
    const tokens: string[] = []
    const blocks = text.split(RE_HAN)

    for (const block of blocks) {
      if (!block) continue
      if (RE_HAN.test(block)) {
        tokens.push(...this.cutHanBlock(block))
      } else {
        const matches = block.match(RE_ALNUM)
        if (matches) {
          for (const m of matches) tokens.push(m.toLowerCase())
        }
      }
    }
    return tokens
  }

  /**
   * 搜索引擎模式：在精确模式基础上，对长度 > 2 的中文长词滑出词典内 2-gram，
   * 对长度 > 3 的滑出 3-gram，提高搜索召回率。
   */
  cutForSearch(text: string): string[] {
    const baseTokens = this.cut(text)
    const result: string[] = []

    for (const word of baseTokens) {
      const isHan = RE_HAN.test(word)
      if (isHan && word.length > 2) {
        for (let i = 0; i < word.length - 1; i++) {
          const g2 = word.slice(i, i + 2)
          if ((this.prefixDict.get(g2) ?? 0) > 0) result.push(g2)
        }
      }
      if (isHan && word.length > 3) {
        for (let i = 0; i < word.length - 2; i++) {
          const g3 = word.slice(i, i + 3)
          if ((this.prefixDict.get(g3) ?? 0) > 0) result.push(g3)
        }
      }
      result.push(word)
    }
    return result
  }
}
