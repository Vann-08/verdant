# VERDANT platform

Smart plant factory management for home growers and commercial indoor farms.

```
apps/web/           React app (React 19, TypeScript, Tailwind 4, Recharts, Vite)
packages/domain/    Pure TypeScript shared with the server: permission catalogue and can()
server/supabase/    Postgres migrations, row-level security policies and their tests
```

## Run

```bash
npm install
npm run dev            # http://localhost:5173, local mode (no account, data in this browser)
npm run build
npm test               # domain package tests
npm run test:db        # row-level security tests, needs a local PostgreSQL 15+
```

## Local mode and cloud mode

Without Supabase settings the app runs in **local mode**, exactly like VERDANT v1:
one personal workspace, everything saved in this browser.

To turn on accounts (**cloud mode**):

1. Create a Supabase project and run the files in `server/supabase/migrations/` in order
   (SQL editor, or `supabase db push` with the Supabase CLI).
2. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in the project URL and
   the **anon** key. Never put the service-role key in the app.
3. Restart `npm run dev`. The app now shows sign-in. Each new account gets a personal
   workspace; anything saved in local mode in that browser is copied into it once.

Security is enforced by row-level security in Postgres (`server/supabase/migrations`).
Permission checks in the app only hide controls the server would refuse anyway.

## Deploy (Vercel)

`vercel.json` builds the monorepo from the repository root. In Vercel, import the
repository, keep the root directory as `/`, and add two environment variables:
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key). In Supabase,
set Authentication > URL Configuration > Site URL to the Vercel address and add it to
Redirect URLs, so confirmation emails return to the live app.

## Phase 1 status

Done: monorepo layout, workspaces and the Facility > Room > Zone > Rack > Level hierarchy
with tenant isolation, 4 built-in roles with workspace / facility / room scope, audit log,
sign-in and sign-up, workspace switcher, creating an organization, v1 data import.

Still local in Phase 1: the growing cycle, targets, lighting, irrigation, settings and
custom presets are saved per workspace in the browser. They move into server tables in
Phases 3 and 4. A new organization starts from the sample lettuce setup.

## Phase 2 and 3

Phase 2: five role experiences (Grower, Operator, Manager, Engineer, Platform Admin), routes
`#/<experience>/<screen>`, a role switcher, a tablet icon rail and a phone tab bar.

Phase 3: the Grower experience. Several growing cycles at once, a care schedule generated
from each plant preset, plant health checks with manual readings and photos, and harvest
forecasts and records. In cloud mode these live in `growing_cycles`, `care_tasks`,
`plant_health` and `harvests` under row-level security; in local mode they stay in the browser.

## Phase 4

Operator: Growing Rooms, Growing Zones, Daily Activities (shift tasks by room and an activity
log with who did what) and Harvest Records. Manager: Business Overview, Facility Management
(facilities, rooms, zones), Harvest Forecast, Resource Consumption (estimated from presets
until meters are connected), Employee Management (add existing accounts by email, roles
scoped to a facility or room) and Reports (CSV exports).

## Phase 5

Engineer: Technical Overview, Device Management (register sensor nodes, light drivers, pumps,
fans and gateways, place them in a room and zone, and set safety limits), Automation Rules
(if a reading goes above or below a threshold, notify or act on a device), MQTT Monitoring
(data source and the topic each device will use) and Calibration (reference against sensor
reading, offset and history). Tables: `devices`, `sensor_calibrations`, `automation_rules`.
The database refuses a rule that exceeds its device's limits.

Nothing reaches hardware yet: devices are registered, not connected; rules are stored and
checked but do not run; offsets are recorded but not applied. The device gateway is Phase 6.

Lighting and irrigation are split by role. Operators get Growing Schedule (switch the lights)
and Irrigation (one-off runs), with the recipe and pulse schedule read-only. Engineers get
Lighting Configuration and Irrigation Configuration (recipe, schedule, pulses), without manual
switching. A grower's own garden keeps both on one page. The data source is set on MQTT
Monitoring; System Diagnostics links there.

See `apps/web/README.md` for the app's pages and hardware boundary.
