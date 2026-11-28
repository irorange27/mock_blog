#!/usr/bin/env node
/**
 * 自动维护文章 frontmatter 的 updated 时间（pre-commit 自动调用，也可手动跑）
 *
 *   node scripts/update-post-timestamps.mjs                 # pre-commit：处理暂存区改动文章
 *   node scripts/update-post-timestamps.mjs <file...>       # 手动：把指定文章的 updated 刷成当前时间
 *
 * 触发规则（pre-commit 模式）：
 *   1. 仅处理暂存区中已存在且被修改/重命名的 content/posts/**\/*.md（新建文章不覆盖）
 *   2. 仅当正文有改动时触发（只改 tags/categories/description/draft 不动 updated）
 *   3. 本次暂存里如果已经手动改过 updated，尊重手动值不覆盖
 *   4. 若文件工作区还有未暂存改动，跳过并提示，避免把未暂存内容一起 git add
 *   5. 临时跳过（如批量刷格式）：SKIP_UPDATED=1 git commit ...
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

export function formatLocalTimestamp(date = new Date()) {
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function splitFrontmatter(raw) {
  const match = raw.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)(\r?\n|$)([\s\S]*)$/)
  if (!match) return null
  const eol = match[1].includes('\r\n') ? '\r\n' : '\n'
  return {
    eol,
    open: match[1],
    frontmatter: match[2],
    close: match[3],
    sep: match[4],
    body: match[5],
  }
}

export function readFrontmatterField(frontmatter, key) {
  const re = new RegExp(`^${key}\\s*:(.*)$`, 'm')
  const match = frontmatter.match(re)
  if (!match) return ''
  return match[1].trim().replace(/^['"]|['"]$/g, '')
}

export function upsertUpdated(raw, timestamp) {
  const parts = splitFrontmatter(raw)
  if (!parts) return null

  const { eol, open, frontmatter, close, sep, body } = parts
  let nextFm
  if (/^updated\s*:.*$/m.test(frontmatter)) {
    nextFm = frontmatter.replace(/^updated\s*:.*$/m, `updated: ${timestamp}`)
  } else if (/^date\s*:.*$/m.test(frontmatter)) {
    nextFm = frontmatter.replace(/^(date\s*:.*)$/m, `$1${eol}updated: ${timestamp}`)
  } else {
    nextFm = `${frontmatter}${eol}updated: ${timestamp}`
  }

  return `${open}${nextFm}${close}${sep}${body}`
}

export function shouldAutoUpdate(oldRaw, newRaw) {
  const oldParts = splitFrontmatter(oldRaw)
  const newParts = splitFrontmatter(newRaw)
  if (!oldParts || !newParts) return false

  // 用户本次已经手动修改了 updated，尊重手动值
  const oldUpdated = readFrontmatterField(oldParts.frontmatter, 'updated')
  const newUpdated = readFrontmatterField(newParts.frontmatter, 'updated')
  if (newUpdated !== oldUpdated) return false

  // 仅当正文有实际改动时才刷新 updated
  return oldParts.body !== newParts.body
}

function git(args) {
  return spawnSync('git', args, { encoding: 'utf8' })
}

function getStagedPostChanges() {
  const res = git(['diff', '--cached', '--name-status', '-z', '--', 'content/posts'])
  if (res.status !== 0) return null

  const tokens = res.stdout.split('\0')
  const changes = []
  for (let i = 0; i < tokens.length; i++) {
    const status = tokens[i]
    if (!status) continue
    if (status.startsWith('R') || status.startsWith('C')) {
      const oldPath = tokens[++i]
      const newPath = tokens[++i]
      if (status.startsWith('R') && newPath && /\.(md|mdx)$/i.test(newPath)) {
        changes.push({ oldPath, newPath })
      }
    } else {
      const filePath = tokens[++i]
      if (status === 'M' && filePath && /\.(md|mdx)$/i.test(filePath)) {
        changes.push({ oldPath: filePath, newPath: filePath })
      }
    }
  }
  return changes
}

function runManual(files, now) {
  let count = 0
  for (const file of files) {
    if (!fs.existsSync(file)) {
      console.error(`✗ 文件不存在: ${file}`)
      process.exitCode = 1
      continue
    }
    const raw = fs.readFileSync(file, 'utf8')
    const next = upsertUpdated(raw, now)
    if (!next) {
      console.error(`✗ 未找到有效 frontmatter: ${file}`)
      process.exitCode = 1
      continue
    }
    fs.writeFileSync(file, next)
    console.log(`✓ 已更新 updated: ${file} -> ${now}`)
    count++
  }
  return count
}

function runPreCommit(now) {
  if (process.env.SKIP_UPDATED === '1') {
    console.log('↷ SKIP_UPDATED=1，跳过文章 updated 自动更新')
    return
  }

  const changes = getStagedPostChanges()
  if (!changes || !changes.length) return

  for (const { oldPath, newPath } of changes) {
    // 若工作区有未暂存改动，不自动写回并 git add，避免把未暂存内容误纳入本次提交
    const unstaged = git(['diff', '--quiet', '--', newPath])
    if (unstaged.status !== 0) {
      console.log(`↷ 跳过 ${newPath}（工作区存在未暂存改动，避免误暂存）`)
      continue
    }

    const oldRes = git(['show', `HEAD:${oldPath}`])
    const newRes = git(['show', `:${newPath}`])
    if (oldRes.status !== 0 || newRes.status !== 0) continue

    if (!shouldAutoUpdate(oldRes.stdout, newRes.stdout)) continue

    const updated = upsertUpdated(newRes.stdout, now)
    if (!updated || updated === newRes.stdout) continue

    fs.writeFileSync(newPath, updated)
    const addRes = git(['add', '--', newPath])
    if (addRes.status !== 0) {
      console.error(`✗ 重新暂存失败: ${newPath}`)
      process.exitCode = 1
      continue
    }
    console.log(`✓ 自动更新 updated: ${newPath} -> ${now}`)
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const now = formatLocalTimestamp()
  const files = process.argv.slice(2)
  if (files.length) {
    runManual(files, now)
  } else {
    runPreCommit(now)
  }
}
