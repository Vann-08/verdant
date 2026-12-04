import { useEffect, useRef, useState } from 'react'
import type { IrrigationConfig, LightingConfig } from '../../domain/types'
import { fmtHM, parseHM } from '../../lib/horticulture'
import { useT } from '../../i18n'

const SNAP = 0.25 // 15 minutes
const MIN_H = 6
const snap = (h: number) => Math.round(h / SNAP) * SNAP
const wrap = (h: number) => ((h % 24) + 24) % 24
const pct = (h: number) => `${(h / 24) * 100}%`

type Mode = 'move' | 'start' | 'end'

/**
 * 24-hour operating schedule: the lit window, irrigation pulses and the current time.
 * When editable, drag the window to shift it, or drag either edge to change the photoperiod.
 */
export function ScheduleBar({ lighting, irrigation, editable, onChange }: {
  lighting: LightingConfig; irrigation: IrrigationConfig; editable?: boolean
  onChange?: (startTime: string, photoperiod: number) => void
}) {
  const { t } = useT()
  const track = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<{ start: number; hours: number } | null>(null)
  const drag = useRef<{ mode: Mode; x: number; start: number; hours: number } | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(id) }, [])

  const start = draft?.start ?? parseHM(lighting.startTime)
  const hours = draft?.hours ?? lighting.photoperiod
  const end = start + hours
  const segs: [number, number][] = end <= 24 ? [[start, end]] : [[start, 24], [0, end - 24]]
  const now = new Date()
  const nowH = now.getHours() + now.getMinutes() / 60
  const pulses: number[] = []
  if (irrigation.mode === 'auto') for (let h = 0; h < 24; h += irrigation.intervalMin / 60) pulses.push(h)

  const commit = (s: number, h: number) => { onChange?.(fmtHM(wrap(s)), h); setDraft(null) }

  const onDown = (mode: Mode) => (e: React.PointerEvent) => {
    if (!editable) return
    e.preventDefault(); e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { mode, x: e.clientX, start, hours }
    setDraft({ start, hours })
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !track.current) return
    const dh = snap(((e.clientX - d.x) / track.current.getBoundingClientRect().width) * 24)
    if (d.mode === 'move') setDraft({ start: wrap(d.start + dh), hours: d.hours })
    if (d.mode === 'end') setDraft({ start: d.start, hours: Math.min(24, Math.max(MIN_H, d.hours + dh)) })
    if (d.mode === 'start') {
      const h = Math.min(24, Math.max(MIN_H, d.hours - dh))
      setDraft({ start: wrap(d.start + (d.hours - h)), hours: h })
    }
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = null
    if (draft) commit(draft.start, draft.hours)
  }
  const key = (mode: Mode) => (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? SNAP : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -SNAP : 0
    if (!step || !editable) return
    e.preventDefault()
    if (mode === 'start') { const h = Math.min(24, Math.max(MIN_H, hours - step)); commit(start + (hours - h), h) }
    else commit(start, Math.min(24, Math.max(MIN_H, hours + step)))
  }

  const lit = lighting.on
  return (
    <div>
      <div ref={track} className="relative h-[92px] touch-none" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        {Array.from({ length: 25 }, (_, h) => (
          <div key={h} className={`absolute top-0 bottom-5 w-px ${h % 6 === 0 ? 'bg-line-2' : 'bg-line/60'}`} style={{ left: pct(h) }} />
        ))}
        {/* lit window */}
        {segs.map(([a, b], i) => (
          <div key={i}
            onPointerDown={onDown('move')}
            className={`absolute top-4 h-9 ${lit ? 'bg-lime' : 'border border-dashed border-line-2 bg-[repeating-linear-gradient(135deg,#efeee6_0_4px,transparent_4px_8px)]'} ${editable ? 'cursor-grab active:cursor-grabbing' : ''} ${draft ? 'ring-2 ring-botanical/40' : ''}`}
            style={{ left: pct(a), width: pct(b - a) }}
            title={editable ? t('Drag to shift the lit window') : undefined}
          >
            {i === 0 && (b - a) > 4 && <span className="num pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 whitespace-nowrap text-[11.5px] font-semibold text-forest">{t('{a} to {b}', { a: fmtHM(start), b: fmtHM(end) })}</span>}
          </div>
        ))}
        {editable && (['start', 'end'] as const).map((m) => {
          const at = m === 'start' ? start : wrap(end) || (end >= 24 ? 24 : 0)
          return (
            <button key={m} type="button" role="slider"
              aria-label={t(m === 'start' ? 'Lights on' : 'Lights off')} aria-valuemin={0} aria-valuemax={24} aria-valuenow={m === 'start' ? start : wrap(end)} aria-valuetext={fmtHM(m === 'start' ? start : end)}
              onPointerDown={onDown(m)} onKeyDown={key(m)}
              className="absolute top-2.5 z-10 h-12 w-3.5 -translate-x-1/2 cursor-ew-resize rounded-[2px] border border-forest bg-paper shadow-sm hover:bg-lime-2"
              style={{ left: pct(at) }}>
              <span className="mx-auto block h-5 w-px bg-forest/60" />
            </button>
          )
        })}
        {pulses.map((h) => (
          <div key={h} className="absolute top-[58px] h-3.5 w-[3px] -translate-x-1/2 rounded-[1px] bg-c3/75" style={{ left: pct(h) }} title={t('Irrigation {t}', { t: fmtHM(h) })} />
        ))}
        <div className="pointer-events-none absolute top-0 bottom-5 w-[2px] -translate-x-1/2 bg-forest" style={{ left: pct(nowH) }}>
          <span className="num absolute -top-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-[2px] bg-forest px-1 py-px text-[10px] font-semibold text-lime">{fmtHM(nowH)}</span>
        </div>
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <span key={h} className={`num absolute bottom-0 -translate-x-1/2 text-[10.5px] text-ink-3 ${h % 6 ? 'hidden sm:block' : ''}`} style={{ left: pct(h) }}>{String(h % 24).padStart(2, '0')}:00</span>
        ))}
      </div>
    </div>
  )
}
