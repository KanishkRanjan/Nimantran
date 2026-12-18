# Nimantran PRD

Dec 17, 2026 · 
## Overview

**Nimantran is an AI agent, built on AWS, that gets every guest to any gathering: from any city, state or country, through cancellations, cyclones, snow and fog, to the right gate. We start with the hardest case, the Indian wedding.**

**The problem.** Whenever people travel to come together, whether for a wedding, a conference, a college fest, a family reunion or a festival, the hosts make hundreds of follow-up calls about RSVPs, travel and pickups. Guests run into the same problems every time:

- Several events land in the same week, sometimes on the same evening.
- Booking windows for trains and flights are easy to miss.
- Flights get cancelled, tickets stay waitlisted, and weather or news events hit the route.
- The venue itself is hard to find.

Nothing today connects the host’s plan with the guest’s journey.

**Why weddings first.** Indian weddings are the toughest version of this problem. There are hundreds of guests, many travelling between states. The peak season falls in winter, when travel breaks down most often. And families care intensely about every guest arriving. If Nimantran works for 400 guests and a delayed baraat, it will work for a conference.

**The product** is one agent and one risk engine, set up for each event through a template:

1. **Host side (any event):** RSVP voice calls, a travel desk, pickups, directions, arrival alerts and a control room.
2. **Guest side (Mehmaan Mode):** a calendar built from forwarded invites, clash detection, a booking radar and forward-the-ticket. It works for **any trip, all year round**: going home for Diwali or Chhath, Christmas and New Year travel, exams and interviews, short-notice family trips. That way, wedding guests keep using it long after the wedding.
3. **Guest helpline:** one number to call or message with any question: “Is it busy?”, “Is there parking?”, “I’m on this street, where do I go?”
4. **Risk engines:** Safar Kundli scores every leg of a journey, and News watch monitors popular news outlets.
5. **Event templates:** a template sets the event’s words, schedule and roles. The wedding template comes first. A college fest or tech meetup template appears in the demo to show the same system runs other events. Conferences, reunions, festivals and pilgrimages come next.

**Expansion path:** weddings, then other gatherings, then year-round personal travel, then the risk engine offered as a service to travel agencies, corporate travel desks and venues (after the hackathon).

**Context.** We’re building this for WeMakeDevs Winter Hacks, which closes at midnight IST on 20 Dec 2026. Winter is both peak wedding season and peak festive travel season, which fits the theme. Judging covers idea and impact, use of AWS, design and usability, execution, and a demo video under 3 minutes. Judges see only the video, the repo and the writeup.

## Goals and non-goals

**Goals**

1. Ship a working demo by 20 Dec: the P0 features, joined into one guest’s story.
2. Make Amazon Bedrock the visible core of the build, with the other AWS services clearly doing real work.
3. Cover both sides of the trip: the host’s planning and the guest’s journey.
4. Handle every major kind of travel disruption, not just weather: airline operations, cyclones, snow, fog, waitlisted tickets, road closures and news events.
5. Build one platform that works for any gathering. The data model uses event, session and hosts, never wedding-only terms. Weddings are the first template.
6. Make the guest side useful all year, for any trip, so it isn’t tied to the wedding season.
7. Work for events and guests anywhere in the world, with India as the first country.

**Non-goals**

- **Booking or paying for tickets.** The guest books; the booking radar only reminds them and tracks deadlines.
- **Handling emergencies.** The agent tells the caller to contact emergency services (112 in India) and alerts the hosts, but never handles an emergency alone.
- **Visa or legal advice.** Reminders and links to official sites only.
- **A finished second template for the hackathon.** The college fest or meetup template is only a configuration for a 10-second demo moment.
- **Selling the risk engine as a service.** That’s a post-hackathon idea, shown on one slide only.
- **Production phone lines for the hackathon.** Calls in the demo run in the browser. Amazon Connect is the production path.
- **Predicting the weather.** Risk scores are probabilities based on history and live alerts, not forecasts.

