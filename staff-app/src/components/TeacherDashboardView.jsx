import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  ArrowRight,
  Share2,
  Download,
  RefreshCw,
  BookOpenCheck,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { fetchAndExportSessionCsv } from '../lib/exportSessionCsv'

function getStartOfTodayISO() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

function formatSessionDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function TeacherDashboardView({ onStartAttendance, onShareSession }) {
  const { staffProfile } = useAuth()
  const [loading, setLoading] = useState(true)
  const [assignments, setAssignments] = useState([])
  const [sessions, setSessions] = useState([])
  const [attendanceRows, setAttendanceRows] = useState([])
  const [exportingId, setExportingId] = useState(null)

  const loadDashboard = useCallback(async () => {
    if (!staffProfile?.staff_id) return
    setLoading(true)
    const nowIso = new Date().toISOString()

    const { data: assignData, error: assignErr } = await supabase
      .from('subject_assignments')
      .select(
        'id, subject_code, is_substitute, valid_until, subjects!inner(subject_code, subject_name, branch, semester, target_batch, is_deleted)'
      )
      .eq('faculty_id', staffProfile.staff_id)
      .or(`valid_until.is.null,valid_until.gt.${nowIso}`)

    if (assignErr || !assignData) {
      setAssignments([])
      setSessions([])
      setAttendanceRows([])
      setLoading(false)
      return
    }

    const active = assignData.filter((r) => r.subjects && !r.subjects.is_deleted)
    const deduped = new Map()
    active.forEach((r) => {
      const prev = deduped.get(r.subject_code)
      if (!prev || (prev.is_substitute && !r.is_substitute)) {
        deduped.set(r.subject_code, r)
      }
    })
    const subjectList = Array.from(deduped.values()).sort((a, b) =>
      a.subject_code.localeCompare(b.subject_code)
    )
    setAssignments(subjectList)

    const codes = subjectList.map((s) => s.subject_code)
    if (codes.length === 0) {
      setSessions([])
      setAttendanceRows([])
      setLoading(false)
      return
    }

    const { data: sessData, error: sessErr } = await supabase
      .from('sessions')
      .select('session_id, subject_code, created_by, label, created_at, is_active')
      .in('subject_code', codes)
      .order('created_at', { ascending: false })
      .limit(30)

    if (sessErr || !sessData) {
      setSessions([])
      setAttendanceRows([])
      setLoading(false)
      return
    }

    setSessions(sessData)

    const sessionIds = sessData.map((s) => s.session_id)
    if (sessionIds.length > 0) {
      const { data: attData } = await supabase
        .from('attendance')
        .select('session_id, status')
        .in('session_id', sessionIds)

      setAttendanceRows(attData || [])
    } else {
      setAttendanceRows([])
    }

    setLoading(false)
  }, [staffProfile?.staff_id])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const todayFormatted = useMemo(() => {
    return new Date().toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  }, [])

  const { sessionTallies, subjectCards, todaySessionsCount, overallAvgPct, recentFeed } =
    useMemo(() => {
      const tallyBySession = new Map()
      let totalPos = 0
      let totalMarked = 0

      attendanceRows.forEach((row) => {
        const cur = tallyBySession.get(row.session_id) || { P: 0, A: 0, DL: 0, marked: 0 }
        cur.marked += 1
        totalMarked += 1
        if (row.status === 'P') {
          cur.P += 1
          totalPos += 1
        } else if (row.status === 'A') {
          cur.A += 1
        } else if (row.status === 'DL') {
          cur.DL += 1
          totalPos += 1
        }
        tallyBySession.set(row.session_id, cur)
      })

      const startToday = getStartOfTodayISO()
      const todaySess = sessions.filter((s) => s.created_at >= startToday)

      const subjectLookup = new Map()
      assignments.forEach((a) => {
        subjectLookup.set(a.subject_code, a.subjects)
      })

      const cards = assignments.map((item) => {
        const subj = item.subjects
        const todayForSubj = todaySess.filter((s) => s.subject_code === subj.subject_code)

        // Pick today's latest session with marked rows (or latest today session)
        let bestToday = todayForSubj[0] || null
        for (const s of todayForSubj) {
          const t = tallyBySession.get(s.session_id)
          if (t && t.marked > 0) {
            bestToday = s
            break
          }
        }

        const tally = bestToday
          ? tallyBySession.get(bestToday.session_id) || { P: 0, A: 0, DL: 0, marked: 0 }
          : { P: 0, A: 0, DL: 0, marked: 0 }

        const isTakenToday = Boolean(bestToday && tally.marked > 0)

        return {
          assignment: item,
          subject: subj,
          todaySession: bestToday,
          tally,
          isTakenToday,
        }
      })

      const feed = sessions.slice(0, 15).map((sess) => {
        const t = tallyBySession.get(sess.session_id) || { P: 0, A: 0, DL: 0, marked: 0 }
        const pct = t.marked > 0 ? Math.round(((t.P + t.DL) / t.marked) * 100) : 0
        const subj = subjectLookup.get(sess.subject_code)
        return {
          session: sess,
          subjectName: subj?.subject_name || sess.subject_code,
          tally: t,
          pct,
        }
      })

      const avg = totalMarked > 0 ? Math.round((totalPos / totalMarked) * 100) : 0

      return {
        sessionTallies: tallyBySession,
        subjectCards: cards,
        todaySessionsCount: todaySess.length,
        overallAvgPct: avg,
        recentFeed: feed,
      }
    }, [assignments, sessions, attendanceRows])

  const handleShareClick = (subjectCode, subjectName, sess, tally) => {
    if (!sess) return
    onShareSession({
      session_id: sess.session_id,
      subject_code: subjectCode,
      subject_name: subjectName,
      label: sess.label || 'Lecture',
      date: formatSessionDate(sess.created_at),
      presentCount: tally.P,
      absentCount: tally.A,
      dlCount: tally.DL,
      totalCount: tally.marked,
    })
  }

  const handleExportRecent = async (item) => {
    setExportingId(item.session.session_id)
    await fetchAndExportSessionCsv({
      sessionId: item.session.session_id,
      subjectCode: item.session.subject_code,
      label: item.session.label,
      createdAt: item.session.created_at,
    })
    setExportingId(null)
  }

  return (
    <div className="flex-1 px-4 pt-2.5 pb-1 flex flex-col justify-between gap-2.5 min-h-0 overflow-hidden">
      {/* Welcome & Date Strip */}
      <section className="bg-light-surface border border-light-outline-variant rounded-md p-3 flex flex-col gap-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline text-headline-md text-light-on-surface truncate">
              Welcome, {staffProfile?.name || 'Professor'}
            </h1>
            <p className="font-mono text-mono-sm text-light-on-surface-variant">
              {todayFormatted} • {staffProfile?.branch || 'ECE'}
            </p>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            aria-label="Refresh dashboard"
            className="p-2 rounded bg-light-surface-container-low border border-light-outline-variant text-light-secondary hover:bg-light-surface-container cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded bg-light-primary-container border border-role-border px-2.5 py-1.5 text-center">
            <p className="font-label text-label-sm text-light-secondary truncate">Assigned</p>
            <p className="font-headline text-headline-md text-light-on-surface tabular-nums">
              {assignments.length}
            </p>
          </div>
          <div className="rounded bg-present-bg border border-present-border px-2.5 py-1.5 text-center">
            <p className="font-label text-label-sm text-present-text truncate">Today</p>
            <p className="font-headline text-headline-md text-present-text tabular-nums">
              {todaySessionsCount}
            </p>
          </div>
          <div className="rounded bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1.5 text-center">
            <p className="font-label text-label-sm text-light-on-surface-variant truncate">Overall Avg</p>
            <p className="font-headline text-headline-md text-light-on-surface tabular-nums">
              {overallAvgPct}%
            </p>
          </div>
        </div>
      </section>

      {/* My Subjects & Today's Status Cards */}
      <section aria-label="Today's class status" className="flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="font-title text-title-md text-light-on-surface">
            Today&apos;s Classes
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {subjectCards.length > 1 ? 'Swipe →' : `${subjectCards.length} Active`}
          </span>
        </div>

        {subjectCards.length === 0 ? (
          <div className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-light-primary-container border border-role-border flex items-center justify-center text-light-secondary shrink-0">
              <BookOpenCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-label text-label-md text-light-on-surface">
                {loading ? 'Loading assigned subjects...' : 'No subjects mapped yet'}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Ask your HOD to assign subjects in Faculty Map.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar">
            {subjectCards.map(({ assignment, subject, todaySession, tally, isTakenToday }) => (
              <article
                key={assignment.id}
                className={`snap-start shrink-0 w-[268px] rounded-md border p-3 flex flex-col justify-between gap-2 ${
                  isTakenToday
                    ? 'bg-light-surface border-present-border'
                    : 'bg-light-surface border-light-outline-variant'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-mono-md text-light-secondary">
                        {subject.subject_code}
                      </span>
                      {assignment.is_substitute && (
                        <span className="px-1.5 py-0.5 rounded-full bg-duty-bg text-duty-text border border-duty-border font-label text-[10px] leading-none">
                          PROXY
                        </span>
                      )}
                    </div>
                    <p className="font-label text-label-md text-light-on-surface truncate">
                      {subject.subject_name}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Sem {subject.semester} • Batch {subject.target_batch}
                    </p>
                  </div>
                </div>

                {isTakenToday ? (
                  <div className="flex flex-col gap-1.5 pt-1 border-t border-light-outline-variant">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#059669] border border-present-border font-label text-label-sm w-fit">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Attendance Already Taken</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm text-light-on-surface">
                        {tally.P} P • {tally.A} A{tally.DL > 0 ? ` • ${tally.DL} DL` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleShareClick(
                              subject.subject_code,
                              subject.subject_name,
                              todaySession,
                              tally
                            )
                          }
                          aria-label={`Share ${subject.subject_code} attendance to Connect`}
                          className="p-1.5 rounded bg-light-primary-container text-light-secondary border border-role-border hover:opacity-90 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartAttendance(subject.subject_code)}
                          className="px-2.5 py-1 rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant font-label text-label-sm cursor-pointer hover:bg-light-surface-container-high"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-light-outline-variant">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-duty-bg text-duty-text border border-duty-border font-label text-label-sm">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      Pending Today
                    </span>
                    <button
                      type="button"
                      onClick={() => onStartAttendance(subject.subject_code)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer hover:opacity-95"
                    >
                      <span>Start Attendance</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recent Sessions Feed */}
      <section className="bg-light-surface border border-light-outline-variant rounded-md p-3 flex flex-col gap-2 flex-1 min-h-0">
        <div className="flex items-center justify-between shrink-0">
          <h2 className="font-title text-title-md text-light-on-surface">
            Recent Sessions
          </h2>
          <span className="font-mono text-mono-sm text-light-outline">
            {recentFeed.length} Logs
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-light-outline-variant pr-1">
          {recentFeed.length === 0 ? (
            <p className="py-4 text-center font-body text-body-sm text-light-on-surface-variant">
              {loading ? 'Loading recent sessions...' : 'No sessions recorded yet.'}
            </p>
          ) : (
            recentFeed.map((item) => (
              <div
                key={item.session.session_id}
                className="py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-mono-sm text-light-secondary">
                      {item.session.subject_code}
                    </span>
                    <span className="font-label text-label-md text-light-on-surface truncate">
                      {item.session.label || 'Lecture'}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {formatSessionDate(item.session.created_at)} •{' '}
                    <span className="font-mono text-present-text">{item.pct}%</span> (
                    {item.tally.P}/{item.tally.marked})
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleShareClick(
                        item.session.subject_code,
                        item.subjectName,
                        item.session,
                        item.tally
                      )
                    }
                    aria-label="Share session to Connect"
                    className="p-1.5 rounded bg-light-primary-container text-light-secondary border border-role-border hover:opacity-90 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={exportingId === item.session.session_id}
                    onClick={() => handleExportRecent(item)}
                    aria-label="Export session CSV"
                    className="p-1.5 rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  )
}
