import {
  DEFAULT_BLOG_URL,
  deleteReading,
  listReadings,
  lookupReadingByUrl,
  saveReading,
  updateReading,
  verifyConnection,
} from './lib/api.js'
import { extractPageSnapshot } from './lib/extractor.js'
import {
  buildNoteMarkdown,
  FEYNMAN_TEMPLATE,
  MASTERY_LABELS,
  renderPreviewMarkdown,
} from './lib/markdown.js'
import { extractSiteName, normalizeBaseUrl, normalizeReadingUrl } from './lib/url.js'

const STORAGE_SETTINGS = 'niina_reading_settings'
const STORAGE_HIGHLIGHTS = 'niina_reading_highlights'
const STORAGE_DRAFTS = 'niina_reading_drafts'

const state = {
  settings: {
    blogUrl: DEFAULT_BLOG_URL,
    token: '',
  },
  activeTab: 'record',
  currentTabId: null,
  currentPageUrl: '',
  currentSelection: '',
  editingId: null,
  editingExternal: false,
  mastery: 'solid',
  highlights: [],
  suggestedTags: [],
  remoteTags: [],
  previewMode: false,
  libStatus: 'inbox',
  libItems: [],
  saving: false,
  draftTimer: null,
}

const $ = id => document.getElementById(id)

function showToast(message, isError = false) {
  const el = $('toast')
  el.textContent = message
  el.classList.toggle('is-error', isError)
  el.hidden = false
  clearTimeout(el._timer)
  el._timer = setTimeout(() => {
    el.hidden = true
  }, 3000)
}

function switchTab(tabName) {
  state.activeTab = tabName
  for (const btn of document.querySelectorAll('.tab')) {
    const active = btn.dataset.tab === tabName
    btn.classList.toggle('is-active', active)
    btn.setAttribute('aria-selected', String(active))
  }
  $('panel-record').hidden = tabName !== 'record'
  $('panel-library').hidden = tabName !== 'library'
  $('panel-settings').hidden = tabName !== 'settings'

  if (tabName === 'library') {
    void loadLibrary()
  }
}

function setMastery(level) {
  state.mastery = ['spark', 'solid', 'teachable'].includes(level) ? level : 'solid'
  for (const btn of document.querySelectorAll('.mastery-btn')) {
    const selected = btn.dataset.mastery === state.mastery
    btn.classList.toggle('is-selected', selected)
    btn.setAttribute('aria-checked', String(selected))
  }
}

