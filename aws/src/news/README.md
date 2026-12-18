# News watch (R06)

Pulls Indian travel news, sorts each story with Amazon Nova 2 Lite on Bedrock, matches it to the journeys of each event's guests, and tells the other lanes. News only suggests: nothing here books, cancels or changes a ticket.

## Contract

### Event: `news.match`

Sent to the default EventBridge bus, source `nimantran.news`, detail-type `news.match`:

```json
{
  "eventId": "abc123",
  "guestIds": ["g1", "g2"],
  "story": { "id": "s-…", "headline": "…", "url": "https://…", "outlet": "thehindu.com", "summary": "Our own one line", "status": "reported", "replay": null }
}
```

- `status` is `reported` until a second outlet or an official source (a `gov.in` or `nic.in` site, or the airline or railway itself) tells the same story; then `confirmed`. It never goes back.
- `replay` is `null` for live news. For a replay it is `{ "of": "2025-12-03" }`, the day the real coverage was published. Screens must label such a story as a replay of that day.
- A story is sent again when its status changes or it matches more guests. `guestIds` is the full list each time, so a consumer can treat the latest message per `story.id` as the truth. Delivery is at least once.
- Only guest ids leave this lane, never names, phones or trips.

### Table items

| pk | sk | Holds |
| --- | --- | --- |
| `W#<eventId>` | `NEWS#<storyId>` | `headline`, `url`, `outlet`, `summary`, `type`, `places`, `from`, `to`, `status`, `outlets`, `guestIds`, `replay`, `announced`, `ttl` (the event's own) |
| `NEWS` | `URL#<hash>` | the sorted form of one article, so it is never sent to the model twice. Kept 7 days |

`W#` follows today's keys; R18 renames it with the rest. Only headline, link and our own one-line summary of a story are kept, never the article text.

### Functions

- `listNews(eventId)` in `state.js`: the event's stories, newest first, for the control room (R11). Includes `guestIds`, so it is for hosts only.
- `forRisk(news)` in `state.js`: turns `listNews()` into Safar Kundli's input, `[{ headline, url, outlet, status, places, at, days }]` (R05's `loadData({ news })`). It drops guest ids and summaries.
- `affected(story, event)` in `match.js`: which guests a sorted story touches.

## How it runs

- `NewsFn` (`handler.js`) runs every 30 minutes from an EventBridge schedule. It reads GDELT's DOC API and outlet RSS feeds (`feeds.js`), sorts new articles (`classify.js`), and checks every event in the table.
- Replay: invoke `NewsFn` with `{ "replay": "dec-2025", "eventId": "…", "day": 1 }`. It feeds the stored real December 2025 coverage (`replay.js`, headline, link and our summary only) through the same path, for that one event. Dates move by whole days so the replay's first day lands on the event's first guest departure; pass `"to": "YYYY-MM-DD"` to choose another day. Leave out `day` to play every day at once.

## Why it works this way

- The model reads only the headline, outlet and date. It never sees guest data. Matching is plain code, so it can be tested and explained: a story touches a guest when its dates overlap the guest's journey and its place is the guest's city or the event's city, or it names the guest's airline (IATA code) or train number.
- Two articles are the same story when the type matches, a place is shared and the dates overlap. Different outlets of the same story are what turns it `confirmed`.
- GDELT on AWS Open Data is stale: checked on 18 Dec 2026, the newest object in `s3://gdelt-open-data/v2/events/` is from 11 Apr 2019, while GDELT's own `lastupdate.txt` was 15 minutes old. So the function reads GDELT's own DOC API (one call per run; GDELT asks for at most one request every 5 seconds).
- Credit: news index by the GDELT Project (gdeltproject.org).