## Users and key scenarios

| User | Who they are | What they need |
| --- | --- | --- |
| Host | A family member running a wedding: our first market | An accurate headcount, guests arriving on time, fewer phone calls |
| Event organiser | Runs a conference, college fest, reunion or festival | The same as a host, at a different scale and with different wording |
| Multi-event guest | Invited to several events in one season, some in other states | One plan for every event, booking deadlines on time, a plan B when travel breaks |
| Year-round traveller | Any Mehmaan Mode user between events: going home for festivals, travelling for exams or interviews | Booking reminders, disruption alerts and a plan B for every trip |
| Older guest | Prefers Hindi, may use a wheelchair, not comfortable with apps | To be called rather than texted, a step-free route, someone to meet them at the gate |
| Overseas guest | Flying in from another country | Visa and flight reminders, times in their own time zone, an English-speaking agent |
| Driver | Picks guests up from stations and airports | The right pickup time, the guest’s live location, a way to reach the guest |

**Key scenarios**

1. Bua ji gets an RSVP call in Hindi. Her answers, travel mode and train number are saved without anyone typing them in.
2. Rohit forwards three invite cards. He gets a calendar, a clash warning for 27 Dec, and booking-radar reminders for the wedding in another state.
3. A waitlisted ticket doesn’t clear and an airline cancels flights at scale. The radar offers a plan B, the host’s pickup moves with it, and the guest gets a call.
4. A guest calls the helpline: “Is it busy? Is there parking? I’m on this street, where do I go?” The agent sends him to lot B and guides him by landmarks to gate 2.
5. Nani ji crosses the venue geofence. The hosts’ phones buzz and the headcount goes up.
6. A cousin in London RSVPs in English. She gets a visa reminder and pickup times in both time zones.
7. The organiser switches the control room to the college-fest template. The same agents, radar and map now run a different event, with its own wording.
8. After the wedding season, Rohit forwards his Diwali train ticket home. The booking radar and risk alerts work exactly as they did for the wedding.

## Requirements

There are 13 P0 requirements. Each one has a scene in the demo video and an acceptance test we can check before recording. The Priority and Owner cells are dropdowns, so change them as plans shift.

