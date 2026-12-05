import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Heart,
  Loader2,
  Paperclip,
  Search,
  Users,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { fetchAndExportSessionCsv } from '../lib/exportSessionCsv'

function getInitials(name) {
  return (
    String(name || '')
      .trim()
      .split(/\s+/)
      .filter((w) => w && !w.endsWith('.'))
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'ST'
  )
}

function getFirstName(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter((w) => w && !w.endsWith('.'))
  return parts[0] || String(name || 'Staff')
}

function parseReportPayload(raw) {
  if (!raw) return null
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function formatRelativeTime(iso) {
  if (!iso) return ''
  const ts = new Date(iso).getTime()
  if (Number.isNaN(ts)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return 'now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h`
  const diffDays = Math.floor(diffHr / 24)
  return `${diffDays}d`
}

function formatDividerTimestamp(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (isToday) return `TODAY ${timeStr.toUpperCase()}`
  const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' }).toUpperCase()
  return `${dateStr}, ${timeStr.toUpperCase()}`
}

function getReportPreview(msg) {
  const report = parseReportPayload(msg.metadata || msg.session_payload)
  if (msg.message_type === 'attendance_share' && report?.subject_code) {
    return `Sent an attendance report • ${report.subject_code}`
  }
  return msg.content || ''
}

export function StaffConnectView({ pendingShare = null, onClearPendingShare }) {
  const { staffProfile } = useAuth()
  const myId = staffProfile?.staff_id

  const [staffDirectory, setStaffDirectory] = useState([])
  const [allMessages, setAllMessages] = useState([])
  const [loadingFeed, setLoadingFeed] = useState(true)
  const [chatError, setChatError] = useState('')

  // View A vs View B navigation: null = Inbox List, 'ALL' | staff_id = Active Thread
  const [activeThreadId, setActiveThreadId] = useState(null)
  const [inboxQuery, setInboxQuery] = useState('')

  // Composer & reactions
  const [draftText, setDraftText] = useState('')
  const [sending, setSending] = useState(false)
  const [likedMap, setLikedMap] = useState({})
  const [downloadingSessionId, setDownloadingSessionId] = useState(null)

  // Attach attendance bottom-sheet
  const [attachOpen, setAttachOpen] = useState(false)
  const [attachLoading, setAttachLoading] = useState(false)
  const [attachSessions, setAttachSessions] = useState([])

  // Detected JSONB column ('metadata' or 'session_payload') for safe inserts
  const payloadColumnRef = useRef(null)
  const lastTapRef = useRef({ id: null, ts: 0 })
  const feedEndRef = useRef(null)
  const textareaRef = useRef(null)

  // 1. Load staff_users directory
  useEffect(() => {
    let active = true
    supabase
      .from('staff_users')
      .select('staff_id, name, email, role, branch')
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (!active || !data) return
        setStaffDirectory(data)
      })
    return () => {
      active = false
    }
  }, [])

  const staffById = useMemo(() => {
    const map = new Map()
    staffDirectory.forEach((u) => map.set(u.staff_id, u))
    return map
  }, [staffDirectory])

  const peers = useMemo(
    () => staffDirectory.filter((u) => u.staff_id !== myId),
    [staffDirectory, myId]
  )

  const detectColumnFromRows = useCallback((rows) => {
    if (!rows || rows.length === 0) return
    const sample = rows[0]
    if (Object.prototype.hasOwnProperty.call(sample, 'metadata')) {
      payloadColumnRef.current = 'metadata'
    } else if (Object.prototype.hasOwnProperty.call(sample, 'session_payload')) {
      payloadColumnRef.current = 'session_payload'
    }
  }, [])

  // 2. Load messages involving me or All Staff broadcast + subscribe to Realtime
  const loadRelevantMessages = useCallback(async () => {
    if (!myId) return
    setLoadingFeed(true)
    setChatError('')

    const { data, error } = await supabase
      .from('staff_messages')
      .select('*')
      .or(`recipient_id.is.null,sender_id.eq.${myId},recipient_id.eq.${myId}`)
      .order('created_at', { ascending: true })
      .limit(200)

    if (error) {
      setChatError(error.message)
      setAllMessages([])
    } else {
      const list = data || []
      detectColumnFromRows(list)
      setAllMessages(list)

      // Seed local liked states if metadata/session_payload contains liked: true
      const nextLikes = {}
      list.forEach((m) => {
        const payload = parseReportPayload(m.metadata || m.session_payload)
        if (payload?.liked) nextLikes[m.id] = true
      })
      if (Object.keys(nextLikes).length > 0) {
        setLikedMap((prev) => ({ ...nextLikes, ...prev }))
      }
    }
    setLoadingFeed(false)
  }, [myId, detectColumnFromRows])

  useEffect(() => {
    loadRelevantMessages()
  }, [loadRelevantMessages])

  useEffect(() => {
    if (!myId) return

    const channel = supabase
      .channel(`staff_messages_dm:${myId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'staff_messages',
        },
        (payload) => {
          const msg = payload.new
          if (!msg) return
          const isRelevant =
            msg.recipient_id === null ||
            msg.sender_id === myId ||
            msg.recipient_id === myId
          if (!isRelevant) return

          detectColumnFromRows([msg])
          setAllMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev
            return [...prev, msg]
          })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [myId, detectColumnFromRows])

  const scrollToBottom = useCallback((behavior = 'smooth') => {
    requestAnimationFrame(() => {
      feedEndRef.current?.scrollIntoView({ behavior, block: 'end' })
    })
  }, [])

  // Active thread messages
  const activeMessages = useMemo(() => {
    if (!activeThreadId || !myId) return []
    if (activeThreadId === 'ALL') {
      return allMessages.filter((m) => m.recipient_id === null)
    }
    return allMessages.filter(
      (m) =>
        (m.sender_id === myId && m.recipient_id === activeThreadId) ||
        (m.sender_id === activeThreadId && m.recipient_id === myId)
    )
  }, [allMessages, activeThreadId, myId])

  useEffect(() => {
    if (activeThreadId) {
      scrollToBottom('auto')
    }
  }, [activeThreadId, activeMessages.length, scrollToBottom])

  // Inbox threads sorted by latest activity, with All Staff pinned first
  const inboxRows = useMemo(() => {
    const q = inboxQuery.trim().toLowerCase()

    const getLastMsg = (threadId) => {
      const msgs =
        threadId === 'ALL'
          ? allMessages.filter((m) => m.recipient_id === null)
          : allMessages.filter(
              (m) =>
                (m.sender_id === myId && m.recipient_id === threadId) ||
                (m.sender_id === threadId && m.recipient_id === myId)
            )
      return msgs.length > 0 ? msgs[msgs.length - 1] : null
    }

    const allStaffRow = {
      id: 'ALL',
      name: 'All Staff (Department Channel)',
      shortName: 'All Staff',
      role: 'CHANNEL',
      branch: staffProfile?.branch || 'Campus',
      isChannel: true,
      lastMsg: getLastMsg('ALL'),
    }

    const peerRows = peers
      .map((p) => ({
        id: p.staff_id,
        name: p.name,
        shortName: getFirstName(p.name),
        role: String(p.role || 'faculty').toUpperCase(),
        branch: p.branch || 'ECE',
        isChannel: false,
        lastMsg: getLastMsg(p.staff_id),
      }))
      .sort((a, b) => {
        const ta = a.lastMsg ? new Date(a.lastMsg.created_at).getTime() : 0
        const tb = b.lastMsg ? new Date(b.lastMsg.created_at).getTime() : 0
        if (tb !== ta) return tb - ta
        return a.name.localeCompare(b.name)
      })

    const combined = [allStaffRow, ...peerRows]
    if (!q) return combined
    return combined.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        row.role.toLowerCase().includes(q) ||
        row.branch.toLowerCase().includes(q)
    )
  }, [allMessages, peers, myId, inboxQuery, staffProfile?.branch])

  // Resilient insert supporting metadata or session_payload
  const insertMessageWithFallback = async ({ messageType, content, payloadObj }) => {
    const recipientId = activeThreadId === 'ALL' ? null : activeThreadId
    const primaryCol = payloadColumnRef.current || 'metadata'
    const secondaryCol = primaryCol === 'metadata' ? 'session_payload' : 'metadata'

    const baseRow = {
      sender_id: myId,
      recipient_id: recipientId,
      message_type: messageType,
      content,
    }

    const firstAttempt = payloadObj ? { ...baseRow, [primaryCol]: payloadObj } : baseRow
    let res = await supabase.from('staff_messages').insert(firstAttempt).select('*').single()

    if (res.error && payloadObj && /column/i.test(res.error.message || '')) {
      const retryAttempt = { ...baseRow, [secondaryCol]: payloadObj }
      res = await supabase.from('staff_messages').insert(retryAttempt).select('*').single()
      if (!res.error) {
        payloadColumnRef.current = secondaryCol
      }
    } else if (!res.error && res.data) {
      detectColumnFromRows([res.data])
    }

    return res
  }

  // Send text message
  const handleSendText = async (e) => {
    e?.preventDefault()
    const clean = draftText.trim()
    if (!clean || !myId || !activeThreadId || sending) return

    setSending(true)
    setChatError('')

    const { data, error } = await insertMessageWithFallback({
      messageType: 'text',
      content: clean,
      payloadObj: null,
    })

    if (error) {
      setChatError(error.message)
    } else if (data) {
      setDraftText('')
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
      }
      setAllMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]))
      scrollToBottom()
    }
    setSending(false)
  }

  // Send attendance report card
  const handleSendAttendanceReport = async (reportMeta) => {
    if (!myId || !activeThreadId || !reportMeta || sending) return
    setSending(true)
    setChatError('')

    const summaryText = `Sent an attendance report • ${reportMeta.subject_code}`
    const { data, error } = await insertMessageWithFallback({
      messageType: 'attendance_share',
      content: summaryText,
      payloadObj: reportMeta,
    })

    if (error) {
      setChatError(error.message)
    } else if (data) {
      setAllMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]))
      onClearPendingShare?.()
      setAttachOpen(false)
      scrollToBottom()
    }
    setSending(false)
  }

  // Double-tap / double-click to like
  const toggleLikeMessage = (msg) => {
    setLikedMap((prev) => ({
      ...prev,
      [msg.id]: !prev[msg.id],
    }))
  }

  const handleBubbleTap = (msg) => {
    const now = Date.now()
    if (lastTapRef.current.id === msg.id && now - lastTapRef.current.ts < 300) {
      toggleLikeMessage(msg)
      lastTapRef.current = { id: null, ts: 0 }
    } else {
      lastTapRef.current = { id: msg.id, ts: now }
    }
  }

  // Open Attach Attendance Sheet
  const handleOpenAttachSheet = async () => {
    setAttachOpen(true)
    setAttachLoading(true)

    const { data: sessData } = await supabase
      .from('sessions')
      .select('session_id, subject_code, label, created_at, subjects!inner(subject_name)')
      .order('created_at', { ascending: false })
      .limit(15)

    if (!sessData || sessData.length === 0) {
      setAttachSessions([])
      setAttachLoading(false)
      return
    }

    const ids = sessData.map((s) => s.session_id)
    const { data: attData } = await supabase
      .from('attendance')
      .select('session_id, status')
      .in('session_id', ids)

    const tallyMap = new Map()
    ;(attData || []).forEach((r) => {
      const cur = tallyMap.get(r.session_id) || { P: 0, A: 0, DL: 0, total: 0 }
      cur.total += 1
      if (r.status === 'P') cur.P += 1
      else if (r.status === 'A') cur.A += 1
      else if (r.status === 'DL') cur.DL += 1
      tallyMap.set(r.session_id, cur)
    })

    const enriched = sessData.map((s) => {
      const t = tallyMap.get(s.session_id) || { P: 0, A: 0, DL: 0, total: 0 }
      return {
        session_id: s.session_id,
        subject_code: s.subject_code,
        subject_name: s.subjects?.subject_name || s.subject_code,
        label: s.label || 'Lecture',
        date: new Date(s.created_at).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        presentCount: t.P,
        absentCount: t.A,
        dlCount: t.DL,
        totalCount: t.total,
      }
    })

    setAttachSessions(enriched)
    setAttachLoading(false)
  }

  const handleDownloadSharedCsv = async (reportData) => {
    if (!reportData?.session_id || !reportData?.subject_code) return
    setDownloadingSessionId(reportData.session_id)
    const { error } = await fetchAndExportSessionCsv({
      sessionId: reportData.session_id,
      subjectCode: reportData.subject_code,
      label: reportData.label,
    })
    if (error) {
      setChatError(error.message || 'Could not export CSV.')
    }
    setDownloadingSessionId(null)
  }

  const handleDraftChange = (e) => {
    setDraftText(e.target.value)
    const el = e.target
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 88)}px`
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendText()
    }
  }

  const activePeer =
    activeThreadId && activeThreadId !== 'ALL' ? staffById.get(activeThreadId) : null

  const lastSentIndex = useMemo(() => {
    for (let i = activeMessages.length - 1; i >= 0; i -= 1) {
      if (activeMessages[i].sender_id === myId) return i
    }
    return -1
  }, [activeMessages, myId])

  // =========================================================================
  // VIEW A: INSTAGRAM DM INBOX LIST
  // =========================================================================
  if (!activeThreadId) {
    return (
      <div className="flex-1 px-4 pt-2.5 pb-1 flex flex-col gap-3 min-h-0 overflow-hidden bg-light-surface">
        {/* Pending Share Callout */}
        {pendingShare && (
          <div className="rounded-xl bg-light-primary-container border border-light-secondary px-3 py-2 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="font-label text-label-sm text-light-secondary truncate">
                Select a chat to share {pendingShare.subject_code} ({pendingShare.label})
              </p>
              <p className="font-mono text-[11px] text-light-on-surface-variant">
                {pendingShare.presentCount} P • {pendingShare.absentCount} A •{' '}
                {pendingShare.dlCount} DL
              </p>
            </div>
            <button
              type="button"
              onClick={onClearPendingShare}
              aria-label="Cancel share"
              className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Instagram Rounded Search Pill */}
        <div className="relative flex items-center shrink-0">
          <Search
            className="w-4 h-4 text-light-outline absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={inboxQuery}
            onChange={(e) => setInboxQuery(e.target.value)}
            placeholder="Search faculty or HOD..."
            className="w-full rounded-full bg-[#F1F5F9] border border-transparent focus:border-role-border focus:bg-white pl-10 pr-9 py-2 text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none transition-colors"
          />
          {inboxQuery && (
            <button
              type="button"
              onClick={() => setInboxQuery('')}
              aria-label="Clear search"
              className="absolute right-3 text-light-outline hover:text-light-on-surface cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Active Now / Quick Avatar Row */}
        <section aria-label="Active staff" className="flex gap-3.5 overflow-x-auto no-scrollbar py-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveThreadId('ALL')}
            className="flex flex-col items-center gap-1 shrink-0 w-[56px] cursor-pointer"
          >
            <div className="relative">
              <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#0284C7] to-[#2563EB]">
                <div className="p-[2px] rounded-full bg-white">
                  <div className="w-11 h-11 rounded-full bg-light-primary-container flex items-center justify-center text-light-secondary">
                    <Users className="w-5 h-5" aria-hidden="true" />
                  </div>
                </div>
              </div>
              <span className="w-3 h-3 rounded-full bg-[#10B981] border-2 border-white absolute bottom-0 right-0" />
            </div>
            <span className="font-label text-[11px] text-light-on-surface truncate w-full text-center">
              All Staff
            </span>
          </button>

          {peers.map((peer) => (
            <button
              key={peer.staff_id}
              type="button"
              onClick={() => setActiveThreadId(peer.staff_id)}
              className="flex flex-col items-center gap-1 shrink-0 w-[56px] cursor-pointer"
            >
              <div className="relative">
                <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#0284C7] to-[#2563EB]">
                  <div className="p-[2px] rounded-full bg-white">
                    <div className="w-11 h-11 rounded-full bg-light-surface-container flex items-center justify-center font-headline text-label-lg text-light-secondary">
                      {getInitials(peer.name)}
                    </div>
                  </div>
                </div>
                <span className="w-3 h-3 rounded-full bg-[#10B981] border-2 border-white absolute bottom-0 right-0" />
              </div>
              <span className="font-label text-[11px] text-light-on-surface truncate w-full text-center">
                {getFirstName(peer.name)}
              </span>
            </button>
          ))}
        </section>

        {/* Messages Header */}
        <div className="flex items-center justify-between shrink-0 pt-0.5">
          <h2 className="font-headline text-title-md text-light-on-surface">Messages</h2>
          <span className="font-mono text-mono-sm text-light-secondary">
            {inboxRows.length} Active
          </span>
        </div>

        {/* DM Inbox Rows */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 pr-0.5">
          {chatError && (
            <div className="rounded-lg bg-absent-bg border border-absent-border px-3 py-2 flex items-center gap-2 text-absent-text mb-1">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-body text-body-sm">{chatError}</span>
            </div>
          )}

          {loadingFeed && inboxRows.length <= 1 ? (
            <p className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
              Loading staff directory...
            </p>
          ) : inboxRows.length === 0 ? (
            <p className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
              No colleagues match &quot;{inboxQuery}&quot;.
            </p>
          ) : (
            inboxRows.map((row) => {
              const preview = row.lastMsg
                ? getReportPreview(row.lastMsg)
                : row.isChannel
                  ? 'Department-wide announcements & sheets'
                  : `${row.branch} • Tap to message`
              const relTime = row.lastMsg ? formatRelativeTime(row.lastMsg.created_at) : ''

              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setActiveThreadId(row.id)}
                  className="w-full py-2 px-1.5 rounded-xl flex items-center gap-3 hover:bg-[#F8FAFC] active:bg-[#F1F5F9] transition-colors text-left cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <div
                      className={`w-12 h-12 rounded-full flex items-center justify-center font-headline text-title-md ${
                        row.isChannel
                          ? 'bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white'
                          : 'bg-light-primary-container border border-role-border text-light-secondary'
                      }`}
                    >
                      {row.isChannel ? (
                        <Users className="w-5 h-5" aria-hidden="true" />
                      ) : (
                        getInitials(row.name)
                      )}
                    </div>
                    <span className="w-3 h-3 rounded-full bg-[#10B981] border-2 border-white absolute bottom-0 right-0" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-label text-label-lg text-light-on-surface truncate">
                        {row.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full bg-role-bg text-role-text border border-role-border font-mono text-[9px] leading-none shrink-0">
                        {row.role}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
                      <span className="truncate">{preview}</span>
                      {relTime && (
                        <span className="font-mono text-[11px] text-light-outline shrink-0">
                          • {relTime}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </div>
    )
  }

  // =========================================================================
  // VIEW B: INSTAGRAM-STYLE ACTIVE DM THREAD
  // =========================================================================
  const headerName = activeThreadId === 'ALL' ? 'All Staff' : activePeer?.name || 'Colleague'
  const headerSubtitle =
    activeThreadId === 'ALL'
      ? `${staffProfile?.branch || 'Department'} Broadcast • Active now`
      : `${activePeer?.branch || 'ECE'} • ${
          String(activePeer?.role || 'faculty').replace(/^\w/, (c) => c.toUpperCase())
        } • Active now`

  return (
    <div className="flex-1 flex flex-col justify-between min-h-0 overflow-hidden bg-light-surface">
      {/* Sticky DM Thread Header */}
      <div className="px-3 py-2.5 border-b border-light-outline-variant flex items-center justify-between gap-2 shrink-0 bg-light-surface">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setActiveThreadId(null)}
            aria-label="Back to messages"
            className="p-1.5 -ml-1 rounded-full hover:bg-[#F1F5F9] text-light-on-surface cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="relative shrink-0">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center font-headline text-label-md ${
                activeThreadId === 'ALL'
                  ? 'bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white'
                  : 'bg-light-primary-container border border-role-border text-light-secondary'
              }`}
            >
              {activeThreadId === 'ALL' ? (
                <Users className="w-4 h-4" aria-hidden="true" />
              ) : (
                getInitials(headerName)
              )}
            </div>
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] border-2 border-white absolute bottom-0 right-0" />
          </div>

          <div className="min-w-0">
            <p className="font-label text-label-lg text-light-on-surface truncate leading-tight">
              {headerName}
            </p>
            <p className="font-body text-[11px] text-light-on-surface-variant truncate">
              {headerSubtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAttachSheet}
          aria-label="Share Sheet"
          title="Share Attendance Sheet"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-light-primary-container text-light-secondary border border-role-border font-label text-label-sm cursor-pointer hover:opacity-90 shrink-0"
        >
          <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
          <span>Share Sheet</span>
        </button>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 flex flex-col gap-1">
        {chatError && (
          <div className="rounded-lg bg-absent-bg border border-absent-border px-3 py-2 flex items-center gap-2 text-absent-text mb-2 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-body text-body-sm">{chatError}</span>
          </div>
        )}

        {activeMessages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-2">
            <div className="w-14 h-14 rounded-full bg-light-primary-container border border-role-border flex items-center justify-center text-light-secondary font-headline text-headline-md">
              {activeThreadId === 'ALL' ? <Users className="w-6 h-6" /> : getInitials(headerName)}
            </div>
            <p className="font-label text-label-lg text-light-on-surface">{headerName}</p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Start a conversation or tap the attachment button to share an attendance report.
            </p>
          </div>
        ) : (
          activeMessages.map((msg, idx) => {
            const isMine = msg.sender_id === myId
            const prevMsg = idx > 0 ? activeMessages[idx - 1] : null
            const nextMsg = idx < activeMessages.length - 1 ? activeMessages[idx + 1] : null

            const msgTs = new Date(msg.created_at).getTime()
            const prevTs = prevMsg ? new Date(prevMsg.created_at).getTime() : 0
            const nextTs = nextMsg ? new Date(nextMsg.created_at).getTime() : 0

            const showTimeDivider = !prevMsg || msgTs - prevTs > 15 * 60 * 1000
            const groupedWithPrev =
              Boolean(prevMsg) &&
              !showTimeDivider &&
              prevMsg.sender_id === msg.sender_id &&
              msgTs - prevTs < 5 * 60 * 1000
            const groupedWithNext =
              Boolean(nextMsg) &&
              nextMsg.sender_id === msg.sender_id &&
              nextTs - msgTs < 5 * 60 * 1000

            const sender = staffById.get(msg.sender_id)
            const reportData = parseReportPayload(msg.metadata || msg.session_payload)
            const isAttendanceShare = msg.message_type === 'attendance_share' && reportData
            const isLiked = Boolean(likedMap[msg.id])

            // Instagram-like grouped corner radii
            const sentRadius = groupedWithNext
              ? 'rounded-[20px] rounded-br-[6px]'
              : 'rounded-[20px]'
            const recvRadius = groupedWithNext
              ? 'rounded-[20px] rounded-bl-[6px]'
              : 'rounded-[20px]'

            return (
              <div key={msg.id} className="flex flex-col">
                {showTimeDivider && (
                  <div className="my-2.5 text-center">
                    <span className="font-mono text-[10px] tracking-wide text-light-outline">
                      {formatDividerTimestamp(msg.created_at)}
                    </span>
                  </div>
                )}

                <div
                  className={`flex items-end gap-2 ${
                    isMine ? 'justify-end' : 'justify-start'
                  } ${groupedWithPrev ? 'mt-0.5' : 'mt-2'} ${isLiked ? 'mb-2.5' : ''}`}
                >
                  {/* Received group avatar aligned to bottom-left */}
                  {!isMine && (
                    <div className="w-7 shrink-0 flex justify-center">
                      {!groupedWithNext && (
                        <div className="w-7 h-7 rounded-full bg-light-primary-container border border-role-border flex items-center justify-center font-headline text-[10px] text-light-secondary">
                          {getInitials(sender?.name || 'ST')}
                        </div>
                      )}
                    </div>
                  )}

                  <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} max-w-[78%]`}>
                    {!isMine && activeThreadId === 'ALL' && !groupedWithPrev && (
                      <span className="font-label text-[11px] text-light-on-surface-variant ml-2 mb-0.5">
                        {sender?.name || 'Colleague'}
                      </span>
                    )}

                    <div
                      onDoubleClick={() => toggleLikeMessage(msg)}
                      onClick={() => handleBubbleTap(msg)}
                      className="relative select-text cursor-pointer"
                    >
                      {isAttendanceShare ? (
                        <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xs w-[250px]">
                          <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                            <span className="font-mono text-mono-sm text-[#0284C7] font-semibold">
                              {reportData.subject_code || 'CLASS'}
                            </span>
                            <span className="font-mono text-[11px] text-light-outline">
                              {reportData.date || ''}
                            </span>
                          </div>

                          <div className="p-3 flex flex-col gap-2">
                            <div>
                              <p className="font-label text-label-md text-light-on-surface truncate">
                                {reportData.subject_name || 'Attendance Report'}
                              </p>
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                {reportData.label || 'Lecture'}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-full bg-present-bg text-present-text border border-present-border font-mono text-[11px]">
                                Present: {reportData.presentCount ?? 0}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-absent-bg text-absent-text border border-absent-border font-mono text-[11px]">
                                Absent: {reportData.absentCount ?? 0}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-duty-bg text-duty-text border border-duty-border font-mono text-[11px]">
                                DL: {reportData.dlCount ?? 0}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={downloadingSessionId === reportData.session_id}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDownloadSharedCsv(reportData)
                            }}
                            className="w-full border-t border-slate-200 py-2 px-3 inline-flex items-center justify-center gap-1.5 font-label text-label-sm text-[#0284C7] hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                          >
                            {downloadingSessionId === reportData.session_id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>Download CSV Report</span>
                          </button>
                        </div>
                      ) : (
                        <div
                          className={`px-3.5 py-2 text-body-md leading-snug ${
                            isMine
                              ? `bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white ${sentRadius}`
                              : `bg-[#F1F5F9] text-[#0F172A] ${recvRadius}`
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        </div>
                      )}

                      {isLiked && (
                        <span
                          aria-label="Liked"
                          className={`absolute -bottom-2.5 ${
                            isMine ? 'left-2' : 'right-2'
                          } inline-flex items-center justify-center px-1.5 py-0.5 rounded-full bg-white border border-slate-200 shadow-xs`}
                        >
                          <Heart
                            className="w-3 h-3 text-[#E11D48] fill-[#E11D48]"
                            aria-hidden="true"
                          />
                        </span>
                      )}
                    </div>

                    {isMine && idx === lastSentIndex && (
                      <span className="font-label text-[10px] text-light-outline mt-1 mr-1">
                        Delivered
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Pending Share Banner Inside Active Thread */}
      {pendingShare && (
        <div className="mx-3 mb-2 rounded-xl bg-light-primary-container border border-light-secondary px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="font-label text-label-sm text-light-secondary truncate">
              Share {pendingShare.subject_code} ({pendingShare.label})
            </p>
            <p className="font-mono text-[11px] text-light-on-surface-variant">
              {pendingShare.presentCount} P • {pendingShare.absentCount} A •{' '}
              {pendingShare.dlCount} DL
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={sending}
              onClick={() => handleSendAttendanceReport(pendingShare)}
              className="px-3 py-1 rounded-full bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white font-label text-label-sm cursor-pointer hover:opacity-95 disabled:opacity-60"
            >
              Send
            </button>
            <button
              type="button"
              onClick={onClearPendingShare}
              aria-label="Cancel share"
              className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Instagram Pill Composer Bar */}
      <div className="px-3 pt-1 pb-1.5 shrink-0 bg-light-surface">
        <form
          onSubmit={handleSendText}
          className="bg-[#F1F5F9] rounded-full px-2.5 py-1.5 flex items-end gap-2"
        >
          <button
            type="button"
            onClick={handleOpenAttachSheet}
            aria-label="Attach Attendance"
            title="Attach Attendance Report"
            className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white flex items-center justify-center shrink-0 cursor-pointer hover:opacity-95"
          >
            <Paperclip className="w-4 h-4" aria-hidden="true" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={draftText}
            onChange={handleDraftChange}
            onKeyDown={handleKeyDown}
            placeholder="Message..."
            className="flex-1 bg-transparent border-0 py-1.5 text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0 resize-none max-h-[88px] min-w-0 leading-snug"
          />

          {draftText.trim().length > 0 && (
            <button
              type="submit"
              disabled={sending}
              className="px-2.5 py-1.5 font-semibold text-[14px] text-[#0284C7] hover:opacity-80 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {sending ? 'Sending...' : 'Send'}
            </button>
          )}
        </form>
      </div>

      {/* Attach Attendance Bottom-Sheet */}
      {attachOpen && (
        <div
          className="absolute inset-0 z-40 flex flex-col justify-end bg-light-on-surface/30"
          onClick={() => setAttachOpen(false)}
        >
          <div
            className="bg-light-surface border-t border-light-outline-variant rounded-t-lg p-4 w-full max-h-[70%] flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                Share Attendance Card
              </h3>
              <button
                type="button"
                aria-label="Close attachment sheet"
                onClick={() => setAttachOpen(false)}
                className="text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-light-outline-variant pr-1">
              {attachLoading ? (
                <p className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                  Loading sessions...
                </p>
              ) : attachSessions.length === 0 ? (
                <p className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                  No attendance sessions available to share.
                </p>
              ) : (
                attachSessions.map((sess) => (
                  <button
                    key={sess.session_id}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSendAttendanceReport(sess)}
                    className="w-full py-2.5 px-1 text-left flex items-center justify-between gap-2 hover:bg-light-surface-container-low cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-label text-label-md text-light-on-surface truncate">
                        <span className="font-mono text-[#0284C7]">{sess.subject_code}</span> •{' '}
                        {sess.label}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {sess.date} • {sess.presentCount} P, {sess.absentCount} A, {sess.dlCount} DL
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white font-label text-label-sm shrink-0">
                      Send
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
