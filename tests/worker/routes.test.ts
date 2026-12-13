import { describe, it, expect, vi, beforeEach } from 'vitest'
import worker from '../../worker/index'
import type { AssetFetcher, DurableObjectNamespace, Env } from '../../worker/types'

/**
 * Worker 路由层测试：只验证「请求怎么被派发」，不重复测存储语义
 * （那部分在 tests/worker/comments.test.ts）。
 */

interface Recorded {
  url: string
  method: string
  body: string
  headers: Headers
}

function createEnv(options: { postExists?: boolean; token?: string; readingToken?: string } = {}) {
  const calls: Recorded[] = []

  const assets: AssetFetcher = {
    async fetch(request: Request) {
      const url = new URL(request.url)
      if (url.pathname.startsWith('/posts/')) {
        return new Response(null, { status: options.postExists === false ? 404 : 200 })
      }
      // 只有 GET/HEAD 才回正文，避免 HEAD 探测被 404 分支吞掉
      const body = request.method === 'HEAD' ? null : 'asset'
      return new Response(body, { status: 200 })
    },
  }

  const stub = {
    async fetch(request: Request | string) {
      const req = typeof request === 'string' ? new Request(request) : request
      calls.push({
        url: req.url,
        method: req.method,
        body: await req.text().catch(() => ''),
        headers: req.headers,
      })
      return Response.json({ ok: true })
    },
  }

  const namespace: DurableObjectNamespace = {
    idFromName: (name: string) => ({ toString: () => name }),
    get: () => stub,
  }

  const env: Env = {
    ASSETS: assets,
    COMMENTS: namespace,
    READINGS: namespace,
    COMMENT_ADMIN_TOKEN: options.token,
    READING_ADMIN_TOKEN: options.readingToken,
  }

  return { env, calls }
}

const run = (env: Env, path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(`https://blog.local${path}`, init), env)

let ctx: ReturnType<typeof createEnv>

beforeEach(() => {
  ctx = createEnv()
})

