const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'spm',
  'igshid',
  'mc_cid',
  'mc_eid',
  'ref_src',
  'ref_url',
  'vd_source',
  'share_source',
  'share_medium',
  'share_session_id',
  'share_from',
])

/**
 * 与 worker/readings.ts 保持一致的 URL 归一化规则：
 * 仅允许 http/https，移除 hash 与常见追踪参数，统一非根路径末尾斜杠。
 */
export function normalizeReadingUrl(raw) {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 2000) return ''

  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    return ''
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''

  parsed.hash = ''
  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase()
    if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
      parsed.searchParams.delete(key)
    }
  }
  parsed.searchParams.sort()

  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '')
  }

  return parsed.toString()
}

export function extractSiteName(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

export function normalizeBaseUrl(raw) {
  if (typeof raw !== 'string') return 'https://blog.niina.pro'
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return 'https://blog.niina.pro'
  try {
    const u = new URL(trimmed)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return ''
    return u.origin + u.pathname.replace(/\/+$/, '')
  } catch {
    return ''
  }
}
