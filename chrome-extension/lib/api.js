import { normalizeBaseUrl } from './url.js'

export const DEFAULT_BLOG_URL = 'https://blog.niina.pro'

async function requestJson(baseUrl, path, { method = 'GET', token = '', body } = {}) {
  const origin = normalizeBaseUrl(baseUrl)
  if (!origin) {
    throw new Error('博客地址无效，需以 http:// 或 https:// 开头')
  }

  const headers = {}
  if (token) headers['X-Reading-Token'] = token
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let res
  try {
    res = await fetch(`${origin}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error(`无法连接到 ${origin}，请检查网络、博客地址或服务状态`)
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 403) throw new Error('令牌验证失败（403），请检查 READING_ADMIN_TOKEN')
    if (res.status === 501) throw new Error('博客服务端尚未配置 READING_ADMIN_TOKEN（501）')
    throw new Error(typeof data.error === 'string' ? data.error : `请求失败（HTTP ${res.status}）`)
  }
  return data
}

export async function verifyConnection(baseUrl, token) {
  return requestJson(baseUrl, '/api/readings/verify', { token })
}

export async function lookupReadingByUrl(baseUrl, token, url) {
  const params = new URLSearchParams({ url })
  return requestJson(baseUrl, `/api/readings?${params}`, { token })
}

export async function listReadings(baseUrl, token, { status = 'published', limit = 100 } = {}) {
  const params = new URLSearchParams({ status, limit: String(limit) })
  return requestJson(baseUrl, `/api/readings?${params}`, { token })
}

export async function saveReading(baseUrl, token, payload) {
  return requestJson(baseUrl, '/api/readings', {
    method: 'POST',
    token,
    body: { ...payload, upsert: true },
  })
}

export async function updateReading(baseUrl, token, id, patch) {
  return requestJson(baseUrl, `/api/readings/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: patch,
  })
}

export async function deleteReading(baseUrl, token, id) {
  return requestJson(baseUrl, `/api/readings/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  })
}
