# Safar Kundli: journey risk score (R05)

Scores one leg of a journey on everything that can break it, with a one-line reason per hazard and a cited source per reason. Fog is one hazard among several. A score only suggests: nothing here books, cancels or changes a ticket.

## Contract

```js
import { score, rankByRisk } from './score.js';
import { loadData } from './data.js';

const data = await loadData({ news });
score(leg, { now, data });
rankByRisk(options, { now, data });
```

`score(leg, { now, data })` returns:

| Field | Meaning |
| --- | --- |
| `score` | 0 to 100, computed here (see [How the score is made](#how-the-score-is-made)) |
| `band` | `'low'` (under 30), `'medium'` (30 to 59), `'high'` (60 and up) |
| `reasons` | one line per finding, worst first. If nothing was found, the first line is `No hazard found. Checked: ...` naming every check that ran. Missing inputs are said here too, never filled in |
| `sources` | `[{ name, url, checked }]`, one per distinct source behind a reason. `checked` is the date or time the source was read, `null` for an input that was not loaded |
| `hazards` | the findings themselves, `[{ hazard, level, reason, source }]`, worst first. The UI names the top one in its banner |
| `checks` | the label of every check that ran for this leg |

`now` is milliseconds. `data` defaults to the history tables bundled with the code, with no live alerts, notices or news. `loadData()` reads the newest copies from `RISK_BUCKET` when it is set.

`rankByRisk(options, ctx)` returns the options, each with a `risk` field holding its `score()`, safest first, then earliest departure.

### A leg

```js
{ mode: 'train' | 'flight' | 'road', number, airline, dep: '2026-12-26T06:00', arr, from: 'Delhi', to: 'Lucknow', via: ['Kanpur'],
  booking: { status: 'waitlist' | 'rac' | 'confirmed', position, simulated: true } }
```

Times are Indian time, as everywhere else until R14. `from`, `to` and `via` are place names; the places we know (with their district names, for alert matching) are in `places.js`. `airline` is the IATA code; without it, the first two characters of `number` are used. `booking` is optional.

### API route

`routes.js` exports a route table for core to mount:

- `POST /api/risk/score` with `{ leg }` returns one `score()`.
- `POST /api/risk/score` with `{ legs: [...] }` (1 to 20) returns `{ ranked }` from `rankByRisk`.

Bad legs get a 400 with a plain message.

## Hazards

One module per hazard in `hazards/`, each exporting `name`, `label`, optionally `applies(leg)`, and `check(leg, { now, data })`. A check returns `{ hazard, level, reason, source }`, a list of them, or nothing. `level` is `high`, `medium`, `low`, or `missing` when an input was not loaded. `score()` treats every module the same way, so a new hazard is a new module in `hazards/index.js` and nothing else.

| Module | Hazard | Inputs | Levels |
| --- | --- | --- | --- |
| `fog.js` | fog | `fogCheck()` in `web/fog.js` (railway fog list, see `docs/fog-data.md`); dense fog alerts at any place on the leg | list `cancelled` or `shortened` high, `possible` medium; alerts by severity |
| `rain.js` | heavy rain | heavy rain and flood alerts; heavy rain history | alerts by severity; history `medium` at 2% of days or more, else `low` |
| `cyclone.js` | cyclone | SACHET cyclone alerts by place; GDACS cyclones within 500 km of a place on the leg | by severity |
| `snow.js` | snow and ice | snow, ice and avalanche alerts; snow history | as rain |
| `cold.js` | cold wave | cold wave and cold day alerts; cold night history | alerts by severity; history `medium` at 25% of days or more |
| `airline.js` | airline cancellations | DGCA cancellation rate for the airline, latest month before today | 3% and up high, 1.5% and up medium, else low |
| `trains.js` | train cancellations | railway notices other than fog (`notices/latest.json`) | cancelled high, diverted medium, rescheduled low |
| `waitlist.js` | waitlist | `leg.booking` | position 20 and up high, below medium, RAC low |
| `news.js` | road and news | News watch (R06) matches: `[{ headline, url, outlet, status, places, at, days }]` | confirmed high, reported medium |

Alert severity: CAP `Extreme` and `Severe` are high, `Moderate` medium, `Minor` low. GDACS Red is `Extreme`, Orange `Severe`, Green `Moderate`. An alert counts when it names a place on the leg (or, for GDACS, is within the radius), has not expired, and overlaps the leg's departure to arrival.

### Waitlist

Waitlist positions in the demo come from a simulated feed, not a real PNR. Every reason says `(simulated)` and its source is named "Simulated waitlist feed, demo only, not a real PNR", so the screen can label it. No clearing odds are shown: we have no cited source for them.

### For News watch (R06)

Pass matches into `loadData({ news })` as `[{ headline, url, outlet, status: 'reported' | 'confirmed', places: ['Dehradun'], at: ISO time, days: 1 }]`. `places` uses the names in `places.js`. Only the headline, link and outlet are shown.

## How the score is made

Each finding is worth a fixed share: high 70, medium 40, low 15, missing 0. Findings combine as independent chances: `score = 100 × (1 − Π(1 − share/100))`, rounded. One high finding gives 70; two mediums give 64. These shares and the thresholds above are our own rules, not measured odds, and every reason quotes the raw number it came from.

## Data

| Table | Source | Read | Notes |
| --- | --- | --- | --- |
| `history/climate.json` | [Open-Meteo historical weather API](https://open-meteo.com/en/docs/historical-weather-api), ERA5 reanalysis (CC BY 4.0), 2016–2025 | 18 Dec 2026 | Counted by `history/build.js`, per place and month: days with at least 64.5 mm of rain ([IMD glossary](https://imdpune.gov.in/Reports/glossary.pdf), "heavy rain"), days with 1 cm or more of snow (our own mark), days with a low of 4 °C or less on the plains and 0 °C or less in the hills ([IMD cold wave FAQ](https://internal.imd.gov.in/section/nhac/dynamic/faq.pdf)). Reanalysis is a grid cell, not a weather station, and one cold night is not a declared cold wave |
| `history/airlines.json` | DGCA monthly domestic traffic reports | 18 Dec 2026 | Nov 2025, Dec 2025, Jan 2026 and Aug 2026 in full, read from copies of the DGCA PDFs (the DGCA list loads by script). Oct 2026: SpiceJet only, from a PTI report of the DGCA data. Sep, Oct and Nov 2026 figures for other airlines were not found and are not filled in. Air India and Air India Express are one DGCA figure. December 2025 includes IndiGo's crew duty-hour disruption |
| `alerts/latest.json` | [SACHET](https://sachet.ndma.gov.in/) CAP alerts (NDMA, IMD and state agencies) and [GDACS](https://www.gdacs.org/) cyclones | every 30 minutes | Written by `pull.js` |
| `notices/latest.json` | railway notices | not loaded yet | Until loaded, the train check says the input is missing. The fog list is checked either way |

Fog has no history table: Open-Meteo's archive has no fog record we trust, so fog comes from the railway list and live alerts only.

### Updating

- Weather history: `node src/risk/history/build.js 2016-01-01 2025-12-31` from `aws/`. It is slow on purpose: Open-Meteo limits free use, so it waits and retries when told to.
- Airline rates: add a month to `history/airlines.json` with its `name` and `url`. Only numbers read on the page.
- Upload both: `RISK_BUCKET=<RiskBucketName output> node src/risk/load.js`. Each object carries its source and date as S3 metadata.

## AWS

- **S3** (`RISK_BUCKET`): history tables, live alerts and notices. Private, encrypted, erased with the stack.
- **EventBridge** rule, every 30 minutes, runs **Lambda** `RiskPullFn` (`pull.js`), which reads SACHET and GDACS and writes `alerts/latest.json`. If one feed fails, the other is still saved; if both fail, the last good file stays. An alarm fires after two failed pulls in an hour.
- **ApiFn** may only read `history/*`, `alerts/*` and `notices/*`.

## Works anywhere (R14)

- `zones.js`: `instant(local, tz)`, `localIn(ms, tz)`, `inBoth(local, fromTz, eventTz, guestTz)`. Card and leg times are local to a zone; the event's is `event.tz`, default `Asia/Kolkata` (the stored event has no `tz` yet, so the overseas route takes it from the request). `at()` in the alert checks reads unzoned leg times in the event zone, and legs with an offset (`2026-12-26T01:00+00:00`) in theirs.
- Alerts: `pull.js` also reads GDACS floods (100 km radius) and the [WMO Severe Weather Information Centre](https://severeweather.wmo.int/) CAP alerts (`parseWmo`), saved with the SACHET and GDACS ones. The WMO list page and CAP shape are not checked against the live site yet. `London` is in `places.js`.
- `POST /api/risk/overseas` (`routes.js`, mounted in `api.js` with the score route's limit of 30 a minute) takes `{ event, guest, pickup }` and returns `overseasPlan`.
- `overseas.js`: `overseasPlan({ event, guest, pickup })` gives departure, arrival and pickup in the event's and the guest's zones, a one-line message in English, the flight's `score()`, and `visa`: a reminder with links to official Government of India sites only and no advice, given only when the event is in India (`OFFICIAL_VISA_LINKS`). Nothing is returned for a guest from the event's own country. `POST /api/risk/overseas` serves it.

## Tests

`aws/test/risk/`. Nothing touches AWS or the network: `pull.js`, `data.js` and `load.js` export `io`, and `aws/test/risk/fakes.js` holds a fake `fetch`, a fake S3 and fixture alerts.
