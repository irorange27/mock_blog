import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkMarkdownHard, discoverMdcComponents } from '../../scripts/lib/contentChecks.mjs'
import { checkArchitectureAndConfig, checkComponentNaming, checkRepo } from '../../scripts/lib/repoChecks.mjs'

const ROOT = process.cwd()

describe('仓库不变量（可执行规范）', () => {
  it('当前仓库全部文章、动态、组件命名与配置约束通过检查', async () => {
    const { errors } = await checkRepo(ROOT)
    expect(errors).toEqual([])
  })

  it('component-naming 检查能拦住身份 class 缺失与 CSS 选择器越界', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comp-check-'))
    try {
      fs.mkdirSync(path.join(tmp, 'app/components'), { recursive: true })
      fs.mkdirSync(path.join(tmp, 'app/assets/css'), { recursive: true })
      fs.writeFileSync(path.join(tmp, 'app/components/DemoWidget.vue'), '<template><div>hi</div></template>')
      fs.writeFileSync(path.join(tmp, 'app/components/AuthorProfile.vue'), '<template><div class="author-profile">ok</div></template>')
      fs.writeFileSync(path.join(tmp, 'app/assets/css/main.css'), '.author-profile { color: red; }')

      const errs = checkComponentNaming(tmp)
      expect(errs.some(e => e.includes('DemoWidget.vue') && e.includes('demo-widget'))).toBe(true)
      expect(errs.some(e => e.includes('.author-profile') && e.includes('禁止出现在 CSS'))).toBe(true)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('contentChecks 能拦截未知 MDC、漏空格、非法 tracks 属性、单行公式与缺失图片', async () => {
    const allowedMdc = discoverMdcComponents(ROOT)
    const badPost = `---
title: 测试文章
date: 2026-09-01 12:00:00
categories: 技术
description: 测试描述
draft: true
---

这里紧跟全角标点：:spoiler{text="错"}

这里发明了一个不存在的组件：

::callout
hello
::

这里用了非法 tracks 属性与单行公式：

:gp-score{tracks="all"}

$$E = mc^2$$

![缺图](/images/non-existent-file.webp)
`
    const { errors } = await checkMarkdownHard(badPost, {
      filePath: path.join(ROOT, 'content/posts/bad.md'),
      rootDir: ROOT,
      allowedMdc,
      kind: 'post',
    })

    expect(errors.some(e => e.includes('行内 MDC 前缺空格'))).toBe(true)
    expect(errors.some(e => e.includes('未知 MDC 块组件 ::callout'))).toBe(true)
    expect(errors.some(e => e.includes('tracks="all" 非法'))).toBe(true)
    expect(errors.some(e => e.includes('单行 $$…$$'))).toBe(true)
    expect(errors.some(e => e.includes('图片资源不存在'))).toBe(true)
  })

  it('architecture invariants 检出 nuxt.config 关键防退化项与 server 过滤草稿', () => {
    expect(checkArchitectureAndConfig(ROOT)).toEqual([])
    const rss = fs.readFileSync(path.join(ROOT, 'server/routes/rss.xml.ts'), 'utf8')
    const sitemap = fs.readFileSync(path.join(ROOT, 'server/routes/sitemap.xml.ts'), 'utf8')
    expect(rss).toMatch(/!doc\.draft/)
    expect(sitemap).toMatch(/!doc\.draft/)
  })
})
