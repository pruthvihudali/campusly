import { LogOut, ShieldCheck, Building2, Mail, Layers, Wifi, Smartphone } from 'lucide-react'
import { ROLE_PRESETS, useAuth } from '../context/AuthContext'
import { readOfflineQueue } from '../lib/offlineQueue'

const ROLE_PERMISSIONS = {
  faculty: 'Live Attendance & CSV Export',
  hod: 'Branch Roster, Subjects & 24h Locks',
  principal: 'Institution Analytics & Audit Logs',
}

export function ProfileView() {
  const { staffProfile, signOut } = useAuth()
  const preset = ROLE_PRESETS[staffProfile?.role] || ROLE_PRESETS.faculty
  const pendingQueueCount = readOfflineQueue().length

  const initials =
    staffProfile?.name
      ?.split(' ')
      .filter((w) => w && !w.endsWith('.'))
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'CS'

  return (
    <div className="flex-1 px-4 pt-3 pb-1 flex flex-col justify-between gap-3 min-h-0 overflow-hidden">
      <div className="flex flex-col gap-3 flex-1 min-h-0">
        {/* Identity Card */}
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-light-primary-container border border-role-border flex items-center justify-center font-headline text-headline-md text-light-secondary shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-headline-md text-light-on-surface truncate">
                  {staffProfile?.name}
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-role-bg text-role-text border border-role-border font-label text-label-sm uppercase shrink-0">
                  {preset.badge}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Campusly v2 • Verified Directory
              </p>
            </div>
          </div>

          <div className="divide-y divide-light-outline-variant border-t border-light-outline-variant">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-label text-label-md text-light-on-surface-variant">
                <Mail className="w-4 h-4 text-light-outline" aria-hidden="true" />
                Email
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface truncate">
                {staffProfile?.email}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-label text-label-md text-light-on-surface-variant">
                <ShieldCheck className="w-4 h-4 text-light-outline" aria-hidden="true" />
                Auth State
              </span>
              <span className="px-2 py-0.5 rounded-full border bg-present-bg text-present-text border-present-border font-label text-label-sm">
                Live JWT
              </span>
            </div>
          </div>
        </div>

        {/* Quick Stats / Active Session Summary */}
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col justify-between gap-2.5 flex-1 min-h-0">
          <div className="flex items-center justify-between">
            <h3 className="font-title text-title-md text-light-on-surface">
              Active Session Summary
            </h3>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary-container text-light-secondary border border-role-border font-mono text-mono-sm">
              Synced
            </span>
          </div>

          <div className="divide-y divide-light-outline-variant border-t border-light-outline-variant flex-1 flex flex-col justify-around">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-label text-label-md text-light-on-surface-variant">
                <Building2 className="w-4 h-4 text-light-outline" aria-hidden="true" />
                Branch
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface">
                {staffProfile?.branch || 'Institution'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-label text-label-md text-light-on-surface-variant shrink-0">
                <Layers className="w-4 h-4 text-light-outline" aria-hidden="true" />
                Role Permissions
              </span>
              <span className="font-body text-body-sm text-light-on-surface text-right truncate">
                {ROLE_PERMISSIONS[staffProfile?.role] || ROLE_PERMISSIONS.faculty}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-label text-label-md text-light-on-surface-variant">
                <Wifi className="w-4 h-4 text-light-outline" aria-hidden="true" />
                Offline Sync Queue
              </span>
              <span
                className={`px-2 py-0.5 rounded-full border font-mono text-mono-sm ${
                  pendingQueueCount > 0
                    ? 'bg-duty-bg text-duty-text border-duty-border'
                    : 'bg-present-bg text-present-text border-present-border'
                }`}
              >
                {pendingQueueCount} pending
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-label text-label-md text-light-on-surface-variant">
                <Smartphone className="w-4 h-4 text-light-outline" aria-hidden="true" />
                App Version
              </span>
              <span className="font-mono text-mono-sm text-light-secondary">
                Campusly v2.0
              </span>
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={signOut}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded bg-absent-bg text-absent-text border border-absent-border font-label text-label-lg hover:opacity-90 cursor-pointer shrink-0"
      >
        <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
        <span>Sign Out</span>
      </button>
    </div>
  )
}
