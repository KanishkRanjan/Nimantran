# Pickups and the travel desk (R13)

`aws/src/maps/pickups.js`. Kept apart from the rest of the maps lane (`README.md`, R08) so the two tasks never edit the same file. R08's README can link here.

## Contract

### `groupPickups(arrivals, { places, window = 60 })` returns `Promise<car[]>`

| In | Shape |
| --- | --- |
| `arrivals` | `[{ id, size, arr, drop, to? }]`, at most 800. `arr` is minutes (as `mins()` in `src/wedding.js` gives). `drop` names the station, airport or bus stand the guest reaches. `to` names where the car takes them, `venue` by default (a hotel, say) |
| `places` | `{ [name]: [longitude, latitude] }` for each `drop` and `to`. R08's `PLACE#` items are the source once they exist |
| `window` | minutes; guests reaching the same `drop` within it may share a car |

Out, one entry per car, in order of pickup time:

```js
{ no: 1, from: 'Station A', at: 600, load: 4, who: [{ id, size }],
  stops: ['Hotel D', 'venue'], optimized: true, metres: 12000, seconds: 1800 }
```

- Grouping is `packCars()` from `web/plan.js`: same `drop`, within `window` minutes of the car's first guest, at most `CAR_SEATS` (6) people. 60 minutes shares a car, 61 doesn't. A household bigger than a car is split across cars.
- Station names must be unique across cities (`Lucknow Charbagh`, not `Station`), because the grouping key is the name.
- `stops` are the distinct `to` places of the car's guests. Amazon Location Service `OptimizeWaypoints` (Routes API, `TravelMode: Car`, `FastestRoute`) orders them from the car's `from`, and gives the drive's `metres` and `seconds`. A car with one stop sends it as the `Destination`, so its time and distance still come from Location Service.
- `optimized: false` means Location Service was not asked or not trusted: a place has no valid position, the call failed (`failed` holds the error name only), or the answer dropped or repeated a stop. The stops then stay in the order guests booked, and the screen should say the order is not optimised.
- At most 5 cars are sent to Location Service at once.
- Bad input throws `Problem(400, message)` with a message a host can act on.

### `travelDesk(guests, cars = [])` returns `desk[]`

`guests` are the book's guests (`{ id, size, city, trip }`); `cars` is the output above or the book's `hostView().cars`.

```js
[{ city: 'Agra', households: 2, people: 5,
   guests: [{ id, size, mode, arr, drop, cars: [1, 2] }] }]
```

- One entry per origin city, matched without case or extra spaces; the first spelling seen is shown.
- Biggest city (by people) first, then by name. Guests with no city come last under `city: null`.
- Guests inside a city are in arrival order; guests with no trip yet come after those with one.
- Returns ids only. The host screen joins names it already holds, so no name or phone passes through this function.

## Who calls it

Core mounts it on the host API (host token check first), for example `GET /api/w/<eventId>/pickups` returning `{ cars, desk }`. The API function's role already holds `geo-routes:OptimizeWaypoints` (`aws/infra/lib/pickups.js`).

## What the travel desk screen needs (UI lane)

- A column per origin city with household and people counts, biggest first, and a "City not given" column last.
- Under each city, guests in arrival order: mode, arrival time, drop point, and the car numbers picking them up, or "no car yet".
- A car list: car number, station, pickup time, seats used of 6, stops in order, drive time and distance, and "order not optimised" when `optimized` is false.
- Tapping a car highlights its guests on the desk.
