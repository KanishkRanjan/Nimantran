// The travel rules. Used by the live service, the simulation and the tests.
// Times are plain minutes, so the caller decides what zero means.
export const CAR_SEATS = 6, LONG_ROAD = 480, LEAD = 120;

const longRoad = o => o.mode === 'road' && o.arr - o.dep > LONG_ROAD;

// In time, enough seats, no long road trip for older guests.
// Then: fewest changes, long road trips last, shortest journey.
export function rank(household, options, seats, { now, deadline }) {
  return options
    .filter(o => o.dep >= now + LEAD && o.arr <= deadline && seats[o.id] >= household.size && !(household.elder && longRoad(o)))
    .sort((a, b) => (a.changes + longRoad(a)) - (b.changes + longRoad(b)) || (a.arr - a.dep) - (b.arr - b.dep));
}

// Older guests choose first, then bigger households, because they are hardest to place.
export function allocate(households, options, when) {
  const seats = Object.fromEntries(options.map(o => [o.id, o.seats])), assign = {};
  const queue = [...households].sort((a, b) => !!b.elder - !!a.elder || b.size - a.size || (a.id < b.id ? -1 : 1));
  for (const h of queue) { const best = rank(h, options, seats, when)[0]; assign[h.id] = best ? best.id : null; if (best) seats[best.id] -= h.size; }
  return { assign, seats };
}

// Share a car when people reach the same place within an hour of each other.
export function packCars(arrivals, window = 60) {
  const cars = [];
  for (const a of [...arrivals].sort((x, y) => x.arr - y.arr || y.size - x.size)) {
    let left = a.size;
    while (left > CAR_SEATS) { cars.push({ from: a.drop, at: a.arr, load: CAR_SEATS, who: [{ id: a.id, size: CAR_SEATS }] }); left -= CAR_SEATS; }
    let car = cars.find(c => c.from === a.drop && a.arr - c.at <= window && c.load + left <= CAR_SEATS);
    if (!car) cars.push(car = { from: a.drop, at: a.arr, load: 0, who: [] });
    car.load += left; car.who.push({ id: a.id, size: left });
  }
  return cars.sort((a, b) => a.at - b.at).map((c, i) => ({ no: i + 1, ...c }));
}
