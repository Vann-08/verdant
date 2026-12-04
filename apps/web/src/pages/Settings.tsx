import { useEffect, useState } from 'react'
import { Cpu, PlugZap, RotateCcw } from 'lucide-react'
import type { Settings } from '../domain/types'
import { useApp } from '../store/AppStore'
import { Confirm, PageHeader, Segmented, Switch, Tip } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { useT } from '../i18n'

const SOURCES: { value: Settings['dataSource']; label: string; blurb: string; placeholder: string }[] = [
  { value: 'mock', label: 'Simulated', blurb: 'Built-in mock sensor feed derived from the active targets. No hardware needed.', placeholder: 'Not required' },
  { value: 'mqtt', label: 'MQTT', blurb: 'ESP32 or similar nodes publish readings to a broker, one topic per zone and metric.', placeholder: 'mqtt://broker.local:1883' },
  { value: 'rest', label: 'REST API', blurb: 'Poll a gateway that returns the latest snapshot as JSON.', placeholder: 'https://gateway.local/api' },
  { value: 'node-red', label: 'Node-RED', blurb: 'Receive a websocket stream from a Node-RED flow.', placeholder: 'ws://node-red.local:1880/verdant' },
]

export default function SettingsPage() {
  const { state, dispatch } = useApp()
  const toast = useToast()
  const [draft, setDraft] = useState(state.settings)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  useEffect(() => setDraft(state.settings), [state.settings])
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.settings)
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const source = SOURCES.find((s) => s.value === draft.dataSource)!
  const { t, lang, setLang } = useT()

  const save = () => {
    setSaving(true)
    setTimeout(() => {
      dispatch({ type: 'settings', patch: draft })
      setSaving(false)
      toast({ tone: 'success', title: t('Settings saved') })
    }, 600)
  }

  const test = () => {
    setTesting(true)
    setTimeout(() => {
      setTesting(false)
      if (draft.dataSource === 'mock') toast({ tone: 'success', title: t('Simulated feed reachable'), body: t('Mock sensor source responded in 4 ms.') })
      else toast({ tone: 'error', title: t('{s} adapter not installed', { s: source.label }), body: t('Implement SensorSource in services/sensors.ts for {s}. Readings stay simulated until then.', { s: source.label }) })
    }, 900)
  }

  return (
    <div className="space-y-8">
      <PageHeader title={t('System settings')} lede={t('Facility details, language, data source, alerts and maintenance tools.')}>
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

      <Group title="Data source" sub="VERDANT is not connected to physical hardware. All readings come from the simulated feed until a real adapter is added.">
        <Segmented ariaLabel={t('Data source')} value={draft.dataSource} onChange={(v) => set('dataSource', v)} options={SOURCES.map((s) => ({ value: s.value, label: t(s.label) }))} />
        <p className="mt-3 text-[13px] text-ink-2">{t(source.blurb)}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label="Endpoint"><input className="field num" disabled={draft.dataSource === 'mock'} placeholder={t(source.placeholder)} value={draft.dataSource === 'mock' ? '' : draft.endpoint} onChange={(e) => set('endpoint', e.target.value)} /></Field>
          <Field label="Refresh interval, seconds"><input type="number" min={1} max={60} className="field num" value={draft.pollSeconds} onChange={(e) => set('pollSeconds', Math.max(1, Math.min(60, Number(e.target.value))))} /></Field>
        </div>
        <button className="btn btn-ghost mt-4" onClick={test} disabled={testing}>
          {testing ? <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <PlugZap className="size-4" />}{t('Test connection')}
        </button>
        {draft.dataSource !== 'mock' && (
          <div className="mt-5 rounded-md bg-forest p-4 text-[12.5px] text-sage">
            <p className="mb-2 flex items-center gap-2 font-semibold text-ivory"><Cpu className="size-4 text-lime" /> {t('Integration contract')}</p>
            <pre className="overflow-x-auto font-[ui-monospace,monospace] text-[12px] leading-relaxed text-lime-2">{draft.dataSource === 'mqtt'
              ? `topic   verdant/<zone>/<metric>      e.g. verdant/A2/airTemp\npayload {"value": 21.4, "unit": "°C", "at": 1733280000000}\nmetrics airTemp humidity co2 ppfd substrateMoisture\n        waterTemp tankLevel airflow`
              : draft.dataSource === 'rest'
                ? `GET  /snapshot          → { [metric]: { value, unit, at } }\nGET  /history?metric=airTemp&range=24h → [{ t, v }]\nPOST /lighting          ← LightingConfig\nPOST /irrigation/run`
                : `ws message  { "metric": "airTemp", "zone": "A2", "value": 21.4, "at": 1733280000000 }`}</pre>
          </div>
        )}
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
            <p className="text-[12.5px] text-ink-3">{t('Restores the sample lettuce cycle, default targets and settings stored in this browser.')}</p>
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
