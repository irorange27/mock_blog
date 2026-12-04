#!/usr/bin/env node
/**
 * 博客单篇体检（硬约束 + 写作风格提示）
 *
 *   node scripts/check-post.mjs [--fix] <markdown 文件>
 */
import fs from 'node:fs'
import { analyzePostStyle, checkMarkdownHard, fixMarkdownSpacing } from './lib/contentChecks.mjs'

const fixMode = process.argv.includes('--fix')
const file = process.argv.find(a => a !== '--fix' && a !== process.argv[0] && a !== process.argv[1])
if (!file) {
  console.error('用法: node scripts/check-post.mjs [--fix] <markdown 文件>')
  process.exit(1)
}

let raw = fs.readFileSync(file, 'utf8')
if (fixMode) {
  const fixed = fixMarkdownSpacing(raw)
  if (fixed.changed) {
    fs.writeFileSync(file, fixed.content)
    raw = fixed.content
    console.log(`✓ 已修复间距问题并写回 ${file}（数字风格统一为加空格）`)
  } else {
    console.log('没有可自动修复的间距问题')
  }
}

const kind = file.includes('/moments/') ? 'moment' : 'post'
const hard = await checkMarkdownHard(raw, { filePath: file, rootDir: process.cwd(), kind })
const style = analyzePostStyle(hard.body)

const notes = [...hard.notes, ...style.notes]
const problems = [...hard.errors, ...style.problems]

console.log(`\n体检: ${file}\n${'─'.repeat(60)}`)
for (const n of notes) console.log(`  · ${n}`)
if (style.undefinedAbbrevs.length) {
  console.log('\n  提示：以下缩写首现处没紧跟全称（可能是路线图式提前提及，自行判断）')
  console.log(`    ${style.undefinedAbbrevs.join('  ')}`)
}
if (problems.length) {
  console.log(`\n  ✗ ${problems.length} 个问题：`)
  for (const p of problems) console.log(`    - ${p}`)
  process.exit(1)
} else {
  console.log('\n  ✓ 全部通过')
}
