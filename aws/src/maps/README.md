# Maps

Gates, parking lots and landmarks that hosts mark for an event, and directions from where a guest is to the right gate. Amazon Location Service finds the guest's street and the road route; the landmarks come from the hosts, because map data is thin around small-town venues.

## Directions (R08)

```js
import { directions } from './directions.js';
await directions(eventId, from, { lang, stepFree, travel, guestId });
```

| Argument | Meaning |
| --- | --- |
| `from` | Where the guest is: `{ lat, lng }`, a street or landmark as text (`'Station Road'`, `'near the Hanuman temple'`), or nothing for the event's main gate |
| `lang` | `'hi'` or `'en'`. Default: the guest's language, then the event's |
| `stepFree` | `true` sends the guest only through step-free lots and gates. Default: the guest's `stepFree` (or `needs` including `'stepFree'`) |
| `travel` | `'car'` (default: park in a lot, walk to its gate) or `'walk'` (straight to a gate) |
| `guestId` | The guest asking, for their language and step-free need. The helpline passes the guest named by the call ticket, never one the model chose |

Returns:

```js
{
  gate: { id, name, lat, lng },
  lot: { id, name, lat, lng } | null,
  link: 'https://www.google.com/maps/dir/?api=1&destination=<gate lat,lng>&travelmode=driving&waypoints=<lot lat,lng>',
  steps: ['Go past Hanuman temple.', 'Park in Lot B.', 'Walk to Gate 2.', 'Enter at Gate 2. Ramp on the left of the gate.'],
  lang: 'en', stepFree: true, travel: 'car'
}
```

- `steps` are short, in the guest's language, ready to be spoken. They name only host-marked places: landmarks within 75 m of the road route and more than 75 m from where the guest is, in the order the guest meets them (at most 4), then the lot, then the gate. The last step is always the gate.
- `link` never holds where the guest is: Google Maps starts from the phone's own location.
- Text in `from` is matched against the event's own places first, then geocoded with Location Service `Geocode`, biased to the main gate. A match more than 50 km away is refused.
- The gate is chosen by Location Service `CalculateRouteMatrix`: the quickest lot (or gate, on foot, or for a gate with no lot) from `from`. The steps come from `CalculateRoutes` along that one route.
- Refusals are `Problem`s from `src/wedding.js` with a message a guest can hear: no gates marked, no step-free gate marked, a place we can't find or that is too far away. The helpline hands over to a host on any of them.

## Places

Stored by `places.js` as `pk W#<eventId>`, `sk PLACE#<placeId>`, `{ place, ttl }`. `ttl` is copied from the event's `META`, and the items go when the event is erased.

```js
{ id: 'gate-2', kind: 'gate', name: { en: 'Gate 2', hi: 'गेट 2' }, lat: 24.5995, lng: 73.7012, stepFree: true, main: false, note: { en: 'Ramp on the left of the gate.', hi: '...' } }
{ id: 'lot-b', kind: 'lot', name: { en: 'Lot B' }, lat, lng, gate: 'gate-2', stepFree: true }
{ id: 'temple', kind: 'landmark', name: { en: 'Hanuman temple', hi: 'हनुमान मंदिर' }, lat, lng }
```

- `kind`: `gate`, `lot` or `landmark`. A lot names the gate it leads to; a gate can't be removed while a lot leads to it.
- `name.en` is required, `name.hi` optional (English is used when it is missing). `note` is spoken after the place's step.
- `main` marks the gate for guests who give no starting point. Without one, the first gate is used.
- `stepFree` on a gate: no steps to get in. On a lot: a step-free path to its gate.
- `positions(places)` returns `{ [English name]: [lng, lat] }`, the shape `groupPickups` takes (shared pickups, R13: [PICKUPS.md](PICKUPS.md)).
- Up to 60 places per event. `id` is lower-case letters, digits and `-`, made up when missing.

## Routes

`routes.js` exports a route table, `{ method, path: RegExp, run({ params, token, body }) }`. `aws/src/api.js` mounts it with one line, after the rate limit. A route with `limit: [name, perMinute]` gets its own limit per caller too: the directions routes allow `DIRECTIONS_PER_MINUTE` (12), since each one makes paid Location calls. Every route checks its own caller: the host key for `/api/w/...`, a guest token for `/api/g/...`.

| Route | Caller | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/w/:id/places` | host | | `{ places }` |
| `POST /api/w/:id/places` | host | `{ type: 'place.put', data: place }`, `{ type: 'place.remove', data: { id } }`, `{ type: 'places.demo' }` | `{ places }` |
| `POST /api/w/:id/directions` | host | `{ from, stepFree, travel, lang }` | directions, to preview what a guest hears |
| `POST /api/g/:id/directions` | guest | `{ from, stepFree, travel, lang }` | directions for that guest |

## Demo venue

`demo.js` holds a fictional venue, Sitara Bagh, loaded by `places.demo`: gate 1 (main, steps), gate 2 (step-free, ramp), lot A to gate 1, lot B to gate 2, and landmarks on two approach roads. From Station Road crossing a guest is sent past the Hanuman temple and the blue water tank to lot B and gate 2. From the Lake Road bus stop a guest goes to lot A and gate 1, unless they need a step-free route. The coordinates are made up for the demo; the real venue and city are an open question in the PRD.

## What a screen needs (for the ui lane)

- Host control room: a list of places with kind, name in English and Hindi, a pin on a map (or lat and lng), the lot's gate, step-free and main switches, a note; buttons to save, remove, and load the demo venue. A "try it" box that calls `POST /api/w/:id/directions` and shows the steps and the link.
- Guest page: "Get directions" opens `link`; the steps are shown under it in the guest's language.

## Tests

`aws/test/maps/` with DynamoDB Local and a faked Location Service (`fakes.js`). `npm test` from `aws/`.
