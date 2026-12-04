import type { PlantPreset } from '../../domain/types'
import { addDays, fmtDate, parseISODate, type CycleProgress } from '../../lib/horticulture'
import { useT } from '../../i18n'

/** Germination → harvest as proportional segments, filled up to today. */
export function PhaseTimeline({ preset, progress, compact, plantingDate }: { preset: PlantPreset; progress: CycleProgress; compact?: boolean; plantingDate?: string }) {
  const total = progress.totalDays
  const { t } = useT()
  return (
    <div>
      <div className="relative">
        <div className="flex gap-[3px]">
          {preset.phases.map((ph, i) => {
            const start = progress.phaseStarts[i]
            const fill = Math.max(0, Math.min(1, (progress.dap - start) / ph.days))
            const current = i === progress.phaseIndex
            return (
              <div key={ph.key} className="min-w-0" style={{ flex: ph.days }}>
                <div className={`relative overflow-hidden rounded-[2px] ${compact ? 'h-2.5' : 'h-3.5'} ${ph.key === 'harvest' ? 'bg-amber/25' : 'bg-sage/30'}`}>
                  <div className={`absolute inset-y-0 left-0 ${ph.key === 'harvest' ? 'bg-amber' : 'bg-botanical'} transition-[width] duration-700`} style={{ width: `${fill * 100}%` }} />
                </div>
                {(!compact || current || ph.key === 'harvest') && <p title={t(ph.label)} className={`mt-2 truncate text-[11.5px] ${current ? 'font-semibold text-ink' : 'text-ink-3'} ${compact && ph.key === 'harvest' && !current ? 'text-right' : ''}`}>{compact && ph.key === 'harvest' && !current ? '' : t(ph.label)}</p>}
                {!compact && <p className="num truncate text-[11px] text-ink-3">{plantingDate ? t('{d} d, from {date}', { d: ph.days, date: fmtDate(addDays(parseISODate(plantingDate), start), { day: 'numeric', month: 'short' }) }) : t('{d} d', { d: ph.days })}</p>}
              </div>
            )
          })}
        </div>
        {!progress.notStarted && (
          <div className="pointer-events-none absolute -top-1.5" style={{ left: `calc(${Math.min(100, (progress.dap / total) * 100)}% - 1px)` }}>
            <div className={`w-[2px] bg-forest ${compact ? 'h-[22px]' : 'h-[26px]'}`} />
          </div>
        )}
      </div>
      {compact && (
        <p className="mt-4 text-[12.5px] leading-relaxed text-ink-2">
          <span className="font-semibold text-ink">{t(progress.phase.label)}.</span> {t(progress.phase.note)}
        </p>
      )}
    </div>
  )
}
