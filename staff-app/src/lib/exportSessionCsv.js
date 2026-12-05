import Papa from 'papaparse'
import { supabase } from './supabase'

export function downloadRowsAsCsv(rows, filename) {
  const csvString = Papa.unparse(rows)
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function buildAttendanceCsvFilename(subjectCode, label, dateIso) {
  const dateStamp = (dateIso ? new Date(dateIso) : new Date()).toISOString().slice(0, 10)
  const cleanLabel = String(label || 'Session')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
  return `${subjectCode}_${cleanLabel}_${dateStamp}.csv`
}

export async function fetchAndExportSessionCsv({
  sessionId,
  subjectCode,
  label,
  createdAt,
}) {
  if (!sessionId || !subjectCode) return { error: { message: 'Missing session info.' } }

  const { data: subjectRow, error: subjErr } = await supabase
    .from('subjects')
    .select('subject_code, branch, semester, target_batch')
    .eq('subject_code', subjectCode)
    .maybeSingle()

  if (subjErr || !subjectRow) {
    return { error: subjErr || { message: 'Subject not found.' } }
  }

  let rosterQuery = supabase
    .from('students')
    .select('usn, name, branch, semester, batch')
    .eq('branch', subjectRow.branch)
    .eq('semester', subjectRow.semester)
    .eq('is_deleted', false)
    .order('usn', { ascending: true })

  if (subjectRow.target_batch && subjectRow.target_batch !== 'ALL') {
    rosterQuery = rosterQuery.eq('batch', subjectRow.target_batch)
  }

  const [rosterRes, attRes] = await Promise.all([
    rosterQuery,
    supabase
      .from('attendance')
      .select('usn, status, marked_by')
      .eq('session_id', sessionId),
  ])

  if (rosterRes.error) return { error: rosterRes.error }
  if (attRes.error) return { error: attRes.error }

  const attMap = {}
  ;(attRes.data || []).forEach((row) => {
    attMap[row.usn] = row
  })

  const rows = (rosterRes.data || []).map((student) => {
    const entry = attMap[student.usn]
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

  const filename = buildAttendanceCsvFilename(subjectCode, label, createdAt)
  downloadRowsAsCsv(rows, filename)
  return { error: null, count: rows.length }
}
