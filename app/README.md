# app: the React screens

New screens, in React with plain JavaScript (JSX), built by Vite into `app/dist` and served from the site at `/room/`. Today it holds one screen: the hosts' control room (R11).

```bash
npm ci
npm test
npm run dev
```

`npm run dev` serves on Vite's port and sends `/api`, `/live` and the site's CSS and fonts to the local AWS version (`npm run db && npm run dev` from the root, port 4331). Open `/room/#<eventId>.<host key>`, or press "Control room" on a host page. With no key in the link, the room uses the key the host page saved in this browser.

## What the control room shows

| Part | Where it comes from |
| --- | --- |
| Headcount: coming, reached, on the way, need help (people, not households) | the host view, `GET /api/e/:id`, reloaded on every live nudge |
| Map | `map` from `GET /api/health` (an Amazon Location style URL). Pins: places from `GET /api/e/:id/places` (R08) and the latest `guest.location` / `driver.location` events. With no map, the same pins are listed |
| News | `news.match` events. "Reported" until a story arrives as `confirmed`, and it never goes back. Only `https://` links |
| Alerts | `guest.arrived`, `radar.planb`, `radar.waitlist.stuck`, worded by `headline()` in `web/live.js`. Simulated feeds are marked |
| Needs a call | guests coming who asked for help and haven't arrived |

Without the live channel (`live: false` in health) the room reloads every 15 seconds and says so. All wording is in `src/words.js`; an event's template can replace any of it with `template.words` (R18).

## The landing page

The product landing page is the second Vite entry: `landing.html` with its code in `src/landing/`, built next to the control room into `app/dist`. `pageFor()` in `aws/infra/edge/route.js` serves it at `/` once `/room/landing.html` exists, and falls back to `/index.html` before that. The old page (with the interactive demo) stays at `/index.html`, and the landing page links to `/index.html#room`. three.js is loaded lazily, after the first paint, and with reduced motion on the page stays a still, readable fallback. Local `npm run dev` in `aws/` still shows the old page at `/`.

## Rules

- Shared rules come from `web/` and `src/` by import (`web/live.js`, `web/common.js`), never copied.
- MapLibre and its worker load only when a map style is set. The worker is served from the site itself, so the page needs no `blob:` or `worker-src` exception.
- The page sends its origin, never the full address, as the referrer (`<meta name="referrer" content="origin">`), which is what the map key's site restriction checks. Tiles are fetched by MapLibre's worker, which takes its referrer policy from its own response headers (`no-referrer`), not from that meta tag, so every map request also sets `referrerPolicy: 'origin'` through `transformRequest`. Without it, every tile came back 403. The host key is in the `#` part, which browsers never send.
