import type { Context } from '@deepseek-ai/cordis'
import { createFreshCatalogReader, type CatalogHost } from './catalog.js'

/** The public, passive Session Controller list result; extra projection fields are preserved. */
export interface SessionSummary {
  sessionId: string
  [key: string]: unknown
}
export interface SessionCatalog {
  items: SessionSummary[]
}
export type SessionListNotice =
  | { type: 'added'; summary: SessionSummary }
  | { type: 'removed'; sessionId: string }

/**
 * Reconcile successful, complete catalog reads. Failed reads must not be passed
 * here: treating a transport or storage failure as an empty list would hide
 * valid conversations. No sessions are opened, resumed, copied, or rewritten.
 */
export class SessionListReconciler {
  private previous = new Map<string, string>()

  reconcile(catalog: SessionCatalog, publish?: (notice: SessionListNotice) => void): SessionListNotice[] {
    const next = new Map<string, string>()
    for (const item of catalog.items) {
      if (typeof item.sessionId !== 'string' || item.sessionId === '' || next.has(item.sessionId)) {
        throw new Error('Invalid session catalog identity')
      }
      next.set(item.sessionId, JSON.stringify(item))
    }
    const notices: SessionListNotice[] = []
    for (const summary of catalog.items) {
      if (this.previous.get(summary.sessionId) !== next.get(summary.sessionId)) {
        notices.push({ type: 'added', summary })
      }
    }
    for (const sessionId of this.previous.keys()) {
      if (!next.has(sessionId)) notices.push({ type: 'removed', sessionId })
    }
    for (const notice of notices) publish?.(notice)
    this.previous = next
    return notices
  }
}

export interface RefreshHost {
  read(signal: AbortSignal): Promise<SessionCatalog>
  publish(notice: SessionListNotice): void
  reportFailure(): void
}

/** One receiver lifetime: serialized pulls, bounded timers, and no publication after disposal. */
export function startSessionListRefresh(host: RefreshHost, intervalMs = 2_000): () => void {
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 250 || intervalMs > 60_000) {
    throw new Error('Session list refresh interval must be between 250 and 60000 ms')
  }
  const controller = new AbortController()
  const reconciler = new SessionListReconciler()
  let timer: ReturnType<typeof setTimeout> | undefined
  const tick = async (): Promise<void> => {
    let delay = intervalMs
    try {
      const catalog = await host.read(controller.signal)
      if (controller.signal.aborted) return
      reconciler.reconcile(catalog, notice => {
        if (!controller.signal.aborted) host.publish(notice)
      })
    } catch {
      if (controller.signal.aborted) return
      // Fixed diagnostics only: catalog rows/errors can contain private titles and paths.
      host.reportFailure()
      delay = Math.max(intervalMs, 10_000)
    } finally {
      if (!controller.signal.aborted) {
        timer = setTimeout(() => { void tick() }, delay)
        timer.unref?.()
      }
    }
  }
  void tick()
  return () => {
    controller.abort()
    clearTimeout(timer)
  }
}

export const name = 'dsh-session-list-refresh'
export const inject = ['sessionController', 'sessionPersistence', 'sessionQuery', 'sessionProjections', 'sessions']

/**
 * Optional DESKTOP HOST receiver. Loading this only in Multica's headless
 * process cannot update another process's UI. It deliberately reads only the
 * desktop's existing authorized catalog and never imports isolated Multica roots.
 * Mounting this entry requires explicit desktop plugin registration.
 */
export function apply(ctx: Context): void {
  const host = ctx as unknown as {
    sessionController: { list(request: Record<string, never>, signal: AbortSignal): Promise<SessionCatalog> }
    emit(event: 'api-session/added', summary: SessionSummary): void
    emit(event: 'api-session/removed', sessionId: string): void
    emit(event: 'api-session/activity', sessionId: string, updatedAt: number): void
  }
  const services = ctx as unknown as {
    sessionPersistence: CatalogHost['persistence']
    sessionQuery: CatalogHost['query']
    sessionProjections: CatalogHost['projections']
    sessions: CatalogHost['sessions']
  }
  const read = createFreshCatalogReader({ controller: host.sessionController,
    persistence: services.sessionPersistence, query: services.sessionQuery,
    projections: services.sessionProjections, sessions: services.sessions })
  const dispose = startSessionListRefresh({
    read,
    publish: notice => {
      if (notice.type === 'added') {
        host.emit('api-session/added', notice.summary)
        // Existing rows ignore updatedAt on /added. The activity event owns
        // durable list recency, including grouping by today/yesterday.
        const updatedAt = notice.summary.updatedAt
        if (typeof updatedAt === 'number' && Number.isSafeInteger(updatedAt) && updatedAt >= 0) {
          host.emit('api-session/activity', notice.summary.sessionId, updatedAt)
        }
      } else host.emit('api-session/removed', notice.sessionId)
    },
    reportFailure: () => { process.stderr.write('dsh-session-list-refresh: catalog read failed; preserving previous rows\n') },
  })
  ctx.effect(() => dispose, 'dsh session list refresh receiver')
}
