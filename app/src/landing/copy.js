export const START = { href: '/new', label: 'Start your guest book' };
export const TRY = { href: '#room', label: 'Try the example' };

export const HERO = {
  title: 'Every guest, to the right gate.',
  lede: 'Nimantran is an AI agent on AWS that gets every guest to a gathering, from any city, state or country, through cancellations, cyclones, snow and fog. Indian weddings come first. The same system runs a conference or a college fest.',
  note: 'The lights behind this page are the example event: 400 made-up guests travelling to Udaipur.',
};

export const CHAPTERS = [
  {
    id: 'hosts',
    nav: 'Hosts',
    title: 'For the hosts, one book that knows how everyone is travelling.',
    body: [
      'An AI voice calls each guest in Hindi or English. It says it is an AI calling for the hosts, then fills in who is coming, how many, and by which train or flight.',
      'The travel desk groups arrivals from the same station into shared pickups. Every guest gets directions to the right gate, and the control room shows the headcount and alerts as they happen.',
    ],
    aws: ['Amazon Nova Sonic on Bedrock', 'AWS Step Functions', 'Amazon SQS', 'Amazon Location Service', 'API Gateway WebSockets', 'Amazon DynamoDB'],
    beat: 'Each RSVP call fills in how a household is travelling.',
    screen: 'room',
  },
  {
    id: 'guests',
    nav: 'Guests',
    title: 'For the guests, Mehmaan Mode.',
    body: [
      'Forward an invitation card and it becomes a calendar entry: the functions, dates and venue are read for you, with a confidence score on each field. Two events on one evening? It flags the clash and gives a leave-by time.',
      'The booking radar reminds you when booking opens and watches a waitlisted ticket. Forward your ticket and, with your consent, the hosts can set up your pickup. It works all year, for a Diwali trip home, an exam or an interview.',
    ],
    aws: ['Amazon Bedrock Data Automation', 'Amazon EventBridge Scheduler', 'Amazon Location Service', 'AWS Lambda'],
    beat: 'Guests set off. Every leg of every trip is one the agent can watch.',
    screen: 'guest',
  },
  {
    id: 'helpline',
    nav: 'Helpline',
    title: 'One number for every question.',
    body: [
      'Guests call or message on WhatsApp. Is it busy? Is there parking? I’m on this street, where do I go? Answers come from the event’s own data and are checked by Bedrock Guardrails. When the agent isn’t sure, it hands over to a family member.',
      'It never shares another guest’s room, phone or travel. In an emergency it tells the caller to ring 112 and alerts the hosts at the same moment.',
    ],
    aws: ['Amazon Bedrock Guardrails', 'Amazon Bedrock Knowledge Bases', 'AWS End User Messaging'],
    beat: 'Questions come in near the venue. The helpline answers, or hands over.',
    screen: 'chat',
  },
  {
    id: 'risk',
    nav: 'Risk',
    title: 'Safar Kundli scores every leg. News watch reads the news.',
    body: [
      'Each train, flight and road leg gets a score from 0 to 100 on airline reliability, seasonal hazards, waitlist odds and live alerts, with a one-line reason and its source.',
      'News watch matches stories to the routes your guests are on, and calls each one reported until a second outlet or an official source confirms it. Scores only suggest. Nothing is booked, paid for or changed for anyone.',
    ],
    aws: ['AWS Lambda', 'Amazon Nova Lite on Bedrock', 'Amazon EventBridge', 'Amazon S3'],
    beat: 'Fog over north India breaks the routes from Delhi, Amritsar and Lucknow. Re-planned, those guests carry on.',
    screen: 'kundli',
  },
  {
    id: 'templates',
    nav: 'Any event',
    title: 'Any gathering. Switch the template.',
    body: [
      'An event’s words, schedule, roles and helpline knowledge come from its template. Weddings come first. Switch the same guest book to a college fest and its wording and schedule change, with no change to the code.',
    ],
    aws: ['Amazon DynamoDB', 'AWS Lambda'],
    beat: 'Same guests, same engine, a different event.',
    screen: 'template',
  },
];

export const ARRIVAL = {
  counting: (n, total) => `${n} of ${total} example guests have reached the venue.`,
  still: 'Every example guest has a way to the venue, or is on the family’s list to call.',
};

export const NEWS = [
  { figure: '33 flights cancelled, 103 delayed', said: 'Fog at Delhi airport, by 7 am on 17 December 2026.', source: 'Business Today, 17 December', href: 'https://www.businesstoday.in/india/story/dense-fog-disrupts-flights-trains-across-north-india-imd-issues-5-day-alert-across-delhi-up-573855-2026-12-17' },
  { figure: 'Train cancellations into March', said: 'Railways have announced fog-season cancellations from 1 December into early March.', source: 'Business Today, 9 December', href: 'https://www.businesstoday.in/latest/trends/photo/fog-season-train-cancellations-which-trains-wont-run-till-february-28-and-on-which-days-572007-2026-12-09' },
];

export const templateLines = (render, name) => {
  const t = render({ template: name, lang: 'en', sessions: [] });
  return { label: t.label, blessing: t.words.blessing, how: t.words.howSub, thanks: t.words.thanks };
};
