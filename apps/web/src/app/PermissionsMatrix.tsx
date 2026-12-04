import { Check } from 'lucide-react'
import { PERMISSIONS, ROLE_PERMISSIONS, type BuiltInRole } from '@verdant/domain/permissions'
import { PageHeader } from '../components/ui/primitives'
import { useT } from '../i18n'

const ROLES: { key: BuiltInRole; label: string }[] = [
  { key: 'individual_grower', label: 'Grower' },
  { key: 'operator', label: 'Operator' },
  { key: 'manager', label: 'Manager' },
  { key: 'engineer', label: 'Engineer' },
]

/** Read-only view of the built-in roles, from the same catalogue the database uses. */
export function PermissionsMatrix() {
  const { t } = useT()
  const groups = [...new Set(PERMISSIONS.map((p) => p.split('.')[0]))]
  return (
    <div>
      <PageHeader title={t('Roles & Permissions')}
        lede={t('What each built-in role may do. The database enforces these on every request; the app only uses them to hide controls.')} />
      <div className="overflow-x-auto rounded-md border border-line bg-paper">
        <table className="w-full min-w-[560px] text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              <th className="px-4 py-3 font-medium">{t('Permission')}</th>
              {ROLES.map((r) => <th key={r.key} className="w-[110px] px-3 py-3 text-center font-medium">{t(r.label)}</th>)}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => PERMISSIONS.filter((p) => p.startsWith(g + '.')).map((p, i) => (
              <tr key={p} className={`${i === 0 ? 'border-t border-line-2' : 'border-t border-line/60'}`}>
                <td className="px-4 py-2.5 font-mono text-[12.5px] text-ink">{p}</td>
                {ROLES.map((r) => (
                  <td key={r.key} className="px-3 py-2.5 text-center">
                    {ROLE_PERMISSIONS[r.key].includes(p)
                      ? <Check className="mx-auto size-4 text-botanical" aria-label={t('Allowed')} />
                      : <span className="text-line-2" aria-label={t('Not allowed')}>·</span>}
                  </td>
                ))}
              </tr>
            )))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12.5px] text-ink-3">{t('Any role can be narrowed to one facility or one room when it is granted. Platform administrators get no access to customer data from these roles.')}</p>
    </div>
  )
}