function parseTags(raw) {
  return String(raw || '')
    .split(/[,，、\n]+/)
    .map(s => s.trim().replace(/^#+/, ''))
    .filter(Boolean)
    .slice(0, 10)
}

function renderHighlights() {
  const list = $('highlights-list')
  list.textContent = ''
  $('highlights-count').textContent = `(${state.highlights.length})`
  $('highlights-hint').hidden = state.highlights.length > 0

  state.highlights.forEach((h, idx) => {
    const li = document.createElement('li')
    li.className = 'highlight-item'

    const p = document.createElement('p')
    p.className = 'highlight-text'
    p.textContent = h.text

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'remove-btn'
    btn.title = '移除这条划线'
    btn.textContent = '×'
    btn.addEventListener('click', () => {
      state.highlights.splice(idx, 1)
      renderHighlights()
      scheduleSaveDraft()
    })

    li.append(p, btn)
    list.appendChild(li)
  })
}

function renderSuggestedTags() {
  const box = $('suggested-tags')
  box.textContent = ''
  const existing = new Set(parseTags($('input-tags').value).map(t => t.toLowerCase()))
  const merged = []
  const seen = new Set()

  for (const t of [...state.suggestedTags, ...state.remoteTags]) {
    const key = t.toLowerCase()
    if (seen.has(key) || existing.has(key)) continue
    seen.add(key)
    merged.push(t)
    if (merged.length >= 8) break
  }

  box.hidden = merged.length === 0
  for (const tag of merged) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'tag-pick'
    btn.textContent = `+ ${tag}`
    btn.addEventListener('click', () => {
      const current = parseTags($('input-tags').value)
      if (!current.some(t => t.toLowerCase() === tag.toLowerCase())) {
        current.push(tag)
        $('input-tags').value = current.join(', ')
        renderSuggestedTags()
        scheduleSaveDraft()
      }
    })
    box.appendChild(btn)
  }
}

function readFormData() {
  const rawUrl = $('input-url').value.trim()
  const normalizedUrl = normalizeReadingUrl(rawUrl) || rawUrl
  return {
    url: normalizedUrl,
    title: $('input-title').value.trim(),
    siteName: $('input-site').value.trim() || extractSiteName(normalizedUrl),
    author: $('input-author').value.trim(),
    excerpt: $('input-excerpt').value.trim(),
    highlights: state.highlights.map(h => ({ text: h.text, ...(h.note ? { note: h.note } : {}) })),
    tldr: $('input-tldr').value.trim(),
    summary: $('input-summary').value.trim(),
    takeaway: $('input-takeaway').value.trim(),
    questions: $('input-questions').value.trim(),
    tags: parseTags($('input-tags').value),
    mastery: state.mastery,
    readingMinutes: Math.max(0, Number.parseInt($('input-minutes').value, 10) || 0),
  }
}

function fillForm(data) {
  $('input-title').value = data.title || ''
  $('input-url').value = data.url || ''
  $('input-site').value = data.siteName || ''
  $('input-author').value = data.author || ''
  $('input-minutes').value = data.readingMinutes ? String(data.readingMinutes) : ''
  $('input-excerpt').value = data.excerpt || ''
  $('input-tldr').value = data.tldr || ''
  $('input-summary').value = data.summary || ''
  $('input-takeaway').value = data.takeaway || ''
  $('input-questions').value = data.questions || ''
  $('input-tags').value = Array.isArray(data.tags) ? data.tags.join(', ') : ''
  state.highlights = Array.isArray(data.highlights) ? data.highlights.map(h => ({ ...h })) : []
  setMastery(data.mastery || 'solid')
  renderHighlights()
  renderSuggestedTags()
  if (state.previewMode) {
    $('summary-preview').innerHTML = renderPreviewMarkdown($('input-summary').value)
  }
}

function showStatusBanner(text, showBackButton = false) {
  $('status-banner-text').textContent = text
  $('btn-back-current').hidden = !showBackButton
  $('status-banner').hidden = !text
}

function scheduleSaveDraft() {
  if (state.editingExternal) return
  clearTimeout(state.draftTimer)
  state.draftTimer = setTimeout(() => {
    void persistCurrentDraft()
  }, 250)
}

async function persistCurrentDraft() {
  const data = readFormData()
  const key = normalizeReadingUrl(data.url)
  if (!key) return
  const stored = await chrome.storage.local.get(STORAGE_DRAFTS)
  const drafts = stored[STORAGE_DRAFTS] || {}
  drafts[key] = { ...data, savedAt: Date.now() }

  // 控制本地草稿上限，避免长期累积占满存储
  const entries = Object.entries(drafts).sort((a, b) => (b[1]?.savedAt || 0) - (a[1]?.savedAt || 0))
  const trimmed = Object.fromEntries(entries.slice(0, 40))
  await chrome.storage.local.set({ [STORAGE_DRAFTS]: trimmed })
}

async function clearDraftForUrl(url) {
  const key = normalizeReadingUrl(url)
  if (!key) return
  const stored = await chrome.storage.local.get([STORAGE_DRAFTS, STORAGE_HIGHLIGHTS])
  const drafts = stored[STORAGE_DRAFTS] || {}
  const highlights = stored[STORAGE_HIGHLIGHTS] || {}
  let changed = false
  const updates = {}
  if (drafts[key]) {
    delete drafts[key]
    updates[STORAGE_DRAFTS] = drafts
    changed = true
  }
  if (highlights[key]) {
    delete highlights[key]
    updates[STORAGE_HIGHLIGHTS] = highlights
    changed = true
  }
  if (changed) {
    await chrome.storage.local.set(updates)
  }
  if (state.currentTabId) {
    chrome.action.setBadgeText({ tabId: state.currentTabId, text: '' }).catch(() => {})
  }
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(STORAGE_SETTINGS)
  const saved = stored[STORAGE_SETTINGS] || {}
  state.settings.blogUrl = normalizeBaseUrl(saved.blogUrl || DEFAULT_BLOG_URL) || DEFAULT_BLOG_URL
  state.settings.token = typeof saved.token === 'string' ? saved.token : ''

  $('setting-blog-url').value = state.settings.blogUrl
  $('setting-token').value = state.settings.token
  $('config-banner').hidden = Boolean(state.settings.token)
}

async function captureActiveTab() {
  state.editingId = null
  state.editingExternal = false
  showStatusBanner('', false)

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  state.currentTabId = tab?.id ?? null
  const tabUrl = tab?.url || ''
  const isHttp = /^https?:\/\//i.test(tabUrl)

  let snapshot = {
    url: isHttp ? tabUrl : '',
    title: isHttp ? (tab?.title || '') : '',
    siteName: isHttp ? extractSiteName(tabUrl) : '',
    author: '',
    excerpt: '',
    readingMinutes: 0,
    selection: '',
    suggestedTags: [],
  }

  if (tab?.id && isHttp) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractPageSnapshot,
      })
      if (results?.[0]?.result) {
        snapshot = { ...snapshot, ...results[0].result }
      }
    } catch {
      // 受保护页面（如 Chrome Web Store）回退到 tab 元信息
    }
  }

  const normalizedUrl = normalizeReadingUrl(snapshot.url || tabUrl)
  state.currentPageUrl = normalizedUrl
  state.currentSelection = snapshot.selection || ''
  state.suggestedTags = snapshot.suggestedTags || []

  $('btn-add-selection').hidden = !state.currentSelection

  // 合并右键累积的划线与本地自动保存草稿
  const stored = await chrome.storage.local.get([STORAGE_HIGHLIGHTS, STORAGE_DRAFTS])
  const pendingHighlights = normalizedUrl ? (stored[STORAGE_HIGHLIGHTS]?.[normalizedUrl] || []) : []
  const localDraft = normalizedUrl ? stored[STORAGE_DRAFTS]?.[normalizedUrl] : null

  const baseData = {
    url: normalizedUrl || snapshot.url,
    title: snapshot.title,
    siteName: snapshot.siteName,
    author: snapshot.author,
    excerpt: snapshot.excerpt,
    readingMinutes: snapshot.readingMinutes,
    highlights: [...pendingHighlights],
    tldr: '',
    summary: '',
    takeaway: '',
    questions: '',
    tags: [],
    mastery: 'solid',
  }

  if (localDraft) {
    const mergedHighlights = [...(localDraft.highlights || [])]
    for (const h of pendingHighlights) {
      if (!mergedHighlights.some(x => x.text === h.text)) mergedHighlights.push(h)
    }
    fillForm({
      ...baseData,
      ...localDraft,
      highlights: mergedHighlights,
    })
  } else {
    fillForm(baseData)
  }

  // 检查线上是否已记录过该 URL（避免重复，重读时可直接迭代更新费曼笔记）
  if (normalizedUrl && state.settings.token) {
    try {
      const lookup = await lookupReadingByUrl(state.settings.blogUrl, state.settings.token, normalizedUrl)
      if (lookup?.item) {
        const remote = lookup.item
        state.editingId = remote.id
        const statusLabel = remote.status === 'published' ? '已发布' : '待整理中'
        showStatusBanner(`这篇已记录（${statusLabel}），保存将同步更新`, false)

        // 若本地还没有输入新内容，直接回填远端笔记并合并新右键划线
        if (!localDraft) {
          const mergedHighlights = [...(remote.highlights || [])]
          for (const h of pendingHighlights) {
            if (!mergedHighlights.some(x => x.text === h.text)) mergedHighlights.push(h)
          }
          fillForm({
            ...remote,
            highlights: mergedHighlights,
          })
        }
      }
    } catch {
      // 网络离线时静默继续本地编辑
    }
  }
}

