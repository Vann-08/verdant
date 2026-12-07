import { useCallback, useEffect, useState } from 'react'
import type { MetricKey, SeriesPoint, TimeRange } from '../domain/types'
import { sensorSource, type DailyMetric } from '../services/sensors'
import { useApp } from './AppStore'

type Result = { data: SeriesPoint[] | null; loading: boolean; error: string | null; retry: () => void }

function useCtxKey() {
  const { state } = useApp()
  return JSON.stringify([state.leadId, state.cycles.map((c) => [c.presetId, c.zoneIds, c.plantCount]), state.targets, state.lighting.ppfd, state.lighting.photoperiod, state.lighting.startTime, state.lighting.on, state.settings.simulateFault])
}

function useAsync(load: () => Promise<SeriesPoint[]>, key: string): Result {
  const [res, setRes] = useState<{ data: SeriesPoint[] | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let alive = true
    setRes((r) => ({ ...r, loading: true, error: null }))
    load().then(
      (data) => alive && setRes({ data, error: null, loading: false }),
      (e: Error) => alive && setRes({ data: null, error: e.message, loading: false }),
    )
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce])
  const retry = useCallback(() => setNonce((n) => n + 1), [])
  return { ...res, retry }
}

export function useHistory(metric: MetricKey, range: TimeRange): Result {
  const { simContext } = useApp()
  const key = useCtxKey() + metric + range
  return useAsync(() => sensorSource.fetchHistory(metric, range, simContext()), key)
}

export function useDaily(metric: DailyMetric, days: number, extraKey = ''): Result {
  const { simContext } = useApp()
  const key = useCtxKey() + metric + days + extraKey
  return useAsync(() => sensorSource.fetchDaily(metric, days, simContext()), key)
}
