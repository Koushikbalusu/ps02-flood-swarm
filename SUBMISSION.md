# Submission handoff — PS 02

## Link 1 — Public GitHub repository

- Clone URL (verify ends in `.git`): **PENDING — publish `ps02-flood-swarm/` to a new public repo
  with exactly one branch, then paste the `https://github.com/<you>/ps02-flood-swarm.git` URL here.**
- Before pushing, from `ps02-flood-swarm/`: `rm -f .probe && rm -rf node_modules .next`,
  then `npm install` (generates the lockfile CI and Cloud Run builds pin to), then
  `npm run typecheck && npm test && npm run build`, then
  confirm size with `git count-objects -vH && du -sh .git` (must stay under 10 MB).
- Do NOT commit `.env`, `*-key.json`, or service-account files (see `.gitignore` / `.env.example`).

## Link 2 — Public Vercel URL

- URL: **PENDING — deploy per README (Vercel dashboard + Cloud Shell WIF steps),
  then paste the `https://…vercel.app` URL here.**
- Keep the deployment available until winners are announced. Verify `/api/health` returns
  `{ ok: true, backend: "firestore" }` and the demo runs end to end on the public URL
  before submitting.

## Link 3 — Public LinkedIn post URL

- URL: **PENDING — publish the draft below from the registration-email account, then paste the post URL.**

---

## LinkedIn draft (copy-paste; replace bracketed links after publishing)

Just built PS 02: Autonomous Emergency Response & Supply Chain Logistics Swarm for the
PromptWars × NIAT_KKH hackathon — a flood relief dispatch dashboard for coordinators.

How it works: create a scenario (camps, suppliers, inventory, vehicles, road network) or run the
seeded flood demo. The system checks stock, picks the lowest-travel-time supplier + vehicle pair,
reserves inventory atomically, and simulates delivery waypoint by waypoint. When a road closes
mid-transit, it reroutes from the vehicle's current position — same order, same vehicle, same
reservation — and highlights the ETA change. Block every road and the order moves to Needs review
with the reason; reopen a road and it resumes.

Inputs: manual setup + simulated weather/vehicle movement/ETAs (all labeled); Gemini assist and live
weather only where keys are configured, and the manual path always works. Decisions (inventory,
Dijkstra routing, dispatch choice, reroutes) are deterministic code, not model calls.

Stack: Next.js 14 + TypeScript (strict) on Vercel, Firestore transactions via keyless
Workload Identity Federation, Gemini API parsing, optional Google Weather API.

Demo: [VERCEL_URL] · Code: [GITHUB_URL]

#PromptWars #NIAT #Hackathon #FloodRelief #Logistics #NextJS #GoogleCloud

---

## 60-second judging demo script (ends with reroute + delivery)

1. Open the Vercel URL → **Run flood demo**.
2. Dispatch panel → request “100 water_kits for Camp A” → **Dispatch**. Point out: “Supplier A
   skipped — 60 of 100 kits available.”
3. **Run simulation** → narrate: “Reserved at Supplier B, picked up, heading over Bridge Road.”
4. **Trigger demo closure (Bridge Road)** → point out: same order id, new route via South Road,
   ETA jumped 18 → 35 min estimated.
5. Let it finish → “Delivered.” **Reset demo** to replay. (Backup: close all roads → Needs review →
   reopen → Resume.)

## Final three-link checklist

- [ ] Public GitHub repo, one branch, < 10 MB, clone URL ends in `.git`
- [ ] Public Vercel URL stays up; `/api/health` shows `backend: "firestore"`; demo replayed on the public URL
- [ ] Public LinkedIn post published (draft above); post URL collected
- [ ] All three links submitted through the Innovator Dashboard during the ON-GOING window
