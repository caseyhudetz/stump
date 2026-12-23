/* The text handed to an AI agent: it has to stand on its own in another app,
   so what matters is what it carries and where it tells the agent to stop. */
const { chromium } = require('playwright');
const PORT = process.env.PORT || '8150';
const row = (sr, n, name, lat, extra) => ({ sr_number:sr, street_number:n, street_direction:'W',
  street_name:name, street_type:'Ave', zip_code:'60657', latitude:String(lat), longitude:'-87.650000', ...extra });
const soon = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 19);
const removals = [
  row('SR26-A', '700', 'Buckingham', 41.944, { created_date:soon(90), closed_date:soon(40) }),
  row('SR26-B', '900', 'Barry', 41.938, { created_date:soon(90), closed_date:soon(40) })
];
const plantings = [ row('SR26-P', '706', 'Buckingham', 41.9441, { created_date:soon(200), status:'Open' }) ];
(async () => {
  const b = await chromium.launch({ executablePath:'/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport:{width:390,height:844}, hasTouch:true, isMobile:true,
    permissions:['clipboard-read','clipboard-write'] });
  const p = await ctx.newPage();
  await p.route(u => u.hostname !== 'localhost', r => {
    const u = decodeURIComponent(r.request().url()).replace(/\+/g, ' ');
    if (/cityofchicago/.test(u)) return r.fulfill({ json: /Tree Removal/.test(u) ? removals : plantings });
    return r.abort();
  });
  const now = new Date().toISOString();
  const marks = { 'SR26-A':{ state:'none', at:now, note:'two pits here' }, 'SR26-B':{ state:'none', at:now } };
  await p.route('**/api/marks', r => r.fulfill({ json:{ marks } }));
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:' + PORT + '/');
  await p.waitForSelector('#tasksbtn:not([hidden])', { timeout:20000 });
  await p.click('#tasksbtn'); await p.waitForTimeout(500);
  const get = async id => {
    await p.click(`[data-copyagent="${id}"]`); await p.waitForTimeout(150);
    return { said: await p.$eval(`[data-copyagent="${id}"]`, e => e.textContent.trim()),
             text: await p.evaluate(() => navigator.clipboard.readText()) };
  };
  const a = await get('SR26-A'), c = await get('SR26-B');
  const has = (n, ok) => { console.log('  ' + n.padEnd(24) + ': ' + (ok ? 'yes' : 'NO')); if (!ok) process.exitCode = 1; };
  has('button says Copied', a.said === 'Copied');
  has('address and point', /700 W Buckingham Ave, Chicago, IL 60657/.test(a.text) && /41\.944, -87\.65/.test(a.text));
  has('removal record', /SR26-A, closed/.test(a.text));
  has('note from the site', /My note from the site: two pits here/.test(a.text));
  has('warns of open request', /706 W Buckingham Ave, SR26-P/.test(a.text) && /Stop if I say/.test(a.text));
  has('none nearby, none named', /no open planting request nearby/.test(c.text) && !/SR26-P/.test(c.text));
  has('no note, no note line', !/My note/.test(c.text));
  has('form link', a.text.includes('typecodeid=a1Pt0000000Q7gBEAS'));
  has('waits for a yes', /wait for my yes/.test(a.text));
  has('comes back to Stump', /\?site=SR26-A/.test(a.text));
  has('nothing undefined', !/undefined|null|NaN|\u2014/.test(a.text + c.text));
  has('no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.screenshot({ path:'agent.png' });
  require('fs').writeFileSync('agent.txt', a.text);
  console.log('  page errors : ' + (errs.length ? errs : 'none'));
  await b.close();
})();
