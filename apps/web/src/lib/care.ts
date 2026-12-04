import type { CareRecord, GardenCycle } from '../domain/grower'
import type { PlantPreset } from '../domain/types'
import { addDays, daysBetween, parseISODate, suggestedProfile, toISODate } from './horticulture'

export type ReminderKind = 'water' | 'feed' | 'light' | 'check' | 'harvest'

/**
 * A care reminder generated from a cycle's plant preset. Its key
 * (`<kind>:<yyyy-mm-dd>`) is stable, so a completion stored on the server
 * matches the same reminder on every device.
 */
export interface Reminder {
  cycleId: string
  key: string
  kind: ReminderKind
  due: string // yyyy-mm-dd
  /** English template and its values, translated at render time. */
  title: string
  detail: string
  vars: Record<string, string | number>
}

const WATER_EVERY = 2
const CHECK_EVERY = 7
const FEED_EVERY = 7

/** Reminders for one cycle whose due date falls in [from, to] (inclusive, yyyy-mm-dd). */
export function remindersFor(cycle: GardenCycle, preset: PlantPreset, from: string, to: string): Reminder[] {
  if (cycle.status !== 'active') return []
  const planted = parseISODate(cycle.plantingDate)
  const starts: number[] = []
  let acc = 0
  for (const p of preset.phases) { starts.push(acc); acc += p.days }
  const total = acc
  const harvestDap = starts[starts.length - 1]
  const vegDap = starts[Math.min(2, starts.length - 1)]
  const a = Math.max(0, daysBetween(planted, parseISODate(from)))
  const b = Math.min(total, daysBetween(planted, parseISODate(to)))
  const out: Reminder[] = []
  const add = (kind: ReminderKind, dap: number, title: string, detail: string, vars: Reminder['vars'] = {}) => {
    const due = toISODate(addDays(planted, dap))
    out.push({ cycleId: cycle.id, key: `${kind}:${due}`, kind, due, title, detail, vars })
  }

  for (let d = a; d <= b; d++) {
    // Phase changes: the light recipe changes with them.
    const phaseIndex = starts.indexOf(d)
    if (phaseIndex > 0 && phaseIndex < starts.length - 1) {
      const profile = suggestedProfile(preset, phaseIndex)
      const prev = suggestedProfile(preset, phaseIndex - 1)
      if (profile !== prev) {
        const r = preset.light[profile] ?? preset.light.vegetative
        add('light', d, 'Adjust the light for {phase}', '{ppfd} µmol/m²/s for {h} hours a day.', { phase: preset.phases[phaseIndex].label, ppfd: r.ppfd, h: r.photoperiod })
      }
    }
    if (d === harvestDap) add('harvest', d, 'Harvest window opens', 'About {g} g per plant. Pick within {n} days.', { g: preset.yieldPerPlantG, n: preset.phases[preset.phases.length - 1].days })
    if (d % WATER_EVERY === 0 && d < total) add('water', d, 'Check water', 'Keep the growing medium at {a}–{b} % moisture and water at {c}–{d} °C.', { a: preset.substrateMoisture.min, b: preset.substrateMoisture.max, c: preset.waterTemp.min, d: preset.waterTemp.max })
    if (d >= vegDap && d < harvestDap && (d - vegDap) % FEED_EVERY === 0) add('feed', d, 'Feed nutrients', 'Mix to EC {a}–{b} mS/cm and pH {c}–{d}.', { a: preset.ec.min, b: preset.ec.max, c: preset.ph.min, d: preset.ph.max })
    if (d > 0 && d % CHECK_EVERY === 0 && d < total) add('check', d, 'Weekly check-up', 'Measure height, count leaves and look under the leaves for pests.')
  }
  return out
}

export interface CareItem {
  key: string // unique in the list
  cycleId: string
  due: string
  kind: ReminderKind | 'custom'
  title: string
  detail?: string
  vars: Record<string, string | number>
  done: boolean
  /** The stored row: a completion or a custom task. */
  record?: CareRecord
}

/** Reminders merged with completions and custom tasks, in due order. */
export function careList(
  cycles: GardenCycle[], care: CareRecord[], presetOf: (c: GardenCycle) => PlantPreset, from: string, to: string,
): CareItem[] {
  const done = new Map(care.filter((r) => r.taskKey !== 'custom').map((r) => [`${r.cycleId}|${r.taskKey}`, r]))
  const active = new Set(cycles.filter((c) => c.status === 'active').map((c) => c.id))
  const items: CareItem[] = cycles.flatMap((c) => remindersFor(c, presetOf(c), from, to)).map((r) => {
    const rec = done.get(`${r.cycleId}|${r.key}`)
    return { key: `${r.cycleId}|${r.key}`, cycleId: r.cycleId, due: r.due, kind: r.kind, title: r.title, detail: r.detail, vars: r.vars, done: !!rec, record: rec }
  })
  for (const r of care) {
    if (r.taskKey !== 'custom' || !active.has(r.cycleId) || r.dueOn < from || r.dueOn > to) continue
    items.push({ key: r.id, cycleId: r.cycleId, due: r.dueOn, kind: 'custom', title: r.title ?? '', vars: {}, done: !!r.doneAt, record: r })
  }
  const order: Record<CareItem['kind'], number> = { harvest: 0, light: 1, feed: 2, water: 3, check: 4, custom: 5 }
  return items.sort((x, y) => x.due.localeCompare(y.due) || order[x.kind] - order[y.kind])
}
