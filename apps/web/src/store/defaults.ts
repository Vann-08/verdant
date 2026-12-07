import type { EnvironmentTargets, GrowingCycle, IrrigationConfig, LightingConfig, PlantPreset, Settings } from '../domain/types'
import { addDays, toISODate } from '../lib/horticulture'
import { PRESET_MAP } from '../data/presets'

export function targetsFromPreset(p: PlantPreset, airflowPct = 55): EnvironmentTargets {
  return {
    source: 'preset',
    tempDay: { ...p.temperature.day },
    tempNight: { ...p.temperature.night },
    humidity: { ...p.humidity },
    co2: { ...p.co2 },
    substrateMoisture: { ...p.substrateMoisture },
    waterTemp: { ...p.waterTemp },
    airflowPct,
  }
}

export function lightingFromPreset(p: PlantPreset, profile: 'seedling' | 'vegetative' | 'flowering' = 'vegetative', prev?: LightingConfig): LightingConfig {
  const recipe = (profile === 'flowering' ? p.light.flowering : p.light[profile]) ?? p.light.vegetative
  return {
    on: prev?.on ?? true,
    profile,
    ppfd: recipe.ppfd,
    photoperiod: recipe.photoperiod,
    startTime: prev?.startTime ?? '06:00',
    spectrum: SPECTRA[profile],
    efficacy: prev?.efficacy ?? 2.8,
  }
}

export const SPECTRA = {
  seedling: { blue: 30, red: 62, farRed: 8 },
  vegetative: { blue: 20, red: 70, farRed: 10 },
  flowering: { blue: 12, red: 74, farRed: 14 },
  custom: { blue: 20, red: 70, farRed: 10 },
}

export function irrigationFromPreset(p: PlantPreset, prev?: IrrigationConfig): IrrigationConfig {
  return {
    mode: prev?.mode ?? 'auto',
    intervalMin: p.irrigation.intervalMin,
    durationSec: p.irrigation.durationSec,
    flowLpm: prev?.flowLpm ?? 2,
    tankCapacityL: prev?.tankCapacityL ?? 1500,
    pumpOverride: false,
    lastRunAt: prev?.lastRunAt ?? new Date(Date.now() - 23 * 60000).toISOString(),
  }
}

export const DEFAULT_SETTINGS: Settings = {
  facilityName: 'Growing Room 1',
  operator: 'Jacob Wijaya',
  dataSource: 'mock',
  endpoint: 'mqtt://192.168.1.40:1883',
  pollSeconds: 3,
  tariffPerKwh: 1444.7,
  currency: 'IDR',
  simulateFault: false,
  notifications: { thresholds: true, irrigation: true, lighting: true },
}

export function defaultCycle(): GrowingCycle {
  return {
    id: 'cyc-default',
    presetId: 'lettuce',
    plantingDate: toISODate(addDays(new Date(), -19)),
    plantCount: 480,
    zoneIds: ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3'],
    activatedAt: addDays(new Date(), -19).toISOString(),
    observations: [
      { id: 'o1', date: toISODate(addDays(new Date(), -16)), dap: 3, heightCm: 0.6, leafCount: 0, note: 'Uniform emergence across A-rack trays, roughly 96% germination.' },
      { id: 'o2', date: toISODate(addDays(new Date(), -11)), dap: 8, heightCm: 2.1, leafCount: 2, note: 'First true leaves. Dome removed on all trays.' },
      { id: 'o3', date: toISODate(addDays(new Date(), -5)), dap: 14, heightCm: 5.4, leafCount: 5, note: 'Transplanted into NFT gullies at 20 cm spacing. Slight stretch on B3, lowered fixture by 5 cm.' },
      { id: 'o4', date: toISODate(addDays(new Date(), -1)), dap: 18, heightCm: 8.2, leafCount: 8, note: 'Strong colour, no tipburn. Raised EC from 1.4 to 1.6 mS/cm.' },
    ],
  }
}

/** Sample second crop: pak choy on rack C, a week behind the lettuce. */
export function sampleSecondCycle(): GrowingCycle {
  return {
    id: 'cyc-sample-2',
    presetId: 'pakchoy',
    plantingDate: toISODate(addDays(new Date(), -12)),
    plantCount: 260,
    zoneIds: ['C1', 'C2', 'C3', 'C4'],
    activatedAt: addDays(new Date(), -12).toISOString(),
    observations: [],
  }
}

export const DEFAULT_PRESET = PRESET_MAP.lettuce
