import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  BookOpen,
  BrainCircuit,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

const DURATION_OPTIONS = [25, 30, 45, 60, 90]

const TOPIC_QUIZ_BANKS = [
  {
    keywords: ['dsp', 'signal', 'digital signal', 'fourier', 'filter'],
    questions: (code) => [
      {
        q: `In ${code}, which transform converts a finite-duration discrete sequence into frequency bins efficiently?`,
        options: ['Laplace Transform', 'Fast Fourier Transform (FFT)', 'Hilbert Transform', 'Wavelet Packet'],
        answer: 1,
        explain: 'FFT reduces DFT computation complexity from O(N^2) to O(N log N).',
      },
      {
        q: 'An FIR filter is guaranteed to be BIBO stable because:',
        options: [
          'It has poles only inside the right-half plane',
          'Its impulse response is finite and has no non-trivial feedback poles',
          'Its phase response is always minimum phase',
          'It requires fewer multipliers than any IIR filter',
        ],
        answer: 1,
        explain: 'FIR filters are non-recursive (poles only at z = 0), ensuring unconditional stability.',
      },
      {
        q: 'According to the Nyquist sampling theorem, aliasing is avoided when sampling rate fs satisfies:',
        options: ['fs >= fmax', 'fs > 2 * fmax', 'fs = 0.5 * fmax', 'fs <= fmax'],
        answer: 1,
        explain: 'Sampling strictly above twice the highest signal frequency prevents spectral overlap.',
      },
      {
        q: 'Which window function provides narrower main-lobe width at the cost of higher side-lobe leakage?',
        options: ['Hamming window', 'Blackman window', 'Rectangular window', 'Kaiser window (beta = 8)'],
        answer: 2,
        explain: 'The rectangular window has the narrowest main lobe (~4pi/N) with -13 dB first side lobe.',
      },
      {
        q: 'Bilinear transformation maps the j*omega axis of the s-plane onto the:',
        options: ['Real axis of the z-plane', 'Unit circle |z| = 1', 'Left half of the z-plane', 'Region |z| > 2'],
        answer: 1,
        explain: 'Bilinear transform maps stability boundaries from Re(s)=0 onto |z|=1 without aliasing.',
      },
    ],
  },
  {
    keywords: ['vlsi', 'cmos', 'asic', 'verilog', 'hdl', 'microelectronic'],
    questions: (code) => [
      {
        q: `In ${code} CMOS logic, static power dissipation is primarily caused by:`,
        options: [
          'Dynamic load capacitance charging',
          'Short-circuit current during slow edges',
          'Subthreshold and gate-oxide leakage currents',
          'Clock skew between flip-flops',
        ],
        answer: 2,
        explain: 'When inputs are steady in CMOS, leakage currents dominate static power draw.',
      },
      {
        q: 'In a standard CMOS inverter, PMOS is used in the pull-up network because it:',
        options: [
          'Passes a strong logic 0 without threshold drop',
          'Passes a strong logic 1 (VDD) cleanly',
          'Has higher electron mobility than NMOS',
          'Requires zero substrate biasing',
        ],
        answer: 1,
        explain: 'PMOS conducts strongly toward VDD, while NMOS passes a strong GND (logic 0).',
      },
      {
        q: 'Which violation occurs when data changes too close to the active clock edge BEFORE capture?',
        options: ['Hold time violation', 'Setup time violation', 'Metastability recovery', 'Ground bounce'],
        answer: 1,
        explain: 'Setup time requires stable data before the capturing clock edge arrives.',
      },
      {
        q: 'Elmore delay along a uniform RC interconnect scales roughly with wire length L as:',
        options: ['O(log L)', 'O(L)', 'O(L^2)', 'Independent of L'],
        answer: 2,
        explain: 'Both resistance and capacitance grow linearly with L, making RC delay proportional to L^2.',
      },
      {
        q: 'Which Verilog construct should be used for sequential edge-triggered flip-flops?',
        options: [
          'Blocking assignment (=)',
          'Non-blocking assignment (<=)',
          'Continuous assign statement',
          'Specify delay block',
        ],
        answer: 1,
        explain: 'Non-blocking assignments (<=) prevent simulation race conditions across clocked registers.',
      },
    ],
  },
  {
    keywords: ['embedded', 'microcontroller', 'arm', '8051', 'iot', 'rtos'],
    questions: (code) => [
      {
        q: `In ${code} embedded systems, marking a hardware status register pointer as volatile tells the compiler:`,
        options: [
          'Store it in flash memory',
          'Always read/write directly from memory without caching in a register',
          'Automatically lock interrupts on access',
          'Align the variable to 64-byte cache lines',
        ],
        answer: 1,
        explain: 'volatile prevents compiler optimizations from eliding repeated reads/writes to hardware registers.',
      },
      {
        q: 'Which serial bus requires only two open-drain lines (SDA and SCL) with pull-up resistors?',
        options: ['SPI', 'UART', 'I2C', 'CAN-FD'],
        answer: 2,
        explain: 'I2C uses bidirectional SDA (data) and SCL (clock) open-drain lines with pull-ups.',
      },
      {
        q: 'Priority inversion in an RTOS is most commonly mitigated using:',
        options: ['Busy-wait polling', 'Priority Inheritance Protocol', 'Round-robin quantum zero', 'Watchdog reset'],
        answer: 1,
        explain: 'Priority inheritance temporarily boosts a low-priority mutex holder to prevent unbounded preemption.',
      },
      {
        q: 'Why should an Interrupt Service Routine (ISR) avoid blocking calls or heavy printf operations?',
        options: [
          'It corrupts the stack pointer permanently',
          'Long ISRs increase interrupt latency and can starve critical peripherals',
          'Timers automatically turn off inside every ISR',
          'C compilers forbid loops inside ISRs',
        ],
        answer: 1,
        explain: 'Keeping ISRs short ensures deterministic response times for higher/equal priority events.',
      },
      {
        q: 'PWM duty cycle controls average DC power delivered to a load by varying:',
        options: [
          'Supply voltage amplitude',
          'Ratio of ON-time to total period',
          'Serial baud clock parity',
          'Pull-down resistor impedance',
        ],
        answer: 1,
        explain: 'Changing TON / T adjusts average voltage Vavg = D * VDD without linear resistive loss.',
      },
    ],
  },
  {
    keywords: ['network', 'communication', 'wireless', 'antenna', 'rf', 'microwave', '5g', 'optical'],
    questions: (code) => [
      {
        q: `In ${code}, Shannon-Hartley capacity theorem states channel capacity C equals:`,
        options: ['B * log2(1 + S/N)', '2 * B * (S/N)', 'B / log2(S/N)', 'sqrt(B * S/N)'],
        answer: 0,
        explain: 'Shannon capacity C = B * log2(1 + SNR) defines the upper bound on error-free data rate.',
      },
      {
        q: 'OFDM mitigates inter-symbol interference (ISI) in multipath channels primarily by inserting:',
        options: ['Parity check bits', 'A cyclic prefix (guard interval)', 'Manchester line coding', 'FM pre-emphasis'],
        answer: 1,
        explain: 'The cyclic prefix preserves subcarrier orthogonality across delay spread.',
      },
      {
        q: 'In an RF transmission line, maximum power transfer and zero reflection occur when load impedance ZL equals:',
        options: ['Zero', 'Infinity', 'Characteristic impedance Z0 (complex conjugate match)', 'Half of Z0'],
        answer: 2,
        explain: 'Matching ZL = Z0 yields reflection coefficient Gamma = 0 and VSWR = 1.',
      },
      {
        q: 'Which multiple-access scheme separates users in the same band using orthogonal spreading codes?',
        options: ['TDMA', 'FDMA', 'CDMA', 'ALOHA'],
        answer: 2,
        explain: 'CDMA assigns distinct pseudo-noise / Walsh codes so users share frequency and time.',
      },
      {
        q: 'Increasing modulation order from QPSK to 64-QAM increases spectral efficiency while:',
        options: [
          'Improving noise immunity in low SNR',
          'Requiring higher SNR to maintain the same bit error rate',
          'Eliminating carrier synchronization needs',
          'Doubling symbol duration automatically',
        ],
        answer: 1,
        explain: 'Denser constellations reduce symbol spacing, demanding higher SNR for reliable decoding.',
      },
    ],
  },
]

