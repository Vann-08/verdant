import { useState } from 'react'
import { Cpu, PlugZap } from 'lucide-react'
import type { Settings } from '../domain/types'
import { useApp } from '../store/AppStore'
import { Segmented } from './ui/primitives'
import { useToast } from './ui/Toast'
import { useT } from '../i18n'

const SOURCES: { value: Settings['dataSource']; label: string; blurb: string; placeholder: string }[] = [
  { value: 'mock', label: 'Simulated', blurb: 'Built-in mock sensor feed derived from the active targets. No hardware needed.', placeholder: 'Not required' },
  { value: 'mqtt', label: 'MQTT', blurb: 'ESP32 or similar nodes publish readings to a broker, one topic per device.', placeholder: 'mqtt://broker.local:1883' },
  { value: 'rest', label: 'REST API', blurb: 'Poll a gateway that returns the latest snapshot as JSON.', placeholder: 'https://gateway.local/api' },
  { value: 'node-red', label: 'Node-RED', blurb: 'Receive a websocket stream from a Node-RED flow.', placeholder: 'ws://node-red.local:1880/verdant' },
]

/**
 * Where readings come from. Engineers set this on MQTT Monitoring. No adapter
 * other than the simulated feed exists yet, so readings stay simulated whatever
 * is chosen; the panel says so.
 */
export function DataSourcePanel({ editable }: { editable: boolean }) {
  const { state, dispatch } = useApp()
  const toast = useToast()
  const { t } = useT()
  const saved = state.settings
  const [draft, setDraft] = useState({ dataSource: saved.dataSource, endpoint: saved.endpoint, pollSeconds: saved.pollSeconds })
  const [testing, setTesting] = useState(false)
  const source = SOURCES.find((s) => s.value === draft.dataSource)!
  const dirty = draft.dataSource !== saved.dataSource || draft.endpoint !== saved.endpoint || draft.pollSeconds !== saved.pollSeconds

  const test = () => {
    setTesting(true)
    setTimeout(() => {
      setTesting(false)
      if (draft.dataSource === 'mock') toast({ tone: 'success', title: t('Simulated feed reachable'), body: t('Mock sensor source responded in 4 ms.') })
      else toast({ tone: 'error', title: t('{s} adapter not installed', { s: source.label }), body: t('Implement SensorSource in services/sensors.ts for {s}. Readings stay simulated until then.', { s: source.label }) })
    }, 900)
  }

  return (
    <div className="rounded-md border border-line bg-paper p-5">
      <Segmented ariaLabel={t('Data source')} value={draft.dataSource} onChange={(v) => editable && setDraft((d) => ({ ...d, dataSource: v }))}
        options={SOURCES.map((s) => ({ value: s.value, label: t(s.label), disabled: !editable && s.value !== draft.dataSource }))} />
      <p className="mt-3 text-[13px] text-ink-2">{t(source.blurb)} {t('VERDANT is not connected to physical hardware. All readings come from the simulated feed until a real adapter is added.')}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-[2fr_1fr]">
        <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t('Endpoint')}</span>
          <input className="field num" disabled={!editable || draft.dataSource === 'mock'} placeholder={t(source.placeholder)} value={draft.dataSource === 'mock' ? '' : draft.endpoint} onChange={(e) => setDraft((d) => ({ ...d, endpoint: e.target.value }))} />
        </label>
        <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t('Refresh interval, seconds')}</span>
          <input type="number" min={1} max={60} disabled={!editable} className="field num" value={draft.pollSeconds} onChange={(e) => setDraft((d) => ({ ...d, pollSeconds: Math.max(1, Math.min(60, Number(e.target.value))) }))} />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-ghost" onClick={test} disabled={testing}>
          {testing ? <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <PlugZap className="size-4" />}{t('Test connection')}
        </button>
        {editable && <button className="btn btn-primary" disabled={!dirty} onClick={() => { dispatch({ type: 'settings', patch: draft }); toast({ tone: 'success', title: t('Data source saved') }) }}>{t('Save')}</button>}
        {editable && dirty && <button className="btn btn-ghost" onClick={() => setDraft({ dataSource: saved.dataSource, endpoint: saved.endpoint, pollSeconds: saved.pollSeconds })}>{t('Discard')}</button>}
      </div>
      {draft.dataSource !== 'mock' && (
        <div className="mt-5 rounded-md bg-forest p-4 text-[12.5px] text-sage">
          <p className="mb-2 flex items-center gap-2 font-semibold text-ivory"><Cpu className="size-4 text-lime" /> {t('Integration contract')}</p>
          <pre className="overflow-x-auto font-[ui-monospace,monospace] text-[12px] leading-relaxed text-lime-2">{draft.dataSource === 'mqtt'
            ? `topic   verdant/<workspace>/<hardware id>/telemetry\npayload {"metric": "airTemp", "value": 21.4, "unit": "°C", "at": 1733280000000}\nstatus  verdant/<workspace>/<hardware id>/status\ncommand verdant/<workspace>/<hardware id>/cmd   (lights, pumps, fans)`
            : draft.dataSource === 'rest'
              ? `GET  /snapshot          → { [metric]: { value, unit, at } }\nGET  /history?metric=airTemp&range=24h → [{ t, v }]\nPOST /lighting          ← LightingConfig\nPOST /irrigation/run`
              : `ws message  { "metric": "airTemp", "zone": "A2", "value": 21.4, "at": 1733280000000 }`}</pre>
        </div>
      )}
    </div>
  )
}
