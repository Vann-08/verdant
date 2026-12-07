import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { Settings } from '../domain/types'
import { useApp } from '../store/AppStore'
import { Confirm, PageHeader, Segmented, Switch, Tip } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { useT } from '../i18n'

const SOURCE_NAME: Record<Settings['dataSource'], string> = { mock: 'Simulated feed', mqtt: 'MQTT', rest: 'REST API', 'node-red': 'Node-RED' }

export default function SettingsPage() {
  const { state, dispatch } = useApp()
  const toast = useToast()
  const [draft, setDraft] = useState(state.settings)
  const [saving, setSaving] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  useEffect(() => setDraft(state.settings), [state.settings])
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.settings)
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const { t, lang, setLang } = useT()

  const save = () => {
    setSaving(true)
    setTimeout(() => {
      dispatch({ type: 'settings', patch: draft })
      setSaving(false)
      toast({ tone: 'success', title: t('Settings saved') })
    }, 600)
  }


  return (
    <div className="space-y-8">
      <PageHeader title={t('System settings')} lede={t('Facility details, language, alerts and maintenance tools.')}>
        <button className="btn btn-ghost" disabled={!dirty || saving} onClick={() => setDraft(state.settings)}>{t('Discard')}</button>
        <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>
          {saving && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}{t(saving ? 'Saving' : 'Save settings')}
        </button>
      </PageHeader>

      <Group title="Facility" sub="Shown in the top bar and on exported reports.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Facility name"><input className="field" value={draft.facilityName} onChange={(e) => set('facilityName', e.target.value)} /></Field>
          <Field label="Operator"><input className="field" value={draft.operator} onChange={(e) => set('operator', e.target.value)} /></Field>
          <Field label="Electricity tariff, per kWh"><input type="number" className="field num" value={draft.tariffPerKwh} step="0.1" onChange={(e) => set('tariffPerKwh', Number(e.target.value))} /></Field>
          <Field label="Currency"><input className="field" value={draft.currency} maxLength={4} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></Field>
        </div>
      </Group>

      <Group title="Language" sub="Interface language. Scientific names and units stay the same. Applies immediately, no save needed.">
        <Segmented ariaLabel={t('Language')} value={lang} onChange={(v) => { setLang(v); toast({ tone: 'success', title: v === 'id' ? 'Bahasa diubah ke Indonesia' : 'Language set to English' }) }}
          options={[{ value: 'en', label: 'English' }, { value: 'id', label: 'Bahasa Indonesia' }]} />
      </Group>

      <Group title="Data source" sub="Where readings come from. Engineers set it on MQTT Monitoring, next to the topics each device uses.">
        <p className="text-[13px] text-ink-2">{t('Currently: {s}.', { s: t(SOURCE_NAME[state.settings.dataSource]) })} <a href="#/engineer/mqtt" className="font-medium text-botanical hover:underline">{t('Open MQTT Monitoring')}</a></p>
      </Group>

      <Group title="Alerts" sub="Which events create notifications.">
        <div className="divide-y divide-line">
          {([['thresholds', 'Readings outside target ranges'], ['irrigation', 'Irrigation runs and tank level'], ['lighting', 'Lighting schedule changes and overrides']] as const).map(([k, label]) => (
            <div key={k} className="flex items-center justify-between py-3">
              <span className="text-[13.5px]">{t(label)}</span>
              <Switch label={t(label)} checked={draft.notifications[k]} onChange={(v) => set('notifications', { ...draft.notifications, [k]: v })} />
            </div>
          ))}
        </div>
      </Group>

      <Group title="Testing and maintenance" sub="Tools for checking how VERDANT behaves when things go wrong.">
        <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="flex items-center gap-1.5 text-[13.5px] font-medium">{t('Simulate gateway outage')} <Tip text="Stops the simulated feed. Readings turn stale, charts show their error state and manual irrigation is disabled." /></p>
            <p className="text-[12.5px] text-ink-3">{t('Applies immediately, no save needed.')}</p>
          </div>
          <Switch label={t('Simulate gateway outage')} checked={state.settings.simulateFault} onChange={(v) => {
            dispatch({ type: 'settings', patch: { simulateFault: v } })
            toast({ tone: v ? 'warn' : 'success', title: t(v ? 'Gateway outage simulated' : 'Gateway back online'), body: t(v ? 'Live readings are now stale.' : 'Simulated readings resume.') })
          }} />
        </div>
        <div className="flex items-center justify-between gap-4 pt-4">
          <div>
            <p className="text-[13.5px] font-medium">{t('Reset all data')}</p>
            <p className="text-[12.5px] text-ink-3">{t('Restores the sample crops, rack layout, default targets and settings stored in this browser.')}</p>
          </div>
          <button className="btn btn-danger" onClick={() => setConfirmReset(true)}><RotateCcw className="size-4" /> {t('Reset')}</button>
        </div>
      </Group>

      {confirmReset && (
        <Confirm title={t('Reset all VERDANT data?')} tone="danger" confirmLabel={t('Reset everything')}
          body={t("The current cycle, observations and photos, targets, lighting, irrigation and settings stored in this browser are replaced with the defaults. This can't be undone.")}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => { dispatch({ type: 'reset' }); setConfirmReset(false); toast({ tone: 'info', title: t('All data reset') }) }} />
      )}
    </div>
  )
}

function Group({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  const { t } = useT()
  return (
    <section className="grid gap-4 border-b border-line pb-8 lg:grid-cols-12">
      <div className="lg:col-span-4">
        <h2 className="display text-[20px]">{t(title)}</h2>
        <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-ink-3">{t(sub)}</p>
      </div>
      <div className="rounded-md border border-line bg-paper p-5 lg:col-span-8">{children}</div>
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const { t } = useT()
  return <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t(label)}</span>{children}</label>
}
