import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, XAxis, YAxis } from 'recharts'
import type { MetricKey, PageKey } from '../domain/types'
import { useApp, useDerived } from '../store/AppStore'
import { useHistory } from '../store/useHistory'
import { useFacility, type ActiveAlert, type Severity } from '../store/useFacility'
import { METRIC_META, accumulatedDLI } from '../services/sensors'
import { FacilityTwin } from '../components/viz/FacilityTwin'
import { ScheduleBar } from '../components/viz/ScheduleBar'
import { Sparkline } from '../components/viz/small'
import { CHART } from '../components/viz/HistoryChart'
import { SourceTag, StatusMark, Tip } from '../components/ui/primitives'
import { SensorStatusMark } from '../components/SensorStatus'
import { SensorDrawer } from '../components/SensorDrawer'
import { fmt, fmtRange, isLitNow, targetFor } from '../lib/metrics'
import { addDays, cycleProgress, fmtDate, lightingEnergy, lightsEndTime, parseISODate, rangeStatus, referenceHeight, type Status } from '../lib/horticulture'
import { fansOn, isActive, lightsOn, plantsInZone, sensorKey, tierHeightM, zoneAdjust, zoneById } from '../lib/facility'
import { areaOf, cycleAt, plantedZones, rackOfZone } from '../lib/layout'
import { CropsOnRacks } from './overview/CropsOnRacks'
import { PhaseTimeline } from '../components/viz/PhaseTimeline'
import { timeAgo } from '../components/layout/Shell'
import { numLocale, useT } from '../i18n'

const STRIP: MetricKey[] = ['airTemp', 'humidity', 'co2', 'ppfd', 'dli', 'substrateMoisture', 'waterTemp']
const SEV_ICON = { critical: CircleAlert, warning: TriangleAlert, info: Info }
const SEV_TXT: Record<Severity, string> = { critical: 'text-crit', warning: 'text-warn', info: 'text-ink-3' }
const SEV_BAR: Record<Severity, string> = { critical: 'bg-crit', warning: 'bg-warn', info: 'bg-line-2' }

// ---------------------------------------------------------------------------
// Room conditions: one ruled strip, one column per measured quantity.

