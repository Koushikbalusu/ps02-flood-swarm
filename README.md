# PS 02 — Autonomous Emergency Response & Supply Chain Logistics Swarm

Flood relief dispatch dashboard for a coordinator. Create a scenario from scratch (camps, suppliers,
inventory, vehicles, road network, relief requests) and watch the system allocate stock and simulate
delivery. A road closure during transit reroutes the vehicle from its **current position** — same order,
same vehicle, same reservation — with the ETA change highlighted.

> Hackathon prototype. Weather, vehicle movement, and travel times are **simulated estimates** shown
> with their source. Routes are computed inside the configured road network and are **not verified safe
> for a real emergency**. All quantities (requests, stock, vehicle capacity) use the same unit: **kits**.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

Run checks:

```bash
npm run typecheck  # tsc --noEmit
npm test           # vitest run (unit + integration)
npm run build      # production build
```

## Replay the demo (click-by-click)

1. Open `/` → **Run flood demo** (loads Camp A, Supplier A 60 kits, Supplier B 140 kits, Truck 1,
   Bridge Road + alternate South Road).
2. In **Dispatch**, create the request if not present (Camp A / `water_kits` / 100) → **Dispatch**.
   Supplier A is skipped (“60 of 100 kits available”); Supplier B + Truck 1 are committed.
3. Press **Run simulation**. The truck drives Depot → Supplier B (pickup: 100 kits reserved → consumed),
   then toward Camp A over Bridge Road.
4. Press **Trigger demo closure (Bridge Road)** once the truck has passed the pickup waypoint.
   The order panel shows the new route (Cross Road → South Road) and the ETA jump, with the same
   order id, vehicle, and reservation. The map marks Bridge Road closed (dashed + label).
5. Watch it deliver. **Reset demo** restores the fixture for this workspace only.
6. Second path: close **South Road** and **Camp Highway** too → order shows **Needs review** with the
   reason. Reopen any viable road → **Resume on open route** → delivery completes.

## Custom scenario (prove it changes the outcome)

1. Home → **Create scenario** → **Setup**.
2. Add two camps, two suppliers with different stock, one vehicle, and a connected road graph
   (click **Pick location on map** or type 0–100 coordinates; connect every pin with a road).
3. Dispatch → create a request your small supplier cannot fulfill alone → Dispatch shows which
   supplier was skipped and why; raise its stock in Setup and dispatch succeeds.
4. Open the same scenario id in a second browser/session: it shows “workspace belongs to another
   session” — workspaces are isolated per session cookie.

## What is manual, simulated, live, computed

| Input | Kind |
|---|---|
| Camps, suppliers, stock, vehicles, roads, requests | Manual (coordinator forms) |
| Weather reading, vehicle movement, ETA minutes | Simulated (labeled in UI) |
| Gemini parse, live weather lookup | Live only when keys configured; manual paths always work |
| Supplier eligibility, Dijkstra route, vehicle choice, reroute | Computed (deterministic, no model calls) |

## The four agents (all in `src/domain/`, UI-free)

| Agent | File | Job |
|---|---|---|
| Weather | `weather.ts` | Ingests simulated/observed/manual events; dedupes by event id; readings never close roads |
| Supply | `supply.ts` | Eligible suppliers for type+qty; plain-language exclusion reasons; one supplier per order |
| Routing | `routing.ts` | Dijkstra over open roads; both legs must be reachable; reroute starts at current waypoint |
| Dispatch | `dispatch.ts` | Lowest total time (tie: supplier id, vehicle id); atomic reserve+assign; waypoint ticks; closure replan; needs_review/resume; pre-pickup cancel only |

`orchestrator.ts` coordinates them and writes timeline events. States:
`requested → stock_reserved → en_route_to_supplier → in_transit → delivered`,
with `needs_review` (resume or cancel) and `cancelled` (pre-pickup releases the reservation).
Post-pickup cancellation is refused — stock already left the supplier — and the UI says so.
The simulation advances one waypoint per `POST …/simulate` tick and only progresses while the
dashboard is open and polling (1.5 s, paused when the tab is hidden or nothing is active).

## Google services

| Service | Real job | Config |
|---|---|---|
| Cloud Run | Hosts this Next.js app (standalone Dockerfile) | `gcloud run deploy …` (see below) |
| Firestore | Persists scenarios; one document per workspace; transactional commits | `FIRESTORE_PROJECT_ID`, `FIRESTORE_DATABASE_ID` |
| Gemini API | Parses free text into a reviewable request form (never dispatches directly) | `GEMINI_API_KEY` (Secret Manager), `GEMINI_MODEL` |
| Secret Manager | Supplies `GEMINI_API_KEY` (and optionally `GOOGLE_WEATHER_API_KEY`) to Cloud Run | `--set-secrets` on deploy |
| Weather API | Optional live conditions at a camp’s lat/lng (conditions only) | `GOOGLE_WEATHER_API_KEY` |

Without keys the app runs fully on the in-memory repository + simulation; the UI labels what is
unavailable. Production uses the Cloud Run service identity for Firestore (no committed keys).

## Deploy (Cloud Run)

```bash
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com firestore.googleapis.com secretmanager.googleapis.com
# Firestore: create a Native-mode database (default) in the console once.
# Secrets: echo -n "KEY" | gcloud secrets create GEMINI_API_KEY --data-file=-
gcloud run deploy ps02-flood-swarm --source . --region YOUR_REGION \
  --set-env-vars FIRESTORE_PROJECT_ID=YOUR_PROJECT_ID,FIRESTORE_DATABASE_ID="(default)" \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest
```

Smoke test: `GET /api/health` → `{ ok: true, … }`.

## Official criteria → where they live

| Criterion | Evidence |
|---|---|
| 1. Code quality | `src/domain/*` pure functions with typed I/O; thin `src/app/api/*` handlers; `src/server/*` IO boundary |
| 2. Security | Session-cookie workspaces + ownership checks (`session.ts`, `http.ts`); zod validation; origin check; throttled Gemini; secrets server-only; `.gitignore` blocks keys |
| 3. Efficiency | Deterministic routing/inventory (no model calls); transactions hold no external calls; 1.5 s polling only while active, paused when hidden/finished |
| 4. Testing | `tests/unit/*` (routing, supply, selection, commit, reroute, reopen, blocked, Gemini outputs, validation) + `tests/integration/*` (seeded delivery, isolation, reset) |
| 5. Accessibility | Landmarks, labeled forms with errors, keyboard-first (map has form equivalents), visible focus, `aria-live` order updates, reduced-motion CSS, text route summaries + shapes beyond color |
| 6. Alignment | Weather/supply/routing/dispatch agents + orchestrator; pickup leg in eligibility; closure replan from current waypoint; needs_review + resume |
| 7. Google services | Table above; each service does a real job and the UI reports its status |

## Scope notes

- Omitted: live Weather API key (adapter + UI ready, unverified without a key), browser smoke test
  (no browser tooling in this environment).
- Tooling discrepancy (briefing vs checklist): the participant briefing describes Antigravity setup as
  **optional** (“participants can build with any tool”), while a separate checklist lists it as a
  prerequisite. Built with Muse Code; no Antigravity setup was performed. Confirm with the organizer
  if the checklist gate is enforced.
