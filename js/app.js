// Page wiring: read the dropped file, parse it, hand the rows to the runtime, draw.
// Also owns the sticky bar: the rating switch, the play switch, the camo grind
// definition and the filters. All of those choices are kept in the address bar after
// the # sign, which the browser never sends anywhere.
(function () {
  'use strict';
  // Shorthand for document.getElementById.
  const $ = (id) => document.getElementById(id);
  const dash = window.dash,
    d3 = window.d3;
  // The time zone for local dates and hours. The browser's own, unless the address carries ?tz=.
  const zone =
    new URLSearchParams(location.search).get('tz') || Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Shipment is the usual camo grind map, so it is the starting definition when it is in the file.
  const DEFAULT_GRIND_MAPS = ['Shipment'];
  // The break lengths, in minutes, that the slider on the How it works page offers.
  const BREAKS = [30, 45, 60, 90, 120, 180, 360];
  // Larger files are refused before they are read. A real export is a few megabytes.
  const MAX_BYTES = 150 * 1024 * 1024;

  // all: every multiplayer match in the loaded file. days: match counts per local date, for the date strip.
  // S: the current settings, mirrored in the address bar.
  let all = [];
  let days = [];
  let S = null;

  // Shows a status line under the drop zone. bad marks it as an error.
  function say(text, bad) {
    const s = $('status');
    s.textContent = text;
    s.classList.toggle('bad', !!bad);
  }
  // Formats a count with thousands separators.
  const num = (n) => n.toLocaleString('en-US');
  // Counts rows per value of a field, most common first. Feeds the chip lists.
  const counts = (rows, key) => {
    const m = new Map();
    for (const r of rows) if (r[key] != null) m.set(r[key], (m.get(r[key]) || 0) + 1);
    return Array.from(m).sort((a, b) => b[1] - a[1]);
  };
  // A short label such as 'Nov 5' for a local date.
  const dayLabel = (iso) =>
    new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });

  // Settings that hold lists. They are stored in the address bar as comma separated values.
  const KEYS = ['maps', 'modes', 'gmaps', 'gmodes', 'emaps'];
  // Event maps start as every map in the file that is not on the known list in js/maps.js.
  const norm = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ''),
    KNOWN = new Set((window.KNOWN_MAPS ? window.KNOWN_MAPS.names : []).map(norm));
  // The maps in a file that are not on the known list, apart from the placeholder the export uses for a
  // missing map.
  const unknownMaps = (rows) =>
    Array.from(new Set(rows.map((r) => r.map)))
      .filter((m) => m && m !== 'NO DATA' && !KNOWN.has(norm(m)))
      .sort();
  // Reads the settings stored after the # in the address.
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1)),
      list = (k) => (p.get(k) || '').split('|').filter(Boolean),
      s = {};
    if (p.has('rating')) s.rating = p.get('rating');
    if (p.has('play')) s.play = p.get('play');
    if (p.has('view')) s.view = p.get('view');
    if (p.has('page')) s.page = p.get('page');
    if (+p.get('brk') > 0) s.brk = +p.get('brk');
    for (const k of KEYS) if (p.has(k)) s[k] = list(k);
    if (p.get('gfrom') && p.get('gto')) {
      s.gfrom = p.get('gfrom');
      s.gto = p.get('gto');
    }
    if (p.has('grule')) s.grule = p.get('grule');
    return s;
  }
  // Stores the settings after the # in the address, so a link reproduces the view. Nothing after the # is
  // sent to a server.
  function writeHash() {
    const p = new URLSearchParams();
    p.set('page', S.page);
    p.set('rating', S.rating);
    p.set('play', S.play);
    p.set('view', S.view);
    p.set('brk', S.brk);
    for (const k of KEYS) p.set(k, S[k].join('|'));
    if (S.gfrom && S.gto) {
      p.set('gfrom', S.gfrom);
      p.set('gto', S.gto);
    }
    p.set('grule', S.grule);
    try {
      history.replaceState(null, '', '#' + p.toString());
    } catch (e) {
      /* some browsers refuse this on file:// pages */
    }
  }

  // Fills a box with one toggle chip per map or mode, each with its match count.
  function chips(box, list, picked, onToggle) {
    // The chips are rebuilt on every change, so keyboard focus is put back on the chip that had it.
    const active = document.activeElement,
      focused = active && box.contains(active) ? active.dataset.name : null;
    box.replaceChildren(
      ...list.map(([name, n]) => {
        const b = document.createElement('button'),
          on = picked.includes(name);
        b.type = 'button';
        b.className = 'chip';
        b.dataset.name = name;
        b.setAttribute('aria-pressed', String(on));
        const label = document.createElement('span');
        label.textContent = name;
        const count = document.createElement('span');
        count.className = 'chip-n';
        count.textContent = n;
        b.append(label, count);
        b.addEventListener('click', () => onToggle(name));
        return b;
      }),
    );
    if (focused != null) for (const b of box.children) if (b.dataset.name === focused) b.focus();
  }
  // Returns the list with name added if it was missing, or removed if it was there.
  const toggled = (list, name) => (list.includes(name) ? list.filter((x) => x !== name) : list.concat(name));
  // Marks the button with the given value as pressed in a segmented switch.
  const press = (id, value) =>
    document
      .querySelectorAll('#' + id + ' button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === value)));

  // Draws the matches-per-day strip in the camo grind panel. Bars inside the picked date range are
  // highlighted.
  function drawStrip(lo, hi) {
    const box = $('grind-strip'),
      W = Math.max(box.clientWidth, 240),
      H = 70,
      bw = W / days.length;
    const total = new Map(),
      place = new Map(),
      g = dash.grind();
    for (const r of all) {
      total.set(r.local_date, (total.get(r.local_date) || 0) + 1);
      if (g.maps.has(r.map) || g.modes.has(r.game_type))
        place.set(r.local_date, (place.get(r.local_date) || 0) + 1);
    }
    const max = Math.max(1, ...total.values()),
      svg = d3
        .create('svg')
        .attr('width', W)
        .attr('height', H)
        .attr('role', 'img')
        .attr(
          'aria-label',
          'Matches per day. The amber part is on the maps and modes picked for the camo grind.',
        );
    if (S.gfrom)
      svg
        .append('rect')
        .attr('x', lo * bw)
        .attr('y', 0)
        .attr('width', (hi - lo + 1) * bw)
        .attr('height', H - 14)
        .style('fill', 'var(--c0)')
        .attr('opacity', 0.18);
    days.forEach((d, i) => {
      const t = ((total.get(d) || 0) / max) * (H - 18),
        p = ((place.get(d) || 0) / max) * (H - 18);
      svg
        .append('rect')
        .attr('x', i * bw + 0.5)
        .attr('y', H - 14 - t)
        .attr('width', Math.max(bw - 1, 1))
        .attr('height', t - p)
        .style('fill', 'var(--chart-muted)');
      svg
        .append('rect')
        .attr('x', i * bw + 0.5)
        .attr('y', H - 14 - p)
        .attr('width', Math.max(bw - 1, 1))
        .attr('height', p)
        .style('fill', 'var(--c3)');
    });
    const step = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(W / 90)))),
      ax = svg.append('g').attr('class', 'cod-axis');
    days.forEach((d, i) => {
      if (i % step === 0)
        ax.append('text')
          .attr('x', Math.min(Math.max(i * bw + bw / 2, 22), W - 22))
          .attr('y', H - 2)
          .attr('text-anchor', 'middle')
          .text(dayLabel(d));
    });
    box.replaceChildren(svg.node());
  }

  // Push the state to the runtime, then bring every control and drawing in line with it.
  function sync() {
    dash.set(S);
    writeHash();
    const track = dash.data('mp_track').data,
      shown = dash.data('mp').data.length;
    const grindAll = all.filter(dash.isGrind).length,
      grindHere = track.filter(dash.isGrind).length,
      eventAll = all.filter(dash.isEvent).length,
      eventHere = track.filter(dash.isEvent).length;
    if (
      (!grindAll && S.play === 'grind') ||
      (!eventAll && S.play === 'event') ||
      (!grindAll && !eventAll && S.play !== 'all')
    ) {
      S.play = grindAll || eventAll ? 'reg' : 'all';
      return sync();
    }
    press('rating', S.rating);
    press('play', S.play);
    press('grind-rule', S.grule);
    press('page', S.page);
    const anchored = dash.data('anchor').data[0].usable,
      ex = dash.data('explained').data[0],
      caution = $('cod-caution');
    caution.hidden = !(ex && ex.ok && ex.explained < 0.5);
    if (!caution.hidden)
      caution.textContent =
        'The patterns on this site explain only about ' +
        Math.round(100 * ex.explained) +
        '% of the movement in this rating. Read the figures below as rough. The How it works page shows what is and is not explained.';
    // A rating that cannot be stabilized is shown raw, and the switch says so.
    press('view', anchored ? S.view : 'raw');
    document.querySelectorAll('#view button').forEach((b) => {
      b.disabled = !anchored;
    });
    $('page-report').hidden = S.page !== 'report';
    $('page-how').hidden = S.page !== 'how';
    $('nav-report').hidden = S.page !== 'report';
    $('nav-how').hidden = S.page !== 'how';
    $('play').hidden = !grindAll && !eventAll;
    document.querySelector('#play [data-pick=grind]').hidden = !grindAll;
    document.querySelector('#play [data-pick=event]').hidden = !eventAll;
    chips($('event-maps'), counts(all, 'map'), S.emaps, (n) => {
      S.emaps = toggled(S.emaps, n);
      settle();
    });
    const unknown = unknownMaps(all);
    $('event-def').textContent = S.emaps.length ? S.emaps.join(', ') + '.' : 'None.';
    $('event-note').textContent =
      (unknown.length
        ? "Not on this site's map list: " + unknown.join(', ') + '. '
        : "Every map in your file is on this site's map list. ") +
      'The list was last updated for ' +
      (window.KNOWN_MAPS ? window.KNOWN_MAPS.asOf : 'an unknown date') +
      '. A real map added after that will show up here until the list is updated. Select a chip to move a map in or out.';
    document.querySelectorAll('#report [data-only]').forEach((el) => {
      el.hidden = el.dataset.only !== S.rating;
    });

    const name = S.rating === 'co' ? 'Combat Outpost' : '6v6',
      hid = S.maps.concat(S.modes).filter((x) => track.some((r) => r.map === x || r.game_type === x));
    $('flt-sum').textContent =
      'Showing ' +
      num(shown) +
      ' of ' +
      num(track.length) +
      ' ' +
      name +
      ' matches.' +
      (eventAll && S.play === 'reg' ? ' Event maps set aside: ' + num(eventHere) + '.' : '') +
      (S.play === 'event' ? ' Event maps only.' : '') +
      (grindAll && S.play === 'reg' ? ' Camo grind set aside: ' + num(grindHere) + '.' : '') +
      (grindAll && S.play === 'grind' ? ' Camo grind only.' : '') +
      (hid.length ? ' Hidden: ' + hid.join(', ') + '.' : '') +
      (anchored
        ? ' Skill changes: ' +
          (S.view === 'stab' ? 'stabilized, so each match counts for what lasted.' : 'raw, as you saw them.')
        : ' Skill changes: raw. This rating has too few breaks to stabilize.');

    const parts = [];
    if (S.gmaps.length || S.gmodes.length) parts.push(S.gmaps.concat(S.gmodes).join(', '));
    if (S.gfrom) parts.push(dayLabel(S.gfrom) + ' to ' + dayLabel(S.gto));
    $('grind-def').textContent = grindAll
      ? parts.join(S.grule === 'both' ? ' and ' : ' or ') + ': ' + num(grindAll) + ' matches'
      : 'No camo grind defined';
    chips($('grind-maps'), counts(all, 'map'), S.gmaps, (n) => {
      S.gmaps = toggled(S.gmaps, n);
      settle();
    });
    chips($('grind-modes'), counts(all, 'game_type'), S.gmodes, (n) => {
      S.gmodes = toggled(S.gmodes, n);
      settle();
    });
    chips($('flt-maps'), counts(track, 'map'), S.maps, (n) => {
      S.maps = toggled(S.maps, n);
      sync();
    });
    chips($('flt-modes'), counts(track, 'game_type'), S.modes, (n) => {
      S.modes = toggled(S.modes, n);
      sync();
    });
    document
      .querySelectorAll('#flt-maps .chip, #flt-modes .chip')
      .forEach((b) => b.classList.toggle('off', b.getAttribute('aria-pressed') === 'true'));

    const use = !!S.gfrom;
    showRange();
    const both = use && (S.gmaps.length || S.gmodes.length);
    $('grind-rule').classList.toggle('off', !both);
    $('grind-rule').closest('.flt-row').hidden = !both;
    $('cod-gain-culled').hidden = !(S.maps.length || S.modes.length);
    $('grind-rule-note').textContent = both
      ? S.grule === 'both'
        ? 'A match counts only if it is on those maps or modes and inside those dates.'
        : 'A match counts if it is on those maps or modes, or inside those dates.'
      : 'Only matters when you pick both a place and a date range.';
    dash.render($('report'));
  }
  // Brings the date sliders, the bar between them, the label and the strip in line with the state. This is
  // cheap, so it runs on every step of a drag. The full redraw waits until the drag pauses.
  function showRange() {
    const use = !!S.gfrom,
      a = $('grind-a'),
      b = $('grind-b'),
      lo = Math.min(+a.value, +b.value),
      hi = Math.max(+a.value, +b.value),
      span = Math.max(days.length - 1, 1);
    $('grind-use').checked = use;
    $('grind-dual').classList.toggle('off', !use);
    $('grind-fill').style.left = (lo / span) * 100 + '%';
    $('grind-fill').style.width = ((hi - lo) / span) * 100 + '%';
    $('grind-dates').textContent = use
      ? dayLabel(days[lo]) +
        ' to ' +
        dayLabel(days[hi]) +
        '. Grey is all matches that day. Amber is on the maps and modes picked above.'
      : 'No date range. Drag a handle to set one. Grey is all matches per day. Amber is on the maps and modes picked above.';
    if (!$('grind-body').hidden) drawStrip(lo, hi);
  }
  // After the definition changes: show regular play once a grind exists, everything when it does not.
  function settle() {
    dash.set(S);
    const any = all.some(dash.isGrind) || all.some(dash.isEvent);
    if (!any) S.play = 'all';
    else if (S.play === 'all') S.play = 'reg';
    sync();
  }
  // Reads the two date sliders into a from and to date.
  function readRange() {
    const lo = Math.min(+$('grind-a').value, +$('grind-b').value),
      hi = Math.max(+$('grind-a').value, +$('grind-b').value);
    S.gfrom = days[lo];
    S.gto = days[hi];
  }

  // Called once a file has parsed. Hands the rows to the runtime, works out the starting settings and shows
  // the report.
  function show(datasets, tz) {
    all = datasets.mp;
    dash.load(datasets);
    days = d3.utcDay
      .range(
        new Date(all[0].local_date + 'T00:00:00Z'),
        d3.utcDay.offset(new Date(all[all.length - 1].local_date + 'T00:00:00Z'), 1),
      )
      .map((d) => d.toISOString().slice(0, 10));
    // Settings come from the address on the first file only. They describe that file's maps and dates, so
    // a second file starts from its own defaults and keeps just the page, the view and the break length.
    const h = S ? { page: S.page, view: S.view, brk: S.brk } : readHash(),
      co = all.filter((r) => r.game_type === 'Combat Outpost').length;
    // Values from the address are checked against the file. Names and dates the file does not have are
    // dropped, and so is anything that is not one of a switch's choices.
    const mapNames = new Set(all.map((r) => r.map)),
      modeNames = new Set(all.map((r) => r.game_type)),
      known = (list, names) => (list ? list.filter((x, i) => names.has(x) && list.indexOf(x) === i) : null),
      ranged = days.includes(h.gfrom) && days.includes(h.gto),
      ends = ranged ? [h.gfrom, h.gto].sort() : [null, null];
    S = {
      page: h.page === 'how' ? 'how' : 'report',
      view: h.view === 'stab' ? 'stab' : 'raw',
      brk: BREAKS.includes(h.brk) ? h.brk : 60,
      rating: co && (h.rating === 'co' || co === all.length) ? 'co' : 'six',
      play: ['all', 'reg', 'grind', 'event'].includes(h.play) ? h.play : null,
      maps: known(h.maps, mapNames) || [],
      modes: known(h.modes, modeNames) || [],
      gmaps: known(h.gmaps, mapNames) || DEFAULT_GRIND_MAPS.filter((m) => mapNames.has(m)),
      gmodes: known(h.gmodes, modeNames) || [],
      emaps: known(h.emaps, mapNames) || unknownMaps(all),
      gfrom: ends[0],
      gto: ends[1],
      grule: h.grule === 'both' ? 'both' : 'either',
    };
    const pick = (k) => document.querySelector('#rating [data-pick=' + k + ']');
    pick('six').textContent = '6v6 modes ' + num(all.length - co);
    pick('co').textContent = 'Combat Outpost ' + num(co);
    pick('co').disabled = !co;
    pick('six').disabled = co === all.length;
    for (const id of ['grind-a', 'grind-b']) $(id).max = days.length - 1;
    const at = (iso, fallback) => {
      const i = days.indexOf(iso);
      return i < 0 ? fallback : i;
    };
    $('grind-a').value = at(S.gfrom, Math.floor(days.length * 0.6));
    $('grind-b').value = at(S.gto, Math.floor(days.length * 0.8));

    $('landing').hidden = true;
    $('report').hidden = false;
    $('zone').textContent = tz;
    dash.set(S);
    if (!S.play) S.play = all.some(dash.isGrind) || all.some(dash.isEvent) ? 'reg' : 'all';
    sync();
    window.scrollTo(0, 0);
  }

  // Parses the text of an export and shows the report, or says why it could not.
  function loadText(text, timeZone) {
    let res;
    try {
      res = window.ExportParser.parse(text, timeZone || zone);
    } catch (e) {
      console.error(e);
      say('The file could not be read: ' + e.message, true);
      return false;
    }
    if (!res.datasets.mp.length) {
      const seen = res.otherGames.join(', ');
      say(
        res.looksLikeExport
          ? 'No Modern Warfare 4 multiplayer matches were found in this file.' +
              (seen
                ? ' It has match tables for other games or modes, which this site does not read: ' +
                  seen +
                  '.'
                : '')
          : 'This does not look like an Activision data export. Pick the ACTIVISION_ACCOUNT.html file from the ZIP.',
        true,
      );
      return false;
    }
    if (!res.datasets.mp.some((r) => r.skill != null)) {
      say('The match table in this file has no Skill values, so there is no rating to analyse.', true);
      return false;
    }
    show(res.datasets, res.timeZone);
    return true;
  }
  // Reads a dropped or chosen file as text. The file is read in the browser and goes nowhere else.
  async function handle(file) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      say(
        'That file is too large to be the export. Pick the ACTIVISION_ACCOUNT.html file from the ZIP.',
        true,
      );
      return;
    }
    say('Reading the file.');
    try {
      loadText(await file.text());
    } catch (e) {
      console.error(e);
      say('The file could not be read: ' + e.message, true);
    }
  }

  // File input, drag and drop, and the Load another file button.
  const drop = $('drop');
  // When several files are dropped at once, the one named like the export is used.
  const pickFile = (files) =>
    Array.from(files || []).find((f) => /ACTIVISION_ACCOUNT.*\.html?$/i.test(f.name)) || (files || [])[0];
  $('file').addEventListener('change', (e) => handle(pickFile(e.target.files)));
  ['dragenter', 'dragover'].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.add('over');
    }),
  );
  ['dragleave', 'drop'].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.remove('over');
    }),
  );
  drop.addEventListener('drop', (e) => handle(pickFile(e.dataTransfer.files)));
  // A file dropped anywhere else on the page would make the browser leave the page and open the file.
  ['dragover', 'drop'].forEach((ev) =>
    window.addEventListener(ev, (e) => {
      if (!drop.contains(e.target)) e.preventDefault();
    }),
  );
  $('again').addEventListener('click', () => {
    $('report').hidden = true;
    $('landing').hidden = false;
    $('file').value = '';
    $('sample-load').disabled = false;
    say('');
    window.scrollTo(0, 0);
  });
  // The switches in the bar. Each one changes a setting and redraws.
  document.querySelectorAll('#rating button').forEach((b) =>
    b.addEventListener('click', () => {
      S.rating = b.dataset.pick;
      sync();
    }),
  );
  document.querySelectorAll('#view button').forEach((b) =>
    b.addEventListener('click', () => {
      S.view = b.dataset.pick;
      sync();
    }),
  );
  document.querySelectorAll('#page button').forEach((b) =>
    b.addEventListener('click', () => {
      S.page = b.dataset.pick;
      sync();
      window.scrollTo(0, 0);
    }),
  );
  document.querySelectorAll('#play button').forEach((b) =>
    b.addEventListener('click', () => {
      S.play = b.dataset.pick;
      sync();
    }),
  );
  document.querySelectorAll('#grind-rule button').forEach((b) =>
    b.addEventListener('click', () => {
      S.grule = b.dataset.pick;
      settle();
    }),
  );
  // Only the two handles take the pointer, so a click on the track between them would do nothing. Such a
  // click moves the nearer handle to that spot.
  $('grind-dual').addEventListener('pointerdown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    const box = $('grind-dual').getBoundingClientRect(),
      max = +$('grind-a').max,
      v = Math.round(Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1) * max),
      near =
        Math.abs(v - +$('grind-a').value) <= Math.abs(v - +$('grind-b').value) ? $('grind-a') : $('grind-b');
    near.value = v;
    near.dispatchEvent(new Event('input'));
    near.dispatchEvent(new Event('change'));
    near.focus();
  });
  // The camo grind date range: a checkbox to turn it on and two sliders for its ends.
  $('grind-use').addEventListener('change', (e) => {
    if (e.target.checked) readRange();
    else {
      S.gfrom = null;
      S.gto = null;
    }
    settle();
  });
  // Moving a handle turns the range on. While a handle moves only the sliders and the strip are updated,
  // so the drag stays smooth. The report is redrawn when the handle is released or rests for a moment.
  let rangeTimer = null;
  const rangeDone = () => {
    clearTimeout(rangeTimer);
    rangeTimer = null;
    settle();
  };
  for (const id of ['grind-a', 'grind-b']) {
    $(id).addEventListener('input', () => {
      readRange();
      showRange();
      clearTimeout(rangeTimer);
      rangeTimer = setTimeout(rangeDone, 400);
    });
    $(id).addEventListener('change', () => {
      if (rangeTimer) rangeDone();
    });
  }
  // Show all: clears the hidden maps and modes.
  $('flt-clear').addEventListener('click', () => {
    S.maps = [];
    S.modes = [];
    sync();
  });
  // One drawer holds the camo grind definition, the event maps and the hidden maps and modes. It opens and
  // closes from its button. It also closes from the Close button at its foot, with the Escape key, and
  // with a click anywhere outside the bar.
  const drawer = (open) => {
    for (const id of ['grind-body', 'event-body', 'flt-body']) $(id).hidden = !open;
    $('grind-toggle').setAttribute('aria-expanded', String(open));
    if (open) sync();
  };
  // The note that explains Raw and Stabilized, opened by the ? button beside the switch.
  const viewNote = (open) => {
    $('view-note').hidden = !open;
    $('view-help').setAttribute('aria-expanded', String(open));
  };
  $('grind-toggle').addEventListener('click', () => drawer($('grind-body').hidden));
  $('grind-close').addEventListener('click', () => {
    drawer(false);
    $('grind-toggle').focus();
  });
  $('view-help').addEventListener('click', () => viewNote($('view-note').hidden));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('grind-body').hidden) drawer(false);
    viewNote(false);
  });
  document.addEventListener('click', (e) => {
    if ($('report').hidden || !e.target.isConnected || e.target.closest('.top')) return;
    if (!$('grind-body').hidden) drawer(false);
    viewNote(false);
  });
  // On a phone the switches sit behind one Filters button so the sticky bar stays small.
  $('flt-more').addEventListener('click', () => {
    const on = $('flt').classList.toggle('open');
    $('flt-more').setAttribute('aria-expanded', String(on));
  });
  // The sample is loaded as a script from this site, so no network request leaves the page's own origin and the policy stays closed.
  $('sample-load').addEventListener('click', () => {
    const b = $('sample-load');
    b.disabled = true;
    say('Loading the sample.');
    const done = () => {
      if (typeof window.__sample === 'string') loadText(window.__sample);
      else {
        say('The sample could not be loaded. Download it and drop it here instead.', true);
        b.disabled = false;
      }
    };
    if (typeof window.__sample === 'string') {
      done();
      return;
    }
    const s = document.createElement('script');
    s.src = 'sample/sample-export.js';
    s.onload = done;
    s.onerror = done;
    document.body.append(s);
  });

  // Charts are sized to their container, so they are redrawn after the window is resized.
  // Only a change of width matters. On a phone the height changes whenever the address bar slides away.
  let timer = null,
    lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if ($('report').hidden || window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    clearTimeout(timer);
    timer = setTimeout(sync, 150);
  });

  // A value in the side by side table: switch to that rating and page, then bring the panel it comes from into view.
  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-go]') : null;
    if (!b) return;
    Object.assign(S, { rating: b.dataset.rating || S.rating, page: b.dataset.page });
    viewNote(false);
    sync();
    const target = document.getElementById(b.dataset.go);
    if (!target) return;
    const fold = target.closest('details');
    if (fold) fold.open = true;
    const bar = document.querySelector('.top'),
      top =
        target.getBoundingClientRect().top +
        window.scrollY -
        (bar ? bar.getBoundingClientRect().height : 0) -
        10;
    window.scrollTo(0, Math.max(0, top));
    target.classList.add('cod-flash');
    setTimeout(() => target.classList.remove('cod-flash'), 1600);
  });
  // A small surface for the tests and for other scripts: load a file from text, read the settings, change
  // them.
  window.App = {
    loadText,
    state: () => Object.assign({}, S),
    set: (patch) => {
      Object.assign(S, patch);
      sync();
    },
  };
})();
