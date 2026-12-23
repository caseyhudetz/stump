# Stump

A civic web app for the Chicago 44th Ward. It finds parkway tree pits where
the city removed a tree but nobody filed a replanting request, so one person
can walk or bike the ward, confirm the pit is empty, and file a 311 planting
request from the pavement.

The user is the surveyor. Everything is built for one thumb, outdoors, on an
iPhone, possibly moving.

## Layout

    public/index.html   the app — HTML, CSS and JS in one file, no build
    public/match.js     the matching rules, shared by the page and the Worker
    src/worker.js       Worker: /api/marks, /api/watch, /api/patterns, the cron
    src/mission.js      what the Saturday email says and the route it takes
    src/patterns.js     do saplings survive here — the analysis behind that page
    wrangler.jsonc      Worker name, KV binding, cron trigger
    test/               see "Tests" below

`public/index.html` is ~3,600 lines and deliberately single-file: served as
a static asset, no build step, readable end to end. Keep it that way.

`public/match.js` is the one exception, and it earns it: which removals count
as empty pits and what counts as a request already covering one are needed by
the page *and* by the Saturday email, and two copies of a rule that fiddly
drift. It is loaded twice — as a classic `<script>` before the page's own
script (so its functions are globals in time), and imported by the Worker at
bundle time. Hence the guarded `module.exports` at the bottom rather than an
`export` statement: `export` would break the script tag.

**Verify a bundle before pushing**: `node_modules/.bin/wrangler deploy
--dry-run`. Wrangler is a devDependency now, so a broken import is caught
here rather than by a failed deploy.

## Design
Uses the shared Lakeview design system. The block between `lakeview:start` and `lakeview:end` in the page's `<style>` is a copy of `design/lakeview.css` in `caseyhudetz/lab-template`. Do not edit the copy: change the source, then replace the block. App styles go below it and use its variables rather than raw hex values.

## Deploying

Cloudflare's **Git integration** deploys on push to `main`. It is bound to an
existing Worker service, so **renaming `name` in `wrangler.jsonc` does not
create a new Worker — it fails the build**. A new hostname means connecting
the repo to a new Worker in the dashboard. This has bitten before.

KV binding `MARKS`, namespace id in `wrangler.jsonc`. Without it `/api/marks`
answers 503 and the app falls back to device-local storage, which is a real
supported mode, not a broken one.

## Tests

    sh test/run.sh                 all of them (takes ~15 min)
    sh test/run.sh trail swipe     just those
    sh test/run.sh watch wlog      the Worker's own logic, seconds, no browser

First run fetches the map libraries from npm into `test/vendor/`
(gitignored). The runner starts its own static server on `$PORT` (8150).

21 suites. Most drive a real Chromium against the real page, stub the city's
API and the map libraries, and **print what they found rather than asserting
silently** — the output is meant to be read, and a suite ends with `page
errors: none` when it passed. `wlog` and `watch` are plain Node tests of the
Worker (merge logic, and the Saturday email with the city and the mail service stubbed);
they need no browser and run in seconds. `chk` is a one-second syntax check;
run it after every edit before anything slower.

