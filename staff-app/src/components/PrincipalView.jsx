import { useCallback, useEffect, useMemo, useState } from 'react'
import { History, ChevronUp, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

const RING_CIRCUMFERENCE = 264

function formatAuditTime(isoString) {
  if (!isoString) return '—'
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getBranchStatus(pct, hasAttendance) {
  if (!hasAttendance) {
    return {
      label: 'No Logs',
      badgeCls: 'bg-role-bg text-role-text border-role-border',
      ringColor: '#0369A1',
    }
  }
  if (pct >= 85) {
    return {
      label: 'On Track',
      badgeCls: 'bg-present-bg text-present-text border-present-border',
      ringColor: '#047857',
    }
  }
  if (pct >= 75) {
    return {
      label: 'Watch',
      badgeCls: 'bg-duty-bg text-duty-text border-duty-border',
      ringColor: '#B45309',
    }
  }
  return {
    label: 'Alert',
    badgeCls: 'bg-absent-bg text-absent-text border-absent-border',
    ringColor: '#BE123C',
  }
}

export function PrincipalView() {
  const [auditOpen, setAuditOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [students, setStudents] = useState([])
  const [attendanceRows, setAttendanceRows] = useState([])
  const [activeSessionsCount, setActiveSessionsCount] = useState(0)
  const [auditLogs, setAuditLogs] = useState([])

  const loadInstitutionMetrics = useCallback(async () => {
    setLoading(true)

    const [studentsRes, attendanceRes, activeSessRes, logsRes] = await Promise.all([
      supabase
        .from('students')
        .select('usn, branch')
        .eq('is_deleted', false),
      supabase
        .from('attendance')
        .select('usn, status'),
      supabase
        .from('sessions')
        .select('session_id', { count: 'exact', head: true })
        .eq('is_active', true),
      supabase
        .from('attendance_audit_logs')
        .select('log_id, old_status, new_status, reason, changed_at')
        .order('changed_at', { ascending: false })
        .limit(20),
    ])

    if (!studentsRes.error && studentsRes.data) {
      setStudents(studentsRes.data)
    }
    if (!attendanceRes.error && attendanceRes.data) {
      setAttendanceRows(attendanceRes.data)
    }
    if (!activeSessRes.error && typeof activeSessRes.count === 'number') {
      setActiveSessionsCount(activeSessRes.count)
    }
    if (!logsRes.error && logsRes.data) {
      setAuditLogs(logsRes.data)
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    loadInstitutionMetrics()
  }, [loadInstitutionMetrics])

  const { overallPct, shortageCount, branchCards } = useMemo(() => {
    const studentBranchMap = new Map()
    const branchStudentCounts = new Map()

    students.forEach((s) => {
      const b = (s.branch || 'GEN').toUpperCase()
      studentBranchMap.set(s.usn, b)
      branchStudentCounts.set(b, (branchStudentCounts.get(b) || 0) + 1)
    })

    const studentTallies = new Map()
    const branchTallies = new Map()
    let totalAtt = 0
    let totalPositive = 0

    attendanceRows.forEach((row) => {
      const isPositive = row.status === 'P' || row.status === 'DL'
      totalAtt += 1
      if (isPositive) totalPositive += 1

      const st = studentTallies.get(row.usn) || { pos: 0, total: 0 }
      st.total += 1
      if (isPositive) st.pos += 1
      studentTallies.set(row.usn, st)

      const b = studentBranchMap.get(row.usn)
      if (b) {
        const bt = branchTallies.get(b) || { pos: 0, total: 0 }
        bt.total += 1
        if (isPositive) bt.pos += 1
        branchTallies.set(b, bt)
      }
    })

    let shortages = 0
    studentTallies.forEach((st, usn) => {
      if (!studentBranchMap.has(usn) || st.total === 0) return
      const pct = (st.pos / st.total) * 100
      if (pct < 75) shortages += 1
    })

    const computedOverall =
      totalAtt > 0 ? ((totalPositive / totalAtt) * 100).toFixed(1) : '0.0'

    const branches = Array.from(branchStudentCounts.keys()).sort()
    const cards = branches.map((code) => {
      const count = branchStudentCounts.get(code) || 0
      const bt = branchTallies.get(code) || { pos: 0, total: 0 }
      const hasAttendance = bt.total > 0
      const pct = hasAttendance ? Math.round((bt.pos / bt.total) * 100) : 0
      const offset = Math.round(RING_CIRCUMFERENCE - (RING_CIRCUMFERENCE * pct) / 100)
      const statusMeta = getBranchStatus(pct, hasAttendance)

      return {
        code,
        studentCount: count,
        pct,
        hasAttendance,
        offset,
        ...statusMeta,
      }
    })

    return {
      overallPct: computedOverall,
      shortageCount: shortages,
      branchCards: cards,
    }
  }, [students, attendanceRows])

  const nowFormatted = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <div className="flex-1 px-4 pt-2.5 pb-1 flex flex-col justify-between gap-2.5 min-h-0 overflow-hidden">
      <div className="flex items-center justify-between shrink-0">
        <h1 className="font-headline text-headline-md text-light-on-surface">
          Institution Overview
        </h1>
        <span className="font-mono text-mono-sm text-light-on-surface-variant">
          {nowFormatted}
        </span>
      </div>

      {/* Top Horizontal KPI Carousel */}
      <section
        aria-label="Institution KPIs"
        className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar shrink-0"
      >
        <article className="snap-start shrink-0 w-[176px] bg-light-surface border border-light-outline-variant rounded-md p-3 flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Total Students
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {loading ? '—' : students.length.toLocaleString()}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {branchCards.length} Active {branchCards.length === 1 ? 'Branch' : 'Branches'}
          </span>
        </article>

        <article className="snap-start shrink-0 w-[176px] bg-light-surface border border-light-outline-variant rounded-md p-3 flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-present-text">
            Institution Avg
          </span>
          <span className="font-headline text-headline-lg text-present-text tabular-nums">
            {loading ? '—' : `${overallPct}%`}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {attendanceRows.length} marked logs
          </span>
        </article>

        <article className="snap-start shrink-0 w-[176px] bg-light-surface border border-light-outline-variant rounded-md p-3 flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-secondary">
            Active Classes Now
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {loading ? '—' : activeSessionsCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Live attendance
          </span>
        </article>

        <article className="snap-start shrink-0 w-[176px] bg-light-surface border border-light-outline-variant rounded-md p-3 flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-absent-text">
            Shortage Alerts
          </span>
          <span className="font-headline text-headline-lg text-absent-text tabular-nums">
            {loading ? '—' : shortageCount}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Below 75% mark
          </span>
        </article>
      </section>

      {/* Horizontal Branch Snap Cards */}
      <section aria-label="Department cards" className="flex-1 flex flex-col justify-center gap-2 min-h-0">
        <div className="flex items-center justify-between shrink-0">
          <h2 className="font-title text-title-md text-light-on-surface">
            Branch Attendance
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Swipe →
          </span>
        </div>

        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar">
          {branchCards.length === 0 ? (
            <article className="snap-center shrink-0 w-full bg-light-surface border border-light-outline-variant rounded-md p-5 text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {loading
                  ? 'Loading institution branch metrics...'
                  : 'No active branch student rosters found yet.'}
              </p>
            </article>
          ) : (
            branchCards.map((branch) => (
              <article
                key={branch.code}
                className="snap-center shrink-0 w-[290px] bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col items-center text-center gap-2.5"
              >
                <div className="w-full flex items-center justify-between">
                  <span className="font-mono text-mono-md text-light-secondary">
                    {branch.code}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-label text-label-sm ${branch.badgeCls}`}
                  >
                    {branch.label}
                  </span>
                </div>

                <div className="relative w-24 h-24 flex items-center justify-center">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r="42" stroke="#E2E8F0" strokeWidth="8" fill="none" />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      stroke={branch.ringColor}
                      strokeWidth="8"
                      fill="none"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={branch.offset}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute font-headline text-headline-md text-light-on-surface tabular-nums">
                    {branch.hasAttendance ? `${branch.pct}%` : '—'}
                  </span>
                </div>

                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {branch.code} Dept • {branch.studentCount}{' '}
                  {branch.studentCount === 1 ? 'Student' : 'Students'}
                </p>
              </article>
            ))
          )}
        </div>
      </section>

      {/* Bottom-Sheet Trigger for Audit Logs */}
      <button
        type="button"
        onClick={() => setAuditOpen(true)}
        className="w-full bg-light-surface border border-light-outline-variant rounded-md px-4 py-2.5 flex items-center justify-between shrink-0 hover:bg-light-surface-container-low cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <History className="w-[18px] h-[18px] text-light-secondary" aria-hidden="true" />
          <span className="font-label text-label-lg text-light-on-surface">
            Institution Audit Logs
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-mono-sm text-light-secondary">
            {auditLogs.length}
          </span>
          <ChevronUp className="w-[18px] h-[18px] text-light-outline" aria-hidden="true" />
        </div>
      </button>

      {/* Bottom-Sheet Drawer */}
      {auditOpen && (
        <div
          className="absolute inset-0 z-40 flex flex-col justify-end bg-light-on-surface/30"
          onClick={() => setAuditOpen(false)}
        >
          <div
            className="bg-light-surface border-t border-light-outline-variant rounded-t-lg p-5 w-full max-h-[70%] flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                Recent Audit Logs
              </h3>
              <button
                type="button"
                aria-label="Close audit logs"
                onClick={() => setAuditOpen(false)}
                className="text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <ul className="flex-1 min-h-0 overflow-y-auto divide-y divide-light-outline-variant pr-1">
              {auditLogs.length === 0 ? (
                <li className="py-4 text-center font-body text-body-sm text-light-on-surface-variant">
                  No institution audit logs recorded yet.
                </li>
              ) : (
                auditLogs.map((log) => (
                  <li key={log.log_id} className="py-2.5 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm text-light-secondary">
                        {log.old_status || '—'} → {log.new_status || '—'}
                      </span>
                      <span className="font-mono text-mono-sm text-light-outline">
                        {formatAuditTime(log.changed_at)}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface">
                      {log.reason || 'Attendance status updated'}
                    </p>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
