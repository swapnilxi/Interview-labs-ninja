import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const src = (path) =>
  fs.readFileSync(new URL('../src/lib/reminders/' + path, import.meta.url), 'utf8');
function load(source, deps) {
  const exports = {};
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    Date,
    Intl,
    console,
    window: {},
    require: (path) => {
      if (path in deps) return deps[path];
      throw new Error('Unexpected import: ' + path);
    },
  });
  return exports;
}
const practice = load(src('dailyPractice.ts'), {});
const { dailyPracticeForDate, dailyPracticeHref, upcomingDailyPractice, parsePracticeDate } =
  practice;

test('the same date opens the same question, with a real answer', () => {
  const card = dailyPracticeForDate('2026-12-08');
  assert.ok(card?.answer && card?.question);
  assert.equal(dailyPracticeForDate(card.date).question, card.question);
  assert.equal(
    dailyPracticeHref(card.date),
    '/daily-session?daily-practice=2026-12-08#daily-practice'
  );
  assert.notEqual(dailyPracticeForDate('2026-12-09').question, card.question);
  assert.equal(parsePracticeDate('2026-02-29'), null);
  assert.equal(parsePracticeDate('2028-02-29'), Date.UTC(2028, 1, 29));
  assert.equal(dailyPracticeForDate('2026-12-08&tab=progress'), null);
});

test('after the chosen local hour, the next reminder is tomorrow; all 21 carry distinct questions but no answers', () => {
  const queue = upcomingDailyPractice(9, new Date(2026, 11, 8, 10));
  assert.equal(queue.length, 21);
  assert.equal(queue[0].date, '2026-12-09');
  assert.equal(queue.at(-1).date, '2026-12-29');
  assert.equal(new Set(queue.map((item) => item.body)).size, 21);
  for (const item of queue) {
    assert.equal(item.at.getHours(), 9);
    assert.equal(item.body, dailyPracticeForDate(item.date).question);
    assert.equal(item.href, dailyPracticeHref(item.date));
    assert.equal('answer' in item, false);
  }
});

test('local reminder time stays the same across a daylight-saving change', () => {
  const oldZone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const queue = upcomingDailyPractice(9, new Date(2026, 2, 7, 8));
    assert.equal(queue[1].at.getTime() - queue[0].at.getTime(), 23 * 3_600_000);
    assert.equal(queue[0].at.getHours(), 9);
    assert.equal(queue[1].at.getHours(), 9);
    assert.equal(upcomingDailyPractice(99, new Date(2026, 2, 7, 8))[0].at.getHours(), 9);
  } finally {
    if (oldZone === undefined) delete process.env.TZ;
    else process.env.TZ = oldZone;
  }
});

function mockNative() {
  let permission = 'granted';
  let tap;
  let lastDestination;
  let scheduled = 0;
  const unrelated = [
    { id: 42, extra: { sig: 'existing task' } },
    { id: 1_900_000_001, extra: { dsaDateKey: '2026-12-08' } },
  ];
  const pending = new Map(unrelated.map((item) => [item.id, item]));
  const channels = new Map();
  const plugin = {
    registerActionTypes: async () => {},
    addListener: async (_, cb) => {
      tap = cb;
    },
    checkPermissions: async () => ({ display: permission }),
    checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }),
    getPending: async () => ({ notifications: [...pending.values()] }),
    cancel: async ({ notifications }) => notifications.forEach(({ id }) => pending.delete(id)),
    createChannel: async (channel) => channels.set(channel.id, channel),
    schedule: async ({ notifications }) => {
      scheduled += notifications.length;
      notifications.forEach((item) => pending.set(item.id, item));
    },
  };
  const source = src('nativeReminders.ts');
  const native = load(
    'window.location = { assign: (value) => require("capture")(value) };\n' + source,
    {
      capture: (value) => {
        lastDestination = value;
      },
      '@capacitor/core': {
        Capacitor: { isNativePlatform: () => true },
        registerPlugin: () => ({}),
      },
      '@capacitor/local-notifications': { LocalNotifications: plugin },
      '@/lib/auth/tokenStore': {},
      '@/lib/http/apiClient': {},
      '@/modules/labs/dsa-lab/weekSchedule': {},
      './dailyPractice': practice,
    }
  );
  return {
    native,
    pending,
    channels,
    scheduled: () => scheduled,
    setPermission: (p) => {
      permission = p;
    },
    tap: (item) => tap({ notification: item }),
    lastDestination: () => lastDestination,
  };
}

test('Android schedules one native notification per day in its own category and keeps pending jobs idempotent', async () => {
  const m = mockNative();
  await m.native.syncDailyPracticeAlarms(9);
  assert.equal(m.pending.size, 23);
  assert.equal(m.scheduled(), 21);
  assert.equal(m.channels.get('daily-practice').name, 'Daily Practice');
  await m.native.syncDailyPracticeAlarms(9);
  assert.equal(m.scheduled(), 21);
  const reminder = [...m.pending.values()].find((item) => item.channelId === 'daily-practice');
  assert.equal(reminder.body, reminder.largeBody);
  assert.match(
    reminder.extra.href,
    /^\/daily-session\?daily-practice=\d{4}-\d{2}-\d{2}#daily-practice$/
  );
  m.tap(reminder);
  assert.equal(m.lastDestination(), reminder.extra.href);
  await m.native.syncDailyPracticeAlarms(16);
  assert.equal(m.pending.size, 23);
  assert.ok(
    [...m.pending.values()]
      .filter((item) => item.schedule)
      .every((item) => item.schedule.at.getHours() === 16)
  );
  await m.native.syncDailyPracticeAlarms(null);
  assert.deepEqual([...m.pending.keys()], [42, 1_900_000_001]);
});

test('denied Android permission neither schedules practice alerts nor touches unrelated reminders', async () => {
  const m = mockNative();
  m.setPermission('denied');
  await m.native.syncDailyPracticeAlarms(9);
  assert.equal(m.scheduled(), 0);
  assert.equal(await m.native.sendDailyPracticeNativeTest(), false);
  assert.deepEqual([...m.pending.keys()], [42, 1_900_000_001]);
});
