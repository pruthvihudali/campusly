import React, { useRef, useState } from 'react'
import { BarChart3, CalendarCheck, LogOut, Users } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import AttendanceMonitorView from './AttendanceMonitorView'
import TimetableView from './TimetableView'
import FriendsCircleView from './FriendsCircleView'

const TABS = [
  { id: 'attendance', label: 'Attendance', icon: BarChart3 },
  { id: 'timetable', label: 'Timetable', icon: CalendarCheck },
  { id: 'friends', label: 'Friends', icon: Users },
]

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'ST'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export default function MobileShell() {
  const { student, signOut } = useAuth()
  const [activeIndex, setActiveIndex] = useState(0)
  const [pendingNotesRequest, setPendingNotesRequest] = useState(null)

  const touchStartRef = useRef({ x: 0, y: 0 })
  const swipeLockRef = useRef(null) // null | 'horizontal' | 'vertical'
  const ignoreSwipeRef = useRef(false)
  const lastDxRef = useRef(0)
  const lastDyRef = useRef(0)

  const handleAskNotes = (subject) => {
    setPendingNotesRequest({
      subjectCode: subject.subject_code,
      subjectName: subject.subject_name,
      message: `Missed ${subject.subject_code} class — can someone share today's notes?`,
      requestedAt: Date.now(),
    })
    setActiveIndex(2)
  }

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return
    if (e.target.closest('[data-no-tab-swipe]')) {
      ignoreSwipeRef.current = true
      return
    }
    ignoreSwipeRef.current = false
    swipeLockRef.current = null
    lastDxRef.current = 0
    lastDyRef.current = 0
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    }
  }

  const handleTouchMove = (e) => {
    if (ignoreSwipeRef.current || e.touches.length !== 1) return
    const dx = e.touches[0].clientX - touchStartRef.current.x
    const dy = e.touches[0].clientY - touchStartRef.current.y
    lastDxRef.current = dx
    lastDyRef.current = dy

    if (!swipeLockRef.current && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      swipeLockRef.current = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal'
    }
  }

  const handleTouchEnd = () => {
    if (ignoreSwipeRef.current) {
      ignoreSwipeRef.current = false
      return
    }
    if (swipeLockRef.current === 'vertical') return

    const dx = lastDxRef.current
    const dy = lastDyRef.current
    if (Math.abs(dy) > Math.abs(dx)) return
    if (Math.abs(dx) < 55) return

    if (dx < 0 && activeIndex < TABS.length - 1) {
      setActiveIndex((prev) => prev + 1)
    } else if (dx > 0 && activeIndex > 0) {
      setActiveIndex((prev) => prev - 1)
    }
  }

  if (!student) return null

  return (
    <div className="h-dvh w-screen overflow-hidden bg-[#F4F7FB] text-[#0F172A] flex justify-center select-none">
      <div className="w-full max-w-[430px] h-full flex flex-col bg-[#F4F7FB] relative shadow-sm">
        {/* Sticky Top Header */}
        <header className="shrink-0 pt-[max(env(safe-area-inset-top),32px)] pb-3 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-[38px] h-[38px] rounded-full bg-gradient-to-br from-[#0284C7] to-[#2563EB] text-white font-bold text-[14px] flex items-center justify-center shrink-0 shadow-2xs">
              {getInitials(student.name)}
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#0F172A] truncate leading-tight">
                {student.name}
              </p>
              <p className="text-[11px] font-mono font-semibold text-[#64748B] truncate mt-0.5">
                {student.usn}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-[#E0F2FE] text-[#0284C7] text-[11px] font-bold tracking-tight whitespace-nowrap">
              Sem {student.semester} {student.branch}
            </span>
            <button
              type="button"
              onClick={signOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-8 h-8 rounded-full bg-[#F4F7FB] border border-slate-200 text-[#64748B] hover:text-[#BE123C] hover:border-[#FECDD3] flex items-center justify-center transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Swipeable 3-Tab Viewport */}
        <main
          className="flex-1 overflow-hidden relative"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div
            className="flex h-full w-full transition-transform duration-[250ms] ease-out"
            style={{ transform: `translateX(-${activeIndex * 100}%)` }}
          >
            {/* Tab 1: Attendance */}
            <section className="w-full shrink-0 h-full overflow-y-auto overscroll-y-contain no-scrollbar px-4 py-4">
              <AttendanceMonitorView onAskNotes={handleAskNotes} />
            </section>

            {/* Tab 2: Timetable */}
            <section className="w-full shrink-0 h-full overflow-y-auto overscroll-y-contain no-scrollbar px-4 py-4">
              <TimetableView />
            </section>

            {/* Tab 3: Friends */}
            <section className="w-full shrink-0 h-full overflow-y-auto overscroll-y-contain no-scrollbar px-4 py-4">
              <FriendsCircleView
                pendingNotesRequest={pendingNotesRequest}
                onClearPendingRequest={() => setPendingNotesRequest(null)}
              />
            </section>
          </div>
        </main>

        {/* Fixed Bottom 3-Tab Dock */}
        <nav
          aria-label="Primary navigation"
          className="shrink-0 pb-[max(env(safe-area-inset-bottom),12px)] pt-2 px-4 bg-white border-t border-slate-200 grid grid-cols-3 gap-2"
        >
          {TABS.map((tab, idx) => {
            const Icon = tab.icon
            const active = activeIndex === idx
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition cursor-pointer ${
                  active
                    ? 'bg-[#E0F2FE] text-[#0284C7]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-semibold leading-none">{tab.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
