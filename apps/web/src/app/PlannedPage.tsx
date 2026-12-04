import { PageHeader } from '../components/ui/primitives'
import { useT } from '../i18n'
import type { NavItem } from './navigation'

const PHASES: Record<number, string> = {
  3: 'Grower experience',
  4: 'Operator and Manager experiences',
  5: 'Engineering experience',
}

/** A screen that is in the role's menu but ships in a later phase. Says so plainly. */
export function PlannedPage({ item, phase, summary }: { item: NavItem; phase: number; summary: string }) {
  const { t } = useT()
  const Icon = item.icon
  return (
    <div>
      <PageHeader title={t(item.label)} lede={t(summary)} />
      <section className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex items-center gap-5 bg-forest p-6 text-sage sm:p-8">
          <span className="grid size-14 shrink-0 place-items-center rounded-md border border-white/10 bg-forest-2 text-lime">
            <Icon className="size-7" strokeWidth={1.5} />
          </span>
          <div>
            <p className="text-[12px] text-sage/80">{phase ? t('Arrives in Phase {n}', { n: phase }) : t('Planned, not scheduled yet')}</p>
            <p className="display mt-1 text-[22px] leading-tight text-ivory">{phase ? t(PHASES[phase] ?? '') : t('Platform administration')}</p>
          </div>
        </div>
        <div className="bg-paper p-6 text-[14px] leading-relaxed text-ink-2 sm:p-8">
          <p>{t('This screen is part of the role menu so the layout and navigation can be tried now. It holds no data yet.')}</p>
          <p className="mt-3 text-ink-3">{t('Everything that already works stays in the other menu items.')}</p>
        </div>
      </section>
    </div>
  )
}
