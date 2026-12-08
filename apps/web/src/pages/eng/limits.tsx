import { LIMITS, type DeviceKind, type DeviceLimits } from '../../domain/engineering'
import { useT } from '../../i18n'
import { Field } from '../grower/shared'

export function LimitFields({ kind, value, onChange }: { kind: DeviceKind; value: DeviceLimits; onChange: (v: DeviceLimits) => void }) {
  const { t } = useT()
  const defs = LIMITS[kind]
  if (!defs.length) return null
  return (
    <fieldset className="grid grid-cols-2 gap-3">
      <legend className="col-span-2 mb-1 text-[12.5px] font-semibold text-ink">{t('Safety limits')}</legend>
      {defs.map((l) => (
        <Field key={l.key} label={`${t(l.label)} (${l.unit})`}>
          <input type="number" className="field num" min={l.min} max={l.max} step="any" value={value[l.key] ?? ''}
            onChange={(e) => onChange({ ...value, [l.key]: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </Field>
      ))}
    </fieldset>
  )
}

/** Same range checks as the database, so the form explains a refusal before saving. */
export function limitsProblem(kind: DeviceKind, v: DeviceLimits): string | null {
  for (const l of LIMITS[kind]) {
    const x = v[l.key]
    if (x != null && (Number.isNaN(x) || x < l.min || x > l.max)) return 'A safety limit is outside its allowed range'
  }
  if (kind === 'fan' && v.min_pct != null && v.max_pct != null && v.min_pct > v.max_pct) return 'Minimum speed is above maximum speed'
  return null
}

