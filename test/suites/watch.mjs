/* The Saturday mission: what goes on the walk, what is left off, when it
   sends and what it remembers. No browser. This is the Worker's own logic,
   driven with the city and the mail provider stubbed out. */
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/* The Worker imports its neighbours by relative path, so the copy we import
   has to sit in src/ or those imports break. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const probe = join(root, 'src', '.probe.watch.mjs');
writeFileSync(probe, readFileSync(join(root, 'src/worker.js'), 'utf8'));
const worker = (await import(probe + '?v=' + Date.now())).default;
process.on('exit', () => { try { unlinkSync(probe); } catch {} });

const check = (what, ok, extra = '') => {
  console.log(`  ${ok ? 'yes' : 'NO '}  ${what} ${extra}`);
  if (!ok) throw new Error('failed: ' + what);
};
const now = Date.now();
const iso = days => new Date(now - days * 86400000).toISOString().replace('Z', '');
const place = (num, street, lat, lng) => ({ street_number: String(num), street_direction: 'W',
  street_name: street, street_type: 'Ave', latitude: String(lat), longitude: String(lng) });
const removal = (sr, num, street, closed, lat, lng) => ({ ...place(num, street, lat, lng),
  sr_number: sr, zip_code: '60657', created_date: iso(closed + 100), closed_date: iso(closed) });
const planting = (sr, num, street, asked, done, lat, lng, more) => ({ ...place(num, street, lat, lng),
  sr_number: sr, created_date: iso(asked), closed_date: done === null ? undefined : iso(done),
  status: done === null ? 'Open' : 'Completed', ...more });

const base = [
  removal('A', 700, 'Buckingham', 3, 41.944, -87.650),
  removal('B', 800, 'Barry', 4, 41.938, -87.651),
  removal('C', 900, 'Cornelia', 5, 41.951, -87.658),
  removal('D', 950, 'Cornelia', 6, 41.953, -87.659),
  removal('E', 600, 'Aldine', 7, 41.9410, -87.645),
  removal('F', 500, 'Roscoe', 8, 41.9430, -87.641)
];
const asked = [
  planting('P-OPEN', 802, 'Barry', 2, null, 41.93808, -87.651),        // B: asked next door
  planting('P-NEW', 602, 'Aldine', 60, 20, 41.94108, -87.645),         // E: planted since
  planting('P-OLD', 502, 'Roscoe', 900, 700, 41.94308, -87.641),       // F: planted long before
  planting('P-DUP', 504, 'Roscoe', 60, 20, 41.94308, -87.641, { duplicate: true }) // F: merged, no tree
];

let mails = [], refuse = false, city = 200, removals = base;
globalThis.fetch = async url => {
  const u = decodeURIComponent(String(url)).replace(/\+/g, ' ');
  return new Response(JSON.stringify(/Tree Planting Request/.test(u) ? asked : removals), { status: city });
};
const kv = seed => { const m = new Map(Object.entries(seed || {}));
  return { get: async k => m.has(k) ? m.get(k) : null, put: async (k, v) => { m.set(k, v); }, all: m }; };
const marks = { 'marks:v1': JSON.stringify({ D: { state: 'tree', at: iso(1) + 'Z' } }) };
const EMAIL = { send: async m => {
  if (refuse) throw Object.assign(new Error('not verified'), { code: 'E_RECIPIENT_NOT_ALLOWED' });
  mails.push(m); return { messageId: 'stub' };
} };
const env = (seed, more) => ({ MARKS: kv({ ...marks, ...seed }),
  EMAIL, NOTIFY_FROM: 'stump@example.com', NOTIFY_TO: 'you@example.com', ...more });
const fire = async (e, when) => { const held = [];
  await worker.scheduled(when ? { scheduledTime: Date.parse(when) } : {}, e, { waitUntil: p => held.push(p) });
  await Promise.all(held); };
const get = (e, q = '') => worker.fetch(new Request('https://stump.test/api/watch' + q), e);

console.log('=== what goes on the walk ===');
let e = env();
await fire(e);
const m = mails[0];
console.log(m.text.split('\n').map(l => '    ' + l).join('\n'));
check('one email', mails.length === 1, m.subject);
check('the first email marks nothing as new', !/New\./.test(m.text));
check('three stops', /^Saturday mission: 3 spots/.test(m.subject));
check('a request next door keeps a spot off', !/800 W Barry/.test(m.text));
check('an answered spot stays off', !/950 W Cornelia/.test(m.text));
check('a tree planted nearby since keeps it off, and it says so', /Left off: 600 W Aldine/.test(m.text));
check('an old planting or a merged repeat does not', /500 W Roscoe/.test(m.text));
check('has a page version and a route', /Open the walking route/.test(m.html) && /waypoints=/.test(m.text));
check('recaps the week', /Past week: 1 checked, 0 empty/.test(m.text));

console.log('\n=== the next week ===');
mails = []; removals = [...base, removal('G', 1000, 'Roscoe', 0, 41.9435, -87.6605),
  removal('H', 1100, 'Grace', 9, 41.9505, -87.6630)];
await fire(e);
check('unanswered spots come back and only the added ones are new', (mails[0].text.match(/New\./g) || []).length === 2);
check('four stops, the rest saved', /^Saturday mission: 4/.test(mails[0].subject) && /Saved for another week/.test(mails[0].text));
removals = base;

console.log('\n=== 8am in Chicago, winter and summer ===');
for (const [when, want] of [['2026-12-26T13:00Z', 0], ['2026-12-26T14:00Z', 1],
                            ['2027-07-03T13:00Z', 1], ['2027-07-03T14:00Z', 0]]){
  mails = []; await fire(env(), when); check(`${when} sends ${want}`, mails.length === want);
}

console.log('\n=== nothing to check ===');
mails = []; removals = []; await fire(env());
check('says so in one short email', /no mission/.test(mails[0].subject)); removals = base;

console.log('\n=== looking without sending ===');
mails = []; e = env();
const dry = await (await get(e)).json();
check('dry run lists three and leaves one off', dry.spots.length === 3 && dry.leftOff.length === 1);
const shown = await get(e, '?preview=1');
check('preview is a page', /text\/html/.test(shown.headers.get('content-type')));
check('sent and wrote nothing', !mails.length && !e.MARKS.all.has('watched:v1'));

console.log('\n=== a test send ===');
let t = await get(e, '?test=1');
check('sends the real mission marked as a test', t.status === 200 && /^\[Test\] Saturday/.test(mails[0].subject));
check('remembers nothing', !e.MARKS.all.has('watched:v1'));
check('a second one straight after waits', (await get(e, '?test=1')).status === 429);

console.log('\n=== when it goes wrong ===');
const bare = { MARKS: kv({}), NOTIFY_TO: ' you@example.com ' };
mails = []; await fire(bare);
check('no mail binding: sends nothing, remembers nothing', !mails.length && !bare.MARKS.all.has('watched:v1'));
t = await (await get(bare, '?test=1')).json();
check('and names what is missing', t.EMAIL === 'missing' && /WHITESPACE/.test(t.NOTIFY_TO));
refuse = true; e = env(); t = await get(e, '?run=1'); const said = await t.json();
check('a refused send is reported and not remembered', said.sent === false && /E_RECIPIENT_NOT_ALLOWED/.test(said.said) && !e.MARKS.all.has('watched:v1'));
refuse = false; city = 503; e = env(); mails = []; await fire(e);
check('city down: no email, no crash', !mails.length && (await get(e)).status === 502);
