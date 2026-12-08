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
npm run lint       # eslint (flat config: next-plugin + react-hooks + unescaped entities)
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

## Google services (hosting is Vercel; Google provides data + AI)

| Service | Real job | Config |
|---|---|---|
| Firestore (Native mode, `(default)`) | Persists scenarios; one document per workspace; transactional commits | `FIRESTORE_PROJECT_ID=promptwars-flood-swarm`, `FIRESTORE_DATABASE_ID=(default)` |
| Workload Identity Federation | Keyless production auth: Vercel OIDC → STS → impersonates a scoped service account | `GOOGLE_CLOUD_PROJECT_NUMBER`, `GOOGLE_WIF_POOL_ID`, `GOOGLE_WIF_PROVIDER_ID`, `FIRESTORE_SERVICE_ACCOUNT_EMAIL` |
| Gemini API | Parses free text into a reviewable request form (never dispatches directly) | `GEMINI_API_KEY` (sensitive Vercel env var), `GEMINI_MODEL` |
| Weather API | Optional live conditions at a camp’s lat/lng (conditions only) | `GOOGLE_WEATHER_API_KEY` |

Local dev and tests use the in-memory repository; the UI labels what is unavailable.
On Vercel, a missing Firestore configuration fails loudly (`/api/health` reports
`"backend": "misconfigured"` and writes return HTTP 503) instead of silently using memory.
Firestore security rules stay in locked mode: the browser never touches Firestore —
every read/write goes through server routes using the Admin SDK, so IAM on the service
account (`roles/datastore.user` only) is the access control. No keys are committed.

## Deploy (Vercel dashboard + Cloud Shell)

1. Push this repo to GitHub and **Import** it in Vercel. Framework preset: Next.js.
   Root Directory: `./` (the repo root is the app). Build command: `npm run build`.
2. In the Vercel project: **Settings > Security > OIDC federation** → enable it and pick
   the **Team** issuer mode. Copy the **team slug** — the issuer is
   `https://oidc.vercel.com/<TEAM_SLUG>`.
3. In Google Cloud Shell (`gcloud config set project promptwars-flood-swarm`):
   ```bash
   gcloud services enable iam.googleapis.com iamcredentials.googleapis.com \
     sts.googleapis.com firestore.googleapis.com
   gcloud iam service-accounts create vercel-ps02 --display-name="Vercel PS02 dispatch"
   export SA=vercel-ps02@promptwars-flood-swarm.iam.gserviceaccount.com
   gcloud projects add-iam-policy-binding promptwars-flood-swarm \
     --member="serviceAccount:$SA" --role="roles/datastore.user"
   gcloud iam workload-identity-pools create vercel-pool --location=global \
     --display-name="Vercel OIDC pool"
   gcloud iam workload-identity-pools providers create-oidc vercel-oidc \
     --location=global --workload-identity-pool=vercel-pool \
     --issuer-uri="https://oidc.vercel.com/<TEAM_SLUG>" \
     --attribute-mapping="google.subject=assertion.sub" \
     --allowed-audiences="https://vercel.com/<TEAM_SLUG>"
   export NUM=$(gcloud projects describe promptwars-flood-swarm --format="value(projectNumber)")
   gcloud iam service-accounts add-iam-policy-binding "$SA" \
     --role="roles/iam.serviceAccountTokenCreator" \
     --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/vercel-pool/*" \
     --condition="expression=assertion.sub.startsWith('owner:<TEAM_SLUG>:project:<PROJECT_NAME>:'),title=vercel-ps02-scope,description=Only this Vercel project"
   ```
   Replace `<TEAM_SLUG>` (Vercel dashboard: team Settings > General) and `<PROJECT_NAME>`
   (Vercel project name). If the STS exchange ever rejects the audience, remove
   `--allowed-audiences` from the provider and retry.
4. In Vercel (**Settings > Environment Variables**), add for Production (and Preview):
   `FIRESTORE_PROJECT_ID=promptwars-flood-swarm`, `FIRESTORE_DATABASE_ID=(default)`,
   `GOOGLE_CLOUD_PROJECT_NUMBER=<NUM from step 3>`, `GOOGLE_WIF_POOL_ID=vercel-pool`,
   `GOOGLE_WIF_PROVIDER_ID=vercel-oidc`,
   `FIRESTORE_SERVICE_ACCOUNT_EMAIL=<SA from step 3>`. Mark `GEMINI_API_KEY` sensitive.
   Optional: `GEMINI_MODEL`, `GOOGLE_WEATHER_API_KEY`. See `.env.example` for sources.
5. **Redeploy** (Deployments > ⋯ > Redeploy) so the functions pick up the variables.
6. Smoke test: `GET /api/health` → `{ ok: true, backend: "firestore", … }`, then run the
   full flood demo in an incognito window (see “Replay the demo”).

## Official criteria → where they live

| Criterion | Evidence |
|---|---|
| 1. Code quality | `src/domain/*` pure functions with typed I/O; thin `src/app/api/*` handlers; `src/server/*` IO boundary |
| 2. Security | Session-cookie workspaces + ownership checks (`session.ts`, `http.ts`); zod validation; origin check; throttled Gemini; keyless WIF auth + sensitive server-only env vars; locked Firestore rules with server-only Admin SDK; `.gitignore` blocks keys |
| 3. Efficiency | Deterministic routing/inventory (no model calls); transactions hold no external calls; 1.5 s polling only while active, paused when hidden/finished |
| 4. Testing | `tests/unit/*` (routing, supply, selection, commit, reroute, reopen, blocked, Gemini outputs, WIF settings, validation) + `tests/integration/*` (seeded delivery, isolation, reset); `npm run lint`; local HTTP smoke of the full demo against the production build |
| 5. Accessibility | Landmarks, labeled forms with errors, keyboard-first (map has form equivalents), visible focus, `aria-live` order updates, reduced-motion CSS, text route summaries + shapes beyond color |
| 6. Alignment | Weather/supply/routing/dispatch agents + orchestrator; pickup leg in eligibility; closure replan from current waypoint; needs_review + resume |
| 7. Google services | Table above; each service does a real job and the UI reports its status |

## Scope notes

- Omitted or unverified: live Weather API key (adapter + UI ready, unverified without a key);
  live WIF/STS exchange and Gemini parsing against real keys (unit-tested offline; verify on the
  deployed URL); browser automation (no browser tooling here — the local HTTP smoke script drives
  the same routes the UI calls).
- Tooling discrepancy (briefing vs checklist): the participant briefing describes Antigravity setup as
  **optional** (“participants can build with any tool”), while a separate checklist lists it as a
  prerequisite. Built with Muse Code; no Antigravity setup was performed. Confirm with the organizer
  if the checklist gate is enforced.
