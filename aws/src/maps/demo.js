export const DEMO_VENUE = 'Sitara Bagh (fictional demo venue)';

export const DEMO_PLACES = [
  { id: 'gate-1', kind: 'gate', name: { en: 'Gate 1', hi: 'गेट 1' }, lat: 24.601, lng: 73.7, main: true, stepFree: false, note: { en: 'Twelve steps up to the gate.', hi: 'गेट तक बारह सीढ़ियाँ हैं।' } },
  { id: 'gate-2', kind: 'gate', name: { en: 'Gate 2', hi: 'गेट 2' }, lat: 24.5995, lng: 73.7012, main: false, stepFree: true, note: { en: 'Ramp on the left of the gate.', hi: 'गेट के बाईं ओर रैंप है।' } },
  { id: 'lot-a', kind: 'lot', name: { en: 'Lot A', hi: 'पार्किंग A' }, lat: 24.6018, lng: 73.6995, gate: 'gate-1', stepFree: false },
  { id: 'lot-b', kind: 'lot', name: { en: 'Lot B', hi: 'पार्किंग B' }, lat: 24.599, lng: 73.702, gate: 'gate-2', stepFree: true },
  { id: 'station-road', kind: 'landmark', name: { en: 'Station Road crossing', hi: 'स्टेशन रोड चौराहा' }, lat: 24.594, lng: 73.705 },
  { id: 'temple', kind: 'landmark', name: { en: 'Hanuman temple', hi: 'हनुमान मंदिर' }, lat: 24.596, lng: 73.7038 },
  { id: 'tank', kind: 'landmark', name: { en: 'Blue water tank', hi: 'नीली पानी की टंकी' }, lat: 24.5975, lng: 73.7029 },
  { id: 'lake-road', kind: 'landmark', name: { en: 'Lake Road bus stop', hi: 'लेक रोड बस स्टॉप' }, lat: 24.606, lng: 73.698 },
  { id: 'pump', kind: 'landmark', name: { en: 'Petrol pump', hi: 'पेट्रोल पंप' }, lat: 24.604, lng: 73.6988 }
];
