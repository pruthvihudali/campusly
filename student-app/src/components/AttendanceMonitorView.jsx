import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  FileQuestion,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

function getStatusMeta(pct) {
  if (pct >= 85) {
    return {
      label: 'Safe',
      note: 'Above 85% target.',
      badgeClass: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
      cardBorderClass: 'border-emerald-200',
      barColor: '#059669',
      textColor: 'text-[#059669]',
    }
  }
  if (pct >= 80) {
    return {
      label: 'Yellow Alert',
      note: '80-84% watch zone.',
      badgeClass: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
      cardBorderClass: 'border-amber-200 bg-amber-50/20',
      barColor: '#D97706',
      textColor: 'text-[#D97706]',
    }
  }
  return {
    label: 'Red Shortage',
    note: 'Below 80% threshold.',
    badgeClass: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
    cardBorderClass: 'border-rose-200 bg-rose-50/20',
    barColor: '#DC2626',
    textColor: 'text-[#DC2626]',
  }
}

function calcPercentage(attended, total) {
  if (total <= 0) return 100
  return Math.round((attended / total) * 1000) / 10
}

export default function AttendanceMonitorView({ onAskNotes }) {
  const { student } = useAuth()

  const [subjects, setSubjects] = useState([])
  const [sessions, setSessions] = useState([])
  const [attendanceRows, setAttendanceRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [simBySubject, setSimBySubject] = useState({})

  const loadAttendance = useCallback(
    async ({ silent = false } = {}) => {
      if (!student?.usn) return

      if (silent) setRefreshing(true)
      else setLoading(true)
      setErrorMsg('')

      try {
        let subjQuery = supabase
          .from('subjects')
          .select('subject_code, subject_name, branch, semester, target_batch, is_deleted')
          .eq('branch', student.branch)
          .eq('semester', student.semester)
          .eq('is_deleted', false)
          .order('subject_code', { ascending: true })

        if (student.batch && student.batch !== 'ALL') {
          subjQuery = subjQuery.in('target_batch', ['ALL', student.batch])
        }

        const { data: subjData, error: subjError } = await subjQuery
        if (subjError) throw subjError

        const subjectList = subjData || []
        const subjectCodes = subjectList.map((s) => s.subject_code)

        const [sessionsRes, attendanceRes] = await Promise.all([
          subjectCodes.length > 0
            ? supabase
                .from('sessions')
                .select('session_id, subject_code, label, created_at, is_active')
                .in('subject_code', subjectCodes)
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from('attendance')
            .select('id, session_id, usn, status, marked_by, updated_at')
            .eq('usn', student.usn),
        ])

        if (sessionsRes.error) throw sessionsRes.error
        if (attendanceRes.error) throw attendanceRes.error

        setSubjects(subjectList)
        setSessions(sessionsRes.data || [])
        setAttendanceRows(attendanceRes.data || [])
      } catch (err) {
        console.error('Attendance fetch error:', err)
        setErrorMsg(err?.message || 'Failed to sync live attendance.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [student?.usn, student?.branch, student?.semester, student?.batch]
  )

  useEffect(() => {
    loadAttendance({ silent: false })
  }, [loadAttendance])

  useEffect(() => {
    if (!student?.usn) return undefined

    const channel = supabase
      .channel(`student-attendance-${student.usn}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'attendance',
          filter: `usn=eq.${student.usn}`,
        },
        () => loadAttendance({ silent: true })
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sessions',
        },
        () => loadAttendance({ silent: true })
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [student?.usn, loadAttendance])

  const { subjectStats, overall } = useMemo(() => {
    const sessionToSubject = new Map()
    sessions.forEach((sess) => {
      sessionToSubject.set(sess.session_id, sess.subject_code)
    })

    const statsMap = new Map()
    subjects.forEach((subj) => {
      statsMap.set(subj.subject_code, {
        ...subj,
        p: 0,
        a: 0,
        dl: 0,
        attended: 0,
        total: 0,
      })
    })

    attendanceRows.forEach((row) => {
      const code = sessionToSubject.get(row.session_id)
      if (!code || !statsMap.has(code)) return
      const entry = statsMap.get(code)
      if (row.status === 'P') {
        entry.p += 1
        entry.attended += 1
        entry.total += 1
      } else if (row.status === 'DL') {
        entry.dl += 1
        entry.attended += 1
        entry.total += 1
      } else if (row.status === 'A') {
        entry.a += 1
        entry.total += 1
      }
    })

    let overallAttended = 0
    let overallTotal = 0

    const list = Array.from(statsMap.values()).map((entry) => {
      overallAttended += entry.attended
      overallTotal += entry.total
      return {
        ...entry,
        pct: calcPercentage(entry.attended, entry.total),
      }
    })

    return {
      subjectStats: list,
      overall: {
        attended: overallAttended,
        total: overallTotal,
        pct: calcPercentage(overallAttended, overallTotal),
      },
    }
  }, [subjects, sessions, attendanceRows])

  const adjustSim = (subjectCode, field) => {
    setSimBySubject((prev) => {
      const curr = prev[subjectCode] || { present: 0, miss: 0 }
      return {
        ...prev,
        [subjectCode]: {
          ...curr,
          [field]: curr[field] + 1,
        },
      }
    })
  }

  const resetSim = (subjectCode) => {
    setSimBySubject((prev) => {
      const next = { ...prev }
      delete next[subjectCode]
      return next
    })
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 shadow-xs">
        <Loader2 className="w-6 h-6 animate-spin text-[#0284C7]" />
        <p className="text-[13px] font-medium text-[#64748B]">Loading Attendance Sheet...</p>
      </div>
    )
  }

  const todayStr = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  const overallMeta = getStatusMeta(overall.pct)

  return (
    <div className="space-y-3.5 pb-2">
      {/* Attendance Sheet Header */}
      <div className="flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h1
            className="text-[19px] font-bold tracking-tight text-[#0F172A] leading-tight"
            style={{ fontFamily: '"Mulish", sans-serif' }}
          >
            Attendance Sheet
          </h1>
          <p className="text-[12px] text-[#64748B] mt-0.5">
            Updated {todayStr} &bull; {subjectStats.length} active subject
            {subjectStats.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] font-bold text-[#059669]">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#059669]" />
            </span>
            Live Sync
          </span>

          <button
            type="button"
            onClick={() => loadAttendance({ silent: true })}
            disabled={refreshing}
            aria-label="Refresh attendance"
            title="Refresh attendance"
            className="w-8 h-8 rounded-full bg-white border border-slate-200 text-[#64748B] hover:text-[#0284C7] flex items-center justify-center transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#0284C7]' : ''}`} />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] text-[#DC2626]">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* Overall Attendance Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[12px] font-semibold text-[#64748B]">Overall Attendance</p>
            <p
              className="text-[32px] font-bold tracking-tight leading-none mt-1"
              style={{ fontFamily: '"Mulish", sans-serif', color: overallMeta.barColor }}
            >
              {overall.pct.toFixed(1)}%
            </p>
          </div>

          <div className="text-right">
            <p className="text-[18px] font-bold font-mono text-[#0F172A] leading-tight">
              {overall.attended} / {overall.total}
            </p>
            <p className="text-[11px] font-medium text-[#64748B] mt-0.5">Total classes attended</p>
          </div>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500 ease-out"
            style={{
              width: `${Math.min(100, Math.max(0, overall.pct))}%`,
              backgroundColor: overallMeta.barColor,
            }}
          />
        </div>

        {/* Bottom Legend Row */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#64748B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#059669]" />
            85%+ Safe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#D97706]" />
            80-84%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#DC2626]" />
            Below 80% Alert
          </span>
        </div>
      </div>

      {/* Section Header */}
      <div className="flex items-center justify-between px-0.5 pt-1">
        <h2 className="text-[14px] font-bold text-[#0F172A]">Subject Breakdown</h2>
        <span className="text-[11px] font-medium text-[#64748B]">Tap +1 to simulate</span>
      </div>

      {/* Empty State or Subject Cards */}
      {subjectStats.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2 shadow-2xs">
          <div className="w-11 h-11 rounded-2xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center mx-auto">
            <BookOpen className="w-5 h-5" />
          </div>
          <h3 className="text-[15px] font-bold text-[#0F172A]">No Subjects Found</h3>
          <p className="text-[13px] text-[#64748B]">
            No active subjects are assigned for {student.branch} Sem {student.semester} (Batch{' '}
            {student.batch}).
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {subjectStats.map((subj) => {
            const sim = simBySubject[subj.subject_code] || { present: 0, miss: 0 }
            const hasSim = sim.present > 0 || sim.miss > 0
            const displayAttended = subj.attended + sim.present
            const displayTotal = subj.total + sim.present + sim.miss
            const displayPct = hasSim ? calcPercentage(displayAttended, displayTotal) : subj.pct
            const meta = getStatusMeta(displayPct)

            return (
              <article
                key={subj.subject_code}
                className={`bg-white rounded-2xl border p-4 shadow-2xs space-y-3 ${meta.cardBorderClass}`}
              >
                {/* Top Row: Subject Code + Badge & Percentage */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-mono font-bold text-[#0284C7] bg-[#E0F2FE] px-2 py-0.5 rounded-md">
                        {subj.subject_code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <h3 className="text-[14px] font-bold text-[#0F172A] leading-snug mt-1.5">
                      {subj.subject_name}
                    </h3>
                    <p className="text-[11px] font-mono text-[#64748B] mt-0.5">
                      {displayAttended} / {displayTotal} classes &bull; P {subj.p} &bull; A {subj.a}{' '}
                      &bull; DL {subj.dl}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`text-[20px] font-bold leading-none ${meta.textColor}`}
                      style={{ fontFamily: '"Mulish", sans-serif' }}
                    >
                      {displayPct.toFixed(1)}%
                    </p>
                    {hasSim && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0284C7] text-[10px] font-bold">
                        Was {subj.pct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300 ease-out"
                    style={{
                      width: `${Math.min(100, Math.max(0, displayPct))}%`,
                      backgroundColor: meta.barColor,
                    }}
                  />
                </div>

                {/* Bottom Action Row */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    {subj.a > 0 && onAskNotes ? (
                      <button
                        type="button"
                        onClick={() => onAskNotes(subj)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#7DD3FC] text-[#0284C7] text-[11px] font-bold hover:bg-[#E0F2FE] active:scale-95 transition cursor-pointer"
                      >
                        <FileQuestion className="w-3.5 h-3.5" />
                        Ask Notes
                      </button>
                    ) : (
                      <span className={`text-[11px] font-semibold ${meta.textColor}`}>
                        {meta.note}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => adjustSim(subj.subject_code, 'present')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-bold active:scale-95 transition cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      +1 Present
                    </button>

                    <button
                      type="button"
                      onClick={() => adjustSim(subj.subject_code, 'miss')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-[11px] font-bold active:scale-95 transition cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                      +1 Miss
                    </button>

                    {hasSim && (
                      <button
                        type="button"
                        onClick={() => resetSim(subj.subject_code)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[#64748B] text-[11px] font-bold active:scale-95 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
