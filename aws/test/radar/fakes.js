export function fakeScheduler({ existing = [] } = {}) {
  const made = new Map(existing.map(n => [n, null])), calls = [];
  return {
    calls, made,
    async send(command) {
      const input = command.input; calls.push(input);
      if (made.has(input.Name)) throw Object.assign(new Error('exists'), { name: 'ConflictException' });
      made.set(input.Name, input); return { ScheduleArn: 'arn:aws:scheduler:us-east-1:111111111111:schedule/' + input.GroupName + '/' + input.Name };
    }
  };
}

export function fakeEvents({ failOn } = {}) {
  const sent = [];
  return {
    sent,
    async send(command) {
      const entries = command.input.Entries;
      if (failOn && entries.some(e => e.DetailType === failOn)) throw Object.assign(new Error('down'), { name: 'ServiceUnavailable' });
      for (const e of entries) sent.push({ source: e.Source, bus: e.EventBusName, type: e.DetailType, detail: JSON.parse(e.Detail) });
      return { FailedEntryCount: 0, Entries: entries.map((_, i) => ({ EventId: 'e' + i })) };
    }
  };
}

export const fakeScore = byNumber => async (leg, { now }) => {
  const score = byNumber[leg.number] ?? 50;
  return { score, band: score < 34 ? 'low' : score < 67 ? 'medium' : 'high', reasons: [`fake risk ${score} at ${now}`], sources: [{ name: 'fake scorer', url: 'https://example.invalid/score', checked: '2026-12-18' }] };
};

export const target = { arn: 'arn:aws:lambda:us-east-1:111111111111:function:RadarFn', roleArn: 'arn:aws:iam::111111111111:role/RadarSchedulerRole', group: 'radar-group' };