function buildSubjectQuiz(subjectCode, subjectName) {
  const haystack = `${subjectCode || ''} ${subjectName || ''}`.toLowerCase()
  const matched = TOPIC_QUIZ_BANKS.find((bank) => bank.keywords.some((kw) => haystack.includes(kw)))
  if (matched) return matched.questions(subjectCode || 'this course')

  const label = subjectName ? `${subjectCode} (${subjectName})` : subjectCode || 'this subject'
  return [
    {
      q: `When revising ${label}, which active recall method gives the strongest long-term retention?`,
      options: [
        'Re-reading highlighted notes passively three times',
        'Solving closed-book practice problems and spaced repetition',
        'Highlighting every sentence in bright yellow',
        'Copying definitions word-for-word before sleep',
      ],
      answer: 1,
      explain: 'Active retrieval combined with spaced intervals outperforms passive re-reading.',
    },
    {
      q: `For lab or numerical questions in ${subjectCode || 'this course'}, what should you verify first before substituting values?`,
      options: [
        'Font size of the formula sheet',
        'Consistent SI units and boundary assumptions',
        'Rounding every intermediate step to 1 decimal place',
        'Skipping free-body or block diagrams',
      ],
      answer: 1,
      explain: 'Unit consistency and checking model assumptions catch most calculation errors early.',
    },
    {
      q: `If a scheduled study block for ${subjectCode || 'your course'} covers a dense topic, the optimal structure is:`,
      options: [
        'Focused practice sprint + 5 min self-test recall',
        'Switching between 4 unrelated apps continuously',
        'Reading only solutions without attempting problems',
        'Memorizing derivations without understanding constraints',
      ],
      answer: 0,
      explain: 'Focused deep work followed by immediate recall solidifies problem-solving steps.',
    },
    {
      q: `What overall attendance target keeps you safely exam-eligible in ${subjectCode || 'your subjects'}?`,
      options: ['60%', '70%', '85%', '50%'],
      answer: 2,
      explain: 'Staying at or above 85% keeps you in the green Safe zone against unexpected absences.',
    },
    {
      q: `Before finishing a study session for ${label}, what makes the next review session fastest?`,
      options: [
        'Writing 3 concise weak-point flashcards or error-log bullets',
        'Deleting all rough derivations',
        'Waiting until the night before internals to revisit',
        'Skipping past-paper edge cases',
      ],
      answer: 0,
      explain: 'Logging weak points turns your next session into targeted high-yield review.',
    },
  ]
}

