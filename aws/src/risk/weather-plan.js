export const BLANKET_BANDS = [{ below: 5, perGuest: 2 }, { below: 12, perGuest: 1 }];
export const HEATER_BANDS = [{ below: 5, guestsPerHeater: 10 }, { below: 10, guestsPerHeater: 15 }, { below: 15, guestsPerHeater: 25 }];
export const SPARE_PERCENT = 10;
export const RAIN_LIKELY_PERCENT = 20;
export const MILD_DAY = 20;

const band = (bands, coldNight) => bands.find(b => coldNight < b.below);

export function blankets(headcount, coldNight) {
  const b = band(BLANKET_BANDS, coldNight);
  return b ? Math.ceil(headcount * b.perGuest * (100 + SPARE_PERCENT) / 100) : 0;
}

export function heaters(headcount, coldNight, outdoor) {
  const b = outdoor ? band(HEATER_BANDS, coldNight) : null;
  return b ? Math.ceil(headcount / b.guestsPerHeater) : 0;
}

function nights(coldNight) {
  if (coldNight < 5) return `Nights can drop to ${coldNight}°C: pack a heavy coat, thermals, a shawl and warm socks for the evening.`;
  if (coldNight < 12) return `Nights can drop to ${coldNight}°C: pack a warm jacket or shawl, and a thin layer to wear under festive clothes.`;
  if (coldNight < 18) return `Evenings can cool to ${coldNight}°C: a light jacket or stole is enough.`;
  return `Nights stay near ${coldNight}°C or warmer: light clothes are fine.`;
}

export function packing({ dayHigh, coldNight, rainyDays }) {
  const days = dayHigh >= MILD_DAY ? `Days reach about ${dayHigh}°C, so wear layers you can take off.` : `Days stay near ${dayHigh}°C, so keep a warm layer on all day.`;
  const rain = rainyDays >= RAIN_LIKELY_PERCENT ? ` Rain falls on about ${rainyDays}% of days: carry an umbrella.` : '';
  return `${nights(coldNight)} ${days}${rain}`;
}
