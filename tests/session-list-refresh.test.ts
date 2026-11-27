import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionListReconciler, startSessionListRefresh, apply, inject, name, type SessionCatalog } from '../src/index.js'

const row = (sessionId: string, updatedAt = 1) => ({ sessionId, updatedAt, running: false, blank: false })
function provideLiveCatalogServices(ctx: Context): void {
  ctx.reflect.provide('sessionPersistence', { list: async () => [] }, undefined)
  ctx.reflect.provide('sessionQuery', {}, undefined)
  ctx.reflect.provide('sessionProjections', { summaryKeys: () => [] }, undefined)
  ctx.reflect.provide('sessions', { get: () => ({}) }, undefined)
}

describe('desktop session list reconciliation', () => {
  it('publishes external additions, changed rows and deletions while preserving projection fields', () => {
    const reconciler = new SessionListReconciler()
    const original = { ...row('a'), projections: { kind: 'cached', values: { title: 'fixture' } } }
    expect(reconciler.reconcile({ items: [original] })).toEqual([{ type: 'added', summary: original }])
    expect(reconciler.reconcile({ items: [original] })).toEqual([])
    expect(reconciler.reconcile({ items: [row('a', 2), row('b')] })).toEqual([
      { type: 'added', summary: row('a', 2) }, { type: 'added', summary: row('b') },
    ])
    expect(reconciler.reconcile({ items: [row('b')] })).toEqual([{ type: 'removed', sessionId: 'a' }])
  })

  it('retains the last successful catalog on malformed and duplicate identities', () => {
    const reconciler = new SessionListReconciler()
    reconciler.reconcile({ items: [row('a')] })
    expect(() => reconciler.reconcile({ items: [row('b'), row('b')] })).toThrow('Invalid session catalog identity')
    expect(reconciler.reconcile({ items: [] })).toEqual([{ type: 'removed', sessionId: 'a' }])
  })

  it('retries changes and deletions after a publication failure', () => {
    const reconciler = new SessionListReconciler()
    reconciler.reconcile({ items: [row('a')] })
    expect(() => reconciler.reconcile({ items: [row('b')] }, () => { throw new Error('fixture failure') })).toThrow()
    expect(reconciler.reconcile({ items: [row('b')] })).toEqual([
      { type: 'added', summary: row('b') }, { type: 'removed', sessionId: 'a' },
    ])
  })
})

describe('desktop receiver lifecycle', () => {
  afterEach(() => { vi.useRealTimers() })

  it('mounts in Cordis, publishes host events and stops polling on unload', async () => {
    vi.useFakeTimers()
    const ctx = new Context()
    provideLiveCatalogServices(ctx)
    const list = vi.fn().mockResolvedValue({ items: [row('external')] })
    ctx.reflect.provide('sessionController', { list }, undefined)
    const notices: unknown[] = []
    const eventHost = ctx as unknown as { on(event: string, listener: (value: unknown) => void): () => void }
    const removeListener = eventHost.on('api-session/added', value => { notices.push(value) })
    const fiber = ctx.plugin({ name, inject, apply })
    try {
      await fiber.await()
      await vi.advanceTimersByTimeAsync(0)
      expect(notices).toEqual([row('external')])
      expect(list).toHaveBeenCalledTimes(1)
      await fiber.dispose()
      await vi.advanceTimersByTimeAsync(10_000)
      expect(list).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      removeListener()
      await fiber.dispose()
    }
  })

  it('advances existing row recency through activity events without requiring a new identity', async () => {
    vi.useFakeTimers()
    const ctx = new Context()
    provideLiveCatalogServices(ctx)
    const yesterday = 1_700_000_000_000
    const today = yesterday + 86_400_000
    const list = vi.fn().mockResolvedValueOnce({ items: [row('existing', yesterday)] })
      .mockResolvedValue({ items: [row('existing', today)] })
    ctx.reflect.provide('sessionController', { list }, undefined)
    // DSH ignores updatedAt on /added for an existing row; /activity owns it.
    let displayedAt = yesterday
    const eventHost = ctx as unknown as {
      on(event: string, listener: (id: string, time: number) => void): () => void
    }
    const activities: number[] = []
    const remove = eventHost.on('api-session/activity', (id, time) => {
      expect(id).toBe('existing')
      activities.push(time)
      displayedAt = Math.max(displayedAt, time)
    })
    const fiber = ctx.plugin({ name, inject, apply })
    try {
      await fiber.await()
      await vi.advanceTimersByTimeAsync(0)
      expect(displayedAt).toBe(yesterday)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(displayedAt).toBe(today)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(activities).toEqual([yesterday, today])
    } finally {
      await fiber.dispose()
      remove()
    }
  })

  it('serializes slow reads and does not publish after disposal', async () => {
    vi.useFakeTimers()
    let finish!: (catalog: SessionCatalog) => void
    const read = vi.fn((_signal: AbortSignal) => new Promise<SessionCatalog>(resolve => { finish = resolve }))
    const publish = vi.fn()
    const dispose = startSessionListRefresh({ read, publish, reportFailure: vi.fn() })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(read).toHaveBeenCalledTimes(1)
    dispose()
    expect(read.mock.calls[0]![0].aborted).toBe(true)
    finish({ items: [row('a')] })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(publish).not.toHaveBeenCalled()
    expect(read).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('preserves rows on read failure, backs off, and recovers on the next complete snapshot', async () => {
    vi.useFakeTimers()
    const read = vi.fn<(signal: AbortSignal) => Promise<SessionCatalog>>()
      .mockResolvedValueOnce({ items: [row('a')] })
      .mockRejectedValueOnce(new Error('private exception must not escape'))
      .mockResolvedValue({ items: [row('b')] })
    const publish = vi.fn()
    const reportFailure = vi.fn()
    const dispose = startSessionListRefresh({ read, publish, reportFailure })
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(publish).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(reportFailure).toHaveBeenCalledWith()
      expect(publish).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(9_999)
      expect(read).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(publish.mock.calls.slice(1).map(call => call[0])).toEqual([
        { type: 'added', summary: row('b') }, { type: 'removed', sessionId: 'a' },
      ])
    } finally { dispose() }
    expect(vi.getTimerCount()).toBe(0)
  })
})
