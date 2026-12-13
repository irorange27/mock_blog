import type { Env } from './types'

export { CommentStore } from './comments'
export { ReadingStore } from './readings'

const READING_BODY_MAX = 64 * 1024

const READING_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Reading-Token',
  'Access-Control-Max-Age': '86400',
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (pathname.startsWith('/api/comments')) {
      return handleComments(request, env, pathname)
    }
    if (pathname === '/api/readings' || pathname.startsWith('/api/readings/')) {
      return handleReadings(request, env, pathname)
    }
    if (pathname.startsWith('/api/')) {
      return Response.json({ error: 'not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    }
    // 其余请求交给静态资产；未命中时按 not_found_handling 返回 404 页
    return env.ASSETS.fetch(request)
  },
}

function apiJson(body: unknown, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Cache-Control', 'no-store')
  return Response.json(body, { status, headers: responseHeaders })
}

function withReadingCors(response: Response): Response {
  const headers = new Headers(response.headers)
  headers.set('Cache-Control', 'no-store')
  for (const [k, v] of Object.entries(READING_CORS_HEADERS)) {
    headers.set(k, v)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

function readingJson(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders)
  for (const [k, v] of Object.entries(READING_CORS_HEADERS)) {
    headers.set(k, v)
  }
  return apiJson(body, status, headers)
}

function verifyReadingAuth(request: Request, env: Env): Response | null {
  if (!env.READING_ADMIN_TOKEN) {
    return readingJson({ error: 'reading write disabled' }, 501)
  }
  const token = request.headers.get('x-reading-token') ?? ''
  if (!timingSafeEqual(token, env.READING_ADMIN_TOKEN)) {
    return readingJson({ error: 'forbidden' }, 403)
  }
  return null
}

function isReadingAuthed(request: Request, env: Env): boolean {
  if (!env.READING_ADMIN_TOKEN) return false
  const token = request.headers.get('x-reading-token') ?? ''
  return Boolean(token) && timingSafeEqual(token, env.READING_ADMIN_TOKEN)
}

// 最近阅读 API：
// - GET    /api/readings            公开列表（published）；带令牌可查 inbox/all 或按 ?url= 查重
// - GET    /api/readings/verify     校验 Chrome 插件令牌并返回统计
// - POST   /api/readings            新建或 upsert 阅读笔记（需 X-Reading-Token）
// - PATCH  /api/readings/<id>       更新笔记 / 从待整理发布（需 X-Reading-Token）
// - DELETE /api/readings/<id>       删除笔记（需 X-Reading-Token）
async function handleReadings(request: Request, env: Env, pathname: string): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: READING_CORS_HEADERS })
  }
  if (!env.READINGS) {
    return readingJson({ error: 'readings disabled' }, 501)
  }

  const rest = pathname.slice('/api/readings'.length).replace(/^\/+/, '')
  const stub = env.READINGS.get(env.READINGS.idFromName('readings'))

  // 令牌连通性测试（供 Chrome 插件设置页一键验证）
  if (rest === 'verify') {
    if (request.method !== 'GET') {
      return readingJson({ error: 'method not allowed' }, 405, { Allow: 'GET, OPTIONS' })
    }
    const denied = verifyReadingAuth(request, env)
    if (denied) return denied
    return withReadingCors(await stub.fetch(new Request('https://readings/stats')))
  }

  if (!rest) {
    if (request.method === 'GET') {
      const reqUrl = new URL(request.url)
      const authed = isReadingAuthed(request, env)
      const lookupUrl = reqUrl.searchParams.get('url')
      if (lookupUrl !== null) {
        const params = new URLSearchParams({
          url: lookupUrl,
          includeInbox: authed ? '1' : '0',
        })
        return withReadingCors(await stub.fetch(new Request(`https://readings/lookup?${params}`)))
      }

      const status = reqUrl.searchParams.get('status') ?? 'published'
      if (status !== 'published') {
        const denied = verifyReadingAuth(request, env)
        if (denied) return denied
      }

      const params = new URLSearchParams()
      for (const key of ['status', 'tag', 'mastery', 'q', 'limit', 'offset', 'summary']) {
        const val = reqUrl.searchParams.get(key)
        if (val !== null) params.set(key, val)
      }
      if (authed) params.set('includeInboxCount', '1')

      return withReadingCors(await stub.fetch(new Request(`https://readings/list?${params}`)))
    }

    if (request.method === 'POST') {
      const denied = verifyReadingAuth(request, env)
      if (denied) return denied

      const body = await request.text()
      if (body.length > READING_BODY_MAX) {
        return readingJson({ error: 'payload too large' }, 413)
      }
      return withReadingCors(
        await stub.fetch(
          new Request('https://readings/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          }),
        ),
      )
    }

    return readingJson({ error: 'method not allowed' }, 405, { Allow: 'GET, POST, OPTIONS' })
  }

  let decodedId: string
  try {
    decodedId = decodeURIComponent(rest)
  } catch {
    return readingJson({ error: 'invalid id' }, 400)
  }
  if (!decodedId || decodedId.includes('/') || decodedId.length > 64) {
    return readingJson({ error: 'invalid id' }, 400)
  }

  if (request.method === 'PATCH') {
    const denied = verifyReadingAuth(request, env)
    if (denied) return denied

    const rawBody = await request.text()
    if (rawBody.length > READING_BODY_MAX) {
      return readingJson({ error: 'payload too large' }, 413)
    }
    let parsed: Record<string, unknown>
    try {
      const val = JSON.parse(rawBody) as unknown
      if (!val || typeof val !== 'object' || Array.isArray(val)) {
        return readingJson({ error: 'invalid payload' }, 400)
      }
      parsed = val as Record<string, unknown>
    } catch {
      return readingJson({ error: 'invalid payload' }, 400)
    }

    return withReadingCors(
      await stub.fetch(
        new Request('https://readings/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...parsed, id: decodedId }),
        }),
      ),
    )
  }

  if (request.method === 'DELETE') {
    const denied = verifyReadingAuth(request, env)
    if (denied) return denied

    return withReadingCors(
      await stub.fetch(
        new Request('https://readings/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: decodedId }),
        }),
      ),
    )
  }

  return readingJson({ error: 'method not allowed' }, 405, { Allow: 'PATCH, DELETE, OPTIONS' })
}