async function fetchRemoteStatsAndTags() {
  if (!state.settings.token) return
  try {
    const [verify, recent] = await Promise.all([
      verifyConnection(state.settings.blogUrl, state.settings.token),
      listReadings(state.settings.blogUrl, state.settings.token, { status: 'all', limit: 100 }),
    ])
    const inboxCount = verify?.stats?.inbox ?? 0
    const badge = $('inbox-badge')
    badge.textContent = String(inboxCount)
    badge.hidden = inboxCount <= 0

    if (Array.isArray(recent?.tags)) {
      state.remoteTags = recent.tags.map(t => t.name)
      renderSuggestedTags()
    }
  } catch {
    // 静默忽略
  }
}

async function submitNote(targetStatus) {
  if (state.saving) return
  const data = readFormData()

  if (!data.title) {
    showToast('请填写文章标题', true)
    $('input-title').focus()
    return
  }
  if (!normalizeReadingUrl(data.url)) {
    showToast('请填写有效的 http:// 或 https:// 原文链接', true)
    return
  }
  if (!state.settings.token) {
    showToast('尚未配置博客令牌，请先到「设置」填写 READING_ADMIN_TOKEN', true)
    switchTab('settings')
    return
  }
  if (targetStatus === 'published' && !data.tldr && !data.summary && !data.takeaway) {
    showToast('发布前请先写下「一句话概括」、「费曼笔记」或「Takeaway」，或先点「存待整理」', true)
    $('input-tldr').focus()
    return
  }

  state.saving = true
  $('btn-publish').disabled = true
  $('btn-save-inbox').disabled = true

  try {
    const payload = { ...data, status: targetStatus }
    const res = state.editingId
      ? await updateReading(state.settings.blogUrl, state.settings.token, state.editingId, payload)
      : await saveReading(state.settings.blogUrl, state.settings.token, payload)

    if (res?.item?.id) state.editingId = res.item.id
    await clearDraftForUrl(data.url)

    showToast(targetStatus === 'published' ? '已发布到博客「最近阅读」✓' : '已存入「待整理」列表 ✓')
    showStatusBanner(
      targetStatus === 'published' ? '已同步发布到博客（可继续补充更新）' : '已存入待整理（稍后补写费曼总结即可发布）',
      state.editingExternal,
    )
    void fetchRemoteStatsAndTags()
  } catch (err) {
    showToast(err instanceof Error ? err.message : '同步失败', true)
  } finally {
    state.saving = false
    $('btn-publish').disabled = false
    $('btn-save-inbox').disabled = false
  }
}

