import type { Calibration, Device, EngineeringData, Rule } from '../domain/engineering'
import { ruleProblem } from '../domain/engineering'
import type { EngineeringRepo } from './types'

/** Local mode keeps the engineering records in this browser, like the grower records. */
const keyFor = (ws: string) => `verdant.engineering.v1.${ws}`
const empty = (): EngineeringData => ({ devices: [], calibrations: [], rules: [] })
const id = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
const now = () => new Date().toISOString()
const LOCAL_WS = (d: Device) => d.facilityId // facility ids are unique per workspace key in local mode

function read(ws: string): EngineeringData {
  try { const raw = localStorage.getItem(keyFor(ws)); return raw ? { ...empty(), ...JSON.parse(raw) } : empty() } catch { return empty() }
}
function write(ws: string, d: EngineeringData) {
  try { localStorage.setItem(keyFor(ws), JSON.stringify(d)) } catch { throw new Error('Browser storage is full or blocked. Remove some photos or allow site data, then try again.') }
}

// Local mode has a single workspace, so device updates find it by search.
function wsOf(deviceId: string): string | null {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith('verdant.engineering.v1.') && read(k.slice('verdant.engineering.v1.'.length)).devices.some((d) => d.id === deviceId)) return k.slice('verdant.engineering.v1.'.length)
  }
  return null
}

/** Mirrors the database's checks so local mode behaves the same way. */
function check(data: EngineeringData, rule: Omit<Rule, 'id' | 'updatedAt'>) {
  const p = ruleProblem(rule, data.devices.find((d) => d.id === rule.deviceId))
  if (p) throw new Error(p.msg.replace(/\{(\w+)\}/g, (_, k) => String(p.vars?.[k] ?? '')))
}

export const localEng: EngineeringRepo = {
  async load(ws) { return read(ws) },
  async addDevice(ws, d) {
    const data = read(ws)
    if (d.hardwareId && data.devices.some((x) => x.hardwareId?.toLowerCase() === d.hardwareId!.toLowerCase())) throw new Error('This is already recorded.')
    const dev: Device = { ...d, id: id(), status: 'registered', lastSeenAt: null, createdAt: now() }
    write(ws, { ...data, devices: [...data.devices, dev] })
    return dev
  },
  async updateDevice(device, patch) {
    const ws = wsOf(device.id) ?? LOCAL_WS(device)
    const data = read(ws)
    const next: Device = { ...device, ...patch }
    const devices = data.devices.map((d) => (d.id === device.id ? next : d))
    let rules = data.rules
    if (patch.status === 'retired') rules = rules.map((r) => (r.deviceId === device.id ? { ...r, enabled: false } : r))
    else for (const r of rules.filter((r) => r.deviceId === device.id)) check({ ...data, devices }, r)
    write(ws, { ...data, devices, rules })
    return next
  },
  async addCalibration(ws, device, c) {
    if (!device.metrics.includes(c.metric)) throw new Error('That device does not measure this metric')
    const cal: Calibration = { ...c, id: id(), deviceId: device.id, offset: Math.round((c.referenceValue - c.deviceValue) * 1000) / 1000, createdAt: now() }
    const data = read(ws)
    write(ws, { ...data, calibrations: [...data.calibrations, cal] })
    return cal
  },
  async saveRule(ws, rule, ruleId) {
    const data = read(ws)
    check(data, rule)
    const r: Rule = { ...rule, id: ruleId ?? id(), updatedAt: now() }
    write(ws, { ...data, rules: ruleId ? data.rules.map((x) => (x.id === ruleId ? r : x)) : [...data.rules, r] })
    return r
  },
  async deleteRule(rule) {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k?.startsWith('verdant.engineering.v1.')) continue
      const ws = k.slice('verdant.engineering.v1.'.length)
      const data = read(ws)
      if (data.rules.some((r) => r.id === rule.id)) write(ws, { ...data, rules: data.rules.filter((r) => r.id !== rule.id) })
    }
  },
}
