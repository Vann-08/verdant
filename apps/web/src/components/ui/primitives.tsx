import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CircleHelp } from 'lucide-react'
import type { Status } from '../../lib/horticulture'
import { STATUS_LABEL } from '../../lib/horticulture'
import { useT } from '../../i18n'

// ---------- Tooltip for technical terms ----------
export function Tip({ text, children, className = '' }: { text: string; children?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const { t } = useT()
  return (
    <span className={`relative inline-flex items-center ${className}`} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button" aria-describedby={id} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o) }}
        className="inline-flex items-center gap-1 text-current"
      >
        {children ?? <CircleHelp className="size-3.5 opacity-50 transition-opacity hover:opacity-100" aria-label={t("What is this?")} />}
      </button>
      {open && (
        <span id={id} role="tooltip" className="anim-fade absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-md bg-charcoal px-3 py-2 text-left text-[12px] font-normal leading-snug text-ivory shadow-lg normal-case tracking-normal">
          {t(text)}
        </span>
      )}
    </span>
  )
}

// ---------- Status ----------
const DOT: Record<Status, string> = { ok: 'bg-ok', warn: 'bg-warn', crit: 'bg-crit', idle: 'bg-ink-3/40' }
const TXT: Record<Status, string> = { ok: 'text-ok', warn: 'text-warn', crit: 'text-crit', idle: 'text-ink-3' }

export function StatusMark({ status, label, className = '' }: { status: Status; label?: string; className?: string }) {
  const { t } = useT()
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium ${TXT[status]} ${className}`}>
      <span className={`relative size-1.5 rounded-full ${DOT[status]}`}>
        {status !== 'ok' && status !== 'idle' && <span className={`absolute inset-0 animate-ping rounded-full ${DOT[status]} opacity-60`} />}
      </span>
      {label ?? t(STATUS_LABEL[status])}
    </span>
  )
}

/** Where a number comes from. Sensor data and setpoints must never look alike. */
export function SourceTag({ kind }: { kind: 'measured' | 'simulated' | 'manual' | 'preset' | 'calculated' | 'stale' }) {
  const map = {
    measured: ['Measured', 'border-ok/30 text-ok'],
    simulated: ['Simulated', 'border-c3/30 text-c3'],
    stale: ['Stale', 'border-crit/30 text-crit'],
    manual: ['Manual', 'border-amber-ink/40 text-amber-ink'],
    preset: ['Preset', 'border-botanical/30 text-botanical'],
    calculated: ['Calculated', 'border-ink-3/30 text-ink-2'],
  } as const
  const { t } = useT()
  const [label, cls] = map[kind]
  return <span className={`inline-flex h-[18px] items-center rounded-[3px] border px-1.5 text-[10.5px] font-semibold leading-none ${cls}`}>{t(label)}</span>
}

// ---------- Inputs ----------
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-40 ${checked ? 'border-botanical bg-botanical' : 'border-line-2 bg-[#e9e8de]'}`}
    >
      <span className={`absolute size-[18px] rounded-full shadow-sm transition-all duration-200 ${checked ? 'left-[22px] bg-lime' : 'left-[2px] bg-white'}`} />
    </button>
  )
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md', ariaLabel }: {
  value: T; options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; size?: 'sm' | 'md'; ariaLabel: string
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex rounded-[5px] border border-line-2 bg-paper p-0.5">
      {options.map((o) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={o.disabled} title={o.title}
          onClick={() => onChange(o.value)}
          className={`rounded-[3px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[13px]'} ${value === o.value ? 'bg-forest text-lime' : 'text-ink-2 hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Slider({ label, value, min, max, step = 1, unit, onChange, help, display, marks }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string
  onChange: (v: number) => void; help?: string; display?: string; marks?: { at: number; label: string }[]
}) {
  const id = useId()
  const pct = ((value - min) / (max - min)) * 100
  const { t } = useT()
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="flex items-center gap-1.5 text-[13px] font-medium text-ink-2">
          {label}{help && <Tip text={help} />}
        </label>
        <span className="num text-[15px] font-semibold text-ink">{display ?? value}<span className="ml-1 text-[12px] font-normal text-ink-3">{unit && t(unit)}</span></span>
      </div>
      <div className="relative">
        <input
          id={id} type="range" min={min} max={max} step={step} value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="verdant-range w-full"
          style={{ ['--pct' as string]: `${pct}%` }}
        />
        {marks && (
          <div className="pointer-events-none relative mt-1 h-4">
            {marks.map((m) => (
              <span key={m.label} className="absolute -translate-x-1/2 text-[10.5px] text-ink-3" style={{ left: `${((m.at - min) / (max - min)) * 100}%` }}>
                {m.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------- Overlays ----------
function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
}

function useLockScroll() {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
}

export function Drawer({ onClose, children, labelledBy }: { onClose: () => void; children: ReactNode; labelledBy: string }) {
  useEscape(onClose)
  useLockScroll()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div className="anim-fade absolute inset-0 bg-forest/45 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={labelledBy}
        className="anim-slide absolute inset-y-0 right-0 flex w-full max-w-[880px] flex-col bg-ivory shadow-2xl outline-none">
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Confirm({ title, body, confirmLabel, tone = 'primary', onConfirm, onCancel, busy }: {
  title: string; body: ReactNode; confirmLabel: string; tone?: 'primary' | 'danger'; onConfirm: () => void; onCancel: () => void; busy?: boolean
}) {
  useEscape(onCancel)
  const id = useId()
  const { t } = useT()
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="anim-fade absolute inset-0 bg-forest/50" onClick={onCancel} />
      <div role="alertdialog" aria-modal="true" aria-labelledby={id} className="anim-rise relative w-full max-w-md rounded-md border border-line bg-paper p-6 shadow-2xl">
        <h2 id={id} className="display text-[22px] leading-tight text-ink">{title}</h2>
        <div className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{body}</div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onCancel} autoFocus>{t('Cancel')}</button>
          <button className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

// ---------- Layout ----------
export function PageHeader({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="max-w-2xl">
        <h1 className="display text-[30px] font-[420] leading-[1.1] text-ink sm:text-[34px]">{title}</h1>
        {lede && <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{lede}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}

export function SectionTitle({ children, aside, id }: { children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <h2 id={id} className="display text-[19px] font-[460] text-ink">{children}</h2>
      {aside && <div className="text-[12px] text-ink-3">{aside}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useT()
  return (
    <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-3 rounded border border-dashed border-crit/30 bg-[#fbf3f0] p-6 text-center">
      <p className="text-[13px] font-semibold text-crit">{t("Couldn't load history")}</p>
      <p className="max-w-xs text-[12.5px] text-ink-2">{t('{message}. Check the gateway connection in System Settings, then try again.', { message: t(message) })}</p>
      <button className="btn btn-ghost h-8" onClick={onRetry}>{t('Try again')}</button>
    </div>
  )
}

export function ChartSkeleton({ height = 220 }: { height?: number }) {
  const { t } = useT()
  return (
    <div className="flex flex-col justify-end gap-2" style={{ height }} aria-busy="true" aria-label={t("Loading chart")}>
      <div className="skeleton h-full w-full opacity-70" />
    </div>
  )
}
