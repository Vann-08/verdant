import { SENSOR_STATUS_LABEL, type SensorStatus } from '../lib/facility'
import { useT } from '../i18n'

const DOT: Record<SensorStatus, string> = {
  normal: 'bg-ok', warning: 'bg-warn', critical: 'bg-crit', offline: 'border border-offline bg-transparent', standby: 'bg-line-2',
}
const TXT: Record<SensorStatus, string> = {
  normal: 'text-ok', warning: 'text-warn', critical: 'text-crit', offline: 'text-offline', standby: 'text-ink-3',
}

/** Normal, Warning, Critical, Offline or Standby. Offline is a hollow dot so it never reads as a value state. */
export function SensorStatusMark({ status, compact }: { status: SensorStatus; compact?: boolean }) {
  const { t } = useT()
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium ${TXT[status]}`}>
      <span className={`size-2 rounded-full ${DOT[status]}`} />
      {compact ? <span className="sr-only">{t(SENSOR_STATUS_LABEL[status])}</span> : t(SENSOR_STATUS_LABEL[status])}
    </span>
  )
}
