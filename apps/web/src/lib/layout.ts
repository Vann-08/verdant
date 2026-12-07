import type { GrowingCycle, RackDef, Zone } from '../domain/types'

/**
 * The growing room's racks. The layout is configurable (Settings → Rack
 * layout); the classic room is three racks of four tiers, 72 sites per tier.
 */
export const DEFAULT_LAYOUT: RackDef[] = ['A', 'B', 'C'].map((id) => ({ id, tiers: 4, sites: 72, areaM2: 2.4 }))

export const LAYOUT_LIMITS = { racks: 26, tiers: 12, sites: 1000, areaMin: 0.1, areaMax: 100 } as const

export const zoneId = (rack: string, level: number) => `${rack}${level}`

/** Every tier of every rack, rack by rack, bottom tier first. */
export function zonesOf(layout: RackDef[]): Zone[] {
  return layout.flatMap((r) => Array.from({ length: r.tiers }, (_, i) => ({
    id: zoneId(r.id, i + 1), rack: r.id, level: i + 1, capacity: r.sites, areaM2: r.areaM2,
  })))
}

/** Tier deck height above the floor in metres (top of tray), 0.6 m pitch. */
export const tierHeightM = (level: number) => 0.35 + (level - 1) * 0.6

/** The next unused rack letter (A…Z), or null when all are taken. */
export function nextRackId(layout: RackDef[]): string | null {
  const used = new Set(layout.map((r) => r.id.toUpperCase()))
  for (let i = 0; i < 26; i++) {
    const id = String.fromCharCode(65 + i)
    if (!used.has(id)) return id
  }
  return null
}

/** English problems with a layout, empty when it can be saved. */
export function layoutProblems(layout: RackDef[]): string[] {
  const out: string[] = []
  if (layout.length < 1) out.push('Keep at least one rack.')
  if (layout.length > LAYOUT_LIMITS.racks) out.push('A room holds at most 26 racks.')
  const seen = new Set<string>()
  for (const r of layout) {
    if (!/^[A-Za-z]{1,3}$/.test(r.id)) out.push('Rack names are 1 to 3 letters.')
    else if (seen.has(r.id.toUpperCase())) out.push('Two racks have the same name.')
    seen.add(r.id.toUpperCase())
    if (!Number.isInteger(r.tiers) || r.tiers < 1 || r.tiers > LAYOUT_LIMITS.tiers) out.push('Each rack has 1 to 12 tiers.')
    if (!Number.isInteger(r.sites) || r.sites < 1 || r.sites > LAYOUT_LIMITS.sites) out.push('Each tier has 1 to 1000 plant sites.')
    if (!(r.areaM2 >= LAYOUT_LIMITS.areaMin && r.areaM2 <= LAYOUT_LIMITS.areaMax)) out.push('Tier area is between 0.1 and 100 m².')
  }
  return [...new Set(out)]
}

/** Accepts only well-formed layouts from storage or the server. */
export function parseLayout(v: unknown): RackDef[] | null {
  if (!Array.isArray(v)) return null
  const racks = v.map((r) => ({ id: String(r?.id ?? ''), tiers: Number(r?.tiers), sites: Number(r?.sites), areaM2: Number(r?.areaM2) }))
  return layoutProblems(racks).length ? null : racks
}

/** The cycle growing on a tier, if any. */
export const cycleAt = (cycles: GrowingCycle[], zone: string) => cycles.find((c) => c.zoneIds.includes(zone))

/** Every planted tier across all cycles. */
export const plantedZones = (cycles: GrowingCycle[]) => cycles.flatMap((c) => c.zoneIds)

/** Canopy area of a set of tiers. */
export const areaOf = (zones: Zone[], ids: string[]) => zones.filter((z) => ids.includes(z.id)).reduce((s, z) => s + z.areaM2, 0)

/** Planted tiers that a new layout would remove. */
export function zonesLost(cycles: GrowingCycle[], next: RackDef[]) {
  const keep = new Set(zonesOf(next).map((z) => z.id))
  return plantedZones(cycles).filter((z) => !keep.has(z))
}

/** Sort tier ids rack by rack in layout order, then by tier. */
export function sortZoneIds(layout: RackDef[], ids: string[]) {
  const order = new Map(zonesOf(layout).map((z, i) => [z.id, i]))
  return [...ids].sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9))
}

/** "AB3" → "AB". Rack names are letters only, so this is unambiguous. */
export const rackOfZone = (id: string) => id.replace(/\d+$/, '')
