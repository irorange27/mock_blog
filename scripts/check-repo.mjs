#!/usr/bin/env node
import { execSync } from 'node:child_process'
import { checkRepo } from './lib/repoChecks.mjs'

const stagedOnly = process.argv.includes('--staged')
const rootDir = process.cwd()

let onlyFiles = null
if (stagedOnly) {
  const raw = execSync('git diff --cached --name-only --diff-filter=ACMR -z', { encoding: 'utf8' })
  onlyFiles = raw
    .split('\0')
    .filter(f => f && (f.startsWith('content/posts/') || f.startsWith('content/moments/')) && f.endsWith('.md'))
}

const { errors, checkedPosts, checkedMoments } = await checkRepo(rootDir, { onlyFiles })
if (errors.length) {
  console.error(`✗ 仓库不变量检查失败（${errors.length} 项）:`)
  for (const err of errors) console.error(`  - ${err}`)
  process.exit(1)
}

const scope = stagedOnly ? `已暂存内容(${onlyFiles.length})` : `${checkedPosts} 篇文章 + ${checkedMoments} 条动态`
console.log(`✓ 仓库不变量检查通过（${scope}、组件命名与 CSS 分离、配置约束）`)
