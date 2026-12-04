import type { EnvironmentTargets, LightingConfig, MetricKey, PlantPreset, Range } from '../domain/types'
import { isInPhotoperiod } from './horticulture'
import { numLocale } from '../i18n'

export const isLitNow = (l: LightingConfig, now = new Date()) => l.on && isInPhotoperiod(l, now.getHours() + now.getMinutes() / 60)

/** Recommended band for a metric right now (day/night aware). */
export function targetFor(metric: MetricKey, t: EnvironmentTargets, l: LightingConfig, p: PlantPreset, now = new Date()): Range {
  const lit = isLitNow(l, now)
  switch (metric) {
    case 'airTemp': return lit ? t.tempDay : t.tempNight
    case 'humidity': return t.humidity
    case 'co2': return t.co2
    case 'ppfd': return lit ? { min: p.ppfd.min, max: p.ppfd.max } : { min: 0, max: 0 }
    case 'dli': return { min: p.dli.min, max: p.dli.max }
    case 'substrateMoisture': return t.substrateMoisture
    case 'waterTemp': return t.waterTemp
    case 'tankLevel': return { min: 30, max: 100 }
    case 'airflow': return { min: 0.3, max: 0.5 }
  }
}

/** Fixed display scales so gauges stay comparable across crops. */
export const SCALE: Record<MetricKey, Range> = {
  airTemp: { min: 10, max: 32 },
  humidity: { min: 30, max: 95 },
  co2: { min: 300, max: 1600 },
  ppfd: { min: 0, max: 600 },
  dli: { min: 0, max: 30 },
  substrateMoisture: { min: 30, max: 100 },
  waterTemp: { min: 12, max: 30 },
  tankLevel: { min: 0, max: 100 },
  airflow: { min: 0, max: 1 },
}

export const fmt = (v: number, d: number) => v.toLocaleString(numLocale(), { minimumFractionDigits: d, maximumFractionDigits: d })
export const fmtRange = (r: Range, d = 0) => `${fmt(r.min, d)}–${fmt(r.max, d)}`
