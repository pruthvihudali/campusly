import { supabase } from '../lib/supabase'

export const OFFLINE_QUEUE_KEY = 'campusly_offline_attendance_queue'

export function readOfflineQueue() {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function writeOfflineQueue(items) {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function enqueueAttendanceOffline(payload) {
  const current = readOfflineQueue()
  // Keep latest status per session + usn
  const filtered = current.filter(
    (item) => !(item.p_session_id === payload.p_session_id && item.p_usn === payload.p_usn)
  )
  const next = [
    ...filtered,
    {
      ...payload,
      queuedAt: new Date().toISOString(),
    },
  ]
  writeOfflineQueue(next)
  return next.length
}

export function isLikelyNetworkError(error) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (!error) return false
  const msg = String(error.message || error).toLowerCase()
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    msg.includes('offline')
  )
}

export async function flushOfflineAttendanceQueue() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { flushed: 0, remaining: readOfflineQueue().length }
  }

  const queue = readOfflineQueue()
  if (queue.length === 0) {
    return { flushed: 0, remaining: 0 }
  }

  const remaining = []
  let flushed = 0

  for (const item of queue) {
    try {
      const { error } = await supabase.rpc('mark_student_present', {
        p_session_id: item.p_session_id,
        p_usn: item.p_usn,
        p_status: item.p_status,
        p_device_id: item.p_device_id ?? null,
        p_rfid_uid: item.p_rfid_uid ?? null,
        p_source: item.p_source ?? 'manual',
      })

      if (error && isLikelyNetworkError(error)) {
        remaining.push(item)
      } else if (!error) {
        flushed += 1
      }
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        remaining.push(item)
      }
    }
  }

  writeOfflineQueue(remaining)
  return { flushed, remaining: remaining.length }
}
