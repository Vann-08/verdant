# VERDANT

Plant factory management dashboard for an indoor farm lit only by LEDs.
Built with React 19, TypeScript, Tailwind CSS 4, Recharts 3 and Lucide icons on Vite.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
SINGLE=1 npx vite build --outDir dist-single   # one self-contained index.html
```

## Pages

| Route | What it does |
|---|---|
| `#overview` | Rack cross-section of the growing room, cycle facts, growth progress, 7 live readings with target bands and 24 h sparklines, a 24 h light and irrigation timeline |
| `#library` | 8 built-in crop presets plus your own: **Add plant** creates a custom preset (start from a built-in crop, set every target), and custom plants can be edited, duplicated or deleted. Open one to set planting date, plant count, zones, PPFD, photoperiod, lights-on time and irrigation, then **Activate Growing Preset** |
| `#environment` | Readings against targets (plus calculated VPD), 24 h / 7 d / 30 d history, editable setpoints with reset to preset |
| `#lighting` | Lights on/off, profiles (Seedling, Vegetative, Flowering, Custom), PPFD and photoperiod sliders, on/off times, 24 h dial, live DLI formula, energy and cost |
| `#irrigation` | Animated process diagram, tank, water temperature, substrate moisture, pump state, schedule, manual run, 14-day water use |
| `#growth` | Five-phase journey, timeline, height against a reference curve, observation log with photo upload |
| `#analytics` | Filters for plant type, zone and date range; DLI, PPFD, temperature, humidity, water, electricity, biomass, harvest performance; CSV export |
| `#settings` | Facility, data source (Simulated, MQTT, REST, Node-RED), alerts, simulated gateway outage, reset |

## Architecture

```
src/
  domain/types.ts        All domain types. Sensor readings, presets, targets, lighting,
                         irrigation and the growing cycle are separate types.
  data/presets.ts        The 8 crop presets with horticultural defaults.
  lib/horticulture.ts    DLI = PPFD × h × 3600 / 1e6, cycle progress, photoperiod maths, energy.
  lib/metrics.ts         Which target applies to a metric right now (day/night aware).
  services/sensors.ts    SensorSource interface + MockSensorSource. Hardware boundary.
  store/AppStore.tsx     Reducer + context, persisted to localStorage (verdant.state.v1).
  store/useHistory.ts    Async history hooks with loading / error / retry.
  components/ui          Tooltip, Switch, Segmented, Slider, Drawer, Confirm, Toast…
  components/viz         PlantArt (procedural botanical drawings), FacilityRack, LightDial,
                         PhaseTimeline, HistoryChart, Sparkline, RangeBar.
  pages/                 One file per page.
  i18n/index.tsx         Language provider, t(), locale-aware date and number formats.
  i18n/id.ts             Bahasa Indonesia dictionary, keyed by the English source text.
```

### Languages (English / Bahasa Indonesia)

Switch with the EN / ID toggle in the top bar or under System Settings > Language.
The choice is stored in localStorage (`verdant.lang`) and English is the default.
Every page, toast, tooltip, confirmation and the built-in preset text are translated;
scientific names and units stay the same. Dates and numbers follow the language
(`3,600` vs `3.600`). Text you type yourself, such as a custom plant's description
or an observation note, is shown as written.

To add a string, write it in English inside `t('...')` and add the same key to
`i18n/id.ts`. In development, untranslated keys seen while browsing in Indonesian
are collected in `globalThis.__i18nMiss`.

### Connecting real hardware

The UI only talks to `SensorSource`:

```ts
interface SensorSource {
  connect(getCtx, onSnapshot, intervalMs): () => void
  fetchHistory(metric, range, ctx): Promise<SeriesPoint[]>
  fetchDaily(metric, days, ctx): Promise<SeriesPoint[]>
}
```

To use an ESP32 fleet over MQTT, write `MqttSensorSource` that subscribes to
`verdant/<zone>/<metric>` and emits a `SensorSnapshot` with `quality: 'measured'`,
then export it as `sensorSource` instead of the mock. Settings shows the expected
topic and payload format for MQTT, REST and Node-RED. Commands back to hardware
(lighting, irrigation) are the reducer actions `lighting`, `lighting/profile`,
`irrigation` and `irrigation/run`, which is where an actuator call would go.

Nothing in the app claims a hardware connection: every reading is tagged
Simulated, Calculated, Preset or Manual.

## Preset sources

Preset values are starting points assembled from general controlled-environment
agriculture knowledge. They have **not yet been verified value by value** against
primary sources. Widely cited figures they rely on: lettuce DLI around 17 mol/m²/day
(Cornell CEA guidance), basil DLI 12–20 (Dou et al. 2018, HortScience), short days for
spinach to delay bolting, and day-neutral strawberry under sole-source lighting
(Kim et al. 2023, Plants 12:731, https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9965992/).
Phase lengths, yield per plant, irrigation schedules, substrate moisture, EC ranges,
profile PPFD recipes and most pak choy, kale, mint and arugula values are estimates.
Every value is editable in the app.

Plant images are drawn procedurally in SVG (`PlantArt.tsx`) because the build
environment could not reach photo hosts. Each preset can take a real photo later.
