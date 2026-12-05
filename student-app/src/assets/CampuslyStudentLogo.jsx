import React from 'react'

/**
 * Clinical steel-blue squircle shield-checkmark logo paired with
 * the "Campusly Student" wordmark and "v2" badge.
 */
export default function CampuslyStudentLogo({ iconOnly = false, size = 36 }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient id="campuslyStudentGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0284C7" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="36" height="36" rx="11" fill="url(#campuslyStudentGrad)" />
        <path
          d="M20 9.5L11.5 13V19.2C11.5 24.45 15.13 29.32 20 30.7C24.87 29.32 28.5 24.45 28.5 19.2V13L20 9.5Z"
          fill="rgba(255,255,255,0.16)"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M16.2 20.1L18.8 22.7L24.2 17.3"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {!iconOnly && (
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="text-[17px] font-bold tracking-tight text-[#0F172A] whitespace-nowrap"
            style={{ fontFamily: '"Mulish", sans-serif' }}
          >
            Campusly Student
          </span>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] shrink-0">
            v2
          </span>
        </div>
      )}
    </div>
  )
}
