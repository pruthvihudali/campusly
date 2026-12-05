export function MobileShell({ children }) {
  return (
    <div className="h-dvh w-screen overflow-hidden bg-light-surface-container sm:bg-light-surface-dim flex items-stretch justify-center select-none pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="h-full w-full max-w-[430px] bg-light-background text-light-on-background flex flex-col justify-between overflow-hidden sm:border-x sm:border-light-outline-variant sm:shadow-[0_0_40px_rgba(15,23,42,0.06)] relative">
        {children}
      </div>
    </div>
  )
}
