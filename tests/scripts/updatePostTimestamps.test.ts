import { describe, it, expect } from 'vitest'
import {
  formatLocalTimestamp,
  shouldAutoUpdate,
  splitFrontmatter,
  upsertUpdated,
} from '../../scripts/update-post-timestamps.mjs'

const basePost = `---
title: 示例文章
date: 2026-09-01 10:00:00
categories: '技术'
tags:
  - Agent
description: '简介'
draft: false
---
第一段正文。
`

describe('update-post-timestamps', () => {
  it('formats local timestamp as YYYY-MM-DD HH:mm:ss', () => {
    const dt = new Date(2026, 10, 28, 9, 5, 3)
    expect(formatLocalTimestamp(dt)).toBe('2026-11-28 09:05:03')
  })

  it('inserts updated right after date when missing', () => {
    const out = upsertUpdated(basePost, '2026-11-28 22:30:00')
    expect(out).toContain('date: 2026-09-01 10:00:00\nupdated: 2026-11-28 22:30:00\n')
    expect(out).toContain('第一段正文。\n')
  })

  it('replaces existing updated line in place', () => {
    const withUpdated = basePost.replace(
      'date: 2026-09-01 10:00:00',
      'date: 2026-09-01 10:00:00\nupdated: 2026-10-01 12:00:00',
    )
    const out = upsertUpdated(withUpdated, '2026-11-28 22:30:00')
    expect(out).toContain('updated: 2026-11-28 22:30:00\n')
    expect(out).not.toContain('2026-10-01 12:00:00')
  })

  it('triggers auto update when body changes and updated was not manually edited', () => {
    const edited = basePost.replace('第一段正文。', '第一段正文。\n\n补充第二段。')
    expect(shouldAutoUpdate(basePost, edited)).toBe(true)
  })

  it('skips auto update when only frontmatter changes', () => {
    const metaOnly = basePost.replace('draft: false', 'draft: true').replace('Agent', 'LLMs')
    expect(shouldAutoUpdate(basePost, metaOnly)).toBe(false)
  })

  it('respects manually edited updated timestamp', () => {
    const manualUpdated = basePost
      .replace('date: 2026-09-01 10:00:00', 'date: 2026-09-01 10:00:00\nupdated: 2026-11-20 08:00:00')
      .replace('第一段正文。', '改了正文也手写了 updated。')
    expect(shouldAutoUpdate(basePost, manualUpdated)).toBe(false)
  })

  it('preserves CRLF line endings when present', () => {
    const crlf = basePost.replace(/\n/g, '\r\n')
    const out = upsertUpdated(crlf, '2026-11-28 22:30:00')
    expect(splitFrontmatter(crlf)?.eol).toBe('\r\n')
    expect(out).toContain('date: 2026-09-01 10:00:00\r\nupdated: 2026-11-28 22:30:00\r\n')
  })
})
