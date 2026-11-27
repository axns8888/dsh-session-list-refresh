import { describe, expect, it, vi } from 'vitest'
import { createFreshCatalogReader, type CatalogHost } from '../src/catalog.js'

function fixture() {
  let revision = 'first'
  let lastPromptAt = 10
  let live = false
  let fail = false
  const host: CatalogHost = {
    controller: { list: async () => ({ items: [{ sessionId: 'cold', updatedAt: 1, blank: false }] }) },
    persistence: { list: async () => [{ header: { id: 'cold' }, revision }] },
    query: { inspectSession: vi.fn(async (_id, read) => {
      if (fail) throw new Error('broken storage')
      return read({})
    }) },
    projections: {
      summaryKeys: () => ['title', 'sessionListMetadata'],
      snapshot: () => ({ asOfSeq: lastPromptAt, values: {
        title: '外部合成会话', sessionListMetadata: { blank: false, lastPromptAt },
      } }),
    },
    sessions: { get: () => live ? {} : undefined },
  }
  return { host, change: () => { revision = 'second'; lastPromptAt = 20 },
    setLive: () => { live = true }, fail: () => { fail = true } }
}

describe('冷会话列表使用日志修订，而非陈旧的控制器摘要', () => {
  it('目录摘要始终不变时仍更新活动时间和标题，未改动修订不重复读日志', async () => {
    const f = fixture()
    const read = createFreshCatalogReader(f.host)
    const signal = new AbortController().signal
    expect((await read(signal)).items[0]).toMatchObject({ updatedAt: 10,
      projections: { values: { title: '外部合成会话' } } })
    await read(signal)
    expect(f.host.query.inspectSession).toHaveBeenCalledTimes(1)
    f.change()
    expect((await read(signal)).items[0]?.updatedAt).toBe(20)
    expect(f.host.query.inspectSession).toHaveBeenCalledTimes(2)
  })
  it('实时会话保持宿主值，不用磁盘冷投影覆盖', async () => {
    const f = fixture(); f.setLive()
    const read = createFreshCatalogReader(f.host)
    expect((await read(new AbortController().signal)).items[0]?.updatedAt).toBe(1)
    expect(f.host.query.inspectSession).not.toHaveBeenCalled()
  })
  it('损坏日志拒绝本次完整目录，不能把失败当作空目录删除条目', async () => {
    const f = fixture(); f.fail()
    const read = createFreshCatalogReader(f.host)
    await expect(read(new AbortController().signal)).rejects.toThrow('broken storage')
  })
})
