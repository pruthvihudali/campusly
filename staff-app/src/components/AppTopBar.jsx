import { ROLE_PRESETS } from '../context/AuthContext'
import { CampuslyLogo } from './CampuslyLogo'

export function AppTopBar({ staffProfile, activeMode, onModeChange }) {
  const preset = ROLE_PRESETS[staffProfile?.role] || ROLE_PRESETS.faculty
  const showModeToggle =
    staffProfile?.role === 'hod' || staffProfile?.role === 'principal'

  const identityLabel =
    staffProfile?.role === 'faculty'
      ? `${staffProfile?.name || 'Faculty'} • ${staffProfile?.branch || 'ECE'}`
      : staffProfile?.name || 'Staff'

  return (
    <header className="bg-light-surface border-b border-light-outline-variant px-3.5 pt-[max(env(safe-area-inset-top),32px)] sm:pt-2.5 pb-2.5 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
        <CampuslyLogo iconOnly size="sm" />
        <span className="font-title font-bold text-title-md text-light-on-surface whitespace-nowrap">
          Campusly v2
        </span>
        <span
          role="status"
          className="inline-flex items-center px-2 py-0.5 rounded-full bg-role-bg text-role-text border border-role-border shrink-0"
        >
          <span className="font-label text-label-sm uppercase">
            {preset.badge}
          </span>
        </span>
      </div>

      <div className="flex items-center gap-2 min-w-0 shrink-0">
        {showModeToggle ? (
          <>
            <span className="font-body text-body-sm text-light-on-surface-variant whitespace-nowrap truncate max-w-[92px]">
              {identityLabel}
            </span>
            <div
              className="inline-flex items-center p-0.5 rounded bg-light-surface-container border border-light-outline-variant shrink-0"
              role="group"
              aria-label="Role view"
            >
              <button
                type="button"
                aria-pressed={activeMode === 'Admin'}
                onClick={() => onModeChange('Admin')}
                className={`px-2 py-0.5 rounded-sm font-label text-label-sm transition-colors duration-state-change cursor-pointer ${
                  activeMode === 'Admin'
                    ? 'bg-light-surface text-light-on-surface border border-light-outline-variant'
                    : 'text-light-on-surface-variant'
                }`}
              >
                Admin
              </button>
              <button
                type="button"
                aria-pressed={activeMode === 'Classes'}
                onClick={() => onModeChange('Classes')}
                className={`px-2 py-0.5 rounded-sm font-label text-label-sm transition-colors duration-state-change cursor-pointer ${
                  activeMode === 'Classes'
                    ? 'bg-light-surface text-light-on-surface border border-light-outline-variant'
                    : 'text-light-on-surface-variant'
                }`}
              >
                Classes
              </button>
            </div>
          </>
        ) : (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant truncate max-w-[130px]">
            {identityLabel}
          </span>
        )}
      </div>
    </header>
  )
}
