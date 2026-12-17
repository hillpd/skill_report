// Minimal runtime for the report page.
// calc.js registers calculations, draw.js registers drawings, and this file
// wires them to the datasets parsed from the export. Nothing here touches the network.
//
// Three settings decide which matches the 'mp' dataset holds:
//   rating   'six' for the 6v6 modes or 'co' for Combat Outpost. They are separate ratings.
//   play     'all', 'reg' (neither camo grind nor event maps), 'grind' (only the camo grind) or 'event' (only event maps).
//   event    maps set aside as event maps. A match in the camo grind is never also an event match.
//   filters  maps and modes hidden from view.
// Two more settings change how Skill changes are counted, not which matches are shown: view and break.
// 'mp_all' always holds every match and 'mp_track' every match of the selected rating.
// The rating method reads those, so none of the settings change how changes are credited.
(function () {
  'use strict';
  // Registered calculations and drawings, by name.
  const calcs = new Map();
  const draws = new Map();
  // The datasets: arrays of match rows keyed by name. mp_all, mp_track and mp are described above.
  let sets = {};
  // Results of calculations for the current settings. Cleared whenever the data or a setting changes.
  let cache = new Map();
  // The current settings. See the list at the top of this file.
  let rating = 'six';
  let play = 'all';
  let view = 'raw';
  let breakMin = 60;
  let filters = { maps: new Set(), modes: new Set() };
  let grind = { maps: new Set(), modes: new Set(), from: null, to: null, rule: 'either' };
  let eventMaps = new Set();

  // Combat Outpost has its own rating. Every other mode shares the 6v6 rating.
  const isCo = (r) => r.game_type === 'Combat Outpost';
  // Works on match rows and on credited-change rows. Both carry map, game_type and local_date.
  const isGrind = (r) => {
    const place =
      grind.maps.size || grind.modes.size ? grind.maps.has(r.map) || grind.modes.has(r.game_type) : null;
    const when = grind.from && grind.to ? r.local_date >= grind.from && r.local_date <= grind.to : null;
    if (place === null && when === null) return false;
    if (place === null) return when;
    if (when === null) return place;
    return grind.rule === 'both' ? place && when : place || when;
  };
  // An event match: played on a map set aside as an event map, and not part of the camo grind.
  const isEvent = (r) => eventMaps.has(r.map) && !isGrind(r);
  // Rebuilds the derived datasets and drops cached results. Called after the data or any setting changes.
  const refresh = () => {
    sets.mp_track = (sets.mp_all || []).filter((r) => isCo(r) === (rating === 'co'));
    const seg =
      play === 'all'
        ? sets.mp_track
        : sets.mp_track.filter((r) =>
            play === 'grind' ? isGrind(r) : play === 'event' ? isEvent(r) : !isGrind(r) && !isEvent(r),
          );
    sets.mp = seg.filter((r) => !filters.maps.has(r.map) && !filters.modes.has(r.game_type));
    cache = new Map();
  };

  const dash = {
    // The eight series colors, --c0 to --c7 in css/style.css, in a fixed order.
    colors: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => 'var(--c' + i + ')'),
    // Registers a calculation. def is { inputs, title, description, fn }. Each input names a dataset or
    // another calculation, and fn receives their rows in the same order.
    calc(id, def) {
      calcs.set(id, def);
    },
    // Registers a drawing. fn(element) fills the element that carries data-draw='name'.
    draw(name, fn) {
      draws.set(name, fn);
    },
    // Returns { status, data, title, description } for a dataset or a calculation. Calculations run on first
    // use and are cached. A failure is reported as status 'error', never thrown.
    data(id) {
      if (Object.prototype.hasOwnProperty.call(sets, id)) return { status: 'ok', data: sets[id] };
      const def = calcs.get(id);
      if (!def) return { status: 'error', data: [] };
      if (!cache.has(id)) {
        let out = null;
        try {
          const inputs = def.inputs.map((i) => dash.data(i));
          if (inputs.some((g) => g.status !== 'ok')) throw new Error('an input of ' + id + ' failed');
          out = def.fn(...inputs.map((g) => g.data));
        } catch (e) {
          console.warn('calculation failed: ' + id, e);
        }
        cache.set(id, out == null ? null : out);
      }
      const v = cache.get(id);
      return v == null ? { status: 'error', data: [] } : { status: 'ok', data: v };
    },
    // Replaces the datasets with a freshly parsed file.
    load(datasets) {
      sets = Object.assign({}, datasets, { mp_all: datasets.mp });
      refresh();
    },
    // One call sets everything, so the datasets are rebuilt once.
    set(state) {
      rating = state.rating === 'co' ? 'co' : 'six';
      play = state.play === 'reg' || state.play === 'grind' || state.play === 'event' ? state.play : 'all';
      eventMaps = new Set(state.emaps || []);
      view = state.view === 'stab' ? 'stab' : 'raw';
      breakMin = state.brk > 0 ? +state.brk : 60;
      filters = { maps: new Set(state.maps), modes: new Set(state.modes) };
      grind = {
        maps: new Set(state.gmaps),
        modes: new Set(state.gmodes),
        from: state.gfrom || null,
        to: state.gto || null,
        rule: state.grule === 'both' ? 'both' : 'either',
      };
      refresh();
    },
    // Read access to the current settings.
    filters() {
      return filters;
    },
    rating() {
      return rating;
    },
    play() {
      return play;
    },
    // 'raw' counts Skill changes as the export shows them. 'stab' counts what lasted past the next break.
    view() {
      return view;
    },
    // Minutes without a match in a rating that count as a break. The rating is re-anchored at a break.
    breakMin() {
      return breakMin;
    },
    grind() {
      return grind;
    },
    isGrind,
    // True for a match on an event map that is not part of the camo grind.
    isEvent,
    // True for regular play: neither camo grind nor event map.
    isRegular: (r) => !isGrind(r) && !isEvent(r),
    // The names of every registered calculation.
    ids() {
      return Array.from(calcs.keys());
    },
    // The title and description of a calculation, for tooltips and for the tests.
    describe(id) {
      const d = calcs.get(id);
      return d ? { title: d.title, description: d.description, inputs: d.inputs } : null;
    },
    // Runs every drawing found under root. Elements are matched by their data-draw attribute. One failing
    // drawing shows a message in its own element and does not stop the rest.
    render(root) {
      for (const el of (root || document).querySelectorAll('[data-draw]')) {
        const fn = draws.get(el.dataset.draw);
        if (!fn) continue;
        // A drawing that has nothing to show marks its element as empty. The mark is cleared before each run.
        el.classList.remove('cod-empty');
        try {
          fn(el);
        } catch (e) {
          console.warn('drawing failed: ' + el.dataset.draw, e);
          el.textContent = 'This part failed to draw.';
        }
      }
    },
  };
  window.dash = dash;
})();
