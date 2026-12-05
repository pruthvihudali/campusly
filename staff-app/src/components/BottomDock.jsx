import { LayoutDashboard, Presentation, MessageSquare, User } from 'lucide-react'

const DOCK_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'classes', label: 'My Classes', Icon: Presentation },
  { id: 'connect', label: 'Connect', Icon: MessageSquare },
  { id: 'profile', label: 'Profile', Icon: User },
]

export function BottomDock({ activeTab, onSelectTab }) {
  return (
    <div className="px-4 pt-1 pb-[max(env(safe-area-inset-bottom),12px)] shrink-0">
      <nav
        aria-label="Primary navigation"
        className="bg-light-surface border border-light-outline-variant rounded-full px-3 py-2 flex items-center justify-around shadow-[0_2px_12px_rgba(15,23,42,0.05)]"
      >
        {DOCK_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectTab(id)}
              className={`flex-1 flex flex-col items-center gap-0.5 transition-colors duration-state-change cursor-pointer ${
                isActive
                  ? 'text-light-secondary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.2 : 1.8} aria-hidden="true" />
              <span className="font-label text-label-sm whitespace-nowrap">{label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
