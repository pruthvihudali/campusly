import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  Download,
  FileText,
  HelpCircle,
  Loader2,
  Paperclip,
  Send,
  Share2,
  Users,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

const FEED_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'files', label: 'Shared Files' },
  { id: 'assignments', label: 'Assignment Requests' },
]

function formatRelativeTime(iso) {
  if (!iso) return 'Just now'
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 60) return 'Just now'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString()
}

function formatFileSize(bytes) {
  const num = Number(bytes)
  if (!num || Number.isNaN(num)) return ''
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${(num / (1024 * 1024)).toFixed(1)} MB`
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'ST'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function normalizePost(row) {
  const rawType = String(row.post_type ?? row.type ?? 'shared_file').toLowerCase()
  const isAssignment =
    rawType.includes('assign') || rawType.includes('help') || rawType.includes('request')
  return {
    ...row,
    _id: row.id,
    _authorUsn: row.author_usn ?? row.usn ?? row.student_usn ?? '',
    _authorName: row.author_name ?? row.name ?? row.student_name ?? 'Classmate',
    _subjectCode: row.subject_code ?? 'GENERAL',
    _isAssignment: isAssignment,
    _caption: row.caption ?? row.content ?? row.message ?? '',
    _fileUrl: row.file_url ?? '',
    _fileName: row.file_name ?? '',
    _fileSize: row.file_size ?? null,
    _filePath: row.file_path ?? '',
    _parentPostId: row.parent_post_id ?? row.reply_to_id ?? null,
    _createdAt: row.created_at,
  }
}

export default function FriendsCircleView({ pendingNotesRequest, onClearPendingRequest }) {
  const { student } = useAuth()

  const [posts, setPosts] = useState([])
  const [subjects, setSubjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [filterMode, setFilterMode] = useState('all')

  // Composer Modal state
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerType, setComposerType] = useState('shared_file') // 'shared_file' | 'assignment_request'
  const [composerSubject, setComposerSubject] = useState('')
  const [composerCaption, setComposerCaption] = useState('')
  const [composerFile, setComposerFile] = useState(null)
  const [replyingToPost, setReplyingToPost] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const fileInputRef = useRef(null)

  const colRef = useRef({
    usnCol: 'author_usn',
    nameCol: 'author_name',
    captionCol: 'caption',
    typeCol: 'post_type',
    sharedTypeVal: 'shared_file',
    assignmentTypeVal: 'assignment_request',
  })

  const loadFeed = useCallback(
    async ({ silent = false } = {}) => {
      if (!student?.branch || !student?.semester) return
      if (!silent) setLoading(true)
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

        const [subjRes, postsRes] = await Promise.all([
          subjQuery,
          supabase
            .from('friends_circle_posts')
            .select('*')
            .eq('branch', student.branch)
            .eq('semester', student.semester)
            .order('created_at', { ascending: false })
            .limit(100),
        ])

        if (subjRes.error) throw subjRes.error
        if (postsRes.error) throw postsRes.error

        const subjList = subjRes.data || []
        const rawPosts = postsRes.data || []

        if (rawPosts.length > 0) {
          const sample = rawPosts[0]
          if ('usn' in sample && !('author_usn' in sample)) colRef.current.usnCol = 'usn'
          if ('name' in sample && !('author_name' in sample)) colRef.current.nameCol = 'name'
          if ('content' in sample && !('caption' in sample)) colRef.current.captionCol = 'content'
          else if ('message' in sample && !('caption' in sample)) colRef.current.captionCol = 'message'
        }

        setSubjects(subjList)
        setComposerSubject((prev) => prev || subjList[0]?.subject_code || 'GENERAL')
        setPosts(rawPosts.map(normalizePost))
      } catch (err) {
        console.error('Friends circle fetch error:', err)
        setErrorMsg(err?.message || 'Failed to load Friends Circle posts.')
      } finally {
        setLoading(false)
      }
    },
    [student?.branch, student?.semester, student?.batch]
  )

  useEffect(() => {
    loadFeed({ silent: false })
  }, [loadFeed])

  // Auto-open composer when AttendanceMonitorView dispatches "Ask Notes"
  useEffect(() => {
    if (!pendingNotesRequest) return
    setComposerType('assignment_request')
    setComposerSubject(pendingNotesRequest.subjectCode || subjects[0]?.subject_code || 'GENERAL')
    setComposerCaption(pendingNotesRequest.message || '')
    setReplyingToPost(null)
    setComposerFile(null)
    setComposerOpen(true)
    onClearPendingRequest?.()
  }, [pendingNotesRequest, onClearPendingRequest, subjects])

  // Realtime Sync
  useEffect(() => {
    if (!student?.branch || !student?.semester) return undefined

    const channel = supabase
      .channel(`friends-circle-${student.branch}-${student.semester}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friends_circle_posts',
        },
        (payload) => {
          const row = payload.new || payload.old
          if (
            row &&
            (row.branch !== student.branch || Number(row.semester) !== Number(student.semester))
          ) {
            return
          }
          loadFeed({ silent: true })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [student?.branch, student?.semester, loadFeed])

  const openComposer = (type, opts = {}) => {
    setComposerType(type)
    setComposerSubject(opts.subjectCode || subjects[0]?.subject_code || 'GENERAL')
    setComposerCaption(opts.caption || '')
    setReplyingToPost(opts.replyTarget || null)
    setComposerFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    setErrorMsg('')
    setComposerOpen(true)
  }

  const uploadCohortFile = async (file) => {
    const safeName = file.name.replace(/\s+/g, '_')
    const storagePath = `${student.branch}/${student.semester}/${Date.now()}_${safeName}`

    const { error: uploadErr } = await supabase.storage
      .from('friends-files')
      .upload(storagePath, file, {
        cacheControl: '3600',
        upsert: false,
      })

    if (uploadErr) throw uploadErr

    const { data: publicData } = supabase.storage.from('friends-files').getPublicUrl(storagePath)
    const { data: signedData } = await supabase.storage
      .from('friends-files')
      .createSignedUrl(storagePath, 60 * 60 * 24 * 30)

    return {
      filePath: storagePath,
      fileName: file.name,
      fileSize: file.size,
      fileUrl: signedData?.signedUrl || publicData?.publicUrl || '',
    }
  }

  const insertPostFlexible = async ({
    subjectCode,
    isAssignmentRequest,
    caption,
    fileMeta,
    parentPostId = null,
  }) => {
    const cfg = colRef.current
    const typeCandidates = isAssignmentRequest
      ? [cfg.assignmentTypeVal, 'assignment_help', 'assignment_request', 'help', 'request']
      : [cfg.sharedTypeVal, 'file', 'shared_file', 'notes']

    const buildRow = (typeVal, omitOptional = false) => {
      const row = {
        [cfg.usnCol]: student.usn,
        [cfg.nameCol]: student.name,
        branch: student.branch,
        semester: student.semester,
        subject_code: subjectCode || 'GENERAL',
        [cfg.typeCol]: typeVal,
        [cfg.captionCol]: caption,
      }
      if (fileMeta?.fileUrl) {
        row.file_url = fileMeta.fileUrl
        row.file_name = fileMeta.fileName
        if (!omitOptional && fileMeta.fileSize) {
          row.file_size = fileMeta.fileSize
        }
        if (!omitOptional && fileMeta.filePath) {
          row.file_path = fileMeta.filePath
        }
      }
      if (!omitOptional && parentPostId) {
        row.parent_post_id = parentPostId
      }
      return row
    }

    let lastError = null
    for (const typeVal of typeCandidates) {
      let res = await supabase
        .from('friends_circle_posts')
        .insert(buildRow(typeVal, false))
        .select('*')
        .single()

      if (res.error && /column/i.test(res.error.message || '')) {
        const msg = res.error.message
        if (msg.includes('author_usn')) cfg.usnCol = 'usn'
        if (msg.includes('author_name')) cfg.nameCol = 'name'
        if (msg.includes('caption')) cfg.captionCol = 'content'
        res = await supabase
          .from('friends_circle_posts')
          .insert(buildRow(typeVal, true))
          .select('*')
          .single()
      }

      if (!res.error) {
        if (isAssignmentRequest) cfg.assignmentTypeVal = typeVal
        else cfg.sharedTypeVal = typeVal
        return res.data
      }

      lastError = res.error
      if (res.error.code !== '23514' && !/check constraint/i.test(res.error.message || '')) {
        break
      }
    }

    throw lastError
  }

  const handleSubmitComposer = async (e) => {
    e.preventDefault()
    const cleanCaption = composerCaption.trim()
    const isAssignmentReq = composerType === 'assignment_request'

    if (!cleanCaption && !composerFile) {
      setErrorMsg('Add a message or attach a file before posting.')
      return
    }

    setSubmitting(true)
    setErrorMsg('')

    try {
      let fileMeta = null
      if (composerFile) {
        fileMeta = await uploadCohortFile(composerFile)
      }

      const finalCaption = replyingToPost
        ? `For ${replyingToPost._authorName} (${replyingToPost._authorUsn}): ${
            cleanCaption || `Attached ${fileMeta?.fileName || 'assignment solution'}`
          }`
        : cleanCaption || (fileMeta ? `Shared ${fileMeta.fileName}` : '')

      await insertPostFlexible({
        subjectCode: composerSubject || subjects[0]?.subject_code || 'GENERAL',
        isAssignmentRequest: isAssignmentReq,
        caption: finalCaption,
        fileMeta,
        parentPostId: replyingToPost?._id || null,
      })

      setComposerOpen(false)
      setComposerCaption('')
      setComposerFile(null)
      setReplyingToPost(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await loadFeed({ silent: true })
    } catch (err) {
      console.error('Create post error:', err)
      setErrorMsg(err?.message || 'Failed to publish post.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleOpenAttachment = async (post) => {
    try {
      let url = post._fileUrl
      if (post._filePath) {
        const { data } = await supabase.storage
          .from('friends-files')
          .createSignedUrl(post._filePath, 3600)
        if (data?.signedUrl) url = data.signedUrl
      }
      if (!url) return
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      if (post._fileUrl) window.open(post._fileUrl, '_blank', 'noopener,noreferrer')
    }
  }

  const { topLevelPosts, repliesByParent } = useMemo(() => {
    const repliesMap = new Map()
    const parents = []

    posts.forEach((p) => {
      if (p._parentPostId) {
        const list = repliesMap.get(p._parentPostId) || []
        list.push(p)
        repliesMap.set(p._parentPostId, list)
      } else {
        parents.push(p)
      }
    })

    const filtered = parents.filter((p) => {
      if (filterMode === 'files') return !p._isAssignment || Boolean(p._fileUrl)
      if (filterMode === 'assignments') return p._isAssignment
      return true
    })

    return { topLevelPosts: filtered, repliesByParent: repliesMap }
  }, [posts, filterMode])

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 shadow-xs">
        <Loader2 className="w-6 h-6 animate-spin text-[#0284C7]" />
        <p className="text-[13px] font-medium text-[#64748B]">Loading Friends Circle...</p>
      </div>
    )
  }

  return (
    <div className="space-y-3.5 pb-2">
      {/* Header */}
      <div className="px-0.5">
        <h1
          className="text-[19px] font-bold tracking-tight text-[#0F172A] leading-tight"
          style={{ fontFamily: '"Mulish", sans-serif' }}
        >
          Friends Circle
        </h1>
        <p className="text-[12px] text-[#64748B] mt-0.5">
          Share study files and ask classmates for assignments.
        </p>
      </div>

      {/* Top 2-Button Action Bar */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => openComposer('shared_file')}
          className="h-10 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.99] transition cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
          Share file
        </button>

        <button
          type="button"
          onClick={() => openComposer('assignment_request')}
          className="h-10 rounded-xl bg-white border border-[#7DD3FC] text-[#0284C7] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition cursor-pointer"
        >
          <HelpCircle className="w-4 h-4" />
          Ask assignment
        </button>
      </div>

      {/* Filter Pills (data-no-tab-swipe) */}
      <div
        data-no-tab-swipe="true"
        className="flex gap-2 overflow-x-auto no-scrollbar snap-x py-0.5"
      >
        {FEED_FILTERS.map((item) => {
          const active = filterMode === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilterMode(item.id)}
              className={`snap-start shrink-0 px-3.5 py-1.5 rounded-full text-[12px] font-semibold border transition cursor-pointer ${
                active
                  ? 'bg-[#0284C7] text-white border-[#0284C7]'
                  : 'bg-white text-[#64748B] border-slate-200'
              }`}
            >
              {item.label}
            </button>
          )
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2 text-[12px] text-[#DC2626]">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
        </div>
      )}

      {/* Feed Cards */}
      {topLevelPosts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 shadow-2xs">
          <div className="w-11 h-11 rounded-2xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center mx-auto">
            <Users className="w-5 h-5" />
          </div>
          <h3 className="text-[15px] font-bold text-[#0F172A]">No Cohort Posts Yet</h3>
          <p className="text-[13px] text-[#64748B]">
            Be the first in Sem {student.semester} {student.branch} to share notes or ask for an
            assignment.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {topLevelPosts.map((post) => {
            const replies = repliesByParent.get(post._id) || []
            const sizeLabel = formatFileSize(post._fileSize)

            return (
              <article
                key={post._id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white font-bold text-[12px] flex items-center justify-center shrink-0">
                      {getInitials(post._authorName)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-[#0F172A] truncate">
                        {post._authorName}
                      </p>
                      <p className="text-[11px] font-mono text-[#64748B] truncate">
                        {post._authorUsn} &bull; {formatRelativeTime(post._createdAt)}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                      post._isAssignment
                        ? 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]'
                        : 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                    }`}
                  >
                    {post._isAssignment ? 'Assignment Help' : 'Shared File'}
                  </span>
                </div>

                {/* Subject Tag + Caption */}
                <div className="space-y-1.5">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0284C7] text-[10px] font-mono font-bold">
                    {post._subjectCode}
                  </span>
                  {post._caption && (
                    <p className="text-[13px] text-[#0F172A] leading-relaxed whitespace-pre-line">
                      {post._caption}
                    </p>
                  )}
                </div>

                {/* Shared File Attachment Bar */}
                {(post._fileUrl || post._fileName) && (
                  <div className="rounded-xl bg-[#F4F7FB] border border-slate-200 px-3 py-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-[#0F172A] truncate">
                          {post._fileName || 'Attached File'}
                        </p>
                        {sizeLabel && (
                          <p className="text-[10px] font-mono text-[#64748B]">{sizeLabel}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenAttachment(post)}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[#0284C7] text-[11px] font-bold hover:border-[#7DD3FC] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                )}

                {/* Assignment Help Footer Action + Nested Replies */}
                {post._isAssignment && (
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          openComposer('shared_file', {
                            subjectCode: post._subjectCode,
                            caption: '',
                            replyTarget: post,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] text-[#0284C7] text-[12px] font-bold active:scale-95 transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send assignment
                      </button>
                    </div>

                    {replies.length > 0 && (
                      <div className="space-y-2 pl-3 border-l-2 border-[#BAE6FD]">
                        {replies.map((rep) => (
                          <div
                            key={rep._id}
                            className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-[#0F172A] truncate">
                                {rep._authorName} ({rep._authorUsn})
                              </span>
                              <span className="text-[#64748B] shrink-0">
                                {formatRelativeTime(rep._createdAt)}
                              </span>
                            </div>
                            {rep._caption && (
                              <p className="text-[12px] text-[#0F172A]">{rep._caption}</p>
                            )}
                            {(rep._fileUrl || rep._fileName) && (
                              <button
                                type="button"
                                onClick={() => handleOpenAttachment(rep)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[#0284C7] text-[11px] font-bold cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span className="truncate max-w-[200px]">
                                  {rep._fileName || 'Save'}
                                </span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* Composer Modal/Sheet */}
      {composerOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
            <form
              onSubmit={handleSubmitComposer}
              className="w-full max-w-[400px] bg-white border border-slate-200 rounded-2xl p-4 shadow-lg space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-mono font-bold text-[#0284C7]">
                    Sem {student.semester} {student.branch} &bull; Friends Circle
                  </span>
                  <h3 className="text-[15px] font-bold text-[#0F172A] truncate">
                    {replyingToPost
                      ? `Reply to ${replyingToPost._authorName}`
                      : composerType === 'assignment_request'
                        ? 'Ask assignment / notes'
                        : 'Share file / notes'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setComposerOpen(false)
                    setReplyingToPost(null)
                  }}
                  aria-label="Close composer"
                  className="w-8 h-8 rounded-full bg-[#F4F7FB] border border-slate-200 text-[#64748B] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Post Type Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200">
                <button
                  type="button"
                  onClick={() => setComposerType('shared_file')}
                  className={`py-2 px-2 rounded-lg text-[12px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    composerType === 'shared_file'
                      ? 'bg-white text-[#0284C7] shadow-2xs'
                      : 'text-[#64748B]'
                  }`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Shared File
                </button>
                <button
                  type="button"
                  onClick={() => setComposerType('assignment_request')}
                  className={`py-2 px-2 rounded-lg text-[12px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    composerType === 'assignment_request'
                      ? 'bg-white text-[#D97706] shadow-2xs'
                      : 'text-[#64748B]'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  Assignment Help
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                  Subject
                </label>
                <select
                  value={composerSubject}
                  onChange={(e) => setComposerSubject(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[13px] font-semibold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                >
                  <option value="GENERAL">GENERAL — Cohort Notes</option>
                  {subjects.map((subj) => (
                    <option key={subj.subject_code} value={subj.subject_code}>
                      {subj.subject_code} — {subj.subject_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                  Message / Caption
                </label>
                <textarea
                  rows={3}
                  value={composerCaption}
                  onChange={(e) => setComposerCaption(e.target.value)}
                  placeholder={
                    composerType === 'assignment_request'
                      ? 'e.g. Missed class — can someone share today’s notes?'
                      : 'e.g. Uploaded clean Unit 3 notes + solved tutorial...'
                  }
                  className="w-full p-2.5 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[13px] text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7] resize-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,image/*,.doc,.docx,.ppt,.pptx,.txt"
                  onChange={(e) => setComposerFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#F4F7FB] border border-dashed border-slate-300 hover:border-[#0284C7] text-[12px] font-semibold text-[#0F172A] inline-flex items-center gap-2 truncate cursor-pointer"
                >
                  <Paperclip className="w-4 h-4 text-[#0284C7] shrink-0" />
                  <span className="truncate">
                    {composerFile ? composerFile.name : 'Attach PDF, image, or doc'}
                  </span>
                </button>
                {composerFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setComposerFile(null)
                      if (fileInputRef.current) fileInputRef.current.value = ''
                    }}
                    aria-label="Clear file"
                    className="h-10 w-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>{replyingToPost ? 'Send Assignment' : 'Post to Friends Circle'}</span>
                  </>
                )}
              </button>
            </form>
          </div>,
          document.body
        )}
    </div>
  )
}