describe('Worker 路由 — 评论', () => {
  it('GET 读取时先确认文章存在，再转发给 DO', async () => {
    const res = await run(ctx.env, '/api/comments/hello-world')

    expect(res.status).toBe(200)
    expect(ctx.calls).toHaveLength(1)
    expect(ctx.calls[0]!.url).toBe('https://comments/list?slug=hello-world')
  })

  it('文章不存在时返回 404，且不碰 DO', async () => {
    const { env, calls } = createEnv({ postExists: false })
    const res = await run(env, '/api/comments/no-such-post')

    expect(res.status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  it('非法 slug 直接 400', async () => {
    const res = await run(ctx.env, '/api/comments/..%2Fetc')
    expect(res.status).toBe(400)
  })

  it('中文 slug 会先解码再校验文章存在', async () => {
    const res = await run(ctx.env, `/api/comments/${encodeURIComponent('技术/你好')}`)
    expect(res.status).toBe(200)
    expect(ctx.calls[0]!.url).toBe(`https://comments/list?slug=${encodeURIComponent('技术/你好')}`)
  })

  it('POST 把 CF-Connecting-IP 改名成 x-comment-ip 转发', async () => {
    const res = await run(ctx.env, '/api/comments/hello-world', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
      body: JSON.stringify({ nick: 'x', body: 'y' }),
    })

    expect(res.status).toBe(200)
    expect(ctx.calls[0]!.headers.get('x-comment-ip')).toBe('1.2.3.4')
  })

  it('客户端自带的 x-comment-ip 不会被透传（防伪造）', async () => {
    await run(ctx.env, '/api/comments/hello-world', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-comment-ip': '9.9.9.9' },
      body: JSON.stringify({ nick: 'x', body: 'y' }),
    })

    expect(ctx.calls[0]!.headers.get('x-comment-ip')).toBeNull()
  })

  it('超大请求体返回 413，不转发', async () => {
    const res = await run(ctx.env, '/api/comments/hello-world', {
      method: 'POST',
      body: 'x'.repeat(9 * 1024),
    })

    expect(res.status).toBe(413)
    expect(ctx.calls).toHaveLength(0)
  })

  it('不支持的动词返回 405 并给出 Allow', async () => {
    const res = await run(ctx.env, '/api/comments/hello-world', { method: 'PUT' })
    expect(res.status).toBe(405)
    expect(res.headers.get('Allow')).toContain('GET')
  })
})

describe('Worker 路由 — 删除', () => {
  it('未配置令牌时删除接口整体关闭', async () => {
    const res = await run(ctx.env, '/api/comments/c1', {
      method: 'DELETE',
      headers: { 'x-comment-token': 'anything' },
    })

    expect(res.status).toBe(501)
    expect(ctx.calls).toHaveLength(0)
  })

  it('令牌错误返回 403', async () => {
    const { env, calls } = createEnv({ token: 'secret' })
    const res = await run(env, '/api/comments/c1', {
      method: 'DELETE',
      headers: { 'x-comment-token': 'wrong' },
    })

    expect(res.status).toBe(403)
    expect(calls).toHaveLength(0)
  })

  it('令牌正确时转发删除（不校验文章存在，删的是评论 id）', async () => {
    const { env, calls } = createEnv({ token: 'secret', postExists: false })
    const res = await run(env, '/api/comments/c1', {
      method: 'DELETE',
      headers: { 'x-comment-token': 'secret' },
    })

    expect(res.status).toBe(200)
    expect(calls[0]!.url).toBe('https://comments/delete')
    expect(calls[0]!.body).toBe(JSON.stringify({ id: 'c1' }))
  })
})

describe('Worker 路由 — 已下线的接口', () => {
  // 阅读量功能整体移除（上报一直 400、线上从未生效），接口直接 404，
  // 不要再打到任何 Durable Object 上。
  it('/api/views/* 返回 404 且不触发 DO', async () => {
    const res = await run(ctx.env, '/api/views/hello-world')
    expect(res.status).toBe(404)
    expect(ctx.calls).toHaveLength(0)
  })

  it('静态资产路径不被评论路由截胡', async () => {
    // 用 /about 断言「透传的是静态资产响应」：/posts/* 在 mock 里要同时充当
    // 文章存在性探针（HEAD+空 body），不适合再复用成正文断言。
    const res = await run(ctx.env, '/about')

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('asset')
    expect(ctx.calls).toHaveLength(0)
  })
})

describe('Worker 路由 — 最近阅读', () => {
  it('OPTIONS 预检返回 204 与 CORS 头（供 Chrome 插件跨域调用）', async () => {
    const res = await run(ctx.env, '/api/readings', { method: 'OPTIONS' })
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-Reading-Token')
  })

  it('GET 公开列表无需令牌直接转发给 READINGS DO', async () => {
    const res = await run(ctx.env, '/api/readings?tag=LLM')
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(ctx.calls[0]!.url).toBe('https://readings/list?tag=LLM')
  })

  it('读取 inbox 待整理列表必须提供正确令牌', async () => {
    const { env, calls } = createEnv({ readingToken: 'r-secret' })
    const denied = await run(env, '/api/readings?status=inbox')
    expect(denied.status).toBe(403)
    expect(calls).toHaveLength(0)

    const ok = await run(env, '/api/readings?status=inbox', {
      headers: { 'X-Reading-Token': 'r-secret' },
    })
    expect(ok.status).toBe(200)
    expect(calls[0]!.url).toContain('status=inbox')
    expect(calls[0]!.url).toContain('includeInboxCount=1')
  })

  it('GET /api/readings/verify 校验令牌并返回统计', async () => {
    const { env, calls } = createEnv({ readingToken: 'r-secret' })
    const bad = await run(env, '/api/readings/verify', {
      headers: { 'X-Reading-Token': 'wrong' },
    })
    expect(bad.status).toBe(403)
    expect(calls).toHaveLength(0)

    const good = await run(env, '/api/readings/verify', {
      headers: { 'X-Reading-Token': 'r-secret' },
    })
    expect(good.status).toBe(200)
    expect(calls[0]!.url).toBe('https://readings/stats')
  })

  it('POST/PATCH/DELETE 校验令牌与请求体上限', async () => {
    const { env, calls } = createEnv({ readingToken: 'r-secret' })

    const unauth = await run(env, '/api/readings', {
      method: 'POST',
      body: JSON.stringify({ title: 'x', url: 'https://a.com' }),
    })
    expect(unauth.status).toBe(403)

    const tooBig = await run(env, '/api/readings', {
      method: 'POST',
      headers: { 'X-Reading-Token': 'r-secret' },
      body: 'x'.repeat(65 * 1024),
    })
    expect(tooBig.status).toBe(413)

    const created = await run(env, '/api/readings', {
      method: 'POST',
      headers: { 'X-Reading-Token': 'r-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'x', url: 'https://a.com', tldr: 'ok' }),
    })
    expect(created.status).toBe(200)
    expect(calls[0]!.url).toBe('https://readings/create')

    const patched = await run(env, '/api/readings/r-1', {
      method: 'PATCH',
      headers: { 'X-Reading-Token': 'r-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({ tldr: 'updated' }),
    })
    expect(patched.status).toBe(200)
    expect(calls[1]!.url).toBe('https://readings/update')
    expect(JSON.parse(calls[1]!.body)).toEqual({ tldr: 'updated', id: 'r-1' })

    const deleted = await run(env, '/api/readings/r-1', {
      method: 'DELETE',
      headers: { 'X-Reading-Token': 'r-secret' },
    })
    expect(deleted.status).toBe(200)
    expect(calls[2]!.url).toBe('https://readings/delete')
    expect(JSON.parse(calls[2]!.body)).toEqual({ id: 'r-1' })
  })
})