async function loadLibrary() {
  const listEl = $('library-list')
  const stateEl = $('library-state')
  listEl.textContent = ''

  if (!state.settings.token) {
    stateEl.textContent = '请先在「设置」中配置博客地址和 READING_ADMIN_TOKEN。'
    stateEl.hidden = false
    return
  }

  stateEl.textContent = '正在加载…'
  stateEl.hidden = false

  try {
    const res = await listReadings(state.settings.blogUrl, state.settings.token, {
      status: state.libStatus,
      limit: 100,
    })
    state.libItems = Array.isArray(res?.items) ? res.items : []
    renderLibraryList()
  } catch (err) {
    stateEl.textContent = err instanceof Error ? err.message : '加载失败'
    stateEl.hidden = false
  }
}

function renderLibraryList() {
  const listEl = $('library-list')
  const stateEl = $('library-state')
  const q = $('library-search').value.trim().toLowerCase()
  listEl.textContent = ''

  const filtered = state.libItems.filter((item) => {
    if (!q) return true
    const hay = `${item.title} ${item.siteName} ${item.tldr} ${item.takeaway || ''} ${(item.tags || []).join(' ')}`.toLowerCase()
    return hay.includes(q)
  })

  if (filtered.length === 0) {
    stateEl.textContent = state.libStatus === 'inbox'
      ? '待整理列表为空，读到好文章可先一键收入这里。'
      : '还没有已发布的阅读笔记。'
    stateEl.hidden = false
    return
  }

  stateEl.hidden = true

  for (const item of filtered) {
    const li = document.createElement('li')
    li.className = 'library-item'

    const head = document.createElement('div')
    head.className = 'library-item-head'

    const titleBtn = document.createElement('button')
    titleBtn.type = 'button'
    titleBtn.className = 'library-title'
    titleBtn.textContent = item.title
    titleBtn.title = '载入编辑器进行费曼总结或修改'
    titleBtn.addEventListener('click', () => {
      state.editingId = item.id
      state.editingExternal = true
      fillForm(item)
      showStatusBanner(
        `正在编辑「${item.status === 'inbox' ? '待整理' : '已发布'}」记录`,
        true,
      )
      switchTab('record')
    })

    head.appendChild(titleBtn)

    const meta = document.createElement('div')
    meta.className = 'library-meta'
    const dateStr = new Date(item.readAt || item.createdAt).toLocaleDateString('zh-CN')
    const masteryLabel = MASTERY_LABELS[item.mastery] || '已消化'
    meta.textContent = [dateStr, item.siteName, masteryLabel, item.tags?.join(' / ')].filter(Boolean).join(' · ')

    li.append(head, meta)

    if (item.tldr || item.excerpt) {
      const p = document.createElement('p')
      p.className = 'library-tldr'
      p.textContent = item.tldr || item.excerpt
      li.appendChild(p)
    }

    const actions = document.createElement('div')
    actions.className = 'library-actions'

    const editLink = document.createElement('button')
    editLink.type = 'button'
    editLink.className = 'link-btn'
    editLink.textContent = item.status === 'inbox' ? '去写费曼总结 →' : '编辑笔记'
    editLink.addEventListener('click', () => titleBtn.click())

    const right = document.createElement('div')
    right.className = 'library-actions-right'

    const openOrig = document.createElement('button')
    openOrig.type = 'button'
    openOrig.className = 'link-btn'
    openOrig.textContent = '原文 ↗'
    openOrig.addEventListener('click', () => {
      chrome.tabs.create({ url: item.url })
    })

    const delBtn = document.createElement('button')
    delBtn.type = 'button'
    delBtn.className = 'link-btn danger-link'
    delBtn.textContent = '删除'
    delBtn.addEventListener('click', async () => {
      if (!confirm(`确定删除《${item.title}》？`)) return
      try {
        await deleteReading(state.settings.blogUrl, state.settings.token, item.id)
        state.libItems = state.libItems.filter(x => x.id !== item.id)
        renderLibraryList()
        showToast('已删除')
        void fetchRemoteStatsAndTags()
      } catch (err) {
        showToast(err instanceof Error ? err.message : '删除失败', true)
      }
    })

    right.append(openOrig, delBtn)
    actions.append(editLink, right)
    li.appendChild(actions)
    listEl.appendChild(li)
  }
}

