const PLAIN = 'plain', HILL = 'hill';

const ROWS = [
  ['Delhi', 28.61, 77.21, PLAIN, 'New Delhi, Anand Vihar, Delhi Sarai Rohilla, Shahdara, Central Delhi, South Delhi, North Delhi, East Delhi, West Delhi'],
  ['Lucknow', 26.85, 80.95, PLAIN, ''],
  ['Patna', 25.59, 85.14, PLAIN, 'Patliputra'],
  ['Varanasi', 25.32, 82.97, PLAIN, 'Banaras'],
  ['Gorakhpur', 26.76, 83.37, PLAIN, ''],
  ['Kolkata', 22.57, 88.36, PLAIN, 'Howrah, Sealdah, Santragachi'],
  ['Amritsar', 31.63, 74.87, PLAIN, ''],
  ['Chandigarh', 30.73, 76.78, PLAIN, 'Panchkula, Mohali'],
  ['Jaipur', 26.91, 75.79, PLAIN, ''],
  ['Dehradun', 30.32, 78.03, PLAIN, ''],
  ['Guwahati', 26.14, 91.74, PLAIN, 'Kamrup Metropolitan, Kamakhya'],
  ['Chennai', 13.08, 80.27, PLAIN, 'Chengalpattu, Tiruvallur, Kancheepuram'],
  ['Puducherry', 11.94, 79.81, PLAIN, 'Pondicherry'],
  ['Bhubaneswar', 20.30, 85.82, PLAIN, 'Khordha, Khurda, Puri, Cuttack'],
  ['Visakhapatnam', 17.69, 83.22, PLAIN, 'Vizag'],
  ['Mumbai', 19.08, 72.88, PLAIN, 'Mumbai City, Mumbai Suburban, Thane'],
  ['Bengaluru', 12.97, 77.59, PLAIN, 'Bangalore, Bengaluru Urban'],
  ['Hyderabad', 17.39, 78.49, PLAIN, 'Secunderabad'],
  ['Srinagar', 34.08, 74.80, HILL, 'Ganderbal, Budgam'],
  ['Shimla', 31.10, 77.17, HILL, ''],
  ['London', 51.51, -0.13, PLAIN, 'Heathrow, Greater London, City of London'],
  ['Manali', 32.24, 77.19, HILL, 'Kullu']
];

export const PLACES = ROWS.map(([name, lat, lon, terrain, aliases]) => ({ name, lat, lon, terrain, names: [name, ...aliases.split(',').map(a => a.trim()).filter(Boolean)] }));

const byName = new Map(PLACES.flatMap(p => p.names.map(n => [n.toLowerCase(), p])));

export const place = name => byName.get(String(name ?? '').trim().toLowerCase()) || null;

export function legPlaces(leg) {
  return [leg?.from, ...(leg?.via || []), leg?.to].filter(Boolean).map(n => place(n) || { name: String(n), names: [String(n)], unknown: true });
}

const RADIAN = Math.PI / 180, EARTH_KM = 6371;
export function km(a, b) {
  const dLat = (b.lat - a.lat) * RADIAN, dLon = (b.lon - a.lon) * RADIAN;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RADIAN) * Math.cos(b.lat * RADIAN) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}