function formatTimeLabel(timeStr) {
  if (!timeStr) return '04:00 PM'
  const match = String(timeStr).match(/^(\d{1,2}):(\d{2})/)
  if (!match) return timeStr
  let hour = parseInt(match[1], 10)
  const mins = match[2]
  const suffix = hour >= 12 ? 'PM' : 'AM'
  hour = hour % 12 || 12
  return `${String(hour).padStart(2, '0')}:${mins} ${suffix}`
}

function formatCountdown(totalSec) {
  const safe = Math.max(0, totalSec)
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function normalizeTodoRow(row) {
  return {
    ...row,
    _id: row.id,
    _usn: row.usn ?? row.student_usn ?? '',
    _subjectCode: row.subject_code ?? 'GENERAL',
    _title: row.title ?? row.task_title ?? row.notes ?? '',
    _startTime: row.start_time ?? row.scheduled_time ?? '16:00',
    _duration: Number(row.duration_minutes ?? row.duration_mins ?? row.duration ?? 45),
    _completed: Boolean(row.is_completed ?? row.is_done ?? row.completed ?? false),
  }
}

export default function TimetableView() {
  const { student } = useAuth()

  const [subjects, setSubjects] = useState([])
  const [todos, setTodos] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState('ALL')
  const [formSubject, setFormSubject] = useState('')
  const [formTitle, setFormTitle] = useState('')
  const [formTime, setFormTime] = useState('16:00')
  const [formDuration, setFormDuration] = useState(45)
  const [saving, setSaving] = useState(false)

  // Quiz modal state
  const [quizSubject, setQuizSubject] = useState(null)
  const [quizQuestions, setQuizQuestions] = useState([])
  const [quizIndex, setQuizIndex] = useState(0)
  const [quizAnswers, setQuizAnswers] = useState([])
  const [selectedOption, setSelectedOption] = useState(null)

  // Pomodoro focus timer modal state
  const [focusTodo, setFocusTodo] = useState(null)
  const [focusMode, setFocusMode] = useState('task') // 'task' | 'focus25' | 'break5'
  const [secondsLeft, setSecondsLeft] = useState(45 * 60)
  const [timerRunning, setTimerRunning] = useState(false)

  const colSchemaRef = useRef({
    usnCol: 'usn',
    completedCol: 'is_completed',
    durationCol: 'duration_minutes',
    timeCol: 'start_time',
    titleCol: 'title',
  })

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      if (!student?.usn) return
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

        const [subjRes, todoResInitial] = await Promise.all([
          subjQuery,
          supabase.from('student_todos').select('*').eq(colSchemaRef.current.usnCol, student.usn),
        ])

        if (subjRes.error) throw subjRes.error

        let todoRes = todoResInitial
        if (todoRes.error && /column/i.test(todoRes.error.message || '')) {
          colSchemaRef.current.usnCol = colSchemaRef.current.usnCol === 'usn' ? 'student_usn' : 'usn'
          todoRes = await supabase
            .from('student_todos')
            .select('*')
            .eq(colSchemaRef.current.usnCol, student.usn)
        }
        if (todoRes.error) throw todoRes.error

        const subjList = subjRes.data || []
        const rawTodos = todoRes.data || []

        if (rawTodos.length > 0) {
          const sample = rawTodos[0]
          if ('student_usn' in sample && !('usn' in sample)) colSchemaRef.current.usnCol = 'student_usn'
          if ('is_done' in sample) colSchemaRef.current.completedCol = 'is_done'
          else if ('completed' in sample) colSchemaRef.current.completedCol = 'completed'
          if ('duration_mins' in sample) colSchemaRef.current.durationCol = 'duration_mins'
          else if ('duration' in sample) colSchemaRef.current.durationCol = 'duration'
          if ('scheduled_time' in sample) colSchemaRef.current.timeCol = 'scheduled_time'
          if ('task_title' in sample) colSchemaRef.current.titleCol = 'task_title'
        }

        setSubjects(subjList)
        setFormSubject((prev) => prev || subjList[0]?.subject_code || '')
        setTodos(rawTodos.map(normalizeTodoRow))
      } catch (err) {
        console.error('Timetable fetch error:', err)
        setErrorMsg(err?.message || 'Failed to load timetable and tasks.')
      } finally {
        setLoading(false)
      }
    },
    [student?.usn, student?.branch, student?.semester, student?.batch]
  )

  useEffect(() => {
    loadData({ silent: false })
  }, [loadData])

  // Pomodoro countdown effect
  useEffect(() => {
    if (!focusTodo || !timerRunning) return undefined
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [focusTodo, timerRunning])

  const totalCountsBySubject = useMemo(() => {
    const counts = { ALL: todos.length }
    todos.forEach((item) => {
      counts[item._subjectCode] = (counts[item._subjectCode] || 0) + 1
    })
    return counts
  }, [todos])

  const visibleTodos = useMemo(() => {
    const filtered =
      selectedSubjectFilter === 'ALL'
        ? todos
        : todos.filter((item) => item._subjectCode === selectedSubjectFilter)

    return [...filtered].sort((a, b) =>
      String(a._startTime || '99:99').localeCompare(String(b._startTime || '99:99'))
    )
  }, [todos, selectedSubjectFilter])

  const finishedCount = useMemo(
    () => visibleTodos.filter((item) => item._completed).length,
    [visibleTodos]
  )

  const handleAddTodo = async (e) => {
    e.preventDefault()
    const cleanTitle = formTitle.trim()
    if (!cleanTitle) {
      setErrorMsg('Please enter what to do (e.g. Fourier Series Sheet).')
      return
    }
    const targetCode = formSubject || subjects[0]?.subject_code || 'GENERAL'

    setSaving(true)
    setErrorMsg('')

    try {
      const schema = colSchemaRef.current
      let payload = {
        [schema.usnCol]: student.usn,
        subject_code: targetCode,
        [schema.titleCol]: cleanTitle,
        [schema.timeCol]: formTime || '16:00',
        [schema.durationCol]: formDuration,
        [schema.completedCol]: false,
      }

      let res = await supabase.from('student_todos').insert(payload).select('*').single()

      if (res.error && /column/i.test(res.error.message || '')) {
        const msg = res.error.message
        if (msg.includes('duration_minutes')) schema.durationCol = 'duration_mins'
        if (msg.includes('is_completed')) schema.completedCol = 'is_done'
        if (msg.includes('start_time')) schema.timeCol = 'scheduled_time'
        if (msg.includes('title') && !msg.includes('task_title')) schema.titleCol = 'task_title'
        if (msg.includes('usn') && !msg.includes('student_usn')) schema.usnCol = 'student_usn'

        payload = {
          [schema.usnCol]: student.usn,
          subject_code: targetCode,
          [schema.titleCol]: cleanTitle,
          [schema.timeCol]: formTime || '16:00',
          [schema.durationCol]: formDuration,
          [schema.completedCol]: false,
        }
        res = await supabase.from('student_todos').insert(payload).select('*').single()
      }

      if (res.error) throw res.error

      setFormTitle('')
      await loadData({ silent: true })
    } catch (err) {
      console.error('Insert todo failed:', err)
      setErrorMsg(err?.message || 'Could not save study task.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleTodo = async (todo, forcedState) => {
    const nextCompleted = typeof forcedState === 'boolean' ? forcedState : !todo._completed
    const col = colSchemaRef.current.completedCol

    setTodos((prev) =>
      prev.map((item) => (item._id === todo._id ? { ...item, _completed: nextCompleted } : item))
    )

    const { error } = await supabase
      .from('student_todos')
      .update({ [col]: nextCompleted })
      .eq('id', todo._id)

    if (error) {
      console.error('Toggle todo failed:', error)
      setErrorMsg(error.message || 'Failed to update task.')
      loadData({ silent: true })
    }
  }

  const handleDeleteTodo = async (todo) => {
    setTodos((prev) => prev.filter((item) => item._id !== todo._id))

    const { error } = await supabase.from('student_todos').delete().eq('id', todo._id)
    if (error) {
      console.error('Delete todo failed:', error)
      setErrorMsg(error.message || 'Failed to delete task.')
      loadData({ silent: true })
    }
  }

  const openQuizModal = (subjectCodeArg) => {
    const code =
      subjectCodeArg && subjectCodeArg !== 'ALL'
        ? subjectCodeArg
        : selectedSubjectFilter !== 'ALL'
          ? selectedSubjectFilter
          : subjects[0]?.subject_code || 'GENERAL'
    const subj = subjects.find((s) => s.subject_code === code)
    setQuizSubject({
      subject_code: code,
      subject_name: subj?.subject_name || 'Course Self-Check',
    })
    setQuizQuestions(buildSubjectQuiz(code, subj?.subject_name))
    setQuizIndex(0)
    setQuizAnswers([])
    setSelectedOption(null)
  }

  const openPomodoro = (todo) => {
    setFocusTodo(todo)
    setFocusMode('task')
    setSecondsLeft((todo._duration || 45) * 60)
    setTimerRunning(false)
  }

  const selectPomodoroMode = (nextMode) => {
    setFocusMode(nextMode)
    setTimerRunning(false)
    if (nextMode === 'task') {
      setSecondsLeft((focusTodo?._duration || 45) * 60)
    } else if (nextMode === 'focus25') {
      setSecondsLeft(25 * 60)
    } else {
      setSecondsLeft(5 * 60)
    }
  }

  const focusTotalSeconds =
    focusMode === 'task'
      ? (focusTodo?._duration || 45) * 60
      : focusMode === 'focus25'
        ? 25 * 60
        : 5 * 60

  const focusProgress =
    focusTotalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / focusTotalSeconds)) : 0

  const quizScore = useMemo(
    () =>
      quizAnswers.reduce((acc, picked, idx) => {
        const q = quizQuestions[idx]
        return acc + (q && picked === q.answer ? 1 : 0)
      }, 0),
    [quizAnswers, quizQuestions]
  )

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col items-center justify-center gap-3 shadow-xs">
        <Loader2 className="w-6 h-6 animate-spin text-[#0284C7]" />
        <p className="text-[13px] font-medium text-[#64748B]">Loading Daily Timetable...</p>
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
          Daily Timetable &amp; To-Do
        </h1>
        <p className="text-[12px] text-[#64748B] mt-0.5 leading-snug">
          Plan your daily study blocks, assign focused minutes, and verify retention.
        </p>
      </div>

      {/* Active Subjects Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-[#0F172A]">
            Subjects in your to-do list
          </span>
          <span className="text-[12px] font-bold text-[#0284C7]">
            {subjects.length} subject{subjects.length === 1 ? '' : 's'}
          </span>
        </div>

        <div
          data-no-tab-swipe="true"
          className="flex gap-2 overflow-x-auto no-scrollbar snap-x py-0.5"
        >
          <button
            type="button"
            onClick={() => setSelectedSubjectFilter('ALL')}
            className={`snap-start shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border transition cursor-pointer ${
              selectedSubjectFilter === 'ALL'
                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                : 'bg-[#F4F7FB] text-[#64748B] border-slate-200'
            }`}
          >
            <span>All</span>
            <span
              className={`px-1.5 rounded-full text-[10px] font-mono font-bold ${
                selectedSubjectFilter === 'ALL'
                  ? 'bg-white/20 text-white'
                  : 'bg-white text-[#0F172A]'
              }`}
            >
              {totalCountsBySubject.ALL}
            </span>
          </button>

          {subjects.map((subj) => {
            const active = selectedSubjectFilter === subj.subject_code
            const count = totalCountsBySubject[subj.subject_code] || 0
            return (
              <button
                key={subj.subject_code}
                type="button"
                onClick={() => {
                  setSelectedSubjectFilter(subj.subject_code)
                  setFormSubject(subj.subject_code)
                }}
                className={`snap-start shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border transition cursor-pointer ${
                  active
                    ? 'bg-[#0284C7] text-white border-[#0284C7]'
                    : 'bg-[#F4F7FB] text-[#64748B] border-slate-200'
                }`}
              >
                <span className="font-mono">{subj.subject_code}</span>
                <span
                  className={`px-1.5 rounded-full text-[10px] font-mono font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-[#0F172A]'
                  }`}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2 text-[12px] text-[#DC2626]">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
        </div>
      )}

      {/* "Schedule daily work" Card */}
      <form
        onSubmit={handleAddTodo}
        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3"
      >
        <h2 className="text-[14px] font-bold text-[#0F172A]">Schedule daily work</h2>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">Subject</label>
            <select
              value={formSubject}
              onChange={(e) => setFormSubject(e.target.value)}
              className="w-full h-10 px-2.5 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[12px] font-semibold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            >
              {subjects.length === 0 ? (
                <option value="GENERAL">GENERAL</option>
              ) : (
                subjects.map((subj) => (
                  <option key={subj.subject_code} value={subj.subject_code}>
                    {subj.subject_code}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">What to do</label>
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Fourier Series Sheet"
              className="w-full h-10 px-2.5 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[12px] text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">Start time</label>
            <input
              type="time"
              value={formTime}
              onChange={(e) => setFormTime(e.target.value)}
              className="w-full h-10 px-2.5 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[12px] font-mono font-semibold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
              Assign duration
            </label>
            <select
              value={formDuration}
              onChange={(e) => setFormDuration(Number(e.target.value))}
              className="w-full h-10 px-2.5 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[12px] font-semibold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            >
              {DURATION_OPTIONS.map((mins) => (
                <option key={mins} value={mins}>
                  {mins} min
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full h-10 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Adding...</span>
            </>
          ) : (
            <span>Add to timetable</span>
          )}
        </button>
      </form>

      {/* "Today's Work Queue" Section */}
      <div className="flex items-center justify-between px-0.5 pt-1">
        <h2 className="text-[14px] font-bold text-[#0F172A]">Today&apos;s Work Queue</h2>
        <span className="text-[12px] font-semibold text-[#64748B]">
          {finishedCount} / {visibleTodos.length} finished
        </span>
      </div>

      {visibleTodos.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 shadow-2xs">
          <div className="w-11 h-11 rounded-2xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center mx-auto">
            <BookOpen className="w-5 h-5" />
          </div>
          <h3 className="text-[15px] font-bold text-[#0F172A]">Work Queue Empty</h3>
          <p className="text-[13px] text-[#64748B]">
            Use &ldquo;Schedule daily work&rdquo; above to add a study block.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleTodos.map((todo) => (
            <TaskCard
              key={todo._id}
              todo={todo}
              onToggle={() => handleToggleTodo(todo)}
              onDelete={() => handleDeleteTodo(todo)}
              onStartFocus={() => openPomodoro(todo)}
              onTakeTest={() => openQuizModal(todo._subjectCode)}
            />
          ))}
        </div>
      )}

      {/* Pomodoro Focus Timer Modal */}
      {focusTodo &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-[390px] bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-100 bg-[#F4F7FB] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#0284C7]">
                    <Timer className="w-3.5 h-3.5" />
                    Pomodoro Focus &bull; {focusTodo._subjectCode}
                  </span>
                  <p className="text-[13px] font-bold text-[#0F172A] truncate">
                    {focusTodo._title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false)
                    setFocusTodo(null)
                  }}
                  aria-label="Close Pomodoro timer"
                  className="w-8 h-8 rounded-full bg-white border border-slate-200 text-[#64748B] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Mode Selector */}
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200">
                  {[
                    { id: 'task', label: `${focusTodo._duration}m Task` },
                    { id: 'focus25', label: '25m Focus' },
                    { id: 'break5', label: '5m Break' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectPomodoroMode(item.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        focusMode === item.id
                          ? 'bg-white text-[#0284C7] shadow-2xs'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Circular Countdown */}
                <div className="flex justify-center py-1">
                  <div className="relative w-44 h-44 flex items-center justify-center">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                      <circle
                        cx="60"
                        cy="60"
                        r="52"
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="8"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r="52"
                        fill="none"
                        stroke={focusMode === 'break5' ? '#059669' : '#0284C7'}
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 52}
                        strokeDashoffset={2 * Math.PI * 52 * (1 - focusProgress)}
                        className="transition-all duration-500 ease-out"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span
                        className="text-[34px] font-mono font-bold text-[#0F172A] tracking-tight"
                        style={{ fontFamily: '"Source Code Pro", monospace' }}
                      >
                        {formatCountdown(secondsLeft)}
                      </span>
                      <span className="text-[11px] font-semibold text-[#64748B] mt-0.5">
                        {secondsLeft === 0
                          ? 'Session complete!'
                          : timerRunning
                            ? 'Focus in progress'
                            : 'Ready to focus'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Timer Controls */}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTimerRunning((prev) => !prev)}
                    className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {timerRunning ? (
                      <>
                        <Pause className="w-4 h-4" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        Start
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPomodoroMode(focusMode)}
                    className="px-4 h-10 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[#0F172A] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await handleToggleTodo(focusTodo, true)
                    setTimerRunning(false)
                    setFocusTodo(null)
                  }}
                  className="w-full h-10 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Mark Task Finished
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 5-Question Retention Quiz Modal */}
      {quizSubject &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-[398px] bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-[#F4F7FB]">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#0284C7]">
                    <BrainCircuit className="w-3.5 h-3.5" />
                    {quizSubject.subject_code} Quick Quiz
                  </span>
                  <p className="text-[13px] font-bold text-[#0F172A] truncate">
                    {quizSubject.subject_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuizSubject(null)}
                  aria-label="Close quiz"
                  className="w-8 h-8 rounded-full bg-white border border-slate-200 text-[#64748B] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {quizIndex < quizQuestions.length ? (
                <div className="p-4 space-y-3.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
                    <span>
                      Question {quizIndex + 1} of {quizQuestions.length}
                    </span>
                    <span className="font-mono text-[#0284C7]">
                      {Math.round(((quizIndex + 1) / quizQuestions.length) * 100)}%
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#0284C7] transition-all duration-300"
                      style={{ width: `${((quizIndex + 1) / quizQuestions.length) * 100}%` }}
                    />
                  </div>

                  <p className="text-[14px] font-bold text-[#0F172A] leading-snug">
                    {quizQuestions[quizIndex].q}
                  </p>

                  <div className="space-y-2">
                    {quizQuestions[quizIndex].options.map((opt, idx) => {
                      const isPicked = selectedOption === idx
                      const isCorrect = idx === quizQuestions[quizIndex].answer
                      let btnStyle = 'bg-[#F4F7FB] border-slate-200 text-[#0F172A]'
                      if (selectedOption !== null) {
                        if (isCorrect) btnStyle = 'bg-[#ECFDF5] border-[#059669] text-[#047857]'
                        else if (isPicked) btnStyle = 'bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]'
                        else btnStyle = 'bg-slate-50 border-slate-200 text-[#64748B] opacity-70'
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={selectedOption !== null}
                          onClick={() => setSelectedOption(idx)}
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-[13px] font-medium transition cursor-pointer ${btnStyle}`}
                        >
                          {opt}
                        </button>
                      )
                    })}
                  </div>

                  {selectedOption !== null && (
                    <div className="rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] px-3 py-2 text-[12px] text-[#0369A1]">
                      {quizQuestions[quizIndex].explain}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={selectedOption === null}
                    onClick={() => {
                      if (selectedOption === null) return
                      setQuizAnswers((prev) => [...prev, selectedOption])
                      setSelectedOption(null)
                      setQuizIndex((prev) => prev + 1)
                    }}
                    className="w-full h-10 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white text-[13px] font-semibold disabled:opacity-45 cursor-pointer"
                  >
                    {quizIndex === quizQuestions.length - 1 ? 'See Score' : 'Next Question'}
                  </button>
                </div>
              ) : (
                <div className="p-6 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-[12px] font-bold uppercase tracking-wider text-[#64748B]">
                      Retention Check Complete
                    </p>
                    <p
                      className="text-[32px] font-bold text-[#0F172A] mt-1"
                      style={{ fontFamily: '"Mulish", sans-serif' }}
                    >
                      {quizScore} / {quizQuestions.length}
                    </p>
                    <p className="text-[13px] text-[#64748B] mt-1">
                      {quizScore >= 4
                        ? `Strong mastery in ${quizSubject.subject_code}!`
                        : `Review key concepts in ${quizSubject.subject_code} and try again.`}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openQuizModal(quizSubject.subject_code)}
                      className="flex-1 h-10 rounded-xl bg-[#F4F7FB] border border-slate-200 text-[#0F172A] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retake
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuizSubject(null)}
                      className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white text-[13px] font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}

function TaskCard({ todo, onToggle, onDelete, onStartFocus, onTakeTest }) {
  const [offsetX, setOffsetX] = useState(0)
  const startRef = useRef({ x: 0, y: 0 })
  const lockRef = useRef(null)

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return
    startRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    lockRef.current = null
  }

  const handleTouchMove = (e) => {
    if (e.touches.length !== 1) return
    const dx = e.touches[0].clientX - startRef.current.x
    const dy = e.touches[0].clientY - startRef.current.y

    if (!lockRef.current && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      lockRef.current = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal'
    }
    if (lockRef.current === 'horizontal') {
      setOffsetX(Math.max(-96, Math.min(96, dx)))
    }
  }

  const handleTouchEnd = () => {
    if (offsetX >= 65) onToggle()
    else if (offsetX <= -65) onDelete()
    setOffsetX(0)
    lockRef.current = null
  }

  return (
    <div
      data-no-tab-swipe="true"
      className="relative rounded-2xl overflow-hidden bg-white border border-slate-200 shadow-2xs"
    >
      {offsetX > 12 && (
        <div className="absolute inset-0 bg-[#ECFDF5] flex items-center pl-4 text-[#059669] text-[12px] font-bold">
          <Check className="w-4 h-4 mr-1.5" />
          {todo._completed ? 'Reopen' : 'Finished'}
        </div>
      )}
      {offsetX < -12 && (
        <div className="absolute inset-0 bg-[#FEF2F2] flex items-center justify-end pr-4 text-[#DC2626] text-[12px] font-bold">
          Delete
          <Trash2 className="w-4 h-4 ml-1.5" />
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{ transform: `translateX(${offsetX}px)` }}
        className="relative bg-white p-3.5 transition-transform duration-150 ease-out space-y-2.5"
      >
        {/* Top Row: Subject Pill + Title + Finished Pill + Delete Icon */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <span className="shrink-0 mt-0.5 px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0284C7] text-[10px] font-mono font-bold">
              {todo._subjectCode}
            </span>
            <p
              className={`text-[14px] font-bold leading-snug break-words ${
                todo._completed ? 'line-through text-[#64748B]' : 'text-[#0F172A]'
              }`}
            >
              {todo._title}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggle}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold transition cursor-pointer ${
                todo._completed
                  ? 'bg-[#059669] border-[#059669] text-white'
                  : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
              }`}
            >
              <Check className="w-3 h-3" />
              Finished
            </button>

            <button
              type="button"
              onClick={onDelete}
              aria-label="Delete task"
              className="p-1 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Meta Row & Pomodoro Focus Button */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#64748B]">
            <Clock className="w-3.5 h-3.5 text-[#0284C7]" />
            {formatTimeLabel(todo._startTime)} &bull; {todo._duration} min assigned
          </span>

          <button
            type="button"
            onClick={onStartFocus}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] text-[#0284C7] text-[11px] font-bold active:scale-95 transition cursor-pointer"
          >
            <Timer className="w-3.5 h-3.5" />
            Start Focus
          </button>
        </div>

        {/* Embedded Retention Check Bar */}
        <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#64748B]">Quick check?</span>
          <button
            type="button"
            onClick={onTakeTest}
            className="px-3 py-1.5 rounded-lg bg-[#0284C7] text-white text-[11px] font-bold active:scale-95 transition cursor-pointer"
          >
            Take a small test
          </button>
        </div>
      </div>
    </div>
  )
}
