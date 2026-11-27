import type { SessionCatalog, SessionSummary } from './index.js'

interface Snapshot {
  asOfSeq: number
  values: Record<string, unknown>
}
interface Metadata { blank: boolean; lastPromptAt: number | null }
export interface CatalogHost {
  controller: { list(request: Record<string, never>, signal: AbortSignal): Promise<SessionCatalog> }
  persistence: { list(options: { signal: AbortSignal }): Promise<Array<{ header: { id: string }; revision: unknown }>> }
  query: { inspectSession(id: string, read: (session: unknown) => Snapshot, signal: AbortSignal): Promise<Snapshot> }
  projections: { summaryKeys(): string[]; snapshot(session: unknown, keys: string[]): Snapshot }
  sessions: { get(id: string): unknown }
}

/**
 * 冷列表只读取检查点，不能证明它与外部日志一致。按持久化修订重新
 * 折叠改变的冷会话，使用官方只读查询接口；不恢复 Agent，不写日志。
 * 一次读取失败整体拒绝，调用方保留旧目录，不把异常当作权威删除。
 */
export function createFreshCatalogReader(host: CatalogHost): (signal: AbortSignal) => Promise<SessionCatalog> {
  const cache = new Map<string, { revision: unknown; snapshot: Snapshot; metadata: Metadata }>()
  return async signal => {
    const catalog = await host.controller.list({}, signal)
    const records = await host.persistence.list({ signal })
    const revisions = new Map(records.map(record => [record.header.id, record.revision]))
    const keys = host.projections.summaryKeys()
    const items: SessionSummary[] = []
    for (const row of catalog.items) {
      signal.throwIfAborted()
      if (host.sessions.get(row.sessionId) || row.formatStatus === 'migration-required') {
        items.push(row)
        cache.delete(row.sessionId)
        continue
      }
      const revision = revisions.get(row.sessionId)
      if (revision === undefined) { items.push(row); continue }
      let entry = cache.get(row.sessionId)
      if (!entry || entry.revision !== revision) {
        const snapshot = await host.query.inspectSession(row.sessionId,
          session => host.projections.snapshot(session, keys), signal)
        const metadata = snapshot.values.sessionListMetadata as Metadata | undefined
        if (!metadata || typeof metadata.blank !== 'boolean'
          || (metadata.lastPromptAt !== null && (!Number.isSafeInteger(metadata.lastPromptAt) || metadata.lastPromptAt < 0))) {
          throw new Error('LIST_METADATA_UNAVAILABLE')
        }
        entry = { revision, snapshot, metadata }
        cache.set(row.sessionId, entry)
      }
      const currentTime = typeof row.updatedAt === 'number' ? row.updatedAt : 0
      items.push({ ...row,
        updatedAt: Math.max(currentTime, entry.metadata.lastPromptAt ?? 0),
        blank: entry.metadata.blank,
        projections: { kind: 'cached', ...entry.snapshot },
      })
    }
    for (const id of cache.keys()) if (!revisions.has(id)) cache.delete(id)
    return { items }
  }
}