// 评论 API：GET /api/comments/<slug>、POST /api/comments/<slug>、DELETE /api/comments/<id>。
// 删除需要博主令牌，见 handleComments。
async function handleComments(request: Request, env: Env, pathname: string): Promise<Response> {
  const rest = pathname.slice('/api/comments'.length).replace(/^\/+/, '')
  if (!rest) return apiJson({ error: 'not found' }, 404)

  let decoded: string
  try {
    decoded = decodeURIComponent(rest)
  } catch {
    return apiJson({ error: 'invalid slug' }, 400)
  }

  const stub = env.COMMENTS.get(env.COMMENTS.idFromName('comments'))

  // 删除走单独的动词，避免把 id 与 slug 混在同一个路径参数里。
  if (request.method === 'DELETE') {
    if (!env.COMMENT_ADMIN_TOKEN) {
      return apiJson({ error: 'delete disabled' }, 501)
    }
    if (!timingSafeEqual(request.headers.get('x-comment-token') ?? '', env.COMMENT_ADMIN_TOKEN)) {
      return apiJson({ error: 'forbidden' }, 403)
    }
    return stub.fetch(
      new Request('https://comments/delete', {
        method: 'POST',
        body: JSON.stringify({ id: decoded }),
      }),
    )
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    return apiJson({ error: 'method not allowed' }, 405, { Allow: 'GET, POST, DELETE' })
  }
  if (!isValidSlug(decoded)) {
    return apiJson({ error: 'invalid slug' }, 400)
  }

  // 用静态产物确认文章存在：拒绝为不存在的 slug 建立数据。
  const postPath = decoded.split('/').map(encodeURIComponent).join('/')
  const post = await env.ASSETS.fetch(
    new Request(`https://assets.local/posts/${postPath}/`, { method: 'HEAD' }),
  )
  if (!post.ok) {
    return apiJson({ error: 'post not found' }, 404)
  }

  if (request.method === 'GET') {
    return stub.fetch(new Request(`https://comments/list?slug=${encodeURIComponent(decoded)}`))
  }

  const body = await request.text()
  if (body.length > 8 * 1024) {
    return apiJson({ error: 'payload too large' }, 413)
  }

  // 限流与审计用的 IP：Cloudflare 注入的 CF-Connecting-IP 不可伪造，
  // 转发时改名成 x-comment-ip，避免 DO 侧直接信任任意请求头。
  // 用普通对象而不是 Headers 实例：测试环境（happy-dom）下 Headers 会被平台实现
  // 覆盖，作为 Request init 传入时非 Content-Type 的头会被悄悄丢掉。
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) headers['x-comment-ip'] = ip

  return stub.fetch(
    new Request('https://comments/create', { method: 'POST', headers, body }),
  )
}

// 常数时间比较，避免用响应时间逐字符猜出令牌。
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false

  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

// slug 即 content/posts 的文件名去后缀：允许目录层级，但不允许空段、点路径、反斜杠或控制字符。
function isValidSlug(slug: string): boolean {
  if (!slug || slug.length > 200) return false

  return slug.split('/').every((segment) =>
    segment.length > 0
    && segment !== '.'
    && segment !== '..'
    && !segment.includes('\\')
    && !/[\u0000-\u001f\u007f]/.test(segment),
  )
}