| ID | Feature | Requirement | Priority | Owner | Done when |
| --- | --- | --- | --- | --- | --- |
| R1 | RSVP voice call | Nova 2 Sonic calls the guest in Hindi or English and records attendance, headcount, travel mode and train or flight number | P0 Must | AI person | A Hindi test call fills in the guest’s record live, with no manual entry |
| R2 | Forward the card | Bedrock Data Automation reads invite images and PDFs and pulls out the functions, dates and venue. Location Service puts the venue on the map. | P0 Must | AI person | Three sample cards become calendar entries, with a confidence score shown for each field |
| R3 | Clash detector | Flags events that overlap. For the same city, it gives a leave-by time based on traffic at that hour. For different cities, it finds a connecting train or flight. | P0 Must | AI person | The 27 Dec clash shows a leave-by time |
| R4 | Booking radar | Reminder when booking opens, waitlist watch with a check on whether to try Tatkal as backup, and a plan B list | P0 Must | Backend person | Reminders are scheduled in EventBridge Scheduler, and a simulated waitlist that doesn’t clear triggers plan B |
| R5 | Safar Kundli | Scores each leg of a trip on airline reliability, seasonal hazards, waitlist odds and live alerts, with a one-line reason | P0 Must | Backend person | Demo routes show ranked options, and every number shown is either computed by us or taken from a cited source |
| R6 | News watch | Pulls GDELT and outlet RSS feeds, sorts stories by type, matches them to guests’ routes, and labels each “reported” or “confirmed” | P0 Must | AI person | A replay of real Dec 2025 coverage flags the affected guests on the first day |
| R7 | Guest helpline | One number that answers questions about crowds, parking, schedule, rooms and food. It hands over to a family member when it isn’t sure, and never shares other guests’ details. | P0 Must | AI person | The four demo questions are answered from the wedding’s data, and a question it can’t answer goes to a family member |
| R8 | Directions | A Google Maps link to the correct gate, shared with every guest. Guests who find maps confusing can call the helpline for spoken directions by landmark. | P0 Must | Backend person | The lost guest in the demo reaches gate 2 |
| R9 | Re-plan workflow | Step Functions moves the pickup, calls the guest, and alerts the family if the guest will miss a ceremony | P0 Must | Backend person | A simulated cancellation is re-planned end to end, including a family approval step |
| R10 | Arrival alerts | When a guest enters the venue geofence, it sends their table, room and the next ceremony time, alerts the family for VIP or older guests, and updates the live headcount | P0 Must | Backend person | The “Nani ji just reached gate 2” alert fires and the headcount goes up |
| R11 | Control room | Live map of drivers and guests, plus the headcount, a news panel and alerts | P0 Must | AI person | Every demo event shows up live without refreshing the page |
| R12 | Forward the ticket | Reads the PNR, train or flight number and arrival time, shares them with the host with the guest’s consent, and sets up a pickup | P1 Should | AI person | A forwarded ticket creates a pickup |
| R13 | Travel desk and shared pickups | Groups guests by the city they’re travelling from. OptimizeWaypoints combines pickups into shared cars. | P1 Should | Backend person | Guests arriving at the same station within an hour of each other share a car |
| R14 | Works anywhere | GDACS and WMO alerts, time zones, and an overseas guest flow with a visa reminder | P2 Stretch | Backend person | The London guest’s flow works end to end in English |
| R15 | Weather card and cold-night planning | Typical weather for the dates, a packing tip, and an estimate of heaters and blankets needed | P1 Should | AI person | The card shows climate figures with their source |
| R16 | WhatsApp helpline | The same helpline agent over WhatsApp, using AWS End User Messaging | P0 Must | AI person | A question on WhatsApp gets the same answer as on a call |
| R17 | Status reader and phone line | Nova Act reads public status pages; Amazon Connect provides a real phone number | P2 Stretch | Backend person | Optional |
| R18 | Event templates | The data model uses event, session and hosts instead of wedding-only terms. A template sets each event’s wording, schedule, roles and helpline knowledge. The wedding template comes first, plus a light college fest or tech meetup template for the demo. | P0 Must |  | Switching the control room to the second template changes its wording and schedule, with no code changes |
| R19 | Year-round travel mode | Mehmaan Mode works for any trip, not only an event: forward a ticket for a festival trip home, an exam or an interview, and get the booking radar, Safar Kundli risk, News watch alerts and plan B | P1 Should |  | A forwarded Diwali train ticket gets the same reminders and risk card as a wedding trip |

## Non-functional requirements

- **Privacy**
  - Guests share their location only by opening the link and agreeing.
  - Location sharing runs only on travel days and stops when the guest arrives.
  - Location data, invite cards and tickets are all deleted after the wedding.
  - The agent never reveals one guest’s room, location or travel details to another guest.
- **Safety**
  - Bedrock Guardrails check every helpline answer against the wedding’s data. If an answer isn’t backed by that data, a family member takes over.
  - A personal-data filter blocks other guests’ details.
  - In an emergency, the agent tells the guest to call emergency services and alerts the family at the same moment.
- **Honesty**
  - Every call opens by saying it’s an AI calling on behalf of the family.
  - News stays labelled “reported” until a second outlet or an official source confirms it.
  - Simulated feeds are labelled on screen.
  - Every number shown is either computed by us or comes from a cited source.
- **No automatic actions on bookings.** News or a risk score can only suggest a change. Payment and any OTP always stay with the guest.
- **Responsiveness**
  - Voice replies should feel conversational. Test this on day 1 with Nova 2 Sonic in us-east-1.
  - The control room updates live, with no page refresh.
