export const START = { href: '/new', label: 'Start your guest book' };
export const TRY = { href: '#room', label: 'Try the example' };

export const NAV = [['#how', 'How it works'], ['#features', 'Features'], ['#helpline', 'Helpline'], ['#room', 'Try it'], ['#faq', 'Questions']];

export const HERO = {
  title: 'Every wedding guest, to the right gate.',
  lede: 'Nimantran calls every guest in Hindi or English, watches the train, flight or road each household is on, and plans another way the moment fog cancels one. Nothing changes until you approve.',
  caption: 'Example: fog cancels train 12915 from Delhi at 6:10 am with 38 of your guests on it. By 6:14 Imran and Neha have confirmed the later train.',
  facts: ['Calls in Hindi and English', 'Runs on AWS', 'Nothing is booked or paid for you'],
};

export const NEWS = [
  { figure: '33 flights cancelled, 103 delayed', said: 'Fog at Delhi airport, by 7 am on 17 December 2026.', source: 'Business Today, 17 December', href: 'https://www.businesstoday.in/india/story/dense-fog-disrupts-flights-trains-across-north-india-imd-issues-5-day-alert-across-delhi-up-573855-2026-12-17' },
  { figure: 'Train cancellations into March', said: 'Railways have announced fog-season cancellations from 1 December into early March.', source: 'Business Today, 9 December', href: 'https://www.businesstoday.in/latest/trends/photo/fog-season-train-cancellations-which-trains-wont-run-till-february-28-and-on-which-days-572007-2026-12-09' },
];

export const STEPS = [
  { title: 'Invite, and every guest is called', body: 'Each household gets its own link on WhatsApp. An AI voice also calls them, in Hindi or English, and says it is an AI calling for you. Who is coming, how many, and by which train or flight goes straight into your guest book.' },
  { title: 'Every journey is watched', body: 'Safar Kundli scores each train, flight and road leg on fog, storms, waitlist odds and live alerts, with the reason and its source. News watch flags stories on your guests’ routes, marked reported until a second source confirms them.' },
  { title: 'Cancelled? Re-planned, and you approve', body: 'When fog cancels a train, Nimantran finds every household that was on it, suggests another way for each, and regroups pickups into shared cars. Nothing moves until you approve. Then it calls each family and shows who has confirmed.' },
];

export const AUDIENCES = [
  { id: 'hosts', title: 'For the family hosting', points: ['RSVP calls in Hindi or English', 'One guest book with everyone’s travel', 'Shared pickups by station and time', 'A live control room on the day', 'Arrival alerts: “Bose family just reached gate 2”'], screen: 'ReplanCard' },
  { id: 'guests', title: 'For your guests', points: ['Forward the invitation card, get a calendar', 'Clash warnings with a leave-by time', 'Booking radar and waitlist watch', 'Directions to the right gate', 'Works for any trip, all year'], screen: 'KundliCard' },
  { id: 'planners', title: 'For planners and any event', points: ['Many events, one control room', 'Templates change words and schedule', 'Conferences, college fests, meetups', 'Simulated feeds are always labelled'], screen: 'PlannerDesk' },
];

export const HELPLINE = {
  title: 'One number for every guest question.',
  body: 'Guests call or message on WhatsApp: is it busy, is there parking, which gate do I use. Answers come from your event’s own details and are checked by Bedrock Guardrails before they are sent.',
  points: ['Not sure? It hands the question to a family member.', 'It never shares another guest’s room, phone or travel.', 'In an emergency it tells the caller to ring 112 and alerts you at once.'],
};

export const TRUST = [
  { title: 'It never books or pays', body: 'Guests book their own tickets. Payment and OTPs stay with them.' },
  { title: 'It says it is an AI', body: 'Every call opens by saying it is an AI calling for the hosts.' },
  { title: 'Private by link', body: 'Only people with your family’s link can open the guest book.' },
  { title: 'Deleted after the event', body: 'Everything is erased 90 days later, or sooner if you ask.' },
  { title: 'Every number has a source', body: 'Risk scores and news show where they came from. Simulated feeds are labelled.' },
  { title: 'No ads, no trackers', body: 'Your guests’ numbers stay in your guest book.' },
];

export const AWS = [
  ['Amazon Nova Sonic', 'Live RSVP voice calls in Hindi and English'],
  ['Bedrock Data Automation', 'Reads invitation cards and tickets'],
  ['Bedrock Guardrails', 'Checks every helpline answer against the event'],
  ['Bedrock Knowledge Bases', 'Gives the helpline the event’s own facts'],
  ['Amazon Nova Lite', 'Sorts news stories on guests’ routes'],
  ['AWS Step Functions and SQS', 'Runs the re-plan, the approval and the calls'],
  ['Amazon Location Service', 'Maps, directions to the gate, arrival geofences'],
  ['EventBridge and Scheduler', 'Booking reminders and live alerts'],
  ['AWS End User Messaging', 'The helpline on WhatsApp'],
  ['Lambda, API Gateway, DynamoDB, S3', 'The guest book, the API and live updates'],
];

export const FAQ = [
  ['Does Nimantran book tickets?', 'No. It suggests other ways to travel and reminds guests when booking opens. Guests book and pay for their own tickets.'],
  ['Do my guests need to install anything?', 'No. Each household gets a link on WhatsApp. There is nothing to install and no password.'],
  ['Which languages does it speak?', 'Hindi and English, on calls, on the guest link and on the helpline.'],
  ['What happens when a train is cancelled?', 'Nimantran finds every household that was on it and suggests another way for each. You approve the plan, then it calls each family and shows who has confirmed.'],
  ['Is it only for weddings?', 'Weddings come first. A template changes the wording, schedule and roles, so the same system runs a conference or a college fest.'],
  ['Who can see my guests’ details?', 'Only people with your family’s link. One guest’s room, phone or travel is never shown to another guest.'],
];

export const HEADINGS = {
  why: 'Winter is wedding season. It is also fog season.',
  how: 'How it works',
  features: 'What the family, the guests and the planner each see',
  trust: 'What Nimantran promises your family and your guests',
  aws: 'Which AWS service does which job',
  awsLede: 'Each row is one job in Nimantran and the AWS service that does it.',
  faq: 'Questions hosts ask',
  close: 'Start the guest book before the first train is booked.',
  closeLede: 'Add the event, share one link on WhatsApp, and Nimantran makes the calls.',
};

export const CREDITS = 'The 3D map is drawn with three.js (MIT licence).';

export const ARRIVAL = {
  counting: (n, total) => `${n} of ${total} example guests have arrived`,
};

export const templateLines = (render, name) => {
  const t = render({ template: name, lang: 'en', sessions: [] });
  return { label: t.label, blessing: t.words.blessing, how: t.words.howSub, thanks: t.words.thanks };
};
