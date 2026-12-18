# Weather card (R15)

Typical weather for an event's dates, a packing tip, and how many blankets and outdoor heaters to arrange. It is **typical weather from past years, not a forecast**, and the card says so in `notice` and `forecast: false`.

## Contract

```js
import { weatherCard } from './weather.js';
const card = await weatherCard({ eventId, venue: { name, latitude, longitude }, from: '2026-12-26', to: '2026-12-28', headcount: 120, outdoor: true });
```

| Input | Rule |
| --- | --- |
| `eventId` | 1 to 64 of `A-Z a-z 0-9 _ -` |
| `venue` | `latitude` -90..90, `longitude` -180..180; `name` optional, 1 to 80 characters |
| `from`, `to` | `YYYY-MM-DD`, at most 14 days, `to` not before `from` |
| `headcount` | whole number 0..5000: people at the evening, or staying the night |
| `outdoor` | optional, default `true`; `false` means no outdoor heaters |

Bad input throws `Problem(400)`. If the history can't be read, it throws `Problem(502)` and no figures are guessed.

The card:

```js
{
  eventId, kind: 'typical-weather', forecast: false,
  notice: 'Typical weather for these dates in 2016–2025. Not a forecast.',
  place: { name, basis: { name, latitude, longitude, stored } },
  dates: { from, to }, years: { first, last, count },
  figures: [{ id, label, value, unit, source, definition? }],
  packing: { text, source, from: [figure ids] },
  cold: { headcount, outdoor, figures: [{ id: 'blankets' | 'heaters', label, value, unit, source, from: ['coldNight'] }] },
  sources: [{ name, url, checked }]
}
```

Every figure carries a `source` `{ name, url, checked }`, the same shape as `score()` in Safar Kundli. Climate figures point at the Open-Meteo request they came from; blankets, heaters and the packing tip point at the rule below. `basis` says which point the history is for: a stored demo city within 25 km of the venue (`stored: true`), or the venue itself.

## Where the numbers come from

- **History.** The [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) (`archive-api.open-meteo.com/v1/archive`), daily `temperature_2m_max`, `temperature_2m_min` and `precipitation_sum`, at the venue's latitude and longitude, local time zone. Open-Meteo's default "best match" blends ECMWF ERA5 reanalysis and ECMWF IFS. The fetch goes through `io.fetch`, which tests replace; tests never touch the network.
- **Reference years.** The ten most recent years in which the same calendar dates are at least 7 days in the past (the archive runs a few days behind). For an event on 26 Dec 2026, read on 18 Dec 2026, that is 2016 to 2025. A stay across the new year keeps each year's nights together.
- **Stored demo cities.** `weather-data/` holds December 2016 to 2025 for Amritsar, Delhi, Jaipur and Lucknow, read from Open-Meteo on 18 Dec 2026. Each file keeps the exact request URL and date read, and the card shows them. A venue within 25 km of one of these, on December dates, needs no network call; any other venue or month is fetched live.

## Figures

| Figure | How |
| --- | --- |
| Typical day high | Mean of daily maximums over every reference day, °C, one decimal |
| Typical night low | Mean of daily minimums over every reference day |
| Cold night | Nearest-rank 10th percentile of the daily minimums: one night in ten is this cold or colder |
| Rainy days | Share of reference days with 2.5 mm of rain or more, the India Meteorological Department's rainy-day threshold ([IMD glossary](https://imdpune.gov.in/Reports/glossary.pdf), read 18 Dec 2026) |

## Cold-night plan

**This is our own planning rule, not an official standard.** We found no published standard for blankets or patio heaters per guest, so the bands are a starting point for the hosts to adjust. They use the cold night, not the average, so a plan holds on nine nights in ten.

| Cold night | Blankets per guest | Guests per outdoor heater |
| --- | --- | --- |
| below 5°C | 2 | 10 |
| 5°C to below 10°C | 1 | 15 |
| 10°C to below 12°C | 1 | 25 |
| 12°C to below 15°C | 0 | 25 |
| 15°C and above | 0 | none |

- Blankets = ceil(headcount × blankets per guest × 1.10). The 10% is spare.
- Heaters = ceil(headcount ÷ guests per heater), outdoor evenings only; 0 when `outdoor` is `false`.

Example: 120 guests, cold night 2.6°C: 264 blankets and 12 heaters.

## Packing tip

Picked from the same figures, and it quotes them: below 5°C a heavy coat and thermals; below 12°C a warm jacket or shawl; below 18°C a light jacket; otherwise light clothes. A day high under 20°C adds "keep a warm layer on all day". Rainy days at 20% or more add an umbrella. These thresholds are our own rule too.

## Credits

- Weather history: [Open-Meteo](https://open-meteo.com/), data under [CC BY 4.0](https://open-meteo.com/en/licence). Reanalysis from the Copernicus Climate Change Service (ERA5) and ECMWF; contains modified Copernicus Climate Change Service information.
- Rainy-day threshold: India Meteorological Department glossary.
- NOAA hourly station data (Integrated Surface Database on AWS Open Data) was the other source named in the task. It isn't used yet: Open-Meteo gives gridded daily values for any venue, not only near a station.
