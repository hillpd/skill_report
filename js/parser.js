// Reads the Activision data export (the ACTIVISION_ACCOUNT.html file) in the browser
// and returns the Modern Warfare 4 multiplayer matches as plain rows. No other table is read.
// Account details, purchases, gamertags and login sessions are never touched.
(function () {
  'use strict';
  // Collapses runs of whitespace in a cell or heading.
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  // Turns a column heading into a field name: 'Match Outcome' becomes 'match_outcome'.
  const snake = (s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/__/g, '_');
  // Drops percent signs, for tables that store percentages as text.
  const noPct = (v) => String(v).replace(/%/g, '');
  // Columns that are not carried into the rows. The UTC timestamp is replaced by local time fields. The
  // others identify the device, account or match and are not needed.
  const SKIP = new Set([
    'UTC Timestamp',
    'Device Type',
    'Account Type',
    'Match ID',
    'Match Start Timestamp',
    'Match End Timestamp',
  ]);
  // The export records two Modern Warfare 4 maps under the wrong name.
  // These labels were worked out by elimination against the published map list.
  const MW4_MAP_FIXES = { Multiplayer: 'Cachette', Campaign: 'Canyon' };

  // The one table this site reads: Modern Warfare 4 multiplayer matches.
  const GAME = 'Call of Duty: Modern Warfare 4',
    TABLE = 'Multiplayer Match Data';

  // Walks the document in order. Each table sits under the h1 (the game) and h2 (the table name) that
  // precede it. Rows are read from the one match table named above and from nothing else. Returns
  // { table, others, seenCod }: the table as { headers, rows } or null, the names of other match
  // tables that were passed over, and whether any Call of Duty heading was seen.
  function readTables(htmlText) {
    const doc = new DOMParser().parseFromString(htmlText, 'text/html');
    const out = { table: null, others: [], seenCod: false };
    let h1 = '',
      h2 = '';
    doc.querySelectorAll('h1, h2, table').forEach((el) => {
      if (el.tagName === 'H1') {
        h1 = clean(el.textContent);
        h2 = '';
        return;
      }
      if (el.tagName === 'H2') {
        h2 = clean(el.textContent);
        return;
      }
      if (/call of duty/i.test(h1)) out.seenCod = true;
      if (!/match data/i.test(h2)) return;
      if (h1 !== GAME || h2.indexOf(TABLE) !== 0 || out.table) {
        // Another game or mode. Its name is noted for the error message and its rows are not read.
        const label = h1 + ', ' + h2.replace(/\s*\(.*$/, '');
        if (!out.others.includes(label)) out.others.push(label);
        return;
      }
      const trs = Array.from(el.querySelectorAll('tr'));
      if (!trs.length) return;
      const headers = Array.from(trs[0].children).map((c) => clean(c.textContent));
      const rows = trs.slice(1).map((tr) => {
        const cells = Array.from(tr.children).map((c) => clean(c.textContent));
        const o = {};
        headers.forEach((h, i) => {
          o[h] = cells[i] == null ? '' : cells[i];
        });
        return o;
      });
      out.table = { headers, rows };
    });
    return out;
  }
  // Milliseconds for a 'YYYY-MM-DD hh:mm:ss' UTC timestamp.
  const utcMs = (s) => Date.parse(s.replace(' ', 'T') + 'Z');

  // Returns a function that turns a UTC timestamp into the local date, time, hour, weekday and ISO week for
  // the given time zone.
  function makeStamp(timeZone) {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    });
    return (utc) => {
      const p = {};
      for (const part of fmt.formatToParts(new Date(utcMs(utc)))) p[part.type] = part.value;
      const y = +p.year,
        m = +p.month,
        d = +p.day;
      // ISO week of the local calendar date.
      const date = new Date(Date.UTC(y, m - 1, d));
      const dow = (date.getUTCDay() + 6) % 7;
      date.setUTCDate(date.getUTCDate() - dow + 3);
      const isoYear = date.getUTCFullYear();
      const jan4 = new Date(Date.UTC(isoYear, 0, 4));
      const week = 1 + Math.round(((date - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
      return {
        utc,
        local_date: p.year + '-' + p.month + '-' + p.day,
        local_time: p.hour + ':' + p.minute,
        local_hour: p.hour,
        weekday: p.weekday,
        iso_week: isoYear + '-W' + String(week).padStart(2, '0'),
      };
    };
  }

  // Turns one match table into rows, oldest first. Adds match_no, the local time fields and, where the table
  // has start and end times, duration_s. opt.mapFixes renames maps and keeps the original in map_recorded.
  function convert(table, stamp, opt) {
    if (!table) return [];
    // The export can list one stretch of play twice. It happens when one match id covers two stretches, such
    // as leaving a match and joining it again: each stretch is then repeated under the other's timestamp.
    // A stretch is known by its match id, start and end. The row whose timestamp equals its own start is
    // the real one, so the repeats are dropped.
    const START = 'Match Start Timestamp',
      stretch = (r) => r['Match ID'] + '|' + r[START] + '|' + r['Match End Timestamp'],
      own = new Set();
    if (opt.duration)
      for (const r of table.rows) if (r['Match ID'] && r['UTC Timestamp'] === r[START]) own.add(stretch(r));
    // Rows without a readable timestamp cannot be placed in order and are left out. The export lists
    // matches newest first, so two matches with the same timestamp are put in the reverse of file order.
    const src = table.rows
      .filter((r) => !(own.has(stretch(r)) && r['UTC Timestamp'] !== r[START]))
      .map((r, at) => ({ r, at, t: r['UTC Timestamp'] ? utcMs(r['UTC Timestamp']) : NaN }))
      .filter((x) => Number.isFinite(x.t))
      .sort((a, b) => a.t - b.t || b.at - a.at)
      .map((x) => x.r);
    return src.map((r, i) => {
      const o = Object.assign({ match_no: String(i + 1) }, stamp(r['UTC Timestamp']));
      if (opt.duration && r['Match Start Timestamp'] && r['Match End Timestamp'])
        o.duration_s = String(
          Math.round((utcMs(r['Match End Timestamp']) - utcMs(r['Match Start Timestamp'])) / 1000),
        );
      for (const h of table.headers) {
        if (SKIP.has(h)) continue;
        o[snake(h)] = opt.pct ? noPct(r[h]) : r[h];
      }
      if (opt.mapFixes) {
        o.map_recorded = o.map;
        if (Object.prototype.hasOwnProperty.call(opt.mapFixes, o.map)) o.map = opt.mapFixes[o.map];
      }
      for (const k of Object.keys(o)) if (o[k] === '') o[k] = null;
      // Every row needs a map and a mode to be grouped by. A Skill cell that is not a number is cleared,
      // so the match is left out of the rating and is not read as a rating of zero.
      if (o.map == null) o.map = 'Unknown';
      if (o.game_type == null) o.game_type = 'Unknown';
      if (o.skill == null || !Number.isFinite(parseFloat(o.skill))) o.skill = null;
      return o;
    });
  }

  // The entry point. Returns { datasets, timeZone, otherGames, looksLikeExport }. datasets.mp holds one row per
  // Modern Warfare 4 multiplayer match, oldest first.
  function parse(htmlText, timeZone) {
    const found = readTables(htmlText);
    // An unknown time zone name falls back to the browser's own.
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let zone = timeZone || own,
      stamp;
    try {
      stamp = makeStamp(zone);
    } catch (e) {
      zone = own;
      stamp = makeStamp(zone);
    }
    const datasets = {
      mp: convert(found.table, stamp, { duration: true, pct: true, mapFixes: MW4_MAP_FIXES }),
    };
    return { datasets, timeZone: zone, otherGames: found.others, looksLikeExport: found.seenCod };
  }

  window.ExportParser = { parse };
})();
