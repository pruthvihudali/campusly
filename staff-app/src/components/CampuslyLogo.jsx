import logoUrl from '../assets/campusly-v2-logo.svg'

const SIZE_CLASSES = {
  sm: {
    icon: 'w-6 h-6 rounded-[6px]',
    wordmark: 'font-title text-title-md text-light-on-surface',
    pill: 'px-1.5 py-0.5 text-[10px] leading-none',
  },
  md: {
    icon: 'w-10 h-10 rounded-md',
    wordmark: 'font-headline text-headline-md text-light-on-surface',
    pill: 'px-2 py-0.5 font-label text-label-sm',
  },
  lg: {
    icon: 'w-12 h-12 rounded-md',
    wordmark: 'font-headline text-headline-lg text-light-on-surface',
    pill: 'px-2 py-0.5 font-label text-label-sm',
  },
}

export function CampuslyLogo({
  iconOnly = false,
  stacked = false,
  size = 'lg',
  className = '',
}) {
  const styles = SIZE_CLASSES[size] || SIZE_CLASSES.lg

  if (iconOnly) {
    return (
      <img
        src={logoUrl}
        alt="Campusly v2"
        className={`${styles.icon} shrink-0 select-none ${className}`}
      />
    )
  }

  return (
    <div
      className={`inline-flex items-center ${
        stacked ? 'flex-col gap-2' : 'flex-row gap-2.5'
      } ${className}`}
    >
      <img
        src={logoUrl}
        alt="Campusly v2"
        className={`${styles.icon} shrink-0 select-none shadow-[0_2px_10px_rgba(2,132,199,0.22)]`}
      />
      <div className="inline-flex items-center gap-1.5">
        <span className={`${styles.wordmark} tracking-tight whitespace-nowrap`}>
          Campusly
        </span>
        <span
          className={`inline-flex items-center rounded-full bg-role-bg text-role-text border border-role-border font-mono font-semibold ${styles.pill}`}
        >
          v2
        </span>
      </div>
    </div>
  )
}
