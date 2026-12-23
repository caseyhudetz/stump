/* ============================================================
   THE SATURDAY MISSION
   ============================================================
   One email a week: a short walk past the spots where the city closed a
   tree removal and no new tree has been asked for or planted nearby.

   A walk, not a list. It holds four stops because Google Maps on a phone
   browser takes three stops and a destination, and because four is a
   morning. Anything past that waits underneath for next week. Newly closed
   spots lead, and the rest of the walk is whatever is closest to them.

   No network, no clock and no storage in here, so it can be tested whole. */
const Match = require('../public/match.js');

const STOPS = 4;
const START = { lat: 41.9400, lng: -87.6443 };   // Broadway and Belmont

/* Chicago is a grid, so you walk the two sides, not the diagonal. */
const blocks = (a, b) =>
  Match.milesBetween(a, { lat: b.lat, lng: a.lng }) +
  Match.milesBetween({ lat: b.lat, lng: a.lng }, b);

const orders = list => list.length < 2 ? [list]
  : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map(o => [x, ...o]));
const length = list => list.slice(1).reduce((n, s, i) => n + blocks(list[i], s), 0);

function plan(pits, known){
  const seen = new Set(known || []);
  // on the very first email everything is new, so nothing is worth marking
  const left = pits.map(s => ({ ...s, fresh: seen.size > 0 && !seen.has(s.id) }))
    .sort((a, b) => (b.fresh - a.fresh) || String(b.closed).localeCompare(String(a.closed)));
  const chosen = left.splice(0, 1);
  while (chosen.length < STOPS && left.length){
    const near = s => Math.min(...chosen.map(c => blocks(c, s)));
    left.sort((a, b) => (b.fresh - a.fresh) || near(a) - near(b));
    chosen.push(left.shift());
  }
  const stops = orders(chosen)
    .sort((a, b) => length([START, ...a]) - length([START, ...b]))[0];
  return { stops, later: left, miles: length(stops) };
}

function mapLink(stops){
  const at = s => `${s.lat},${s.lng}`;
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('travelmode', 'walking');
  if (stops.length > 1) u.searchParams.set('waypoints', stops.slice(0, -1).map(at).join('|'));
  u.searchParams.set('destination', at(stops[stops.length - 1]));
  return u.toString();
}

/* What got looked at in the week before, from the shared answers. */
function lastWeek(marks, now){
  const since = now - 7 * 86400000;
  const done = Object.values(marks || {})
    .filter(m => m && m.state && m.state !== 'open' && Date.parse(m.at) > since);
  if (!done.length) return '';
  const empty = done.filter(m => m.state !== 'tree').length;
  return `Past week: ${done.length} checked, ${empty} empty.`;
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = iso => {
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
};

function mission({ pits, skipped, known, marks, now, origin }){
  const link = s => `${origin}/?site=${encodeURIComponent(s.id)}`;
  const recap = lastWeek(marks, now);
  const left = (skipped || []).map(({ site, planted }) =>
    `${site.address} (planting completed nearby ${day(planted)})`);
  const leftLine = left.length ? `Left off: ${left.join(', ')}.` : '';

  if (!pits.length){
    const line = 'Every closed removal has a new tree or a request near it, or an answer from you.';
    return { subject: 'Stump: no mission this Saturday',
      body: [line, recap, leftLine].filter(Boolean).join('\n\n') + '\n',
      html: page('No mission this week', `<p style="${P}">${line}</p>`, recap, leftLine, origin) };
  }

  const { stops, later, miles } = plan(pits, known);
  const n = stops.length;
  const spots = `${n} spot${n === 1 ? '' : 's'}`;
  const far = n > 1 ? `, about ${miles.toFixed(1)} miles from first to last` : '';
  // closed is what the record says; whether a tree is gone is what the visit
  // is for, and a good share of visits find one standing
  const lede = `Your mission: ${spots}${far}. The city closed a tree removal at each one ` +
    `and nobody has asked for or planted a new tree nearby. Go see if the tree is really gone.`;
  const facts = s => `${s.fresh ? 'New. ' : ''}Removal closed ${day(s.closed)}`;
  const map = mapLink(stops);

  const body = [lede, `Walk it: ${map}`,
    ...stops.map((s, i) => `${i + 1}. ${s.address}\n   ${facts(s)}\n   Answer: ${link(s)}`),
    later.length ? 'Saved for another week:\n' +
      later.map(s => `- ${s.address}: ${link(s)}`).join('\n') : '',
    recap, leftLine].filter(Boolean).join('\n\n') + '\n';

  const rows = stops.map((s, i) => `<tr>
    <td style="padding:14px 12px 14px 0;border-top:1px solid #D4D6D7;font:800 24px/1 Arial,sans-serif;color:#2F6B2A;vertical-align:top">${i + 1}</td>
    <td style="padding:14px 0;border-top:1px solid #D4D6D7;width:100%">
      <a href="${esc(link(s))}" style="font:700 18px/1.3 Arial,sans-serif;color:#15181B">${esc(s.address)}</a>
      <div style="font:14px/1.5 Arial,sans-serif;color:#525A61">${esc(facts(s))}</div></td></tr>`).join('');
  const html = page(`${spots} to check`, `<p style="${P}">${esc(lede)}</p>
    <p style="margin:20px 0"><a href="${esc(map)}" style="display:inline-block;background:#2F6B2A;color:#fff;text-decoration:none;font:700 16px/1 Arial,sans-serif;padding:15px 20px;border-radius:10px">Open the walking route</a></p>
    <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse">${rows}</table>
    <p style="${P}">Tap an address when you get there and say what you see. If the spot is empty, Stump writes the 311 request for you.</p>
    ${later.length ? `<p style="${P}"><b>Saved for another week:</b> ${later.map(s =>
      `<a href="${esc(link(s))}" style="color:#15181B">${esc(s.address)}</a>`).join(', ')}</p>` : ''}`,
    recap, leftLine, origin);

  return { subject: `Saturday mission: ${spots} to check`, body, html };
}

const P = 'margin:14px 0;font:16px/1.55 Arial,sans-serif;color:#15181B';
function page(title, inner, recap, leftLine, origin){
  const small = t => t ? `<p style="margin:10px 0;font:14px/1.5 Arial,sans-serif;color:#525A61">${esc(t)}</p>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#fff"><div style="max-width:520px;margin:0 auto;padding:24px 20px">
<div style="font:700 14px/1 Arial,sans-serif;color:#2F6B2A">Stump: Saturday mission</div>
<h1 style="margin:10px 0 0;font:800 30px/1.15 Arial,sans-serif;color:#15181B">${esc(title)}</h1>
${inner}${small(recap)}${small(leftLine)}
<p style="margin:22px 0 0;font:14px/1.5 Arial,sans-serif"><a href="${esc(origin)}/" style="color:#525A61">Open Stump</a></p>
</div></body></html>`;
}

module.exports = { mission, plan, mapLink, lastWeek };
