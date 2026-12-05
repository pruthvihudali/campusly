import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpenCheck,
  CheckCircle2,
  Download,
  Filter,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import {
  enqueueAttendanceOffline,
  flushOfflineAttendanceQueue,
  isLikelyNetworkError,
  readOfflineQueue,
} from '../lib/offlineQueue'
import {
  buildAttendanceCsvFilename,
  downloadRowsAsCsv,
} from '../lib/exportSessionCsv'

const STATUS_BADGE = {
  P: {
    label: 'Present',
    cls: 'px-2.5 py-0.5 rounded-full bg-present-bg text-present-text border border-present-border font-label text-label-sm',
  },
  A: {
    label: 'Absent',
    cls: 'px-2.5 py-0.5 rounded-full bg-absent-bg text-absent-text border border-absent-border font-label text-label-sm',
  },
  DL: {
    label: 'Duty Leave',
    cls: 'px-2.5 py-0.5 rounded-full bg-duty-bg text-duty-text border border-duty-border font-label text-label-sm',
  },
  UNMARKED: {
    label: 'Unmarked',
    cls: 'px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant font-label text-label-sm',
  },
}

const TAP_BTN_STYLES = {
  P: 'py-3 rounded-md bg-present-bg text-present-text border border-present-border font-label text-label-lg',
  A: 'py-3 rounded-md bg-absent-bg text-absent-text border border-absent-border font-label text-label-lg',
  DL: 'py-3 rounded-md bg-duty-bg text-duty-text border border-duty-border font-label text-label-lg',
  idle: 'py-3 rounded-md bg-light-surface-container text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-high',
}

