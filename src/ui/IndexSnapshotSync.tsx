import { useEffect } from 'react'
import { uploadSnapshot } from '../data/friends'
import { useDeviceLinkedTo } from '../data/sync'
import { snapshotFrom } from '../domain/friends'
import { useIndexSummary } from './useIndex'

/**
 * While signed in, keeps the cloud copy of your index snapshot current, so friends see your latest
 * index. Only on a device linked to this account, so rounds another golfer left here never become your index.
 * Renders nothing. A failed upload (no signal) is retried the next time the app opens.
 */
export function IndexSnapshotSync({ userId }: { userId: string }) {
  const summary = useIndexSummary()
  const linked = useDeviceLinkedTo(userId)
  const body = linked && summary ? JSON.stringify(snapshotFrom(summary)) : null
  useEffect(() => {
    if (!body) return
    const t = setTimeout(() => {
      uploadSnapshot(userId, JSON.parse(body)).catch(() => {})
    }, 2000)
    return () => clearTimeout(t)
  }, [body, userId])
  return null
}
