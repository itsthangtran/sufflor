import { useEffect, useState } from 'react'
import { MARK, MARK_FIT } from '../../../shared/logo'
import { BOOT } from '../../../shared/onboarding'

/** The existing native material sits behind the whole window. Only expose it during launch. */
export function MacLaunch({ active }: { active: boolean }) {
  const [showMark, setShowMark] = useState(() => performance.now() >= BOOT.showAfterMs)
  useEffect(() => {
    if (!active || showMark) return
    const timer = setTimeout(() => setShowMark(true), Math.max(0, BOOT.showAfterMs - performance.now()))
    return () => clearTimeout(timer)
  }, [active, showMark])
  return <div className="mac-launch" data-active={active || undefined} aria-hidden={!active || undefined}
    data-testid={active ? 'boot-screen' : undefined} role="status" aria-label="Sufflor">
    {showMark && <svg width={52} height={52} viewBox="0 0 100 100" aria-hidden="true" className="mac-launch-mark text-neutral-400 dark:text-white">
      <path d={MARK} fill="currentColor" transform={MARK_FIT} fillRule="evenodd" />
    </svg>}
  </div>
}
