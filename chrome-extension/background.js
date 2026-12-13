import { DEFAULT_BLOG_URL, saveReading } from './lib/api.js'
import { extractPageSnapshot } from './lib/extractor.js'
import { extractSiteName, normalizeReadingUrl } from './lib/url.js'

const MENU_HIGHLIGHT = 'niina-reading-highlight'
const MENU_QUICK_INBOX = 'niina-reading-quick-inbox'

const STORAGE_SETTINGS = 'niina_reading_settings'
const STORAGE_HIGHLIGHTS = 'niina_reading_highlights'
const STORAGE_DRAFTS = 'niina_reading_drafts'

function setupMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_HIGHLIGHT,
      title: '划线加入「最近阅读」笔记',
      contexts: ['selection'],
    })
    chrome.contextMenus.create({
      id: MENU_QUICK_INBOX,
      title: '快速收入「最近阅读」待整理',
      contexts: ['page'],
    })
  })
}

chrome.runtime.onInstalled.addListener(setupMenus)
chrome.runtime.onStartup.addListener(setupMenus)

async function flashBadge(tabId, text, color, durationMs = 2400) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color })
    await chrome.action.setBadgeText({ tabId, text })
    setTimeout(() => {
      void refreshTabBadge(tabId)
    }, durationMs)
  } catch {
    // 标签页可能已关闭
  }
}

async function refreshTabBadge(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId)
    const normalized = normalizeReadingUrl(tab?.url || '')
    if (!normalized) {
      await chrome.action.setBadgeText({ tabId, text: '' })
      return
    }
    const stored = await chrome.storage.local.get([STORAGE_HIGHLIGHTS, STORAGE_DRAFTS])
    const highlights = stored[STORAGE_HIGHLIGHTS]?.[normalized] || []
    const draft = stored[STORAGE_DRAFTS]?.[normalized]

    if (highlights.length > 0) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#4c6ef5' })
      await chrome.action.setBadgeText({ tabId, text: String(highlights.length) })
    } else if (draft && (draft.tldr || draft.summary || draft.takeaway || draft.questions)) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#868e96' })
      await chrome.action.setBadgeText({ tabId, text: '•' })
    } else {
      await chrome.action.setBadgeText({ tabId, text: '' })
    }
  } catch {
    // 忽略特殊页面或已关闭标签
  }
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  void refreshTabBadge(tabId)
})

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    void refreshTabBadge(tabId)
  }
})

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return
  const normalized = normalizeReadingUrl(tab.url || info.pageUrl || '')
  if (!normalized) {
    await flashBadge(tab.id, '!', '#e03131')
    return
  }

  if (info.menuItemId === MENU_HIGHLIGHT) {
    const text = (info.selectionText || '').replace(/\s+/g, ' ').trim().slice(0, 1000)
    if (!text) return

    const stored = await chrome.storage.local.get(STORAGE_HIGHLIGHTS)
    const map = stored[STORAGE_HIGHLIGHTS] || {}
    const list = Array.isArray(map[normalized]) ? [...map[normalized]] : []
    if (!list.some(item => item.text === text)) {
      list.push({ text })
    }
    map[normalized] = list.slice(0, 20)
    await chrome.storage.local.set({ [STORAGE_HIGHLIGHTS]: map })
    await flashBadge(tab.id, `+${list.length}`, '#2f9e44', 1600)
    return
  }

  if (info.menuItemId === MENU_QUICK_INBOX) {
    const stored = await chrome.storage.local.get([STORAGE_SETTINGS, STORAGE_HIGHLIGHTS])
    const settings = stored[STORAGE_SETTINGS] || {}
    const blogUrl = settings.blogUrl || DEFAULT_BLOG_URL
    const token = settings.token || ''

    if (!token) {
      await flashBadge(tab.id, '!', '#f08c00', 3000)
      return
    }

    let snapshot = null
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractPageSnapshot,
      })
      snapshot = results?.[0]?.result || null
    } catch {
      snapshot = null
    }

    const finalUrl = normalizeReadingUrl(snapshot?.url || normalized) || normalized
    const highlightsMap = stored[STORAGE_HIGHLIGHTS] || {}
    const pendingHighlights = Array.isArray(highlightsMap[normalized]) ? highlightsMap[normalized] : []

    try {
      await saveReading(blogUrl, token, {
        url: finalUrl,
        title: (snapshot?.title || tab.title || finalUrl).slice(0, 300),
        siteName: snapshot?.siteName || extractSiteName(finalUrl),
        author: snapshot?.author || '',
        excerpt: snapshot?.excerpt || '',
        highlights: pendingHighlights,
        tags: snapshot?.suggestedTags || [],
        readingMinutes: snapshot?.readingMinutes || 0,
        mastery: 'spark',
        status: 'inbox',
      })

      if (pendingHighlights.length > 0) {
        delete highlightsMap[normalized]
        await chrome.storage.local.set({ [STORAGE_HIGHLIGHTS]: highlightsMap })
      }
      await flashBadge(tab.id, '✓', '#2f9e44', 2500)
    } catch {
      await flashBadge(tab.id, '!', '#e03131', 3000)
    }
  }
})