Suites are named for what they cover: `trail` (the audit trail), `swipe`
(sheet dismissal, the override), `link` (the third answer, photos), `spot`
(one-tap tasks, geocoding), `photo`/`across` (EXIF matching), `dup`
(duplicate detection), `agent`
(the text handed to an AI agent), `keep` (reports surviving the city's data), `card`/
`sheet`/`vec` (the bottom card and the map), `queue`, `four`, `pop`, `tidy`,
`trim`, `third`, `watch` (the Saturday mission) and `lives` (the survival
analysis).

## The Saturday mission

A cron trigger (`0 13,14 * * SAT`, UTC) runs `scheduled` in the Worker, which
goes ahead only when it is 8am in Chicago. It finds closed removals with no
planting request nearby, drops any already answered in the app and any where a
new tree was **completed nearby since the removal was asked for**, and emails
the rest as a walk of up to four stops. Four, because Google Maps in a phone
browser takes three stops and a destination. Extra spots are listed under it.

That last rule is stricter than the map, which still shows those spots. The
email names what it left off.

It used to be nightly and mention each pit once. Now every unanswered spot
comes back each week, and the KV key `watched:v1` only decides which ones say
"New". It is written only after an email is delivered.

`GET /api/watch` is a dry run: it reports what it would send and writes
nothing. It also carries `diagnostics`: the binding names the Worker can
actually see, plus each secret masked. A secret saved in the dashboard but
absent from that list was not deployed, which is a different fix from a wrong
value.

    ?preview=1  shows the email as a page. Sends nothing.
    ?test=1     sends this week's mission now, marked [Test], and hands back
                what the mail service said. Touches no state.
    ?run=1      does the cron's job immediately, state and all.

The last two are spaced five minutes apart via a KV timestamp. That is courtesy, not
security: the only address either can reach is the configured one.

Delivery is Cloudflare's `send_email` binding (`EMAIL`), so there is no API key.
It sends from `NOTIFY_FROM`, on hearabouts.fyi because that domain is set up
for mail in this account, and only to addresses verified under Email Routing.
The recipient is `NOTIFY_TO`, a secret on the Worker because this repo is
public:

    wrangler secret put NOTIFY_TO

Without it the run still happens and simply has nowhere to send, which is a
supported state, not a failure.

## Short lives — `/api/patterns`

Computed from a city response cached for an hour, rendered as a page because it is meant to be
read. Three things, in descending order of how much you can trust them:

- **Repeat losses** — addresses with two or more completed, non-duplicate removals. No matching of a
  planting to a removal at all, so almost nothing can go wrong with it.
- **Cohorts** — completed plantings per year, and how many of those addresses
  saw a removal within 1/2/3 years. Has a denominator, so it is a rate.
- **Planted then pulled** — the individual pairs. Leads, not findings.

Three limits are stated on the page itself and must stay there. **311 has no
tree identity**, so pairs are matched on address and one address can hold two
pits. **A planting request closing is a proxy for a tree going in**, not proof.
And the record only runs back a few years, so the only pairs visible are ones
where planting *and* loss both fall inside the window — which is why the page
must never report an average lifespan. That number is computable and would
describe nothing but the dead.

The confounder that would eat any finding is **emerald ash borer**: a block
with several removals may just be a block planted with ash in the 1970s. 311
carries no species. Chicago's street tree inventory does, and pairing the two
is the unexplored next step.

## The environment this runs in

Claude Code sessions here are sandboxed and **cannot reach CDNs, tile hosts,
`data.cityofchicago.org`, `nominatim.openstreetmap.org`, or `workers.dev`**.
npm *is* reachable. Consequences:

- Every external dependency in the app needs an automatic fallback, and each
  one is tested with the dependency stubbed as failing.
- Claims about the city's data cannot be checked live. The app computes them
  at runtime rather than hardcoding what the data "usually" looks like.
- Verification is Playwright against stubs, never a live fetch.

## Data

**Source.** Chicago 311 via SODA (`data.cityofchicago.org/resource/v6vf-nfxy`),
ward 44. Sites are Tree Removal Inspections, closed, minus addresses with a
Tree Planting Request that is open or was filed after the removal was *asked
for*. Not after it closed: the city closes removals in bulk, sometimes after
the replacement is planted. A closed removal is paperwork, not proof a tree
is gone. Repeat reports carry `duplicate: true` (the status never says so)
and requests can be `Canceled`; neither is a separate event. Planting requests are pulled whole
(open and closed) — the ward's median wait and the duplicate rate are
computed from them, not assumed.

**A mark** is one person's answer about one site, keyed by the removal's SR
number (or `spot:<base36>` for a pit the city has no row for):

    { state, at, by?, sr?, note?, site?, log? }

- `state` — `open | tree | none | req | wait`
- `site` — a snapshot, because **filing a request removes the site from the
  city's query**; without this, filing erased the record of having filed.
- `log` — capped event history, appended never rewritten, so the trail can
  say when the pit was found empty *and* when it was filed.

**Sync.** One KV key holds every mark. Last-write-wins per site by timestamp
— **except `log`, which is merged as a union**, because two phones each hold
half of what happened. Future timestamps are clamped server-side.

**Photos** live in IndexedDB on the device that took them, never in the mark.
The marks blob is downloaded whole on every sync. And a page cannot put a
file into another site's file picker, so a photo on the server would not help
at the 311 form anyway — the point of keeping it is knowing *which* photo.

**Copy for an agent.** `agentText` is the 311 packet written for an AI agent
that starts cold in another app: the job, the evidence, open requests nearby,
the form and what to bring back. It tells the agent to wait for a yes before
submitting, because it files under a real person's name.

## Decisions worth not relitigating

- **Vector basemap** (OpenFreeMap Positron via MapLibre + Leaflet). Raster
  tiles pixelate past their native zoom; a `maxNativeZoom` cap was the
  original bug. CARTO's tiles need an API key. Raster OSM is the fallback,
  behind a 7-second timer because **MapLibre fails a style silently**.
- **Never assert a photo's pit** unless one candidate is both close and
  clearly closer than the next — a phone fix cannot tell one side of a
  Chicago street from the other, and doing so read a fresh stump as an
  existing filing.
- **Inputs are ≥16px** or iOS zooms the page on focus.
- **Say each thing once.** Repeated wording across a card was a recurring
  complaint; check adjacent blocks before adding another sentence.
- **The record can be overruled.** A parkway holds two pits; the city's row
  holds one address. Wherever the app says "nothing to do here", it offers a
  way to disagree.

## Working preferences

- **Automerge is authorized**: commit, open a PR, merge, without asking.
  Branch is `claude/app-alignment-padding-map-9yv155`.
- Commit messages and PR bodies carry the *reasoning*, not just the change —
  `git log` is the design record for this project and is meant to be read.
  Prose, not bullet-point summaries of the diff.
- Say plainly when something was my own bug. Several were.
- Verify before claiming. Run the suites; quote what they printed.