function getInitials(name) {
  return (
    String(name || '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'ST'
  )
}

function getStartOfTodayISO() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

export function FacultyView({ initialSubjectCode = '', onShareSession }) {
  const { staffProfile } = useAuth()
  const deckRef = useRef(null)

  // Subjects & active selection
  const [assignments, setAssignments] = useState([])
  const [loadingSubjects, setLoadingSubjects] = useState(true)
  const [selectedSubjectCode, setSelectedSubjectCode] = useState(initialSubjectCode || '')

  // Sessions & lock state
  const [sessions, setSessions] = useState([])
  const [activeSessionId, setActiveSessionId] = useState('')
  const [duplicatePrompt, setDuplicatePrompt] = useState(null)
  const [creatingSession, setCreatingSession] = useState(false)

  // Roster, filter & attendance state
  const [roster, setRoster] = useState([])
  const [attendanceMap, setAttendanceMap] = useState({})
  const [loadingDeck, setLoadingDeck] = useState(false)
  const [scrubberIndex, setScrubberIndex] = useState(1)
  const [filterUnmarked, setFilterUnmarked] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Connectivity & offline queue state
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [offlineQueueCount, setOfflineQueueCount] = useState(() => readOfflineQueue().length)
  const [statusNotice, setStatusNotice] = useState('')

  useEffect(() => {
    if (initialSubjectCode) {
      setSelectedSubjectCode(initialSubjectCode)
    }
  }, [initialSubjectCode])

  // 1. Load assigned subjects (with non-expired proxy & non-deleted filter)
  const loadAssignedSubjects = useCallback(async () => {
    if (!staffProfile?.staff_id) return
    setLoadingSubjects(true)
    const nowIso = new Date().toISOString()

    const { data, error } = await supabase
      .from('subject_assignments')
      .select(
        'id, subject_code, is_substitute, valid_until, subjects!inner(subject_code, subject_name, branch, semester, target_batch, is_deleted)'
      )
      .eq('faculty_id', staffProfile.staff_id)
      .or(`valid_until.is.null,valid_until.gt.${nowIso}`)

    if (!error && data) {
      const activeItems = data.filter((row) => row.subjects && !row.subjects.is_deleted)
      const dedupedMap = new Map()
      activeItems.forEach((row) => {
        const existing = dedupedMap.get(row.subject_code)
        if (!existing || (existing.is_substitute && !row.is_substitute)) {
          dedupedMap.set(row.subject_code, row)
        }
      })
      const list = Array.from(dedupedMap.values()).sort((a, b) =>
        a.subject_code.localeCompare(b.subject_code)
      )
      setAssignments(list)
      setSelectedSubjectCode((prev) => {
        if (initialSubjectCode && list.some((i) => i.subject_code === initialSubjectCode)) {
          return initialSubjectCode
        }
        if (prev && list.some((i) => i.subject_code === prev)) {
          return prev
        }
        return list[0]?.subject_code || ''
      })
    }

    setLoadingSubjects(false)
  }, [staffProfile?.staff_id, initialSubjectCode])

  useEffect(() => {
    loadAssignedSubjects()
  }, [loadAssignedSubjects])

  const selectedAssignment = useMemo(
    () => assignments.find((a) => a.subject_code === selectedSubjectCode) || null,
    [assignments, selectedSubjectCode]
  )
  const selectedSubject = selectedAssignment?.subjects || null

  // 2. Load sessions & roster whenever selected subject changes
  const loadSubjectSessionsAndRoster = useCallback(async () => {
    if (!selectedSubject) {
      setSessions([])
      setActiveSessionId('')
      setRoster([])
      setAttendanceMap({})
      return
    }

    setLoadingDeck(true)
    setScrubberIndex(1)
    setFilterUnmarked(false)
    setSearchQuery('')
    setSearchOpen(false)

    let rosterQuery = supabase
      .from('students')
      .select('usn, name, branch, semester, batch, is_deleted')
      .eq('branch', selectedSubject.branch)
      .eq('semester', selectedSubject.semester)
      .eq('is_deleted', false)
      .order('usn', { ascending: true })

    if (selectedSubject.target_batch && selectedSubject.target_batch !== 'ALL') {
      rosterQuery = rosterQuery.eq('batch', selectedSubject.target_batch)
    }

    const [sessionsRes, rosterRes] = await Promise.all([
      supabase
        .from('sessions')
        .select(
          'session_id, subject_code, created_by, label, device_id, is_active, is_unlocked_by_hod, created_at'
        )
        .eq('subject_code', selectedSubject.subject_code)
        .order('created_at', { ascending: false })
        .limit(10),
      rosterQuery,
    ])

    if (!rosterRes.error && rosterRes.data) {
      setRoster(rosterRes.data)
    } else {
      setRoster([])
    }

    if (!sessionsRes.error && sessionsRes.data) {
      const sessList = sessionsRes.data
      setSessions(sessList)
      const startToday = getStartOfTodayISO()
      const todayLatest = sessList.find((s) => s.created_at >= startToday)
      const defaultSess = todayLatest || sessList[0] || null
      setActiveSessionId(defaultSess?.session_id || '')
    } else {
      setSessions([])
      setActiveSessionId('')
    }

    setLoadingDeck(false)
  }, [selectedSubject])

  useEffect(() => {
    loadSubjectSessionsAndRoster()
  }, [loadSubjectSessionsAndRoster])

  const activeSession = useMemo(
    () => sessions.find((s) => s.session_id === activeSessionId) || null,
    [sessions, activeSessionId]
  )

  // 3. Load attendance rows + subscribe to Realtime for active session
  useEffect(() => {
    if (!activeSession?.session_id) {
      setAttendanceMap({})
      return
    }

    let active = true

    const fetchAttendance = async () => {
      const { data, error } = await supabase
        .from('attendance')
        .select('id, session_id, usn, status, marked_by, updated_at')
        .eq('session_id', activeSession.session_id)

      if (!active || error || !data) return
      const nextMap = {}
      data.forEach((row) => {
        nextMap[row.usn] = {
          status: row.status,
          marked_by: row.marked_by || 'manual',
        }
      })
      setAttendanceMap(nextMap)
    }

    fetchAttendance()

    const channel = supabase
      .channel(`attendance:${activeSession.session_id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'attendance',
          filter: `session_id=eq.${activeSession.session_id}`,
        },
        (payload) => {
          const row = payload.new
          if (!row?.usn) return
          setAttendanceMap((prev) => ({
            ...prev,
            [row.usn]: {
              status: row.status,
              marked_by: row.marked_by || 'manual',
            },
          }))
        }
      )
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [activeSession?.session_id])

  // 4. Offline queue auto-flush on load & reconnect
  const runQueueFlush = useCallback(async () => {
    const result = await flushOfflineAttendanceQueue()
    setOfflineQueueCount(result.remaining)
    if (result.flushed > 0) {
      setStatusNotice(`Synced ${result.flushed} offline mark(s).`)
    }
  }, [])

  useEffect(() => {
    runQueueFlush()

    const handleOnline = () => {
      setIsOnline(true)
      runQueueFlush()
    }
    const handleOffline = () => {
      setIsOnline(false)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [runQueueFlush])

  // 24-hour edit lock check
  const isSessionLocked = useMemo(() => {
    if (!activeSession) return false
    const ageMs = Date.now() - new Date(activeSession.created_at).getTime()
    return ageMs > 24 * 60 * 60 * 1000 && !activeSession.is_unlocked_by_hod
  }, [activeSession])

  // Live tally counts across full roster
  const { totalCount, countP, countA, countDL, markedCount, unmarkedCount } = useMemo(() => {
    let p = 0
    let a = 0
    let dl = 0
    roster.forEach((student) => {
      const st = attendanceMap[student.usn]?.status || 'UNMARKED'
      if (st === 'P') p += 1
      else if (st === 'A') a += 1
      else if (st === 'DL') dl += 1
    })
    const marked = p + a + dl
    return {
      totalCount: roster.length,
      countP: p,
      countA: a,
      countDL: dl,
      markedCount: marked,
      unmarkedCount: Math.max(0, roster.length - marked),
    }
  }, [roster, attendanceMap])

  // Filtered roster for quick jump / unmarked filter
  const visibleRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return roster.filter((student) => {
      const st = attendanceMap[student.usn]?.status || 'UNMARKED'
      if (filterUnmarked && st !== 'UNMARKED') return false
      if (q) {
        return (
          student.usn.toLowerCase().includes(q) ||
          student.name.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [roster, attendanceMap, filterUnmarked, searchQuery])

  useEffect(() => {
    setScrubberIndex(1)
    if (deckRef.current) {
      deckRef.current.scrollTo({ left: 0, behavior: 'auto' })
    }
  }, [filterUnmarked, searchQuery])

  // Session creation + Same-day duplicate check
  const insertNewSession = async (existingCount) => {
    if (!selectedSubject || !staffProfile?.staff_id) return
    setCreatingSession(true)

    const label = existingCount > 0 ? `Extra Class ${existingCount + 1}` : 'Lecture 1'
    const { data, error } = await supabase
      .from('sessions')
      .insert({
        subject_code: selectedSubject.subject_code,
        created_by: staffProfile.staff_id,
        label,
        is_active: true,
        is_unlocked_by_hod: false,
      })
      .select()
      .single()

    if (!error && data) {
      setSessions((prev) => [data, ...prev].slice(0, 10))
      setActiveSessionId(data.session_id)
      setAttendanceMap({})
      setStatusNotice(`Started ${data.label}`)
    } else if (error) {
      setStatusNotice(error.message)
    }

    setDuplicatePrompt(null)
    setCreatingSession(false)
  }

  const handleRequestNewSession = async () => {
    if (!selectedSubject) return
    setStatusNotice('')
    const startToday = getStartOfTodayISO()

    const { count, error } = await supabase
      .from('sessions')
      .select('session_id', { count: 'exact', head: true })
      .eq('subject_code', selectedSubject.subject_code)
      .gte('created_at', startToday)

    const existingCount = !error && typeof count === 'number' ? count : 0
    if (existingCount > 0) {
      setDuplicatePrompt({
        existingCount,
        subjectCode: selectedSubject.subject_code,
      })
      return
    }

    await insertNewSession(0)
  }

  // Unified RPC marking + Offline Queue Fallback
  const dispatchAttendanceMark = async (usn, status) => {
    if (!activeSession?.session_id) return

    const payload = {
      p_session_id: activeSession.session_id,
      p_usn: usn,
      p_status: status,
      p_device_id: null,
      p_rfid_uid: null,
      p_source: 'manual',
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const nextCount = enqueueAttendanceOffline(payload)
      setOfflineQueueCount(nextCount)
      return
    }

    try {
      const { error } = await supabase.rpc('mark_student_present', payload)
      if (error) {
        if (isLikelyNetworkError(error)) {
          const nextCount = enqueueAttendanceOffline(payload)
          setOfflineQueueCount(nextCount)
        } else {
          setStatusNotice(error.message)
        }
      }
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        const nextCount = enqueueAttendanceOffline(payload)
        setOfflineQueueCount(nextCount)
      }
    }
  }

  const scrollToSlide = (index) => {
    const container = deckRef.current
    if (!container) return
    const card = container.children[index]
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    }
  }

  const handleDeckScroll = () => {
    const container = deckRef.current
    if (!container || container.clientWidth === 0 || visibleRoster.length === 0) return
    const idx = Math.round(container.scrollLeft / container.clientWidth) + 1
    const bounded = Math.max(1, Math.min(idx, visibleRoster.length))
    if (bounded !== scrubberIndex) {
      setScrubberIndex(bounded)
    }
  }

  const handleTapStatus = (idx, studentUsn, nextStatus) => {
    if (!activeSession || isSessionLocked) return

    setStatusNotice('')
    setAttendanceMap((prev) => ({
      ...prev,
      [studentUsn]: { status: nextStatus, marked_by: 'manual' },
    }))

    if (!filterUnmarked && idx + 1 < visibleRoster.length) {
      setScrubberIndex(idx + 2)
      scrollToSlide(idx + 1)
    }

    dispatchAttendanceMark(studentUsn, nextStatus)
  }

  const handleMarkAllPresent = async () => {
    if (!activeSession || isSessionLocked || roster.length === 0) return
    setStatusNotice('')

    const unmarked = roster.filter(
      (s) => !attendanceMap[s.usn] || attendanceMap[s.usn].status === 'UNMARKED'
    )
    const targets = unmarked.length > 0 ? unmarked : roster

    setAttendanceMap((prev) => {
      const next = { ...prev }
      targets.forEach((s) => {
        next[s.usn] = { status: 'P', marked_by: 'manual' }
      })
      return next
    })

    await Promise.all(targets.map((s) => dispatchAttendanceMark(s.usn, 'P')))
  }

  const handleExportCsv = () => {
    if (!selectedSubject || !activeSession || roster.length === 0) return
    const rows = roster.map((student) => {
      const entry = attendanceMap[student.usn]
      return {
        USN: student.usn,
        Name: student.name,
        Branch: student.branch,
        Semester: student.semester,
        Batch: student.batch,
        Status: entry?.status || 'UNMARKED',
        Marked_By: entry?.marked_by || 'manual',
      }
    })
    const filename = buildAttendanceCsvFilename(
      selectedSubject.subject_code,
      activeSession.label,
      activeSession.created_at
    )
    downloadRowsAsCsv(rows, filename)
  }

  const handleShareSheet = () => {
    if (!selectedSubject || !activeSession || !onShareSession) return
    const formattedDate = new Date(activeSession.created_at).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
    onShareSession({
      session_id: activeSession.session_id,
      subject_code: selectedSubject.subject_code,
      subject_name: selectedSubject.subject_name,
      label: activeSession.label || 'Lecture',
      date: formattedDate,
      presentCount: countP,
      absentCount: countA,
      dlCount: countDL,
      totalCount: markedCount > 0 ? markedCount : totalCount,
    })
  }

  const handleScrubberChange = (e) => {
    const nextVal = Number(e.target.value)
    setScrubberIndex(nextVal)
    scrollToSlide(nextVal - 1)
  }

  const padTwo = (n) => (n < 10 ? `0${n}` : `${n}`)
  const visibleCount = visibleRoster.length
  const formattedScrubber =
    visibleCount > 0 ? `${padTwo(scrubberIndex)} / ${padTwo(visibleCount)}` : '00 / 00'
  const allMarked = totalCount > 0 && markedCount === totalCount

  return (
    <div className="flex-1 px-4 pt-2.5 pb-1 flex flex-col justify-between gap-2 min-h-0 overflow-hidden">
      {/* Horizontal Subject Carousel */}
      <section
        aria-label="Subject carousel"
        className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar shrink-0"
      >
        {loadingSubjects ? (
          <div className="snap-start shrink-0 w-full bg-light-surface border border-light-outline-variant rounded-md px-3.5 py-2">
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Loading assigned classes...
            </p>
          </div>
        ) : assignments.length === 0 ? (
          <div className="snap-start shrink-0 w-full bg-light-surface border border-light-outline-variant rounded-md px-3.5 py-2 flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Assigned Subjects
            </span>
            <span className="px-2 py-0.5 rounded-full bg-role-bg text-role-text border border-role-border font-mono text-mono-sm">
              0 Mapped
            </span>
          </div>
        ) : (
          assignments.map((item) => {
            const subj = item.subjects
            const isSelected = subj.subject_code === selectedSubjectCode
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedSubjectCode(subj.subject_code)}
                className={`snap-start shrink-0 w-[236px] rounded-md px-3.5 py-2 text-left border transition-colors duration-state-change cursor-pointer ${
                  isSelected
                    ? 'bg-light-primary-container border-light-secondary'
                    : 'bg-light-surface border-light-outline-variant hover:bg-light-surface-container-low'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <p className="font-label text-label-lg text-light-on-surface truncate">
                    {subj.subject_code} — {subj.subject_name}
                  </p>
                  {item.is_substitute && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-duty-bg text-duty-text border border-duty-border font-label text-label-sm shrink-0">
                      PROXY
                    </span>
                  )}
                </div>
                <p
                  className={`font-body text-body-sm ${
                    isSelected ? 'text-light-secondary' : 'text-light-on-surface-variant'
                  }`}
                >
                  Sem {subj.semester} • Batch {subj.target_batch}
                </p>
              </button>
            )
          })
        )}
      </section>

      {/* Live Session Hero Card + Action Strip */}
      <section
        className={`bg-light-surface rounded-md p-3 flex flex-col gap-2 shrink-0 border transition-colors duration-state-change ${
          allMarked ? 'border-[#10B981]' : 'border-light-outline-variant'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {isOnline && offlineQueueCount === 0 ? (
              <Wifi className="w-3.5 h-3.5 text-present-text shrink-0" aria-hidden="true" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-duty-text shrink-0" aria-hidden="true" />
            )}

            {sessions.length > 0 ? (
              <select
                aria-label="Select active session"
                value={activeSessionId}
                onChange={(e) => setActiveSessionId(e.target.value)}
                className="font-label text-label-md text-light-on-surface bg-transparent border-0 p-0 pr-4 focus:ring-0 truncate max-w-[120px] cursor-pointer"
              >
                {sessions.map((sess) => (
                  <option key={sess.session_id} value={sess.session_id}>
                    {sess.label || 'Lecture'}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-label text-label-md text-light-on-surface-variant truncate">
                No Session
              </span>
            )}

            <span
              className={`font-mono text-mono-sm shrink-0 ${
                offlineQueueCount > 0 || !isOnline ? 'text-duty-text' : 'text-present-text'
              }`}
            >
              {offlineQueueCount > 0
                ? `• Q(${offlineQueueCount})`
                : isOnline
                  ? '• Live'
                  : '• Offline'}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!activeSession || isSessionLocked || roster.length === 0}
              onClick={handleMarkAllPresent}
              className="px-2 py-1 rounded-full bg-light-primary-container text-light-secondary border border-role-border font-label text-label-sm cursor-pointer hover:opacity-90 disabled:opacity-45"
            >
              Mark All P
            </button>
            <button
              type="button"
              disabled={!activeSession || roster.length === 0}
              onClick={handleExportCsv}
              title="Export attendance CSV"
              aria-label="Export CSV"
              className="p-1.5 rounded-full bg-light-surface-container text-light-on-surface border border-light-outline-variant cursor-pointer hover:bg-light-surface-container-high disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {onShareSession && (
              <button
                type="button"
                disabled={!activeSession}
                onClick={handleShareSheet}
                title="Share Sheet to Staff Connect"
                aria-label="Share Sheet"
                className="p-1.5 rounded-full bg-light-primary-container text-light-secondary border border-role-border cursor-pointer hover:opacity-90 disabled:opacity-45"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              disabled={!selectedSubject || creatingSession}
              onClick={handleRequestNewSession}
              className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer hover:opacity-90 disabled:opacity-45"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              New
            </button>
          </div>
        </div>

        {/* Green Attendance Already Taken / Lock / Status Banner */}
        {activeSession && markedCount > 0 && (
          <div
            className={`rounded px-2.5 py-1 border flex items-center justify-between gap-2 ${
              allMarked
                ? 'bg-[#ECFDF5] border-[#10B981] text-[#047857]'
                : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-label text-label-sm">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Attendance Already Taken ({markedCount}/{totalCount} Marked)
            </span>
          </div>
        )}

        {(isSessionLocked || statusNotice) && (
          <div className="flex items-center justify-between gap-2">
            {isSessionLocked ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-duty-bg text-duty-text border border-duty-border font-label text-label-sm">
                <Lock className="w-3 h-3" aria-hidden="true" />
                Locked (&gt;24h) — Request HOD Unlock
              </span>
            ) : (
              <span className="font-mono text-mono-sm text-light-secondary truncate">
                {statusNotice}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-4 gap-2">
          <div className="rounded bg-light-surface-container-low border border-light-outline-variant px-2 py-1 text-center">
            <p className="font-label text-label-sm text-light-on-surface-variant">Total</p>
            <p className="font-headline text-headline-md text-light-on-surface tabular-nums">
              {totalCount}
            </p>
          </div>
          <div className="rounded bg-present-bg border border-present-border px-2 py-1 text-center">
            <p className="font-label text-label-sm text-present-text">P</p>
            <p className="font-headline text-headline-md text-present-text tabular-nums">
              {countP}
            </p>
          </div>
          <div className="rounded bg-absent-bg border border-absent-border px-2 py-1 text-center">
            <p className="font-label text-label-sm text-absent-text">A</p>
            <p className="font-headline text-headline-md text-absent-text tabular-nums">
              {countA}
            </p>
          </div>
          <div className="rounded bg-duty-bg border border-duty-border px-2 py-1 text-center">
            <p className="font-label text-label-sm text-duty-text">DL</p>
            <p className="font-headline text-headline-md text-duty-text tabular-nums">
              {countDL}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Student Swipe/Tap Deck (Balanced Full-Height Center) */}
      <section aria-label="Student attendance deck" className="flex-1 flex flex-col justify-between my-1 gap-2 min-h-0">
        {activeSession && roster.length > 0 && searchOpen && (
          <div className="relative flex items-center shrink-0">
            <Search className="w-3.5 h-3.5 text-light-outline absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Jump by USN or student name..."
              className="w-full rounded border border-light-outline-variant bg-light-surface pl-8 pr-8 py-1.5 text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="flex-1 flex flex-col justify-between min-h-0">
          {!selectedSubject ? (
            <div className="h-full bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-14 h-14 rounded-full bg-light-primary-container border border-role-border flex items-center justify-center text-light-secondary">
                <BookOpenCheck className="w-7 h-7" strokeWidth={1.8} aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1 max-w-[260px]">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  No classes assigned yet
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Ask your HOD to map subjects to your profile in Faculty Map, then refresh below.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingSubjects}
                onClick={loadAssignedSubjects}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer hover:opacity-95 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loadingSubjects ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{loadingSubjects ? 'Refreshing...' : 'Refresh Classes'}</span>
              </button>
            </div>
          ) : !activeSession ? (
            <div className="h-full bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col items-center justify-center text-center gap-2.5">
              <p className="font-headline text-headline-md text-light-on-surface">
                Ready for {selectedSubject.subject_code}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {roster.length} active student{roster.length === 1 ? '' : 's'} loaded. Start a lecture session to mark attendance.
              </p>
              <button
                type="button"
                disabled={creatingSession}
                onClick={handleRequestNewSession}
                className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer hover:opacity-95"
              >
                + New Session
              </button>
            </div>
          ) : loadingDeck ? (
            <div className="h-full bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col items-center justify-center text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Loading roster &amp; attendance...
              </p>
            </div>
          ) : visibleRoster.length === 0 ? (
            <div className="h-full bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col items-center justify-center text-center gap-2.5">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {filterUnmarked
                  ? 'All students in this roster have been marked!'
                  : searchQuery
                    ? `No students match "${searchQuery}".`
                    : `No active students found for ${selectedSubject.branch} Sem ${selectedSubject.semester} (Batch ${selectedSubject.target_batch}).`}
              </p>
              {(filterUnmarked || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterUnmarked(false)
                    setSearchQuery('')
                  }}
                  className="px-3 py-1.5 rounded bg-light-primary-container text-light-secondary border border-role-border font-label text-label-sm cursor-pointer"
                >
                  Show All Students
                </button>
              )}
            </div>
          ) : (
            <div
              ref={deckRef}
              onScroll={handleDeckScroll}
              className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar flex-1 min-h-0"
            >
              {visibleRoster.map((student, idx) => {
                const currentStatus = attendanceMap[student.usn]?.status || 'UNMARKED'
                const badge = STATUS_BADGE[currentStatus] || STATUS_BADGE.UNMARKED

                return (
                  <article
                    key={student.usn}
                    className="snap-center shrink-0 w-full h-full bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-md text-light-secondary truncate">
                        {student.usn}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSearchOpen((v) => !v)}
                          aria-label="Search student"
                          className={`p-1 rounded border cursor-pointer ${
                            searchOpen
                              ? 'bg-light-primary-container text-light-secondary border-role-border'
                              : 'bg-light-surface-container-low text-light-outline border-light-outline-variant'
                          }`}
                        >
                          <Search className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilterUnmarked((v) => !v)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-label text-[11px] cursor-pointer ${
                            filterUnmarked
                              ? 'bg-light-primary-container text-light-secondary border-role-border'
                              : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                          }`}
                        >
                          <Filter className="w-3 h-3" aria-hidden="true" />
                          <span>Unmarked ({unmarkedCount})</span>
                        </button>
                        <span className={badge.cls}>{badge.label}</span>
                      </div>
                    </div>

                    <div className="flex flex-col items-center text-center gap-1.5 py-1">
                      <div className="w-14 h-14 rounded-full bg-light-primary-container border border-role-border flex items-center justify-center font-headline text-headline-md text-light-secondary">
                        {getInitials(student.name)}
                      </div>
                      <h2 className="font-headline text-headline-lg-mobile sm:text-headline-lg text-light-on-surface truncate max-w-full">
                        {student.name}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Sem {student.semester} • Batch {student.batch} • Tap to mark &amp; advance
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      {['P', 'A', 'DL'].map((mark) => (
                        <button
                          key={mark}
                          type="button"
                          disabled={isSessionLocked}
                          onClick={() => handleTapStatus(idx, student.usn, mark)}
                          className={`${
                            currentStatus === mark ? TAP_BTN_STYLES[mark] : TAP_BTN_STYLES.idle
                          } transition-colors duration-state-change cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
                        >
                          {mark}
                        </button>
                      ))}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        {/* Quick-Jump USN Scrubber Bar */}
        <div className="bg-light-surface border border-light-outline-variant rounded-md px-3.5 py-2 flex items-center justify-between gap-3 shrink-0">
          <span className="font-mono text-mono-sm text-light-secondary">01</span>
          <input
            id="usn-scrubber"
            type="range"
            min="1"
            max={Math.max(visibleCount, 1)}
            disabled={visibleCount === 0 || !activeSession}
            value={Math.min(scrubberIndex, Math.max(visibleCount, 1))}
            onChange={handleScrubberChange}
            aria-label="Jump to student USN"
            className="flex-1 accent-light-secondary cursor-pointer disabled:opacity-45"
          />
          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
            {formattedScrubber}
          </span>
        </div>
      </section>

      {/* Same-Day Duplicate Session Confirmation Bottom-Sheet */}
      {duplicatePrompt && (
        <div
          className="absolute inset-0 z-40 flex flex-col justify-end bg-light-on-surface/30"
          onClick={() => setDuplicatePrompt(null)}
        >
          <div
            className="bg-light-surface border-t border-light-outline-variant rounded-t-lg p-5 w-full flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                Extra Class Confirmation
              </h3>
              <button
                type="button"
                aria-label="Cancel new session"
                onClick={() => setDuplicatePrompt(null)}
                className="text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              You already recorded {duplicatePrompt.existingCount} session(s) today for{' '}
              <span className="font-mono text-mono-md text-light-secondary">
                {duplicatePrompt.subjectCode}
              </span>
              . Create Extra Class / Hour {duplicatePrompt.existingCount + 1}?
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDuplicatePrompt(null)}
                className="py-2.5 rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={creatingSession}
                onClick={() => insertNewSession(duplicatePrompt.existingCount)}
                className="py-2.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer hover:opacity-95 disabled:opacity-60"
              >
                {creatingSession
                  ? 'Creating...'
                  : `Create Hour ${duplicatePrompt.existingCount + 1}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
