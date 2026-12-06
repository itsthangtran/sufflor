import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { LoaderCircle } from './Icons'
import { calendarAddress } from '../../../shared/calendarLink'
import { t } from '../../../shared/i18n'

const ERRORS = {
  'bad-url': () => t('Enter an https:// or webcal:// calendar address.'),
  'unreachable': () => t('Sufflor couldn\'t reach that address. Check your connection and the address.'),
  'not-calendar': () => t('That address isn\'t a calendar. Copy the iCal address, not the page\'s address.'),
  'public-address': () => t('That\'s the public address, which only works if your calendar is public. Copy "Secret address in iCal format" instead.'),
  'too-big': () => t('This calendar is too big for Sufflor to read.'),
}

export function CalendarLinkForm({ onConnected, onCancel, onBusyChange, autoFocus }: {
  onConnected(): void; onCancel(): void; onBusyChange(busy: boolean): void; autoFocus: boolean
}) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<keyof typeof ERRORS | null>(null)
  const id = useId(), input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (autoFocus) input.current?.focus({ preventScroll: true }) }, [autoFocus])
  const valid = !!calendarAddress(url)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!valid) { if (url.trim()) setError('bad-url'); return }
    setBusy(true); onBusyChange(true); setError(null)
    try {
      const got = await window.yogurt.calendar.addLink(url)
      if (got.ok) { setUrl(''); onConnected() } else setError(got.error)
    } catch { setError('unreachable') } finally { setBusy(false); onBusyChange(false) }
  }
  return (
    <form data-testid="calendar-link-form" className="calendar-link-form" noValidate onSubmit={(e) => void submit(e)} onKeyDown={e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!busy) onCancel() }
    }}>
      <fieldset className="calendar-link-fields" disabled={busy}>
        <p>{t('Copy the private iCal address from your calendar settings.')}</p>
        <div className="calendar-link-field">
          <label htmlFor={id}>{t('Calendar address')}</label>
          <input ref={input} id={id} data-testid="calendar-link-input" type="url" inputMode="url" autoComplete="off" spellCheck={false}
            aria-invalid={error === 'bad-url' || error === 'not-calendar' || error === 'public-address' || undefined}
            aria-describedby={`${id}-note${error ? ` ${id}-error` : ''}`} placeholder="https://… .ics" value={url}
            onBlur={(e) => { if (e.relatedTarget?.tagName !== 'BUTTON' && url.trim() && !valid) setError('bad-url') }}
            onChange={(e) => { setUrl(e.target.value); setError(null) }} className="calendar-link-input" />
        </div>
        {error && <p id={`${id}-error`} data-testid="calendar-link-error" role="alert" className="calendar-link-error">{ERRORS[error]()}</p>}
        <div className="calendar-link-footer">
          <p id={`${id}-note`} className="calendar-link-note">{t('The address stays on this computer.')}</p>
          <div className="calendar-link-settings-actions">
            <button type="button" data-testid="calendar-link-cancel" className="text-action" onClick={onCancel}>{t('Cancel')}</button>
            <button data-testid="calendar-link-connect" type="submit" disabled={busy || !valid} aria-busy={busy || undefined} className="workspace-button primary">
              {busy && <LoaderCircle size={13} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{t('Connect')}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  )
}
