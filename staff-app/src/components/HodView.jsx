import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Papa from 'papaparse'
import {
  UploadCloud,
  Download,
  Users,
  Search,
  Trash2,
  X,
  Plus,
  Unlock,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

const HOD_TABS = [
  { id: 'csv', label: 'CSV Import', index: 0 },
  { id: 'subjects', label: 'Subjects', index: 1 },
  { id: 'faculty', label: 'Faculty Map', index: 2 },
  { id: 'locks', label: 'Locks & Logs', index: 3 },
]

const VALID_BATCHES = new Set(['ALL', 'A', 'B'])

function formatTime(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function HodView() {
  const { staffProfile } = useAuth()
  const branch = staffProfile?.branch || 'ECE'

  const [activeSlide, setActiveSlide] = useState(0)
  const slidesRef = useRef(null)
  const fileInputRef = useRef(null)

  // Shared live branch state
  const [students, setStudents] = useState([])
  const [subjects, setSubjects] = useState([])
  const [facultyList, setFacultyList] = useState([])
  const [assignments, setAssignments] = useState([])
  const [lockedSessions, setLockedSessions] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [loadingData, setLoadingData] = useState(true)

  // Slide 1: CSV & Roster drawer state
  const [csvFeedback, setCsvFeedback] = useState(null)
  const [importingCsv, setImportingCsv] = useState(false)
  const [rosterOpen, setRosterOpen] = useState(false)
  const [rosterQuery, setRosterQuery] = useState('')
  const [deletingUsn, setDeletingUsn] = useState(null)

  // Slide 2: Subject creation state
  const [subjectCode, setSubjectCode] = useState('')
  const [subjectName, setSubjectName] = useState('')
  const [subjectSem, setSubjectSem] = useState('3')
  const [targetBatch, setTargetBatch] = useState('ALL')
  const [savingSubject, setSavingSubject] = useState(false)
  const [subjectFeedback, setSubjectFeedback] = useState(null)

  // Slide 3: Faculty Mapping state
  const [mapSubjectCode, setMapSubjectCode] = useState('')
  const [mapFacultyId, setMapFacultyId] = useState('')
  const [isSubstitute, setIsSubstitute] = useState(false)
  const [savingAssignment, setSavingAssignment] = useState(false)
  const [assignmentFeedback, setAssignmentFeedback] = useState(null)

  // Slide 4: Locks state
  const [unlockingId, setUnlockingId] = useState(null)

  const loadHodWorkspace = useCallback(async () => {
    setLoadingData(true)
    const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

    const [
      studentsRes,
      subjectsRes,
      staffRes,
      assignmentsRes,
      sessionsRes,
      logsRes,
    ] = await Promise.all([
      supabase
        .from('students')
        .select('usn, name, branch, semester, batch, email, rfid_uid, is_deleted')
        .eq('branch', branch)
        .eq('is_deleted', false)
        .order('usn', { ascending: true }),
      supabase
        .from('subjects')
        .select('subject_code, subject_name, branch, semester, target_batch, is_deleted')
        .eq('branch', branch)
        .eq('is_deleted', false)
        .order('semester', { ascending: true })
        .order('subject_code', { ascending: true }),
      supabase
        .from('staff_users')
        .select('staff_id, name, email, role, branch')
        .in('role', ['faculty', 'hod'])
        .order('name', { ascending: true }),
      supabase
        .from('subject_assignments')
        .select(
          'id, subject_code, faculty_id, is_substitute, valid_until, subjects!inner(subject_code, subject_name, branch, target_batch), staff_users(staff_id, name, branch, role)'
        )
        .eq('subjects.branch', branch),
      supabase
        .from('sessions')
        .select(
          'session_id, subject_code, created_by, label, is_active, is_unlocked_by_hod, created_at, subjects!inner(subject_name, branch)'
        )
        .eq('subjects.branch', branch)
        .lt('created_at', cutoff24h)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('attendance_audit_logs')
        .select('log_id, attendance_id, changed_by, old_status, new_status, reason, changed_at')
        .order('changed_at', { ascending: false })
        .limit(20),
    ])

    if (!studentsRes.error && studentsRes.data) {
      setStudents(studentsRes.data)
    }
    if (!subjectsRes.error && subjectsRes.data) {
      setSubjects(subjectsRes.data)
      setMapSubjectCode((prev) =>
        prev && subjectsRes.data.some((s) => s.subject_code === prev)
          ? prev
          : subjectsRes.data[0]?.subject_code || ''
      )
    }
    if (!staffRes.error && staffRes.data) {
      setFacultyList(staffRes.data)
      setMapFacultyId((prev) =>
        prev && staffRes.data.some((f) => f.staff_id === prev)
          ? prev
          : staffRes.data[0]?.staff_id || ''
      )
    }
    if (!assignmentsRes.error && assignmentsRes.data) {
      setAssignments(assignmentsRes.data)
    }
    if (!sessionsRes.error && sessionsRes.data) {
      setLockedSessions(sessionsRes.data)
    }
    if (!logsRes.error && logsRes.data) {
      setAuditLogs(logsRes.data)
    }

    setLoadingData(false)
  }, [branch])

  useEffect(() => {
    loadHodWorkspace()
  }, [loadHodWorkspace])

  const jumpToSlide = (index) => {
    setActiveSlide(index)
    const container = slidesRef.current
    if (!container) return
    container.scrollTo({
      left: index * container.clientWidth,
      behavior: 'smooth',
    })
  }

  const handleSlidesScroll = () => {
    const container = slidesRef.current
    if (!container || container.clientWidth === 0) return
    const idx = Math.round(container.scrollLeft / container.clientWidth)
    if (idx !== activeSlide && idx >= 0 && idx < HOD_TABS.length) {
      setActiveSlide(idx)
    }
  }

  // Slide 1: CSV Import (Append-Only Safe Mode)
  const handleCsvPick = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setCsvFeedback(null)
    setImportingCsv(true)

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim().toLowerCase(),
      complete: async (results) => {
        const fields = results.meta?.fields || []
        const required = ['usn', 'name', 'semester', 'batch', 'email']
        const missingHeaders = required.filter((col) => !fields.includes(col))

        if (missingHeaders.length > 0) {
          setCsvFeedback({
            type: 'error',
            text: `Missing required CSV headers: ${missingHeaders.join(', ').toUpperCase()}`,
          })
          setImportingCsv(false)
          return
        }

        const validRows = []
        const rowErrors = []

        results.data.forEach((raw, idx) => {
          const usn = String(raw.usn || '').trim().toUpperCase()
          const name = String(raw.name || '').trim()
          const semesterNum = Number.parseInt(String(raw.semester || '').trim(), 10)
          const rawBatch = String(raw.batch || '').trim().toUpperCase()
          const batch = rawBatch === '' ? 'ALL' : rawBatch
          const email = String(raw.email || '').trim()
          const rfidUid = String(raw.rfid_uid || '').trim()

          if (!usn || !name || !email || Number.isNaN(semesterNum) || semesterNum < 1 || semesterNum > 8) {
            rowErrors.push(`Row ${idx + 2}`)
            return
          }
          if (!VALID_BATCHES.has(batch)) {
            rowErrors.push(`Row ${idx + 2} (invalid batch "${rawBatch}")`)
            return
          }

          validRows.push({
            usn,
            name,
            branch,
            semester: semesterNum,
            batch,
            email,
            rfid_uid: rfidUid || null,
            is_deleted: false,
          })
        })

        if (validRows.length === 0) {
          setCsvFeedback({
            type: 'error',
            text: rowErrors.length
              ? `No valid rows found (${rowErrors.slice(0, 3).join(', ')}).`
              : 'CSV file contains no student rows.',
          })
          setImportingCsv(false)
          return
        }

        const { data: insertedRows, error } = await supabase
          .from('students')
          .upsert(validRows, { onConflict: 'usn', ignoreDuplicates: true })
          .select('usn')

        if (error) {
          setCsvFeedback({
            type: 'error',
            text: error.message,
          })
          setImportingCsv(false)
          return
        }

        const insertedCount = insertedRows?.length ?? 0
        const skippedExisting = validRows.length - insertedCount
        const warnSuffix = rowErrors.length > 0 ? ` • ${rowErrors.length} invalid skipped` : ''

        setCsvFeedback({
          type: 'success',
          text: `Imported ${insertedCount} new (${skippedExisting} existing preserved)${warnSuffix}.`,
        })
        await loadHodWorkspace()
        setImportingCsv(false)
      },
      error: (err) => {
        setCsvFeedback({ type: 'error', text: err.message || 'Failed to parse CSV.' })
        setImportingCsv(false)
      },
    })
  }

  const handleDownloadSampleCsv = (e) => {
    e.preventDefault()
    const bLower = branch.toLowerCase()
    const bUpper = branch.toUpperCase()
    const csvContent = [
      'USN,Name,Semester,Batch,Email,RFID_UID',
      `2JI25${bUpper}001,Aarav Deshmukh,3,ALL,aarav.${bLower}@campusly.edu,RF1001`,
      `2JI25${bUpper}002,Ananya Kulkarni,3,A,ananya.${bLower}@campusly.edu,RF1002`,
      `2JI25${bUpper}003,Bhargav Shetty,5,B,bhargav.${bLower}@campusly.edu,`,
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `campusly_${bLower}_students_sample.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleSoftDeleteStudent = async (usn) => {
    setDeletingUsn(usn)
    const { error } = await supabase
      .from('students')
      .update({ is_deleted: true })
      .eq('usn', usn)
      .eq('branch', branch)

    if (!error) {
      setStudents((prev) => prev.filter((s) => s.usn !== usn))
    }
    setDeletingUsn(null)
  }

  // Slide 1 computed summaries
  const semesterCounts = useMemo(() => {
    const map = new Map()
    students.forEach((s) => {
      const sem = s.semester || 0
      map.set(sem, (map.get(sem) || 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0])
  }, [students])

  const rfidLinkedCount = useMemo(
    () => students.filter((s) => Boolean(s.rfid_uid && s.rfid_uid.trim())).length,
    [students]
  )

  const filteredRoster = useMemo(() => {
    const q = rosterQuery.trim().toLowerCase()
    if (!q) return students
    return students.filter(
      (s) =>
        s.usn.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q)
    )
  }, [students, rosterQuery])

  // Slide 2: Subject create & soft delete
  const handleCreateSubject = async (e) => {
    e.preventDefault()
    setSubjectFeedback(null)
    const code = subjectCode.trim().toUpperCase()
    const name = subjectName.trim()
    const sem = Number.parseInt(subjectSem, 10)

    if (!code || !name || Number.isNaN(sem) || sem < 1 || sem > 8) {
      setSubjectFeedback({ type: 'error', text: 'Enter code, name, and semester (1–8).' })
      return
    }

    setSavingSubject(true)
    const { error } = await supabase.from('subjects').upsert(
      {
        subject_code: code,
        subject_name: name,
        branch,
        semester: sem,
        target_batch: targetBatch,
        is_deleted: false,
      },
      { onConflict: 'subject_code' }
    )

    if (error) {
      setSubjectFeedback({ type: 'error', text: error.message })
    } else {
      setSubjectFeedback({ type: 'success', text: `Saved ${code} (${targetBatch}).` })
      setSubjectCode('')
      setSubjectName('')
      await loadHodWorkspace()
    }
    setSavingSubject(false)
  }

  const handleSoftDeleteSubject = async (code) => {
    const { error } = await supabase
      .from('subjects')
      .update({ is_deleted: true })
      .eq('subject_code', code)
      .eq('branch', branch)

    if (!error) {
      setSubjects((prev) => prev.filter((s) => s.subject_code !== code))
    }
  }

  // Slide 3: Faculty Mapping & 1-Day Proxy
  const handleCreateAssignment = async (e) => {
    e.preventDefault()
    setAssignmentFeedback(null)

    if (!mapSubjectCode || !mapFacultyId) {
      setAssignmentFeedback({ type: 'error', text: 'Select both a subject and faculty member.' })
      return
    }

    let validUntil = null
    if (isSubstitute) {
      const endOfToday = new Date()
      endOfToday.setHours(23, 59, 59, 999)
      validUntil = endOfToday.toISOString()
    }

    setSavingAssignment(true)
    const { error } = await supabase.from('subject_assignments').insert({
      subject_code: mapSubjectCode,
      faculty_id: mapFacultyId,
      is_substitute: isSubstitute,
      valid_until: validUntil,
    })

    if (error) {
      setAssignmentFeedback({ type: 'error', text: error.message })
    } else {
      setAssignmentFeedback({
        type: 'success',
        text: isSubstitute ? `1-Day Proxy assigned for ${mapSubjectCode}.` : `Permanent faculty mapped to ${mapSubjectCode}.`,
      })
      await loadHodWorkspace()
    }
    setSavingAssignment(false)
  }

  const handleRevokeAssignment = async (id) => {
    const { error } = await supabase.from('subject_assignments').delete().eq('id', id)
    if (!error) {
      setAssignments((prev) => prev.filter((a) => a.id !== id))
    }
  }

  // Slide 4: Unlock 24h locked session
  const handleUnlockSession = async (sessionId) => {
    setUnlockingId(sessionId)
    const { error } = await supabase
      .from('sessions')
      .update({ is_unlocked_by_hod: true })
      .eq('session_id', sessionId)

    if (!error) {
      setLockedSessions((prev) =>
        prev.map((s) =>
          s.session_id === sessionId ? { ...s, is_unlocked_by_hod: true } : s
        )
      )
    }
    setUnlockingId(null)
  }

  return (
    <div className="flex-1 px-4 pt-2.5 pb-1 flex flex-col justify-between gap-2.5 min-h-0 overflow-hidden">
      {/* Top Segmented Pill Bar */}
      <div
        role="tablist"
        aria-label="HOD mobile workspace"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1 rounded-md bg-light-surface-container border border-light-outline-variant shrink-0"
      >
        {HOD_TABS.map((tab) => {
          const isSelected = activeSlide === tab.index
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => jumpToSlide(tab.index)}
              className={`px-3 py-1.5 rounded font-label text-label-md whitespace-nowrap transition-colors duration-state-change cursor-pointer ${
                isSelected
                  ? 'bg-light-surface text-light-secondary border border-light-outline-variant'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Horizontal 4-Slide Snap Container */}
      <div
        ref={slidesRef}
        onScroll={handleSlidesScroll}
        className="flex-1 flex overflow-x-auto snap-x snap-mandatory no-scrollbar min-h-0"
      >
        {/* SLIDE 1: CSV Import & Semester Summary */}
        <section
          role="tabpanel"
          aria-label="CSV Import"
          className="snap-center shrink-0 w-full h-full flex flex-col justify-between gap-2.5 overflow-hidden"
        >
          <div className="bg-light-surface border border-light-outline-variant rounded-md p-3.5 flex flex-col justify-between gap-2.5 flex-1 min-h-0">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-present-bg text-present-text border border-present-border font-label text-label-sm">
                Append-Only Safe Mode
              </span>
              <a
                href="#sample-csv"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1 font-label text-label-sm text-light-secondary hover:underline"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Sample CSV
              </a>
            </div>

            <div className="border-2 border-dashed border-light-secondary bg-light-primary-container rounded-md p-4 flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-1.5">
              <div className="w-10 h-10 rounded-full bg-light-surface border border-role-border flex items-center justify-center text-light-secondary">
                {importingCsv ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : (
                  <UploadCloud className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
              <h1 className="font-headline text-headline-md text-light-on-surface">
                Import {branch} Student CSV
              </h1>
              <p className="font-mono text-mono-sm text-light-on-surface-variant">
                USN, Name, Semester, Batch, Email, RFID_UID
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvPick}
                className="hidden"
              />
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer hover:opacity-95 disabled:opacity-60"
              >
                {importingCsv ? 'Importing...' : 'Choose CSV File'}
              </button>

              {csvFeedback && (
                <div
                  role="status"
                  className={`mt-1 px-2.5 py-1 rounded border font-body text-body-sm flex items-center gap-1.5 ${
                    csvFeedback.type === 'error'
                      ? 'bg-absent-bg text-absent-text border-absent-border'
                      : 'bg-present-bg text-present-text border-present-border'
                  }`}
                >
                  {csvFeedback.type === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate max-w-[260px]">{csvFeedback.text}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setRosterOpen(true)}
              className="w-full rounded bg-light-surface-container-low border border-light-outline-variant px-3 py-2 flex items-center justify-between hover:bg-light-surface-container shrink-0 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-label text-label-md text-light-on-surface">
                <Users className="w-4 h-4 text-light-secondary" aria-hidden="true" />
                View / Soft-Delete Roster
              </span>
              <span className="font-mono text-mono-sm text-light-secondary tabular-nums">
                {students.length} Active
              </span>
            </button>
          </div>

          {/* Horizontal Semester Summary Carousel */}
          <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar shrink-0">
            {semesterCounts.length === 0 ? (
              <article className="snap-start shrink-0 w-[180px] bg-light-surface border border-light-outline-variant rounded-md p-3">
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  {branch} Roster
                </p>
                <p className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  {loadingData ? 'Loading...' : '0 Students'}
                </p>
              </article>
            ) : (
              semesterCounts.map(([sem, count]) => (
                <article
                  key={sem}
                  className="snap-start shrink-0 w-[156px] bg-light-surface border border-light-outline-variant rounded-md p-3"
                >
                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    Sem {sem}
                  </p>
                  <p className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {count} {count === 1 ? 'Student' : 'Students'}
                  </p>
                </article>
              ))
            )}
            <article className="snap-start shrink-0 w-[156px] bg-light-surface border border-light-outline-variant rounded-md p-3">
              <p className="font-label text-label-sm text-present-text">RFID Linked</p>
              <p className="font-headline text-headline-md text-present-text tabular-nums">
                {rfidLinkedCount} Total
              </p>
            </article>
          </div>
        </section>

        {/* SLIDE 2: Subject & Lab Sub-Batch Manager */}
        <section
          role="tabpanel"
          aria-label="Subjects"
          className="snap-center shrink-0 w-full h-full flex flex-col justify-between gap-2.5 overflow-hidden"
        >
          <form
            onSubmit={handleCreateSubject}
            className="bg-light-surface border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-2.5 shrink-0"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Add {branch} Subject / Lab
              </h2>
              <span className="font-mono text-mono-sm text-light-secondary">
                {subjects.length} Active
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value.toUpperCase())}
                placeholder="EC301"
                aria-label="Subject Code"
                className="col-span-2 rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-md font-mono text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none"
              />
              <select
                value={subjectSem}
                onChange={(e) => setSubjectSem(e.target.value)}
                aria-label="Semester"
                className="rounded border border-light-outline-variant bg-light-surface px-2 py-2 text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={String(n)}>
                    Sem {n}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="Subject Name (e.g. Digital Logic Design)"
              aria-label="Subject Name"
              className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex items-center p-0.5 rounded bg-light-surface-container border border-light-outline-variant"
                role="group"
                aria-label="Target batch"
              >
                {[
                  { value: 'ALL', label: 'ALL' },
                  { value: 'A', label: 'Batch A' },
                  { value: 'B', label: 'Batch B' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTargetBatch(opt.value)}
                    className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer transition-colors duration-state-change ${
                      targetBatch === opt.value
                        ? 'bg-light-surface text-light-secondary border border-light-outline-variant'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={savingSubject}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer hover:opacity-95 disabled:opacity-60"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                {savingSubject ? 'Saving...' : 'Save Subject'}
              </button>
            </div>

            {subjectFeedback && (
              <p
                className={`font-body text-body-sm ${
                  subjectFeedback.type === 'error' ? 'text-absent-text' : 'text-present-text'
                }`}
              >
                {subjectFeedback.text}
              </p>
            )}
          </form>

          {/* Horizontal Swipeable Active Subjects */}
          <div className="flex-1 flex flex-col justify-end gap-1.5 min-h-0">
            <div className="flex items-center justify-between shrink-0">
              <span className="font-title text-title-md text-light-on-surface">
                Active {branch} Subjects
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Swipe →
              </span>
            </div>
            <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar shrink-0">
              {subjects.length === 0 ? (
                <article className="snap-start shrink-0 w-full bg-light-surface border border-light-outline-variant rounded-md p-4 text-center">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    No active subjects in {branch}. Add one above.
                  </p>
                </article>
              ) : (
                subjects.map((subj) => (
                  <article
                    key={subj.subject_code}
                    className="snap-start shrink-0 w-[238px] bg-light-surface border border-light-outline-variant rounded-md p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-mono-md text-light-secondary">
                          {subj.subject_code}
                        </p>
                        <p className="font-label text-label-lg text-light-on-surface truncate">
                          {subj.subject_name}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full border font-label text-label-sm shrink-0 ${
                          subj.target_batch === 'ALL'
                            ? 'bg-role-bg text-role-text border-role-border'
                            : 'bg-present-bg text-present-text border-present-border'
                        }`}
                      >
                        {subj.target_batch === 'ALL' ? 'ALL' : `Batch ${subj.target_batch}`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-light-outline-variant">
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Sem {subj.semester} • {subj.branch}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSoftDeleteSubject(subj.subject_code)}
                        aria-label={`Soft-delete ${subj.subject_code}`}
                        className="inline-flex items-center gap-1 font-label text-label-sm text-absent-text hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        {/* SLIDE 3: Faculty Mapping & 1-Day Proxy Substitution */}
        <section
          role="tabpanel"
          aria-label="Faculty Map"
          className="snap-center shrink-0 w-full h-full flex flex-col justify-between gap-2.5 overflow-hidden"
        >
          <form
            onSubmit={handleCreateAssignment}
            className="bg-light-surface border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-2.5 shrink-0"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Faculty &amp; 1-Day Proxy
              </h2>
              <span className="font-mono text-mono-sm text-light-secondary">
                {assignments.length} Mapped
              </span>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Branch Subject ({branch})
              </span>
              <select
                value={mapSubjectCode}
                onChange={(e) => setMapSubjectCode(e.target.value)}
                className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                {subjects.length === 0 && <option value="">No active subjects</option>}
                {subjects.map((subj) => (
                  <option key={subj.subject_code} value={subj.subject_code}>
                    {subj.subject_code} — {subj.subject_name} ({subj.target_batch})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Assigned Staff (Faculty / HOD)
              </span>
              <select
                value={mapFacultyId}
                onChange={(e) => setMapFacultyId(e.target.value)}
                className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                {facultyList.length === 0 && <option value="">No staff found</option>}
                {facultyList.map((f) => (
                  <option key={f.staff_id} value={f.staff_id}>
                    {f.name} ({f.branch} • {f.role.toUpperCase()})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div
                className="inline-flex items-center p-0.5 rounded bg-light-surface-container border border-light-outline-variant"
                role="group"
                aria-label="Assignment Type"
              >
                <button
                  type="button"
                  onClick={() => setIsSubstitute(false)}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer transition-colors duration-state-change ${
                    !isSubstitute
                      ? 'bg-light-surface text-light-secondary border border-light-outline-variant'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Permanent
                </button>
                <button
                  type="button"
                  onClick={() => setIsSubstitute(true)}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm cursor-pointer transition-colors duration-state-change ${
                    isSubstitute
                      ? 'bg-duty-bg text-duty-text border border-duty-border'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  1-Day Proxy
                </button>
              </div>

              <button
                type="submit"
                disabled={savingAssignment || subjects.length === 0 || facultyList.length === 0}
                className="px-3.5 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer hover:opacity-95 disabled:opacity-50"
              >
                {savingAssignment ? 'Saving...' : 'Assign'}
              </button>
            </div>

            {assignmentFeedback && (
              <p
                className={`font-body text-body-sm ${
                  assignmentFeedback.type === 'error' ? 'text-absent-text' : 'text-present-text'
                }`}
              >
                {assignmentFeedback.text}
              </p>
            )}
          </form>

          {/* Horizontal Active Mappings Carousel */}
          <div className="flex-1 flex flex-col justify-end gap-1.5 min-h-0">
            <div className="flex items-center justify-between shrink-0">
              <span className="font-title text-title-md text-light-on-surface">
                Active Mappings
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Swipe →
              </span>
            </div>

            <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar shrink-0">
              {assignments.length === 0 ? (
                <article className="snap-start shrink-0 w-full bg-light-surface border border-light-outline-variant rounded-md p-4 text-center">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    No subject assignments yet for {branch}.
                  </p>
                </article>
              ) : (
                assignments.map((item) => (
                  <article
                    key={item.id}
                    className="snap-start shrink-0 w-[252px] bg-light-surface border border-light-outline-variant rounded-md p-3.5 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-mono-md text-light-secondary">
                          {item.subject_code}
                        </p>
                        <p className="font-label text-label-lg text-light-on-surface truncate">
                          {item.staff_users?.name || 'Assigned Staff'}
                        </p>
                      </div>
                      {item.is_substitute ? (
                        <span className="px-2 py-0.5 rounded-full bg-duty-bg text-duty-text border border-duty-border font-label text-label-sm shrink-0">
                          PROXY (Expires Today)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-role-bg text-role-text border border-role-border font-label text-label-sm shrink-0">
                          Permanent
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-light-outline-variant">
                      <span className="font-body text-body-sm text-light-on-surface-variant truncate max-w-[145px]">
                        {item.subjects?.subject_name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRevokeAssignment(item.id)}
                        className="font-label text-label-sm text-absent-text hover:underline cursor-pointer shrink-0"
                      >
                        Revoke
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        {/* SLIDE 4: 24-Hour Lock Override & Audit Logs */}
        <section
          role="tabpanel"
          aria-label="Locks & Logs"
          className="snap-center shrink-0 w-full h-full flex flex-col justify-between gap-2.5 overflow-hidden"
        >
          {/* Locked Sessions Horizontal Carousel */}
          <div className="flex flex-col gap-1.5 shrink-0">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                24h Session Locks
              </h2>
              <span className="font-mono text-mono-sm text-light-secondary">
                {lockedSessions.length} &gt;24h
              </span>
            </div>

            <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar">
              {lockedSessions.length === 0 ? (
                <article className="snap-start shrink-0 w-full bg-light-surface border border-light-outline-variant rounded-md p-3.5 text-center">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    No {branch} sessions older than 24 hours.
                  </p>
                </article>
              ) : (
                lockedSessions.map((sess) => (
                  <article
                    key={sess.session_id}
                    className="snap-start shrink-0 w-[256px] bg-light-surface border border-light-outline-variant rounded-md p-3.5 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-mono-md text-light-secondary">
                          {sess.subject_code}
                        </p>
                        <p className="font-label text-label-lg text-light-on-surface truncate">
                          {sess.label || sess.subjects?.subject_name}
                        </p>
                      </div>
                      {sess.is_unlocked_by_hod ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-present-bg text-present-text border border-present-border font-label text-label-sm shrink-0">
                          <Unlock className="w-3 h-3" aria-hidden="true" />
                          Unlocked by HOD
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-absent-bg text-absent-text border border-absent-border font-label text-label-sm shrink-0">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          Locked &gt;24h
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-light-outline-variant">
                      <span className="font-mono text-mono-sm text-light-outline">
                        {formatTime(sess.created_at)}
                      </span>
                      {!sess.is_unlocked_by_hod && (
                        <button
                          type="button"
                          disabled={unlockingId === sess.session_id}
                          onClick={() => handleUnlockSession(sess.session_id)}
                          className="px-2.5 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer hover:opacity-95 disabled:opacity-60"
                        >
                          {unlockingId === sess.session_id ? 'Unlocking...' : 'Unlock Session'}
                        </button>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>

          {/* Audit Logs Feed (Compact Internal Scroll Container) */}
          <div className="bg-light-surface border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-2 flex-1 min-h-0">
            <div className="flex items-center justify-between shrink-0">
              <h3 className="font-title text-title-md text-light-on-surface">
                Attendance Audit Logs
              </h3>
              <span className="font-mono text-mono-sm text-light-outline">
                Latest {auditLogs.length}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-light-outline-variant pr-1">
              {auditLogs.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant py-4 text-center">
                  No audit log edits recorded yet.
                </p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.log_id} className="py-2 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm text-light-secondary">
                        {log.old_status || '—'} → {log.new_status || '—'}
                      </span>
                      <span className="font-mono text-mono-sm text-light-outline">
                        {formatTime(log.changed_at)}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface truncate">
                      {log.reason || 'Status updated'}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom-Sheet Drawer: View / Soft-Delete Student Roster */}
      {rosterOpen && (
        <div
          className="absolute inset-0 z-40 flex flex-col justify-end bg-light-on-surface/30"
          onClick={() => setRosterOpen(false)}
        >
          <div
            className="bg-light-surface border-t border-light-outline-variant rounded-t-lg p-4 w-full max-h-[75%] flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {branch} Student Roster ({students.length})
              </h3>
              <button
                type="button"
                aria-label="Close roster drawer"
                onClick={() => setRosterOpen(false)}
                className="text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative flex items-center shrink-0">
              <Search className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={rosterQuery}
                onChange={(e) => setRosterQuery(e.target.value)}
                placeholder="Search by USN or name..."
                className="w-full rounded border border-light-outline-variant bg-light-surface pl-9 pr-3 py-2 text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none"
              />
            </div>

            <ul className="flex-1 min-h-0 overflow-y-auto divide-y divide-light-outline-variant">
              {filteredRoster.length === 0 ? (
                <li className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                  No matching active students found.
                </li>
              ) : (
                filteredRoster.map((student) => (
                  <li
                    key={student.usn}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-mono-sm text-light-secondary">
                        {student.usn} • Sem {student.semester} ({student.batch})
                      </p>
                      <p className="font-label text-label-md text-light-on-surface truncate">
                        {student.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={deletingUsn === student.usn}
                      onClick={() => handleSoftDeleteStudent(student.usn)}
                      className="px-2.5 py-1 rounded bg-absent-bg text-absent-text border border-absent-border font-label text-label-sm shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-50"
                    >
                      {deletingUsn === student.usn ? 'Removing...' : 'Soft Delete'}
                    </button>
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