async function ensureHostPermission(originUrl) {
  try {
    const originPattern = `${new URL(originUrl).origin}/*`
    const has = await chrome.permissions.contains({ origins: [originPattern] })
    if (has) return true
    return await chrome.permissions.request({ origins: [originPattern] })
  } catch {
    return true
  }
}

function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function bindEvents() {
  for (const btn of document.querySelectorAll('.tab')) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab))
  }

  $('btn-goto-settings').addEventListener('click', () => switchTab('settings'))
  $('btn-back-current').addEventListener('click', () => void captureActiveTab())

  $('btn-open-blog').addEventListener('click', () => {
    const base = normalizeBaseUrl(state.settings.blogUrl) || DEFAULT_BLOG_URL
    chrome.tabs.create({ url: `${base}/categories/${encodeURIComponent('最近阅读')}` })
  })

  $('btn-open-admin').addEventListener('click', () => {
    const base = normalizeBaseUrl(state.settings.blogUrl) || DEFAULT_BLOG_URL
    chrome.tabs.create({ url: `${base}/categories/${encodeURIComponent('最近阅读')}?admin=1` })
  })

  // 掌握度按钮
  for (const btn of document.querySelectorAll('.mastery-btn')) {
    btn.addEventListener('click', () => {
      setMastery(btn.dataset.mastery)
      scheduleSaveDraft()
    })
  }

  // 一键加入页面当前选中文字作为划线
  $('btn-add-selection').addEventListener('click', () => {
    if (!state.currentSelection) return
    if (!state.highlights.some(h => h.text === state.currentSelection)) {
      state.highlights.push({ text: state.currentSelection })
      renderHighlights()
      scheduleSaveDraft()
    }
    $('btn-add-selection').hidden = true
  })

  // 插入费曼引导模板
  $('btn-insert-template').addEventListener('click', () => {
    const ta = $('input-summary')
    ta.value = ta.value.trim()
      ? `${ta.value.trimEnd()}\n\n${FEYNMAN_TEMPLATE}`
      : FEYNMAN_TEMPLATE
    if (state.previewMode) {
      $('summary-preview').innerHTML = renderPreviewMarkdown(ta.value)
    }
    ta.focus()
    scheduleSaveDraft()
  })

  // Markdown 预览切换
  $('btn-toggle-preview').addEventListener('click', () => {
    state.previewMode = !state.previewMode
    $('input-summary').hidden = state.previewMode
    $('summary-preview').hidden = !state.previewMode
    $('btn-toggle-preview').textContent = state.previewMode ? '返回编辑' : '预览'
    if (state.previewMode) {
      $('summary-preview').innerHTML = renderPreviewMarkdown($('input-summary').value)
    }
  })

  // 自动保存本地草稿
  for (const id of [
    'input-title',
    'input-url',
    'input-site',
    'input-author',
    'input-minutes',
    'input-excerpt',
    'input-tldr',
    'input-summary',
    'input-takeaway',
    'input-questions',
    'input-tags',
  ]) {
    $(id).addEventListener('input', () => {
      if (id === 'input-tags') renderSuggestedTags()
      scheduleSaveDraft()
    })
  }

  // ⌘/Ctrl + Enter 快速发布
  for (const id of ['input-tldr', 'input-summary', 'input-takeaway', 'input-questions']) {
    $(id).addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        void submitNote('published')
      }
    })
  }

  // 表单提交：发布 / 待整理 / 复制 Markdown
  $('note-form').addEventListener('submit', (e) => {
    e.preventDefault()
    void submitNote('published')
  })

  $('btn-save-inbox').addEventListener('click', () => {
    void submitNote('inbox')
  })

  $('btn-copy-md').addEventListener('click', async () => {
    const md = buildNoteMarkdown(readFormData())
    try {
      await navigator.clipboard.writeText(md)
      showToast('已复制博客 Markdown 格式到剪贴板 ✓')
    } catch {
      showToast('剪贴板写入失败', true)
    }
  })

  // 列表页筛选
  for (const btn of document.querySelectorAll('.seg-btn')) {
    btn.addEventListener('click', () => {
      state.libStatus = btn.dataset.libStatus
      for (const b of document.querySelectorAll('.seg-btn')) {
        b.classList.toggle('is-active', b === btn)
      }
      void loadLibrary()
    })
  }
  $('library-search').addEventListener('input', renderLibraryList)
  $('btn-refresh-library').addEventListener('click', () => void loadLibrary())

  // 设置页
  $('btn-toggle-token').addEventListener('click', () => {
    const input = $('setting-token')
    const showing = input.type === 'text'
    input.type = showing ? 'password' : 'text'
    $('btn-toggle-token').textContent = showing ? '显示' : '隐藏'
  })

  $('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const blogUrl = normalizeBaseUrl($('setting-blog-url').value)
    const token = $('setting-token').value.trim()
    const resultEl = $('connection-result')

    if (!blogUrl) {
      resultEl.className = 'banner banner-error'
      resultEl.textContent = '博客地址格式不正确'
      resultEl.hidden = false
      return
    }

    await ensureHostPermission(blogUrl)
    state.settings = { blogUrl, token }
    await chrome.storage.local.set({ [STORAGE_SETTINGS]: state.settings })
    $('config-banner').hidden = Boolean(token)

    if (!token) {
      resultEl.className = 'banner banner-warn'
      resultEl.textContent = '已保存博客地址；填写 READING_ADMIN_TOKEN 后即可开启同步。'
      resultEl.hidden = false
      return
    }

    resultEl.className = 'banner banner-info'
    resultEl.textContent = '正在测试连接…'
    resultEl.hidden = false

    try {
      const res = await verifyConnection(blogUrl, token)
      const pub = res?.stats?.published ?? 0
      const inbox = res?.stats?.inbox ?? 0
      resultEl.className = 'banner banner-ok'
      resultEl.textContent = `连接成功 ✓（已发布 ${pub} 篇 · 待整理 ${inbox} 篇）`
      void fetchRemoteStatsAndTags()
    } catch (err) {
      resultEl.className = 'banner banner-error'
      resultEl.textContent = err instanceof Error ? err.message : '连接失败'
    }
  })

  // 备份导出
  $('btn-export-md').addEventListener('click', async () => {
    if (!state.settings.token) {
      showToast('请先配置令牌后再导出远端数据', true)
      return
    }
    try {
      const res = await listReadings(state.settings.blogUrl, state.settings.token, {
        status: 'all',
        limit: 200,
      })
      const items = res?.items || []
      const md = items.map(buildNoteMarkdown).join('\n\n')
      downloadBlob(`niina-readings-${new Date().toISOString().slice(0, 10)}.md`, md, 'text/markdown;charset=utf-8')
      showToast(`已导出 ${items.length} 篇 Markdown`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', true)
    }
  })

  $('btn-export-json').addEventListener('click', async () => {
    if (!state.settings.token) {
      showToast('请先配置令牌后再导出远端数据', true)
      return
    }
    try {
      const res = await listReadings(state.settings.blogUrl, state.settings.token, {
        status: 'all',
        limit: 200,
      })
      const items = res?.items || []
      downloadBlob(
        `niina-readings-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify({ exportedAt: new Date().toISOString(), items }, null, 2),
        'application/json;charset=utf-8',
      )
      showToast(`已导出 ${items.length} 篇 JSON 备份`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', true)
    }
  })

  $('btn-clear-drafts').addEventListener('click', async () => {
    if (!confirm('确定清空插件本地缓存的未提交草稿与划线？不会影响已同步到博客的数据。')) return
    await chrome.storage.local.remove([STORAGE_DRAFTS, STORAGE_HIGHLIGHTS])
    showToast('已清空本地草稿缓存')
  })
}

async function init() {
  bindEvents()
  await loadSettings()
  await captureActiveTab()
  void fetchRemoteStatsAndTags()
}

void init()
