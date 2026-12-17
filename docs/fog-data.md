# The fog list

`web/fog.js` holds 105 train numbers that Indian Railways has cancelled or cut short for fog between 1 December 2026 and 2 March 2027. It was checked on **17 December 2026**. 100 are cancelled, on some or all of their days, and 5 are cut short.

It is not complete. Railways also change these lists during the season.

## What to say

- Never turn "no match" into "your train is running". Say: "Not on the list we checked on 17 December 2026."
- Always point people to NTES or the 139 helpline.
- `possible` means it depends on the day the train left its first station. Don't show it as a cancellation.
- If `trainNumber()` returns an empty string, the number couldn't be read. Ask for it again.

| Result | English | Hindi |
| --- | --- | --- |
| `cancelled` | Train 14003 is on the railways' fog cancellation list for this date. Check on NTES or call 139, then plan another way. | ट्रेन 14003 इस तारीख़ के लिए रेलवे की कोहरे वाली रद्द सूची में है। NTES या 139 पर जाँच लें, फिर दूसरा रास्ता सोचें। |
| `shortened` | Train 14681 won't run from Ambala Cantt to Jalandhar City on this date. Check that your stops are still covered. | ट्रेन 14681 इस तारीख़ को Ambala Cantt से Jalandhar City के बीच नहीं चलेगी। देख लें कि आपके स्टेशन इसमें तो नहीं हैं। |
| `possible` | Train 12505 may be cancelled. It depends on the day it leaves its first station. Check on NTES or call 139. | ट्रेन 12505 रद्द हो सकती है। यह इस पर निर्भर है कि वह पहले स्टेशन से किस दिन चलती है। NTES या 139 पर जाँच लें। |
| `null` | Not on the list we checked on 17 December 2026. Check on NTES or call 139 before you leave. | 17 दिसंबर 2026 को देखी गई सूची में यह ट्रेन नहीं है। निकलने से पहले NTES या 139 पर जाँच लें। |

For `possible` with `kind: 'shortened'`, say "may be cut short" instead.

## How it was made

We found no official notice online that could be read directly. The list comes from news reports of notices by East Central, North Eastern, Northern and Northeast Frontier Railway. Several name the railway officer they quote.

A train is included only if two different publishers give its number and the same dates, and its weekdays if it loses only some days. Those publishers are often repeating the same railway notice, so they catch typing mistakes, not mistakes in the notice. Aggregator sites were not counted.

Each entry in `web/fog.js` names its sources, and `SOURCES` there has the links. All were checked on 17 December 2026.

Where a report printed every cancelled date, we checked that they match our weekdays.

**First station or boarding day.** The notices give the day a train leaves its first station. Someone boarding further along may get on a day or more later, and we don't ask where they board. So `fogCheck` looks at every day the train could have started. If all are hit, the answer is certain. If only some are, it is `possible`.

That needs the number of midnights each train passes (`nights`). Those come from timetables on erail.in, which is not official. They affect only `cancelled` versus `possible`, and how many days after a listed date we still warn.

## Where reports disagreed

- **12207, 12209:** end on 2 March (ETV Bharat, Amrit Vichar and others) or 28 February (Amar Ujala Lucknow, Prabhat Khabar). We use 2 March. Both run on Tuesdays, and 2 March is a Tuesday.
- **14617, 14618:** two reports end them a day earlier. Most say 2 March and 28 February, which we use.
- **15483, 15484, 15910:** an early Patna Press report ends them on 16 January, 1 March and 23 February. Its own later report and others say 27 February, 26 February and 2 March, which we use.
- **14111, 14112:** First Bihar says Mondays and Wednesdays, others say fully cancelled. The timetable shows they run only on those two days, so both are right.
- **12207 to 12210** become 14695 to 14698 in January. Both sets of numbers are in the list.

## Left out

These may well be cancelled. We couldn't confirm the details.

| Train | Why |
| --- | --- |
| 14214 Nepalganj Road–Varanasi | Reports agree it is cancelled from 2 December, but end it on 24 February or 1 March |
| 11905, 11906 Agra–Hoshiarpur | Only one news report gives dates |
| 15083, 15084 Chhapra–Farrukhabad | The two lists of dates differ in February |
| 15120 Dehradun–Banaras; 15127, 15128 Banaras–New Delhi; 25035, 25036 Moradabad–Ramnagar | Only one news report gives full dates |
| 64445 Ghaziabad–Delhi; 74031, 74038 Garhi Harsaru–Farrukhnagar | Only one news report names them |
| 18103, 18104 Tatanagar–Amritsar | Named without dates |
| 12523, 12524 | Old numbers of 15725 and 15726. Only one report links them |
| The rest of the 25 Delhi division trains | No report we found names them all |

Last winter's lists look almost the same, with many of the same numbers. Reports for 2025-26 were not used.

## Updating it

1. Look for newer notices first, then news reports. Check the year in the text, not only the headline.
2. Edit the rows in `web/fog.js`. Use first-station dates, and weekdays from 0 for Sunday. Leave weekdays empty if every run is cancelled.
3. For a new train, set `nights` to the departure time plus the journey time, in whole days, rounded down.
4. Recheck the old rows too, then change `CHECKED` and the dates on this page.
5. Run `npm test`. It fails if a start or end date doesn't fall on a listed weekday, or if an entry has fewer than two sources.
