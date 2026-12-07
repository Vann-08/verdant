import { useEffect, useState } from 'react'
import { Droplets } from 'lucide-react'
import { useApp } from '../store/AppStore'
import { plantedZones, sortZoneIds } from '../lib/layout'
import { useDaily } from '../store/useHistory'
import { Confirm, PageHeader, Segmented, Slider, SourceTag, StatusMark, Tip } from '../components/ui/primitives'
import { DailyBars, CHART } from '../components/viz/HistoryChart'
import { useToast } from '../components/ui/Toast'
import { fmt } from '../lib/metrics'
import { fmtHM, rangeStatus } from '../lib/horticulture'
import { METRIC_META } from '../services/sensors'
import { timeAgo } from '../components/layout/Shell'
import { useT } from '../i18n'
import { useSession } from '../app/SessionProvider'
import { ReadOnlyNote, type PageMode } from '../components/ui/PageMode'

const DEMO_SECONDS = 8 // manual runs are shortened so the demo completes quickly

/** `control` (operator): run the pump and watch it. `configure` (engineer): set the pulse schedule. `full`: both. */
export default function Irrigation({ mode = 'full' }: { mode?: PageMode }) {
  const { state, preset, live, dispatch } = useApp()
  const planted = sortZoneIds(state.layout, plantedZones(state.cycles))
  const { holds } = useSession()
  const canRun = mode !== 'configure' && holds('irrigation.control')
  const canSet = mode !== 'control' && holds('irrigation.configure')
  const toast = useToast()
  const irr = state.irrigation
  const { t } = useT()
  const [confirm, setConfirm] = useState(false)
  const [manual, setManual] = useState<{ endsAt: number } | null>(null)
  const [tick, setTick] = useState(Date.now())
  const water = useDaily('waterL', 14)

  useEffect(() => { const id = setInterval(() => setTick(Date.now()), 500); return () => clearInterval(id) }, [])
  useEffect(() => {
    if (manual && tick >= manual.endsAt) {
      setManual(null)
      dispatch({ type: 'irrigation/run' })
      dispatch({ type: 'notice', notice: { tone: 'info', title: 'Manual irrigation complete', body: '{l} L delivered to {z} zones.', vars: { l: Math.round(irr.flowLpm * planted.length * (irr.durationSec / 60)), z: planted.length } } })
      toast({ tone: 'success', title: t('Irrigation complete'), body: t('All {n} active zones received water.', { n: planted.length }) })
    }
  }, [tick, manual, dispatch, toast, irr, planted.length, t])

  const now = new Date(tick)
  const minOfDay = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
  const autoRunning = irr.mode === 'auto' && minOfDay % irr.intervalMin < irr.durationSec / 60
  const running = !!manual || autoRunning || irr.pumpOverride
  const nextStart = Math.ceil(minOfDay / irr.intervalMin) * irr.intervalMin
  const minsToNext = nextStart - minOfDay
  const runsPerDay = Math.floor(1440 / irr.intervalMin)
  const pumpMinutes = (runsPerDay * irr.durationSec) / 60
  const litersPerRun = irr.flowLpm * planted.length * (irr.durationSec / 60)
  const tank = live.snapshot?.tankLevel.value ?? 0
  const s = live.snapshot
  const manualPct = manual ? 1 - (manual.endsAt - tick) / (DEMO_SECONDS * 1000) : 0

  const upcoming = irr.mode === 'auto' ? Array.from({ length: 6 }, (_, i) => (nextStart + i * irr.intervalMin) % 1440) : []

  return (
    <div className="space-y-8">
      <PageHeader title={t(mode === 'configure' ? 'Irrigation Configuration' : mode === 'control' ? 'Irrigation' : 'Irrigation system')} lede={t('Recirculating system ({m}) fed from a {l} L nutrient reservoir. Pulse schedule comes from the {name} preset.', { m: t(preset.method), l: irr.tankCapacityL, name: t(preset.commonName).toLowerCase() })}>
        {canRun && <button className="btn btn-primary" onClick={() => setConfirm(true)} disabled={!!manual || state.settings.simulateFault}>
          <Droplets className="size-4" /> {t('Irrigate now')}
        </button>}
      </PageHeader>
      {mode === 'control' && <ReadOnlyNote text="The pulse schedule is set by engineers under Irrigation Configuration. Here you can start a one-off run and watch the system." />}
      {mode === 'configure' && <ReadOnlyNote text="Pulse schedule only. Operators start one-off runs from their Irrigation page. Changes apply to the simulated feed until devices are connected." />}

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="flex flex-col justify-between overflow-hidden rounded-md bg-forest text-ivory xl:col-span-8">
          <div className="flex items-center justify-between px-6 pt-5">
            <div>
              <p className="text-[12.5px] text-sage">{t('Process')}</p>
              <p className="display text-[22px]">{t(running ? (manual ? 'Manual irrigation running' : 'Scheduled pulse running') : 'Pump idle')}</p>
            </div>
            <span className={`rounded-full border px-2.5 py-1 text-[12px] ${running ? 'border-lime/40 text-lime' : 'border-white/15 text-sage'}`}>
              {running ? t('Flowing') : irr.mode === 'auto' ? t('Next pulse in {m} min', { m: Math.floor(minsToNext) }) : t('Manual mode')}
            </span>
          </div>
          <Process running={running} tankPct={tank} zones={planted} waterTemp={s?.waterTemp.value} />
          <dl className="grid grid-cols-2 border-t border-white/8 sm:grid-cols-4">
            {[
              ['Mode', t(irr.mode === 'auto' ? 'Automatic' : 'Manual only')],
              ['Next pulse', irr.mode === 'auto' ? fmtHM(nextStart / 60) : t('Not scheduled')],
              ['Pulse length', `${fmt(irr.durationSec / 60, 1)} ${t('min')}`],
              ['Daily pump time', `${irr.mode === 'auto' ? fmt(pumpMinutes / 60, 1) : 0} ${t('h')}`],
            ].map(([k, v], i) => (
              <div key={k} className={`px-6 py-4 ${i ? 'sm:border-l' : ''} ${i % 2 ? 'border-l' : ''} border-white/8`}>
                <dt className="text-[12px] text-sage">{t(k)}</dt>
                <dd className="num mt-1 text-[15px] font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {manual && (
            <div className="px-6 pb-5">
              <div className="h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-lime transition-[width] duration-500" style={{ width: `${manualPct * 100}%` }} /></div>
              <p className="mt-1.5 text-[12px] text-sage">{t('Demo run, shortened to {s} s. A real run lasts {m} min.', { s: DEMO_SECONDS, m: fmt(irr.durationSec / 60, 1) })}</p>
            </div>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line xl:col-span-4 xl:grid-cols-1">
          <Read k="Tank level" v={fmt(tank, 0)} u={`%, ${fmt((tank / 100) * irr.tankCapacityL, 0)} L`} tag={<SourceTag kind="simulated" />} status={tank < 30 ? <StatusMark status="warn" label={t('Refill soon')} /> : <StatusMark status="ok" label={t('Sufficient')} />} />
          <Read k="Water temperature" v={s ? fmt(s.waterTemp.value, 1) : '—'} u="°C" tag={<SourceTag kind="simulated" />} help={METRIC_META.waterTemp.help} status={s && <StatusMark status={rangeStatus(s.waterTemp.value, state.targets.waterTemp)} label={t('Target {a}–{b}', { a: state.targets.waterTemp.min, b: state.targets.waterTemp.max }) + ' °C'} />} />
          <Read k="Substrate moisture" v={s ? fmt(s.substrateMoisture.value, 0) : '—'} u="%" tag={<SourceTag kind="simulated" />} status={s && <StatusMark status={rangeStatus(s.substrateMoisture.value, state.targets.substrateMoisture)} label={t('Target {a}–{b}', { a: state.targets.substrateMoisture.min, b: state.targets.substrateMoisture.max }) + ' %'} />} />
          <Read k="Pump" v={t(running ? 'Running' : 'Idle')} serif tag={<SourceTag kind="simulated" />} status={<span className="text-[12px] text-ink-3">{irr.lastRunAt ? t('Last run {when}', { when: t(...timeAgo(irr.lastRunAt)).toLowerCase() }) : t('Last run never')}</span>} />
        </dl>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 rounded-md border border-line bg-paper p-5 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="display text-[20px]">{t('Schedule')}</h2>
            {canSet ? (
  <Segmented ariaLabel={t('Irrigation mode')} value={irr.mode} onChange={(m) => { dispatch({ type: 'irrigation', patch: { mode: m } }); toast({ tone: 'info', title: t(m === 'auto' ? 'Automatic schedule on' : 'Manual mode on'), body: m === 'auto' ? t('Pulsing every {m} min.', { m: irr.intervalMin }) : t('The pump only runs when you start it.') }) }}
              options={[{ value: 'auto', label: t('Automatic') }, { value: 'manual', label: t('Manual only') }]} />
            ) : <span className="text-[13px] text-ink-2">{t(irr.mode === 'auto' ? 'Automatic' : 'Manual only')}</span>}
          </div>
          {canSet ? (<>
          <Slider label={t('Interval between pulses')} unit="min" value={irr.intervalMin} min={15} max={360} step={15} onChange={(v) => dispatch({ type: 'irrigation', patch: { intervalMin: v } })}
            marks={[{ at: preset.irrigation.intervalMin, label: t('Preset') }]} />
          <Slider label={t('Pulse duration')} unit="min" value={irr.durationSec / 60} display={fmt(irr.durationSec / 60, 1)} min={0.5} max={30} step={0.5} onChange={(v) => dispatch({ type: 'irrigation', patch: { durationSec: Math.round(v * 60) } })} />
          <Slider label={t('Flow per zone manifold')} unit="L/min" value={irr.flowLpm} display={fmt(irr.flowLpm, 1)} min={1} max={10} step={0.5} onChange={(v) => dispatch({ type: 'irrigation', patch: { flowLpm: v } })}
            help="Measured flow at each zone's inlet manifold. Used to estimate water volume per pulse." />
          </>) : (
            <dl className="grid grid-cols-3 text-[12.5px]">
              <div><dt className="text-ink-3">{t('Interval between pulses')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{irr.intervalMin} {t('min')}</dd></div>
              <div><dt className="text-ink-3">{t('Pulse duration')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{fmt(irr.durationSec / 60, 1)} {t('min')}</dd></div>
              <div><dt className="text-ink-3">{t('Flow per zone manifold')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{fmt(irr.flowLpm, 1)} L/min</dd></div>
            </dl>
          )}
          <dl className="grid grid-cols-3 border-t border-line pt-4 text-[12.5px]">
            <div><dt className="text-ink-3">{t('Pulses per day')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{irr.mode === 'auto' ? runsPerDay : 0}</dd></div>
            <div><dt className="text-ink-3">{t('Pump time per day')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{`${irr.mode === 'auto' ? fmt(pumpMinutes / 60, 1) : 0} ${t('h')}`}</dd></div>
            <div><dt className="text-ink-3">{t('Volume per pulse')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{fmt(litersPerRun, 0)} L</dd></div>
          </dl>
          <p className="text-[12px] text-ink-3">{t('Recirculated volume returns to the reservoir; only uptake and evaporation are consumed.')}</p>
        </div>

        <div className="rounded-md border border-line bg-paper xl:col-span-5">
          <h2 className="display border-b border-line px-5 py-4 text-[20px]">{t('Upcoming pulses')}</h2>
          {irr.mode === 'manual' ? (
            <p className="px-5 py-8 text-[13px] text-ink-2">{t(canSet ? 'Automatic pulses are paused. Switch to Automatic, or use Irrigate now for a one-off run.' : 'Automatic pulses are paused.')}</p>
          ) : (
            <ol className="divide-y divide-line">
              {upcoming.map((m, i) => (
                <li key={i} className="flex items-center justify-between px-5 py-2.5 text-[13px]">
                  <span className="num font-medium">{fmtHM(m / 60)}</span>
                  <span className="num text-ink-3">{t('{end} end, {l} L', { end: fmtHM(m / 60 + irr.durationSec / 3600), l: fmt(litersPerRun, 0) })}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="rounded-md border border-line bg-paper p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-[20px]">{t('Water consumption, 14 days')}</h2>
          <span className="text-[12px] text-ink-3">{t('Net uptake, litres per day. Rises as the canopy grows.')}</span>
        </div>
        <DailyBars data={water.data} loading={water.loading} error={water.error} retry={water.retry} unit="L" name={t('Water used')} decimals={0} color={CHART.c3} />
      </section>

      {confirm && (
        <Confirm
          title={t('Start irrigation now?')}
          body={t('The pump will run for {m} min across {z} zones, about {l} L. Substrate is at {s} % against a {a}–{b} % target.', { m: fmt(irr.durationSec / 60, 1), z: planted.length, l: fmt(litersPerRun, 0), s: s ? fmt(s.substrateMoisture.value, 0) : '—', a: state.targets.substrateMoisture.min, b: state.targets.substrateMoisture.max })}
          confirmLabel={t('Start irrigation')}
          onCancel={() => setConfirm(false)}
          onConfirm={() => { setConfirm(false); setManual({ endsAt: Date.now() + DEMO_SECONDS * 1000 }); toast({ tone: 'info', title: t('Irrigation started'), body: t('Pump running. You can stay on this page to watch the flow.') }) }}
        />
      )}
    </div>
  )
}

function Read({ k, v, u, tag, status, help, serif }: { k: string; v: string; u?: string; tag: React.ReactNode; status: React.ReactNode; help?: string; serif?: boolean }) {
  const { t } = useT()
  return (
    <div className="bg-paper px-5 py-4">
      <div className="flex items-center justify-between"><dt className="flex items-center gap-1 text-[12px] text-ink-3">{t(k)}{help && <Tip text={help} />}</dt>{tag}</div>
      <dd className="mt-1.5"><span className={`display num leading-none ${serif ? 'text-[22px]' : 'text-[28px] font-[380]'}`}>{v}</span>{u && <span className="ml-1 text-[11.5px] text-ink-3">{u}</span>}</dd>
      <div className="mt-1">{status}</div>
    </div>
  )
}

/** Reservoir → pump → filter → zone manifolds → return. */
function Process({ running, tankPct, zones, waterTemp }: { running: boolean; tankPct: number; zones: string[]; waterTemp?: number }) {
  const W = 760, H = 290
  const fillH = 150 * (tankPct / 100)
  const zoneList = zones.slice(0, 8)
  const pipe = running ? '#9cc3e8' : '#3b5d4d'
  const { t } = useT()
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t(running ? 'Irrigation process. Tank {p} percent, pump running.' : 'Irrigation process. Tank {p} percent, pump idle.', { p: Math.round(tankPct) })}>
      {/* tank */}
      <g transform="translate(40 50)">
        <rect width={110} height={160} rx={6} fill="#1b372e" stroke="#4a6a5c" />
        <rect x={5} y={155 - fillH} width={100} height={fillH} rx={3} fill="#3168B8" fillOpacity={0.55} className="transition-all duration-700" />
        <line x1={5} x2={105} y1={155 - fillH} y2={155 - fillH} stroke="#9cc3e8" strokeOpacity={0.7} />
        <text x={55} y={-12} textAnchor="middle" fill="#a7b9a0" fontSize="12" fontFamily="Instrument Sans">{t('Reservoir')}</text>
        <text x={55} y={88} textAnchor="middle" fill="#F5F4ED" fontSize="26" fontFamily="Newsreader">{Math.round(tankPct)}%</text>
        {waterTemp != null && <text x={55} y={108} textAnchor="middle" fill="#a7b9a0" fontSize="11.5" fontFamily="Instrument Sans">{waterTemp.toFixed(1)} °C</text>}
      </g>
      {/* supply line */}
      <path d="M150 190 L230 190" stroke={pipe} strokeWidth={4} fill="none" />
      {running && <path d="M150 190 L230 190" stroke="#e8f2fb" strokeWidth={2} fill="none" className="flow-line" />}
      {/* pump */}
      <g transform="translate(255 190)">
        <circle r={24} fill="#1b372e" stroke={running ? '#D5E7A1' : '#4a6a5c'} strokeWidth={2} />
        <g className={running ? 'origin-center animate-spin' : ''} style={{ transformBox: 'fill-box', animationDuration: '1.2s' }}>
          {[0, 90, 180, 270].map((r) => <path key={r} d="M0 0 L0 -16 Q8 -12 6 -4 Z" fill={running ? '#D5E7A1' : '#6f8b7e'} transform={`rotate(${r})`} />)}
        </g>
        <text y={44} textAnchor="middle" fill="#a7b9a0" fontSize="12" fontFamily="Instrument Sans">{t('Pump')}</text>
      </g>
      {/* filter */}
      <path d="M279 190 L330 190 L330 60 L370 60" stroke={pipe} strokeWidth={4} fill="none" />
      {running && <path d="M279 190 L330 190 L330 60 L370 60" stroke="#e8f2fb" strokeWidth={2} fill="none" className="flow-line" />}
      <g transform="translate(300 120)">
        <rect x={18} y={-24} width={24} height={48} rx={4} fill="#24463a" stroke="#4a6a5c" />
        <text x={30} y={40} textAnchor="middle" fill="#a7b9a0" fontSize="11" fontFamily="Instrument Sans" transform="translate(-30 0)">{t('Filter')}</text>
      </g>
      {/* manifold + zones */}
      <path d={`M370 60 L${W - 40} 60`} stroke={pipe} strokeWidth={4} fill="none" />
      {running && <path d={`M370 60 L${W - 40} 60`} stroke="#e8f2fb" strokeWidth={2} fill="none" className="flow-line" />}
      {zoneList.map((z, i) => {
        const x = 390 + i * ((W - 430) / Math.max(1, zoneList.length - 1 || 1))
        return (
          <g key={z} transform={`translate(${x} 60)`}>
            <path d="M0 0 L0 50" stroke={pipe} strokeWidth={2.5} />
            {running && <path d="M0 0 L0 50" stroke="#e8f2fb" strokeWidth={1.5} className="flow-line" />}
            <rect x={-18} y={50} width={36} height={58} rx={3} fill="#24463a" stroke="#4a6a5c" />
            {[0, 1, 2].map((r) => <rect key={r} x={-12} y={58 + r * 16} width={24} height={4} rx={2} fill={running ? '#9cc3e8' : '#3b5d4d'} fillOpacity={running ? 0.7 : 1} />)}
            <text y={126} textAnchor="middle" fill="#F5F4ED" fontSize="11.5" fontWeight={600} fontFamily="Instrument Sans">{z}</text>
          </g>
        )
      })}
      {/* return */}
      <path d={`M${W - 40} 250 L95 250 L95 210`} stroke="#3b5d4d" strokeWidth={3} strokeDasharray={running ? undefined : '4 4'} fill="none" />
      {running && <path d={`M${W - 40} 250 L95 250 L95 210`} stroke="#9cc3e8" strokeOpacity={0.6} strokeWidth={1.5} fill="none" className="flow-line" />}
      <text x={(W + 95) / 2} y={272} textAnchor="middle" fill="#6f8b7e" fontSize="11" fontFamily="Instrument Sans">{t('Return line to reservoir')}</text>
    </svg>
  )
}
