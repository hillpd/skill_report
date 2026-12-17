// Usage: node check.js [/path/to/ACTIVISION_ACCOUNT.html] [time zone]
// With no file it runs on the bundled sample.
// Loads the page in a headless DOM, feeds it the export and reports failures and headline numbers.
// The export is read from disk and is not copied anywhere.
const fs = require('fs'),
  path = require('path');
const { JSDOM } = require('jsdom');
const file = process.argv[2] || path.join(__dirname, '..', 'sample', 'sample-export.html'),
  tz = process.argv[3] || Intl.DateTimeFormat().resolvedOptions().timeZone;
const warns = [];
(async () => {
  const dom = await JSDOM.fromFile(path.join(__dirname, '..', 'index.html'), {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    beforeParse(w) {
      // The headless DOM does no layout, so charts are given a fixed width to draw into.
      Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', {
        get() {
          return 1000;
        },
      });
      w.console.warn = (...a) => warns.push(a.map(String).join(' '));
      w.scrollTo = () => {};
    },
  });
  const w = dom.window;
  await new Promise((r) => w.addEventListener('load', r));
  const ok = w.App.loadText(fs.readFileSync(file, 'utf8'), tz);
  if (!ok) {
    console.error(w.document.getElementById('status').textContent);
    process.exit(1);
  }
  const ids = w.dash.ids(),
    failed = ids.filter((id) => w.dash.data(id).status !== 'ok');
  const report = w.document.getElementById('report');
  const drawFailures = (report.textContent.match(/failed to (load|draw)/g) || []).length;
  const o = w.dash.data('mp_overall').data[0] || {};
  console.log(
    JSON.stringify(
      {
        timeZone: tz,
        calculations: ids.length,
        failedCalculations: failed,
        drawFailures,
        charts: report.querySelectorAll('svg').length,
        warnings: warns.slice(0, 5),
        headline: { matches: o.matches, hours: o.hours, win_pct: o.win_pct, kd: o.kd },
        weights: w.dash.data('skill_weights').data,
      },
      null,
      1,
    ),
  );
  w.close();
  process.exit(failed.length || drawFailures ? 1 : 0);
})();