function Reading({ metric, sensorCount }: { metric: MetricKey; sensorCount: number }) {
  const { state, preset, live } = useApp()
  const { dli } = useDerived()
  const hist = useHistory(metric, '24h')
  const { t } = useT()
  const meta = METRIC_META[metric]
  const reading = live.snapshot?.[metric]
  const lit = isLitNow(state.lighting)
  const band = targetFor(metric, state.targets, state.lighting, preset)

  let value = reading?.value ?? null
  let status: Status = value == null ? 'idle' : rangeStatus(value, band)
  let note: string = sensorCount === 1 ? t('1 sensor') : t('{n} sensors', { n: sensorCount })
  let range = fmtRange(band, meta.decimals > 1 ? 1 : 0)
  if (metric === 'ppfd' && !lit) { status = 'idle'; range = t('{a}–{b} when lit', { a: preset.ppfd.min, b: preset.ppfd.max }); note = t('Dark period') }
  if (metric === 'dli') {
    value = state.lighting.on ? dli : 0
    status = rangeStatus(value, band)
    note = t('Calculated, {v} so far', { v: fmt(accumulatedDLI(state.lighting, new Date()), 1) })
  }
  if (metric === 'airTemp') note = t(lit ? 'Day target' : 'Night target')

  return (
    <div className="flex min-w-0 flex-col px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1 text-[12px] font-medium text-ink-2"><span className="truncate">{t(meta.label)}</span><Tip text={meta.help} /></span>
        {reading?.quality === 'stale' && metric !== 'dli' && <SourceTag kind="stale" />}
      </div>
      <p className="mt-2.5 flex items-baseline gap-1">
        <span className="display num text-[26px] leading-none text-ink">{value == null ? '—' : fmt(value, meta.decimals)}</span>
        <span className="text-[11.5px] text-ink-3">{meta.unit}</span>
      </p>
      <Sparkline className="mt-3" height={30} data={hist.data ?? []} band={metric === 'ppfd' || metric === 'dli' ? undefined : band} />
      <p className="mt-2 text-[11.5px] text-ink-3">{t('Target')} <span className="num text-ink-2">{range}</span></p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <StatusMark status={status} />
        <span className="truncate text-[11px] text-ink-3">{note}</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------

export default function Overview({ go }: { go: (p: PageKey) => void }) {
  const { state, cycle, preset, live, zones, presetOf, sensors: defs, actuators, actuatorsSample, sensorsSample } = useApp()
  const { progress, dli } = useDerived()
  const { sensors, alerts, lit } = useFacility()
  const { t } = useT()
  const twinRef = useRef<HTMLDivElement>(null)
  // Racks wrap onto rows (top to bottom) so each stays at least ~190 px wide.
  const rowsRef = useRef<HTMLDivElement>(null)
  const [rowWidth, setRowWidth] = useState(900)
  useEffect(() => {
    const el = rowsRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setRowWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const fit = Math.max(1, Math.min(state.layout.length, Math.floor((rowWidth - 60) / 190)))
  const perRow = Math.ceil(state.layout.length / Math.ceil(state.layout.length / fit)) // balance the rows
  const rows = Array.from({ length: Math.ceil(state.layout.length / perRow) }, (_, i) => state.layout.slice(i * perRow, (i + 1) * perRow))
  const maxTiers = Math.max(...state.layout.map((r) => r.tiers))
  const firstAlertZone = alerts.find((a) => a.zoneId && isActive(state.cycles, a.zoneId))?.zoneId
  const [picked, setZoneId] = useState<string>(() => firstAlertZone ?? cycle.zoneIds[0] ?? zones[0].id)
  // The picked tier can disappear when the layout changes.
  const zoneId = zones.some((z) => z.id === picked) ? picked : zones[0].id
  const [sensorOpen, setSensorOpen] = useState<string | null>(null)
  const pumpRunning = false
  const planted = plantedZones(state.cycles)
  const sites = zones.filter((z) => planted.includes(z.id)).reduce((n, z) => n + z.capacity, 0)
  const totalPlants = state.cycles.reduce((n, c) => n + c.plantCount, 0)
  const totalYieldKg = state.cycles.reduce((n, c) => n + (c.plantCount * presetOf(c).yieldPerPlantG) / 1000, 0)
  const many = state.cycles.length > 1
  const idle = state.cycles.length === 0
  const zoneAlerts = useMemo(() => {
    const m: Record<string, Severity> = {}
    for (const a of alerts) if (a.zoneId && (!m[a.zoneId] || a.severity === 'critical')) m[a.zoneId] = a.severity
    return m
  }, [alerts])
  const sensorCount = (m: MetricKey) => defs.filter((s) => s.metric === m).length
  const openSensor = sensors.find((s) => sensorKey(s.def) === sensorOpen)

  const focusAlert = (a: ActiveAlert) => {
    if (a.zoneId) { setZoneId(a.zoneId); twinRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
    else go(a.page)
  }

  const facts: [string, string, string][] = [
    [t('Days after planting'), t('{a} of {b}', { a: progress.dap, b: progress.totalDays }), t('{p}% of the cycle', { p: Math.round(progress.pct) })],
    [t('Growth stage'), t(progress.phase.label), t('day {a} of {b}', { a: progress.dayInPhase, b: progress.phase.days })],
    [t('Harvest window'), t('{a} to {b}', { a: fmtDate(progress.harvestStart, { day: 'numeric', month: 'short' }), b: fmtDate(progress.harvestEnd, { day: 'numeric', month: 'short' }) }),
      progress.daysToHarvest ? t('in {n} days', { n: progress.daysToHarvest }) : t('Harvest window open')],
    [t('Plants cultivated'), totalPlants.toLocaleString(numLocale()), many ? t('{z} zones, {s} sites, {c} crops', { z: planted.length, s: sites, c: state.cycles.length }) : t('{z} zones, {s} sites', { z: planted.length, s: sites })],
    [t('Expected yield'), `${fmt(totalYieldKg, 0)} kg`, many ? t('All crops on the racks') : t('{g} g per plant', { g: preset.yieldPerPlantG })],
    [t('Light window'), `${state.lighting.startTime}–${lightsEndTime(state.lighting)}`, t('{h} h, DLI {d}', { h: state.lighting.photoperiod, d: fmt(dli, 1) })],
  ]

  return (
    <div className="space-y-10">
      {/* 1–2. Cycle and species */}
      <section className="grid grid-cols-1 gap-x-10 gap-y-6 border-b border-line pb-7 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <p className="text-[12.5px] text-ink-3">{idle ? t('Nothing planted. Room settings follow the last crop') : t(many ? 'Leading crop, sets the room climate. Planted {date}' : 'Current growing cycle, planted {date}', { date: fmtDate(cycle.plantingDate) })}</p>
          <h1 className="display mt-1 text-[40px] font-[400] leading-[1.05] text-ink">{t(preset.commonName)}</h1>
          <p className="display mt-1 text-[15px] italic text-ink-3">{preset.scientificName}, {preset.family}</p>
          {!idle && <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-ink-2"><b className="font-semibold text-ink">{t('{p} phase', { p: progress.phase.label })}.</b> {t(progress.phase.note)}</p>}
        </div>
        {!idle && <><dl className="grid grid-cols-2 border-l-0 border-line sm:grid-cols-3 xl:col-span-8">
          {facts.map(([k, v, sub], i) => (
            <div key={k} className={`border-line py-3 pr-4 ${i % 3 ? 'sm:border-l sm:pl-5' : ''} ${i % 2 ? 'max-sm:border-l max-sm:pl-4' : ''} ${i >= 3 ? 'sm:border-t' : ''} ${i >= 2 ? 'max-sm:border-t' : ''}`}>
              <dt className="k">{k}</dt>
              <dd className="num mt-1 text-[19px] font-semibold leading-tight text-ink">{v}</dd>
              <dd className="mt-0.5 text-[12px] text-ink-2">{sub}</dd>
            </div>
          ))}
        </dl>
        <div className="xl:col-span-12">
          <PhaseTimeline preset={preset} progress={progress} plantingDate={cycle.plantingDate} />
        </div></>}
      </section>

      <CropsOnRacks go={go} onZone={(z) => { setZoneId(z); twinRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }} />

      {/* 3. Room conditions */}
      <section aria-labelledby="cond-h">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="cond-h" className="flex items-center gap-2.5 display text-[22px] font-[440]">{t('Room conditions')} <SourceTag kind="simulated" /></h2>
            <p className="text-[12.5px] text-ink-3">{t('Room averages from {n} simulated sensors, refreshed every {s} s. Shaded bands are the targets in force.', { n: defs.length, s: state.settings.pollSeconds })}</p>
          </div>
          <button className="flex items-center gap-1 text-[12.5px] font-medium text-botanical hover:underline" onClick={() => go('environment')}>{t('All {n} sensors', { n: defs.length })} <ArrowUpRight className="size-3.5" /></button>
        </div>
        <div className="grid grid-cols-2 border-y border-line bg-paper sm:grid-cols-4 xl:grid-cols-7 [&>*]:border-line max-xl:[&>*]:border-b [&>*:not(:first-child)]:border-l">
          {STRIP.map((m) => <Reading key={m} metric={m} sensorCount={m === 'dli' ? sensorCount('ppfd') : sensorCount(m)} />)}
        </div>
      </section>

      {/* 4. Racks */}
      <section aria-labelledby="rack-h" className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div ref={twinRef} className={`flex min-w-0 flex-col overflow-hidden rounded-[3px] bg-forest text-ivory ${state.layout.length > 3 ? 'xl:col-span-12' : 'xl:col-span-8'}`}>
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/8 px-5 py-4">
            <div>
              <h2 id="rack-h" className="display text-[20px] font-[420]">{t('Growing room, rack elevation')}</h2>
              <p className="text-[12px] text-sage">{t('Select a tray to inspect its zone. {a} of {b} zones planted.', { a: planted.length, b: zones.length })}</p>
              {(sensorsSample || actuatorsSample) && <p className="text-[12px] text-amber">{t('The sensors, lights, fans and pumps shown are a sample kit until you add your own on the Sensors and Actuators pages.')}</p>}
            </div>
            <Legend />
          </div>
          <div ref={rowsRef} className="space-y-2 px-3 pb-2 pt-4">
            {rows.map((row) => (
              <FacilityTwin key={row.map((r) => r.id).join()} layout={row} columns={perRow} tierCount={maxTiers} zones={zones} cycles={state.cycles} presetOf={presetOf} growthOf={(c) => cycleProgress(c, presetOf(c)).pct / 100}
                lit={lit} lightsEnabled={state.lighting.on} pumpRunning={pumpRunning} sensors={sensors} actuators={actuators} zoneAlerts={zoneAlerts} selected={zoneId} onSelect={setZoneId} />
            ))}
          </div>
          <RackTotals sensors={sensors} />
        </div>
        <ZoneInspector zoneId={zoneId} go={go} onSensor={setSensorOpen} sensors={sensors} />
      </section>

      {/* 5–6. Lighting status and alerts */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <LightingStatus go={go} />
        <div className="xl:col-span-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="display text-[20px] font-[440]">{t('Active alerts')}</h2>
            <span className="text-[12px] text-ink-3">{alerts.length ? t('{n} open', { n: alerts.length }) : ''}</span>
          </div>
          {alerts.length === 0 ? (
            <p className="border-y border-line py-6 text-[13px] text-ink-2">{t('All sensors are reporting inside their target ranges.')}</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {alerts.slice(0, 5).map((a) => {
                const Icon = SEV_ICON[a.severity]
                return (
                  <li key={a.id} className="relative">
                    <span className={`absolute inset-y-2 left-0 w-[3px] ${SEV_BAR[a.severity]}`} />
                    <button className="flex w-full gap-3 py-3 pl-4 pr-1 text-left hover:bg-paper" onClick={() => focusAlert(a)}>
                      <Icon className={`mt-0.5 size-4 shrink-0 ${SEV_TXT[a.severity]}`} />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-ink">{t(a.title, a.vars)}</span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">{t(a.detail, a.vars)}</span>
                        <span className="mt-1 block text-[11.5px] font-medium text-botanical">{a.zoneId ? t('Show zone {z}', { z: a.zoneId }) : t('Open {p}', { p: a.page === 'settings' ? 'System Settings' : a.page === 'lighting' ? 'Lighting Control' : a.page === 'irrigation' ? 'Irrigation System' : 'Growing Environment' })}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {/* 7. Growth */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {idle ? <div className="xl:col-span-8" /> : <GrowthSummary go={go} />}
        <div className="xl:col-span-4">
          <h2 className="display mb-3 text-[20px] font-[440]">{t('Recent activity')}</h2>
          <ul className="divide-y divide-line border-y border-line">
            {state.notices.slice(0, 4).map((n) => (
              <li key={n.id} className="py-2.5">
                <p className="text-[13px] font-medium">{t(n.title, n.vars)}</p>
                <p className="text-[11.5px] text-ink-3">{t(...timeAgo(n.at))}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {openSensor && <SensorDrawer sensor={openSensor} all={sensors} onClose={() => setSensorOpen(null)} onOpen={setSensorOpen} />}
      {live.connection === 'offline' && <span className="sr-only" role="status">{t('Gateway offline')}</span>}
    </div>
  )
}

function RackTotals({ sensors }: { sensors: ReturnType<typeof useFacility>['sensors'] }) {
  const { state, zones: all, actuators } = useApp()
  const { t } = useT()
  const lit = isLitNow(state.lighting)
  return (
    <dl className="-ml-px mt-auto grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
      {state.layout.map(({ id: r }) => {
        const zones = plantedZones(state.cycles).filter((z) => rackOfZone(z) === r)
        const plants = zones.reduce((s, z) => s + plantsInZone(cycleAt(state.cycles, z), z), 0)
        const watts = lit ? (state.lighting.ppfd * areaOf(all, zones.filter((z) => lightsOn(actuators, z).length))) / state.lighting.efficacy : 0
        const rs = sensors.filter((s) => s.def.zoneId && rackOfZone(s.def.zoneId) === r)
        const bad = rs.filter((s) => s.status === 'warning' || s.status === 'critical' || s.status === 'offline').length
        return (
          <div key={r} className="border-l border-t border-white/8 px-5 py-3.5">
            <dt className="text-[12px] text-sage">{t('Rack {rack}', { rack: r })}</dt>
            <dd className="num mt-1 text-[15px] font-semibold text-ivory">{zones.length ? t('{n} plants', { n: plants }) : t('Idle')}</dd>
            <dd className="num mt-0.5 text-[11.5px] text-sage">{t('LED load {w} W', { w: fmt(watts, 0) })}</dd>
            <dd className={`mt-0.5 text-[11.5px] ${bad ? 'text-amber' : 'text-sage'}`}>{bad ? t('{a} of {b} sensors need attention', { a: bad, b: rs.length }) : t('{n} sensors normal or standby', { n: rs.length })}</dd>
          </div>
        )
      })}
    </dl>
  )
}

function Legend() {
  const { t } = useT()
  const item = (sw: React.ReactNode, label: string) => <span className="flex items-center gap-1.5">{sw}{label}</span>
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-sage">
      {item(<span className="h-1 w-4 rounded-[1px] bg-[#f4f7e4]" />, t('LED on'))}
      {item(<span className="h-1 w-4 rounded-[1px] bg-[#2c4a3e] ring-1 ring-white/15" />, t('LED off'))}
      {item(<span className="size-2 rounded-[1px] bg-[#8fbf7a]" />, t('Sensor'))}
      {item(<span className="size-2.5 rounded-full ring-1 ring-[#9fb8a8]" />, t('Fan'))}
      {item(<span className="size-2 rounded-[1px] bg-[#8b938e]" />, t('Offline'))}
      {item(<span className="h-[2px] w-4 bg-[#3168B8]" />, t('Nutrient line'))}
    </div>
  )
}

// ---------------------------------------------------------------------------

function ZoneInspector({ zoneId, go, onSensor, sensors }: { zoneId: string; go: (p: PageKey) => void; onSensor: (k: string) => void; sensors: ReturnType<typeof useFacility>['sensors'] }) {
  const { state, preset: leadPreset, live, zones, presetOf, actuators } = useApp()
  const { t } = useT()
  const zone = zoneById(zones, zoneId)!
  const cycle = cycleAt(state.cycles, zone.id)
  const active = !!cycle
  const preset = cycle ? presetOf(cycle) : leadPreset
  const progress = cycleProgress(cycle ?? { plantingDate: new Date().toISOString().slice(0, 10) }, preset)
  const plants = plantsInZone(cycle, zone.id)
  const lit = isLitNow(state.lighting)
  const snap = live.snapshot
  const mine = sensors.filter((s) => s.def.zoneId === zone.id)
  const rackSensors = sensors.filter((s) => s.def.zoneId && rackOfZone(s.def.zoneId) === zone.rack)
  const lights = lightsOn(actuators, zone.id)
  const fans = fansOn(actuators, zone.id)
  const watts = active && lit && lights.length ? (state.lighting.ppfd * zone.areaM2) / state.lighting.efficacy : 0
  const rows: MetricKey[] = ['airTemp', 'humidity', 'co2', 'ppfd', 'substrateMoisture', 'airflow']

  return (
    <aside className={`flex flex-col border-y border-line ${state.layout.length > 3 ? "xl:col-span-12" : "xl:col-span-4"}`} aria-live="polite">
      <div className="flex items-start justify-between gap-3 border-b border-line py-4">
        <div>
          <h2 className="tech text-[22px] leading-none text-ink">{t('Zone {id}', { id: zone.id })}</h2>
          <p className="mt-1.5 text-[12.5px] text-ink-2">{t('Rack {r}, tier {l}, deck at {h} m', { r: zone.rack, l: zone.level, h: fmt(tierHeightM(zone.level), 2) })}</p>
        </div>
        <span className={`rounded-[2px] px-2 py-0.5 text-[11.5px] font-semibold ${active ? 'bg-lime text-forest' : 'bg-line text-ink-2'}`}>{t(active ? 'Active' : 'Idle')}</span>
      </div>

      {active ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-line py-4 text-[12.5px]">
          <div><dt className="k">{t('Crop')}</dt><dd className="mt-0.5 font-semibold">{t(preset.commonName)}</dd></div>
          <div><dt className="k">{t('Stage')}</dt><dd className="mt-0.5 font-semibold">{t('{p}, day {d}', { p: progress.phase.label, d: progress.dap })}</dd></div>
          <div><dt className="k">{t('Planted')}</dt><dd className="num mt-0.5 font-semibold">{fmtDate(cycle!.plantingDate, { day: 'numeric', month: 'short' })}</dd></div>
          <div><dt className="k">{t('Harvest window')}</dt><dd className="num mt-0.5 font-semibold">{progress.daysToHarvest ? t('in {n} days', { n: progress.daysToHarvest }) : t('Harvest window open')}</dd></div>
          <div className="col-span-2">
            <dt className="k flex justify-between"><span>{t('Plant sites used')}</span><span className="num text-ink-2">{plants} / {zone.capacity}</span></dt>
            <dd className="mt-1.5 h-1.5 bg-line"><div className="h-full bg-botanical" style={{ width: `${(plants / zone.capacity) * 100}%` }} /></dd>
          </div>
          <div><dt className="k">{t('Canopy area')}</dt><dd className="num mt-0.5 font-semibold">{fmt(zone.areaM2, 1)} m²</dd></div>
          <div><dt className="k">{t('Density')}</dt><dd className="num mt-0.5 font-semibold">{t('{n} plants/m²', { n: fmt(plants / zone.areaM2, 0) })}</dd></div>
        </dl>
      ) : (
        <div className="border-b border-line py-4 text-[12.5px] text-ink-2">
          <p>{t('No crop in this zone. Its LED bar and irrigation branch are idle.')}</p>
          <button className="mt-2 font-medium text-botanical hover:underline" onClick={() => go('library')}>{t('Plan a cycle in the plant library')}</button>
        </div>
      )}

      <div className="border-b border-line py-3">
        <h3 className="mb-1.5 flex items-center justify-between text-[12.5px] font-semibold">{t('Conditions at this tray')} <SourceTag kind="simulated" /></h3>
        <table className="w-full text-[12.5px]">
          <tbody className="divide-y divide-line">
            {rows.map((m) => {
              const meta = METRIC_META[m]
              const room = snap?.[m]
              const v = room ? zoneAdjust(m, room.value, zone, active) : null
              const band = targetFor(m, state.targets, state.lighting, leadPreset)
              const idle = v == null || (m === 'ppfd' && (!active || !lit))
              const st: Status = idle || v == null ? 'idle' : rangeStatus(v, band)
              return (
                <tr key={m}>
                  <td className="py-1.5 text-ink-2">{t(meta.label)}</td>
                  <td className="num py-1.5 text-right font-semibold">{v == null ? '—' : fmt(v, meta.decimals)} <span className="font-normal text-ink-3">{meta.unit}</span></td>
                  <td className="w-6 py-1.5 pl-2 text-right"><span className={`inline-block size-2 rounded-full ${st === 'ok' ? 'bg-ok' : st === 'warn' ? 'bg-warn' : st === 'crit' ? 'bg-crit' : 'bg-line-2'}`} title={t(st === 'ok' ? 'In range' : st === 'warn' ? 'Drifting' : st === 'crit' ? 'Out of range' : 'Idle')} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-line py-4 text-[12.5px]">
        <div><dt className="k">{t('LED bar')}</dt><dd className="mt-0.5 font-semibold">{!lights.length ? t('No light on this tier') : !active ? t('Idle') : !state.lighting.on ? t('Switched off') : lit ? t('On, {p} µmol/m²/s', { p: state.lighting.ppfd }) : t('Dark period')}</dd></div>
        <div><dt className="k">{t('Fixture load')}</dt><dd className="num mt-0.5 font-semibold">{fmt(watts, 0)} W</dd></div>
        <div><dt className="k">{t('Schedule')}</dt><dd className="num mt-0.5 font-semibold">{active ? `${state.lighting.startTime}–${lightsEndTime(state.lighting)}` : '—'}</dd></div>
        <div><dt className="k">{t('Spectrum')}</dt><dd className="num mt-0.5 font-semibold">{t('B {b} / R {r} / FR {f}', { b: state.lighting.spectrum.blue, r: state.lighting.spectrum.red, f: state.lighting.spectrum.farRed })}</dd></div>
        <div className="col-span-2"><dt className="k">{t('Lights and fans here')}</dt><dd className="mt-0.5 font-semibold">{[...lights, ...fans].map((a) => a.id).join(', ') || t('None')}</dd></div>
      </dl>

      <div className="py-3">
        <h3 className="mb-1 text-[12.5px] font-semibold">{mine.length ? t('Sensors in this zone') : t('Nearest sensors on rack {r}', { r: zone.rack })}</h3>
        <ul className="divide-y divide-line text-[12.5px]">
          {(mine.length ? mine : rackSensors.slice(0, 3)).map((s) => (
            <li key={sensorKey(s.def)}>
              <button className="grid w-full grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-2 py-1.5 text-left hover:bg-paper" onClick={() => onSensor(sensorKey(s.def))}>
                <span className="tech">{s.def.id}</span>
                <span className="truncate text-ink-2">{t(METRIC_META[s.def.metric].label)}</span>
                <SensorStatusMark status={s.status} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}

// ---------------------------------------------------------------------------

function LightingStatus({ go }: { go: (p: PageKey) => void }) {
  const { state, live, zones } = useApp()
  const { dli } = useDerived()
  const { t } = useT()
  const l = state.lighting
  const lit = isLitNow(l)
  const area = areaOf(zones, plantedZones(state.cycles))
  const energy = lightingEnergy(l, area)
  const delivered = accumulatedDLI(l, new Date())
  const measured = live.snapshot?.ppfd.value
  const cells: [string, string, string?][] = [
    [t('Fixtures'), !l.on ? t('Switched off') : lit ? t('On until {t}', { t: lightsEndTime(l) }) : t('Off until {t}', { t: l.startTime })],
    [t('PPFD setpoint'), `${l.ppfd}`, 'µmol/m²/s'],
    [t('PPFD at canopy'), measured != null && lit ? fmt(measured, 0) : '—', 'µmol/m²/s'],
    [t('DLI delivered'), `${fmt(delivered, 1)} / ${fmt(dli, 1)}`, 'mol/m²'],
    [t('Fixture load'), fmt(energy.watts / 1000, 2), 'kW'],
  ]
  return (
    <div className="xl:col-span-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="display text-[20px] font-[440]">{t('Lighting and irrigation, today')}</h2>
        <button className="flex items-center gap-1 text-[12.5px] font-medium text-botanical hover:underline" onClick={() => go('lighting')}>{t('Edit schedule')} <ArrowUpRight className="size-3.5" /></button>
      </div>
      <dl className="grid grid-cols-2 border-y border-line sm:grid-cols-5">
        {cells.map(([k, v, u], i) => (
          <div key={k} className={`py-3 pr-3 ${i ? 'sm:border-l sm:border-line sm:pl-4' : ''} max-sm:[&:nth-child(even)]:border-l max-sm:[&:nth-child(even)]:pl-3 max-sm:border-line`}>
            <dt className="k">{k}</dt>
            <dd className="mt-1 text-[15px] font-semibold"><span className="num">{v}</span>{u && <span className="ml-1 text-[11px] font-normal text-ink-3">{u}</span>}</dd>
          </div>
        ))}
      </dl>
      <div className="pt-5">
        <ScheduleBar lighting={l} irrigation={state.irrigation} />
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-2">
          <span className="flex items-center gap-2"><span className="h-2.5 w-4 bg-lime" /> {t('Photoperiod {h} h', { h: l.photoperiod })}</span>
          <span className="flex items-center gap-2"><span className="h-3 w-[3px] bg-c3/75" /> {state.irrigation.mode === 'auto' ? t('Irrigation every {i} min for {d} min', { i: state.irrigation.intervalMin, d: Math.round(state.irrigation.durationSec / 60) }) : t('Irrigation on manual control')}</span>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------

function GrowthSummary({ go }: { go: (p: PageKey) => void }) {
  const { cycle, preset } = useApp()
  const { progress } = useDerived()
  const { t } = useT()
  const curve = useMemo(() => Array.from({ length: progress.totalDays + 1 }, (_, d) => ({ dap: d, ref: referenceHeight(preset, d, progress.totalDays) })), [preset, progress.totalDays])
  const points = cycle.observations.filter((o) => o.heightCm != null).map((o) => ({ dap: o.dap, obs: o.heightCm! }))
  const last = cycle.observations[cycle.observations.length - 1]
  const delta = last?.heightCm != null ? last.heightCm - referenceHeight(preset, last.dap, progress.totalDays) : null
  const next = progress.phaseIndex < preset.phases.length - 1 ? progress.phaseIndex + 1 : null
  return (
    <div className="xl:col-span-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="display text-[20px] font-[440]">{t('Growth progress')}</h2>
        <button className="flex items-center gap-1 text-[12.5px] font-medium text-botanical hover:underline" onClick={() => go('growth')}>{t('Growth log')} <ArrowUpRight className="size-3.5" /></button>
      </div>
      <div className="grid border-y border-line sm:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="h-[190px] py-3 pr-2">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={curve} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="dap" type="number" domain={[0, progress.totalDays]} tickLine={false} axisLine={{ stroke: CHART.grid }} tickFormatter={(d) => t('Day {d}', { d })} minTickGap={36} />
              <YAxis tickLine={false} axisLine={false} width={44} unit=" cm" />
              <ReferenceLine x={progress.dap} stroke="#202824" strokeDasharray="3 3" />
              <Line dataKey="ref" name={t('Reference')} stroke={CHART.c2} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
              <Scatter data={points} dataKey="obs" name={t('Observed')} fill={CHART.c1} line={{ stroke: CHART.c1, strokeWidth: 2 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <dl className="space-y-3 border-line py-4 text-[12.5px] sm:border-l sm:pl-5">
          <div>
            <dt className="k">{t('Latest observation')}</dt>
            <dd className="mt-0.5 text-ink">{last ? <><b className="num font-semibold">{t('Day {d}', { d: last.dap })}</b>{last.heightCm != null && <>, <span className="num">{fmt(last.heightCm, 1)} cm</span></>}</> : t('No observations yet')}</dd>
            {last?.note && <dd className="mt-0.5 text-ink-2">{t(last.note)}</dd>}
          </div>
          {delta != null && (
            <div><dt className="k">{t('Against reference curve')}</dt><dd className="num mt-0.5 font-semibold">{delta >= 0 ? '+' : '−'}{fmt(Math.abs(delta), 1)} cm</dd></div>
          )}
          {next != null && (
            <div><dt className="k">{t('{p} begins', { p: preset.phases[next].label })}</dt><dd className="num mt-0.5 font-semibold">{fmtDate(addDays(parseISODate(cycle.plantingDate), progress.phaseStarts[next]), { day: 'numeric', month: 'short' })}</dd></div>
          )}
        </dl>
      </div>
    </div>
  )
}