- **Accessibility**
  - Works in Hindi, English and a mix of both.
  - Calls are the default for older guests.
  - Step-free routes are available on request.
- **Cost.** The whole build fits within new-account AWS credits. Use serverless services throughout and turn off anything idle after the demo.
- **Region.** Everything runs in us-east-1, except SMS sent over Indian local routes, which needs the Mumbai or Hyderabad region and is not part of the demo.

## Architecture

*Diagram: Every guest and host request flows through Amazon Bedrock (Nimantran architecture · 4 layers, Bedrock in the centre)*

Guests and hosts come in through calls, messages or the web apps. Bedrock’s agents answer them, using Lambda tools, Step Functions workflows, EventBridge timers and Location Service. All of that reads from DynamoDB, the history tables in S3 and the live alert and news feeds. For the full service-by-service breakdown, see the AWS showcase section of the feature plan.

## Data sources and integrations

The core product runs on data that covers the whole world. Each country adds its own sources on top. India is the first country we support.

| Data | Global source | India add-on | Used by |
| --- | --- | --- | --- |
| Disaster and weather alerts | [GDACS](https://www.gdacs.org/gdacsapi/swagger/index.html), [WMO Alert Hub](https://wmo.int/ar/node/25535) | [SACHET](https://sachet.ndma.gov.in/) (NDMA) | Safar Kundli, re-plan workflow |
| News | [GDELT on AWS Open Data](https://registry.opendata.aws/gdelt/), news sites’ RSS feeds | National papers and newswires | News watch |
| Weather history | [NOAA hourly station data](https://registry.opendata.aws/noaa-ghcnh/), [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) | n/a | Safar Kundli, weather card |
| Airline reliability | A flight-status API with on-time history | DGCA monthly cancellation reports | Safar Kundli, booking radar |
| Train status and waitlists | Simulated feed in the demo, labelled on screen | Guest’s own PNR; IRCTC booking and chart rules | Booking radar, re-plan workflow |
| Maps, places, routes | Amazon Location Service | Host-marked landmarks and gates | Directions, helpline, pickups |
| Wedding facts | The family’s own entries: schedule, venue notes, menu, parking | n/a | Helpline (via Bedrock Knowledge Bases) |

**Rules for integrations**

- Credit GDACS, NOAA, GDELT and Open-Meteo in the app and in the writeup.
- From news sites, store only the headline, the link and our own one-line summary.
- Use only public data that we’re allowed to use. Never sign in to or scrape guests’ accounts.

## Milestones and owners

The final video gets recorded by 6 PM IST on Sun 20 Dec, and everything is submitted before midnight IST.

| Day | Milestone | AI person | Backend person | Kanishk |
| --- | --- | --- | --- | --- |
| Thu 17 Dec | Riskiest unknowns proven | Nova 2 Sonic hello-world in Hindi; Bedrock Data Automation templates for invites and tickets | Location Service place search near the venue; DGCA data and one day of SACHET loaded | Repo, data model, sample data (fictional cards, 400 guests, routes) |
| Fri 18 Dec | Each P0 works on its own | RSVP call, helpline tools, Guardrails | Event data model (event, session, hosts) first, then Safar Kundli, booking radar timers, re-plan workflow, geofence | Control room and Mehmaan Mode screens; second event template (college fest or meetup) |
| Sat 19 Dec | One connected story; rough video by night | News watch classifier, AgentCore Memory | GDELT replay, AgentCore Observability traces | UI polish, architecture diagram, rough video cut |
| Sun 20 Dec | Final video and submission | Fix call issues | Fix data issues | Record final video, writeup, check the YouTube link while signed out, submit |

## Success metrics

**Hackathon (by 20 Dec)**

- All 11 P0 requirements pass their “Done when” test before recording.
- The video is under 3:00. It shows every P0 and includes the 10-second template switch and three AWS proof moments: the AgentCore trace, the Guardrails handover, and Bedrock Data Automation’s confidence scores.
- The writeup explains in one line why each AWS service was the right choice, and lists the AI coding tools we used.

**Product (for a real wedding, after the hackathon)**

- RSVP completion: the share of guests confirmed without a family member having to call.
- Helpline resolution: the share of calls answered without handing over to a human, while keeping zero answers that aren’t backed by the wedding’s data.
- Disruption lead time: how many hours before departure a guest hears about a problem.
- On-time arrivals: the share of guests who reach the venue before their first ceremony.
- Pickup efficiency: the number of guests per car trip.
- Year-round use: the number of trips tracked per guest outside events.
- Templates in use: the number of event types running on the same platform.

We’ll set targets for the product metrics after the first real wedding, so we don’t guess them now.

## Risks and open questions

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Indian phone numbers are hard to get on Amazon Connect | No real phone calls in the demo | Run calls in the browser with Nova 2 Sonic, and present Connect as the production path |
| Nova 2 Sonic latency or Hindi quality falls short | The RSVP and helpline scenes feel slow | Test on day 1; fall back to Transcribe + Polly for any scene that fails |
| Map data is thin around small-town venues | Directions are vague | Use landmarks and gates the host marks on the map |
| The S3 copy of GDELT is out of date | The News watch replay is missing stories | Pull from GDELT’s own feed instead; check on day 1 |
| Sending SMS to India needs DLT registration | Location links don’t reach real guests | For the demo, send to the team’s own phones over international routes, or use WhatsApp |
| WhatsApp setup through Meta is slow | No WhatsApp helpline | Drop it if setup takes more than an hour; R16 is a stretch goal anyway |
| Too much scope for 3.5 days | P0 features half-finished in the video | Cut in reverse priority order; the rough video on Saturday night exposes gaps early |
| A single news story is wrong | False alarms to guests | Label stories “reported” until confirmed; never act on bookings automatically |
| Making it broader blurs the story | Judges can’t tell what the product is for | Lead with weddings as the hardest case. The template switch and year-round use get one scene and one line in the video, nothing more. |

**Open questions**

- Which real Dec 2025 dates and routes do we replay for the News watch demo?
- Which venue and city do we use for the demo map and landmarks?
- Do we name the app’s risk engine “Safar Kundli” in the video, or use a plain English name?
- Which second template do we show: a college fest or a tech meetup?

## References

- [Nimantran v2: feature plan for Winter Hacks](https://claude.ai/artifact/BGigVV2ZNc5fg8rXrKM1o8): full feature detail, evidence, demo script and the AWS showcase
- [Winter Hacks event page](https://www.wemakedevs.org/aws/winter) and [tour rules](https://www.wemakedevs.org/aws/rules)
- [Amazon Bedrock AgentCore](https://aws.amazon.com/about-aws/whats-new/2025/10/amazon-bedrock-agentcore-available), [Nova 2 Sonic](https://aws.amazon.com/blogs/aws/introducing-amazon-nova-2-sonic-next-generation-speech-to-speech-model-for-conversational-ai/), [Nova 2 Lite](https://aws.amazon.com/blogs/aws/introducing-amazon-nova-2-lite-a-fast-cost-effective-reasoning-model/), [Bedrock Data Automation](https://aws.amazon.com/bedrock/bda), [Guardrails grounding checks](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-contextual-grounding-check.html)
- [Amazon Location Service routes](https://aws.amazon.com/location/routes/), [AWS End User Messaging](https://aws.amazon.com/end-user-messaging), [India SMS registration](https://docs.aws.amazon.com/sms-voice/latest/userguide/registrations-sms-senderid-india.html)
- [Amazon Connect phone number requirements](https://docs.aws.amazon.com/connect/latest/adminguide/number-request.html)
