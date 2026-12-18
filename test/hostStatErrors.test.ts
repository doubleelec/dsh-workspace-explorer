import { describe, expect, it, vi } from 'vitest'

// 注入一次真实 fs 错误:只让名为 blocked 的路径 stat 抛 EACCES,其余交给真实实现。
// 验证 host 的预检不会把权限错误吞成 missing-source(§8 fail-fast)。
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    stat(path: unknown) {
      if (String(path).endsWith('blocked')) {
        return Promise.reject(Object.assign(new Error('permission denied: blocked'), { code: 'EACCES' }))
      }
      return actual.stat(path as string)
    },
  }
})

import plugin from '../src/index'

async function callRoute(path: string, body: Record<string, unknown>): Promise<Record<string, any>> {
  const routes: any[] = []
  ;(plugin as any).apply({
    webServer: {
      register(route: any) {
        routes.push(route)
        return () => {
          const i = routes.indexOf(route)
          if (i >= 0) routes.splice(i, 1)
        }
      },
    },
    effect(fn: any) { return fn() },
  })
  const route = routes.find((r) => r.path === `/dsh-we/api/${path}`)
  expect(route).toBeTruthy()
  const raw = JSON.stringify(body)
  const req: any = { url: '', method: 'POST', headers: {}, async *[Symbol.asyncIterator]() { yield raw } }
  let out = ''
  const res: any = { statusCode: 200, writeHead(s: number) { this.statusCode = s }, end(b: any) { out = String(b) } }
  await route.handler(req, res)
  return JSON.parse(out)
}

describe('file operations: real fs errors stay visible', () => {
  it('rename reports EACCES from stat instead of missing-source', async () => {
    const res = await callRoute('rename', { root: process.cwd(), rel: 'blocked', newName: 'b.txt' })
    expect(res.ok).toBe(false)
    expect(res.error).not.toBe('missing-source')
    expect(String(res.error)).toMatch(/permission denied|EACCES/i)
  })

  it('copy reports EACCES from source stat instead of missing-source', async () => {
    const res = await callRoute('copy', { root: process.cwd(), sources: ['blocked'], destRel: '' })
    expect(res.ok).toBe(false)
    expect(res.error).not.toBe('missing-source')
    expect(String(res.error)).toMatch(/permission denied|EACCES/i)
  })
})
