// Every number on the page is computed here. Each dash.calc entry names its inputs,
// carries a plain description, and returns rows. window.cod holds the shared helpers.
(function () {
  'use strict';
  const dash = window.dash;
  // A number from a cell. Cells arrive as text and may carry a percent sign. Anything that is not a number
  // counts as 0.
  const N = (v) => {
    const x = parseFloat(String(v == null ? '' : v).replace('%', ''));
    // Values too large to be a real match statistic are treated as unreadable.
    return Number.isFinite(x) && Math.abs(x) < 1e9 ? x : 0;
  };
  // The sum of one field over rows.
  const S = (rows, f) => rows.reduce((a, r) => a + N(r[f]), 0);
  // Rounds to p decimal places.
  const rd = (x, p) => {
    const k = Math.pow(10, p || 0);
    return Math.round(x * k) / k;
  };
  // Median and mean of an array of numbers. Both return 0 for an empty array.
  const median = (a) => {
    const s = a.slice().sort((x, y) => x - y);
    const n = s.length;
    return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0;
  };
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  // Summary figures for a group of matches: count, hours, wins, kills, deaths, K/D, accuracy, XP and so on.
  function agg(name, rows) {
    const n = rows.length,
      k = S(rows, 'kills'),
      d = S(rows, 'deaths'),
      a = S(rows, 'assists');
    const shots = S(rows, 'shots'),
      hits = S(rows, 'hits'),
      sc = S(rows, 'score'),
      dur = S(rows, 'duration_s');
    const dd = S(rows, 'damage_done'),
      dt = S(rows, 'damage_taken'),
      xp = S(rows, 'total_xp'),
      hs = S(rows, 'headshots');
    const w = rows.filter((r) => r.match_outcome === 'win').length,
      l = rows.filter((r) => r.match_outcome === 'loss').length;
    return {
      name,
      matches: n,
      wins: w,
      losses: l,
      ties: n - w - l,
      win_pct: rd((100 * w) / Math.max(n, 1), 1),
      kills: k,
      deaths: d,
      assists: a,
      kd: rd(k / Math.max(d, 1), 2),
      kills_per_match: rd(k / Math.max(n, 1), 1),
      deaths_per_match: rd(d / Math.max(n, 1), 1),
      assists_per_match: rd(a / Math.max(n, 1), 1),
      headshots: hs,
      hs_pct: rd((100 * hs) / Math.max(k, 1), 1),
      shots,
      hits,
      accuracy_pct: rd((100 * hits) / Math.max(shots, 1), 1),
      score: sc,
      score_per_match: rd(sc / Math.max(n, 1)),
      score_per_min: rd(sc / Math.max(dur / 60, 1), 1),
      kills_per_min: rd(k / Math.max(dur / 60, 1), 2),
      damage_done: dd,
      damage_taken: dt,
      damage_per_match: rd(dd / Math.max(n, 1)),
      damage_ratio: rd(dd / Math.max(dt, 1), 2),
      hours: rd(dur / 3600, 1),
      avg_match_min: rd(dur / Math.max(n, 1) / 60, 1),
      best_streak: Math.max(0, ...rows.map((r) => N(r.longest_streak))),
      avg_streak: rd(mean(rows.map((r) => N(r.longest_streak))), 1),
      avg_skill: rd(mean(rows.map((r) => N(r.skill)))),
      pos_kd_pct: rd((100 * rows.filter((r) => N(r.kills) > N(r.deaths)).length) / Math.max(n, 1), 1),
      total_xp: xp,
      xp_per_match: rd(xp / Math.max(n, 1)),
      xp_per_hour: rd(xp / Math.max(dur / 3600, 0.01)),
      suicides: S(rows, 'suicides'),
    };
  }
  // Helpers shared by the calculations below. Also on window.cod so the drawings and the tests can use them.
  const cod = { N, S, rd, median, mean, agg };
  window.cod = cod;

  // ---- Overview and the evidence for two ratings ----
  dash.calc('mp_overall', {
    inputs: ['mp'],
    title: 'Multiplayer totals',
    description: 'One summary row for all Modern Warfare 4 multiplayer matches.',
    fn: (matches) => {
      if (!matches.length) return [];
      const o = cod.agg('All modes', matches);
      const days = new Set(matches.map((r) => r.local_date));
      let bw = 0,
        bl = 0,
        cw = 0,
        cl = 0;
      for (const r of matches) {
        if (r.match_outcome === 'win') {
          cw++;
          cl = 0;
        } else if (r.match_outcome === 'loss') {
          cl++;
          cw = 0;
        } else {
          cw = 0;
          cl = 0;
        }
        bw = Math.max(bw, cw);
        bl = Math.max(bl, cl);
      }
      o.first_date = matches[0].local_date;
      o.last_date = matches[matches.length - 1].local_date;
      o.days_played = days.size;
      o.matches_per_day = cod.rd(matches.length / days.size, 1);
      o.hours_per_day = cod.rd(o.hours / days.size, 1);
      o.longest_win_streak = bw;
      o.longest_loss_streak = bl;
      return [o];
    },
  });
  dash.calc('skill_groupings', {
    inputs: ['mp_all'],
    title: 'Skill: which grouping explains it',
    description:
      'Typical change in Skill from the previous match in the same group, for three ways of grouping matches.',
    fn: (matches) => {
      const N = cod.N;
      const test = (grouping, key) => {
        const last = new Map(),
          d = [];
        for (const r of matches) {
          const k = key(r),
            s = N(r.skill);
          if (last.has(k)) d.push(Math.abs(s - last.get(k)));
          last.set(k, s);
        }
        return {
          grouping,
          comparisons: d.length,
          mean_change: cod.rd(cod.mean(d), 1),
          median_change: cod.median(d),
        };
      };
      return [
        test('One value shared by every mode', () => 'all'),
        test('Two values: Combat Outpost and everything else', (r) =>
          r.game_type === 'Combat Outpost' ? 'co' : 'rest'),
        test('A separate value for every game type', (r) => r.game_type),
      ];
    },
  });

  // ---- Objective play ----
  // The export has no objective fields, so objective score is estimated from score, kills and assists.
  dash.calc('objective_baseline', {
    inputs: ['mp_all'],
    title: 'Objective estimate: what a kill and an assist are worth',
    description:
      'Team Deathmatch has no objective, so its score is fitted as kills times one value plus assists times another. Least squares, no constant.',
    fn: (matches) => {
      const N = cod.N,
        t = matches.filter((r) => r.game_type === 'Team Deathmatch');
      if (t.length < 10) return [];
      let kk = 0,
        ka = 0,
        aa = 0,
        ky = 0,
        ay = 0;
      for (const r of t) {
        const k = N(r.kills),
          a = N(r.assists),
          y = N(r.score);
        kk += k * k;
        ka += k * a;
        aa += a * a;
        ky += k * y;
        ay += a * y;
      }
      const det = kk * aa - ka * ka;
      if (!det) return [];
      const kill = (ky * aa - ay * ka) / det,
        assist = (ay * kk - ky * ka) / det,
        my = cod.mean(t.map((r) => N(r.score)));
      let res = 0,
        tot = 0;
      for (const r of t) {
        const y = N(r.score);
        res += (y - kill * N(r.kills) - assist * N(r.assists)) ** 2;
        tot += (y - my) ** 2;
      }
      return [
        {
          matches: t.length,
          kill_value: cod.rd(kill, 1),
          assist_value: cod.rd(assist, 1),
          explained_pct: cod.rd(100 * (1 - res / tot), 1),
        },
      ];
    },
  });
  dash.calc('objective_skill', {
    inputs: ['mp_all', 'objective_baseline'],
    title: 'Skill change against objective score, K/D and wins',
    description:
      'Correlation between the change in Skill after a match and that match. Matches of 3 minutes or longer, game types with 30 or more matches.',
    fn: (matches, baseline) => {
      if (!baseline.length) return [];
      const N = cod.N,
        b = baseline[0],
        rows = [];
      for (const t of [
        matches.filter((r) => r.game_type === 'Combat Outpost'),
        matches.filter((r) => r.game_type !== 'Combat Outpost'),
      ]) {
        for (let i = 0; i < t.length - 1; i++) {
          const r = t[i],
            mins = Math.max(N(r.duration_s) / 60, 1);
          if (N(r.duration_s) < 180) continue;
          rows.push({
            mode: r.game_type,
            d: N(t[i + 1].skill) - N(r.skill),
            obj: (N(r.score) - b.kill_value * N(r.kills) - b.assist_value * N(r.assists)) / mins,
            kd: N(r.kills) / Math.max(N(r.deaths), 1),
            win: r.match_outcome === 'win' ? 1 : 0,
          });
        }
      }
      const corr = (x, y) => {
        const mx = cod.mean(x),
          my = cod.mean(y);
        let n = 0,
          dx = 0,
          dy = 0;
        x.forEach((v, i) => {
          n += (v - mx) * (y[i] - my);
          dx += (v - mx) ** 2;
          dy += (y[i] - my) ** 2;
        });
        return dx && dy ? n / Math.sqrt(dx * dy) : 0;
      };
      const m = new Map();
      for (const r of rows) {
        if (!m.has(r.mode)) m.set(r.mode, []);
        m.get(r.mode).push(r);
      }
      return Array.from(m)
        .filter(([, g]) => g.length >= 30)
        .sort((x, y) => y[1].length - x[1].length)
        .map(([name, g]) => {
          const d = g.map((r) => r.d);
          return {
            name,
            matches: g.length,
            objective: cod.rd(
              corr(
                d,
                g.map((r) => r.obj),
              ),
              2,
            ),
            kd: cod.rd(
              corr(
                d,
                g.map((r) => r.kd),
              ),
              2,
            ),
            win: cod.rd(
              corr(
                d,
                g.map((r) => r.win),
              ),
              2,
            ),
          };
        });
    },
  });
  // Net and average credited change for each group, such as each map. key picks the group for a change row.
  // Groups with fewer than minN matches are left out.
  cod.netBy = (changes, key, minN) => {
    const m = new Map();
    for (const r of changes) {
      const k = key(r);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r.change);
    }
    return Array.from(m)
      .filter(([, v]) => v.length >= minN)
      .map(([name, v]) => ({
        name,
        matches: v.length,
        net: v.reduce((a, b) => a + b, 0),
        per_match: cod.rd(cod.mean(v), 2),
        gained_pct: cod.rd((100 * v.filter((x) => x > 0).length) / v.length, 1),
      }))
      .sort((a, b) => b.net - a.net);
  };
  // The running total of credited change for each group, for the gained-and-lost charts. Each series is
  // smoothed and laid out against the share of that group's matches played so far.
  cod.cumBy = (changes, key, minN, lastMatch) => {
    const m = new Map(),
      out = [];
    for (const r of changes) {
      const k = key(r);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    for (const [name, v] of m) {
      if (v.length < minN) continue;
      let c = 0;
      out.push({ key: name + ' 0', name, match_no: 0, cumulative: 0, matches_so_far: 0 });
      v.forEach((r, i) => {
        c += r.change;
        out.push({
          key: name + ' ' + r.match_no,
          name,
          match_no: r.match_no,
          cumulative: c,
          matches_so_far: i + 1,
        });
      });
      if (v[v.length - 1].match_no < lastMatch)
        out.push({ key: name + ' end', name, match_no: lastMatch, cumulative: c, matches_so_far: v.length });
    }
    return out;
  };
  // Ordinary least squares. X is an array of rows, each a list of predictors with 1 first for the intercept.
  // Returns { b, se, r2 }: the coefficients, their standard errors and the share of variance explained.
  cod.ols = (X, y) => {
    const n = X.length,
      k = X[0].length,
      A = Array.from({ length: k }, () => new Array(2 * k).fill(0)),
      g = new Array(k).fill(0);
    for (let r = 0; r < n; r++)
      for (let i = 0; i < k; i++) {
        g[i] += X[r][i] * y[r];
        for (let j = 0; j < k; j++) A[i][j] += X[r][i] * X[r][j];
      }
    for (let i = 0; i < k; i++) A[i][k + i] = 1;
    const scale = A.map((row, i) => Math.abs(row[i]));
    for (let i = 0; i < k; i++) {
      let p = i;
      for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      const tmp = A[i];
      A[i] = A[p];
      A[p] = tmp;
      const d = A[i][i];
      // A predictor that never varies, or that repeats another one, cannot be told apart from the rest.
      // It is left out and the fit is made again without it. Its coefficient and error are reported as 0.
      if (Math.abs(d) <= 1e-10 * Math.max(scale[i], 1)) {
        if (k === 1) return null;
        const f = cod.ols(
          X.map((row) => row.filter((_, c) => c !== i)),
          y,
        );
        if (!f) return null;
        f.b.splice(i, 0, 0);
        f.se.splice(i, 0, 0);
        return f;
      }
      for (let j = 0; j < 2 * k; j++) A[i][j] /= d;
      for (let r = 0; r < k; r++)
        if (r !== i) {
          const f = A[r][i];
          if (f) for (let j = 0; j < 2 * k; j++) A[r][j] -= f * A[i][j];
        }
    }
    const inv = A.map((row) => row.slice(k)),
      b = inv.map((row) => row.reduce((a, v, j) => a + v * g[j], 0)),
      my = cod.mean(y);
    let res = 0,
      tot = 0;
    for (let r = 0; r < n; r++) {
      const p = X[r].reduce((a, v, j) => a + v * b[j], 0);
      res += (y[r] - p) ** 2;
      tot += (y[r] - my) ** 2;
    }
    const s2 = res / Math.max(n - k, 1);
    return {
      b,
      se: inv.map((row, i) => Math.sqrt(Math.max(s2 * row[i], 0))),
      r2: tot ? 1 - res / tot : 0,
      sd: Math.sqrt(s2),
      n,
    };
  };
  // The match length, in seconds, below which a match is treated as thrown out. Fitted per rating: the
  // length that best separates matches that moved the rating from matches that did not. Falls back to
  // three minutes when there are too few unchanged short matches to fit it.
  cod.fitCutoff = (rows) => {
    const v = rows.filter((x) => x.idx > 1 && x.d !== null),
      out = { cutoff: 180, fitted: false, matches: v.length, tried: [] };
    let best = null;
    for (let s = 60; s <= 1200; s += 30) {
      const lowMoved = v.filter((x) => x.dur < s && x.d !== 0).length,
        low = v.filter((x) => x.dur < s).length,
        highStill = v.filter((x) => x.dur >= s && x.d === 0).length,
        e = {
          cutoff: s,
          below: low,
          below_moved: lowMoved,
          above: v.length - low,
          above_still: highStill,
          wrong: lowMoved + highStill,
        };
      out.tried.push(e);
      if (!best || e.wrong < best.wrong) best = e;
    }
    // The fit needs short matches that stayed still and longer matches that moved. Without both, any cutoff
    // fits equally well and the fallback is used.
    if (best && best.below - best.below_moved >= 10 && best.above - best.above_still >= 10) {
      out.cutoff = best.cutoff;
      out.fitted = true;
      const near = out.tried.filter((e) => e.wrong <= best.wrong + 2).map((e) => e.cutoff);
      out.lo = Math.min(...near);
      out.hi = Math.max(...near);
    }
    return Object.assign(
      out,
      out.tried.find((e) => e.cutoff === out.cutoff),
    );
  };
  // LATE_S: a match can only be a late update if the next match started within this many seconds.
  // MIN_BREAKS: the fewest breaks needed before the share kept across a break is fitted.
  cod.LATE_S = 90;
  cod.MIN_BREAKS = 10;

  // ---- The rating rows ----
  // Turns the matches of one rating, oldest first, into rows the rating method works on. For each match: s
  // is the Skill value going in, d the change to the next row, kills and ed (deaths caused by an enemy), net
  // and vol (their difference and sum), dur in seconds, and gapMin, the minutes between the end of this
  // match and the start of the next. full is false for an unfinished match. delayed marks a late update,
  // afterDelayed the match after one, and clean a match whose change can be read directly. With no minDur
  // the cutoff for an unfinished match is fitted from the rows.
  cod.build = (t, minDur) => {
    // A match with no Skill value takes no part in the rating.
    t = t.filter((r) => r.skill != null);
    const N = cod.N,
      ms = (r) => Date.parse(r.utc.replace(' ', 'T') + 'Z');
    const rows = t.map((r, i) => {
      const ed = N(r.deaths) - N(r.suicides);
      return {
        r,
        idx: i + 1,
        s: N(r.skill),
        dur: N(r.duration_s),
        kills: N(r.kills),
        ed,
        net: N(r.kills) - ed,
        vol: N(r.kills) + ed,
        full: N(r.duration_s) >= minDur,
      };
    });
    rows.forEach((x, i) => {
      const nx = rows[i + 1];
      x.d = nx ? nx.s - x.s : null;
      x.gapMin = nx ? (ms(nx.r) - ms(x.r)) / 60000 - x.dur / 60 : null;
    });
    if (minDur == null) {
      rows.fit = cod.fitCutoff(rows);
      minDur = rows.fit.cutoff;
      rows.forEach((x) => {
        x.full = x.dur >= minDur;
      });
    }
    // A late update: a full length match that shows no change because the next match started before the update arrived.
    // Only counted when the next match started within cod.LATE_S seconds. The rule is then tested: do the kills and deaths
    // of such a match show up on the next row? If not, the rating has no late updates and those matches are treated as thrown out.
    rows.forEach((x, i) => {
      x.prev = rows[i - 1] || null;
      x.delayed = x.full && x.d === 0 && x.gapMin !== null && x.gapMin * 60 < cod.LATE_S;
    });
    const lt = rows.filter(
        (x) => x.idx > 50 && x.d !== null && x.full && x.prev && x.prev.delayed && x.prev.d !== null,
      ),
      lf =
        lt.length >= 10
          ? cod.ols(
              lt.map((x) => [1, x.kills - x.ed, x.prev.kills - x.prev.ed]),
              lt.map((x) => x.d),
            )
          : null;
    rows.late = {
      n: rows.filter((x) => x.delayed).length,
      tested: lt.length,
      carry: lf ? lf.b[2] : null,
      margin: lf ? 2 * lf.se[2] : null,
      ok: !!lf && lf.b[2] - 2 * lf.se[2] > 0,
    };
    if (!rows.late.ok)
      rows.forEach((x) => {
        x.delayed = false;
      });
    rows.forEach((x) => {
      x.afterDelayed = !!(x.prev && x.prev.delayed);
    });
    rows.forEach((x) => {
      x.clean = x.idx > 1 && x.d !== null && x.full && x.d !== 0 && !x.afterDelayed && x.gapMin < 60;
    });
    return rows;
  };
  // Rating rows for the 6v6 rating: every mode except Combat Outpost and the unrated Proving Grounds.
  cod.ratedSix = (matches) =>
    cod.build(matches.filter((r) => r.game_type !== 'Combat Outpost' && r.game_type !== 'Proving Grounds'));
  // The rating method runs on one rating at a time: the one picked in the switch at the top of the page.
  cod.rated = (matches) =>
    dash.rating() === 'co'
      ? cod.build(matches.filter((r) => r.game_type === 'Combat Outpost'))
      : cod.ratedSix(matches);
  // dash.breakMin() is the gap, in minutes, before the next match in the same rating that counts as a break.
  // The rating often shifts across such a break. That shift is reported as drift and is not credited to the match.
  cod.credit = (rows, skipFirst) => {
    const c = rows.filter((x) => x.clean && x.idx > 50);
    let a = 0,
      b = 0;
    for (const x of c) {
      a += x.d * x.net;
      b += x.net * x.net;
    }
    const rate = b ? a / b : 0,
      out = [],
      audit = {
        delayed_updates_moved: 0,
        short_matches_ignored: 0,
        short_to_break: 0,
        short_to_previous: 0,
        unattributed_changes: 0,
        unattributed_net: 0,
      };
    // What a match normally moves the rating, as a straight line in kills minus deaths, fitted on clean matches after the first 50.
    const lf =
        c.length > 20
          ? cod.ols(
              c.map((x) => [1, x.net]),
              c.map((x) => x.d),
            )
          : null,
      line = lf ? lf.b : [0, rate];
    const drift = [],
      put = (x, change, est) =>
        out.push({
          match_no: cod.N(x.r.match_no),
          local_date: x.r.local_date,
          game_type: x.r.game_type,
          map: x.r.map,
          change,
          est: !!est,
        });
    let pending = [],
      still = null;
    for (const x of rows) {
      if (x.d === null || (skipFirst && x.idx === 1)) continue;
      if (x.delayed) {
        pending.push(x);
        continue;
      }
      if (x.d === 0) {
        audit.short_matches_ignored++;
        still = x;
        continue;
      }
      let rest = x.d;
      for (const p of pending) {
        const share = x.full ? rate * p.net : x.d / pending.length;
        put(p, share);
        rest -= share;
        audit.delayed_updates_moved++;
      }
      if (x.full) {
        if (x.idx > 50 && x.gapMin !== null && x.gapMin >= dash.breakMin()) {
          const expected = line[0] + line[1] * x.net;
          drift.push({
            match_no: cod.N(x.r.match_no),
            local_date: x.r.local_date,
            game_type: x.r.game_type,
            map: x.r.map,
            change: rest - expected,
            gap_min: Math.round(x.gapMin),
          });
          put(x, expected, true);
        } else put(x, rest);
      } else if (pending.length) audit.short_matches_ignored++;
      // An unfinished match that still shows a change. The change usually belongs to something else landing on that row.
      else if (x.gapMin !== null && x.gapMin >= dash.breakMin()) {
        drift.push({
          match_no: cod.N(x.r.match_no),
          local_date: x.r.local_date,
          game_type: x.r.game_type,
          map: x.r.map,
          change: x.d,
          gap_min: Math.round(x.gapMin),
        });
        audit.short_to_break++;
      } else if (still && still === x.prev && still.kills + still.ed > 0) {
        put(still, x.d, true);
        audit.short_to_previous++;
      } else {
        audit.unattributed_changes++;
        audit.unattributed_net += x.d;
      }
      pending = [];
      still = null;
    }
    return { rows: out, drift, audit, rate };
  };

  // ---- Credited changes ----
  dash.calc('skill_changes', {
    inputs: ['mp_all'],
    title: 'Skill change credited to each match',
    description:
      'The next Skill value in the same track minus this one, with two corrections. A full match that shows no change had its update delayed, so its expected share is moved back to it from the next row. Short matches are not credited. The first rated match is left out as a calibration jump.',
    fn: (matches) => {
      const co = cod.build(matches.filter((r) => r.game_type === 'Combat Outpost'));
      return cod
        .credit(cod.ratedSix(matches), true)
        .rows.concat(cod.credit(co, false).rows)
        .sort((a, b) => a.match_no - b.match_no);
    },
  });
  // The match numbers currently shown, as a set.
  cod.keptSet = (mp) => new Set(mp.map((r) => cod.N(r.match_no)));
  dash.calc('skill_changes_kept', {
    inputs: ['changes_view', 'mp'],
    title: 'Credited Skill changes, selected rating, filtered',
    description:
      'The credited Skill changes of the matches in the selected rating that are left after the filters. Credit is worked out on every match first, then filtered.',
    fn: (changes, mp) => {
      const k = cod.keptSet(mp);
      return changes.filter((c) => k.has(c.match_no));
    },
  });
  dash.calc('gain_net_map', {
    inputs: ['skill_changes_kept'],
    title: 'Net Skill change by map',
    description:
      'Sum of credited Skill changes for each map with 20 or more filtered matches in the selected rating.',
    fn: (c) => cod.netBy(c, (r) => r.map, 20),
  });
  dash.calc('gain_cum_map', {
    inputs: ['skill_changes_kept', 'mp_all'],
    title: 'Running Skill change by map',
    description:
      'Running total of credited Skill changes for each map with 20 or more filtered matches in the selected rating, starting at zero.',
    fn: (c, all) => cod.cumBy(c, (r) => r.map, 20, all.length),
  });
  dash.calc('gain_net_mode', {
    inputs: ['skill_changes_kept'],
    title: 'Net Skill change by mode',
    description:
      'Sum of credited Skill changes for each game type with 20 or more filtered matches in the selected rating.',
    fn: (c) => cod.netBy(c, (r) => r.game_type, 20),
  });
  dash.calc('gain_cum_mode', {
    inputs: ['skill_changes_kept', 'mp_all'],
    title: 'Running Skill change by mode',
    description:
      'Running total of credited Skill changes for each game type with 20 or more filtered matches in the selected rating, starting at zero.',
    fn: (c, all) => cod.cumBy(c, (r) => r.game_type, 20, all.length),
  });
  dash.calc('skill_audit', {
    inputs: ['mp_all'],
    title: 'How Skill changes were credited',
    description:
      'Counts of delayed updates moved back to their match, short matches that were not credited, and changes left unattributed.',
    fn: (matches) => {
      const co = cod.credit(cod.build(matches.filter((r) => r.game_type === 'Combat Outpost')), false),
        rest = cod.credit(cod.ratedSix(matches), true);
      return [
        Object.assign({ track: '6v6 modes', typical_points_per_net_kill: cod.rd(rest.rate, 2) }, rest.audit),
        Object.assign({ track: 'Combat Outpost', typical_points_per_net_kill: cod.rd(co.rate, 2) }, co.audit),
      ];
    },
  });

  // ---- What moves the rating ----
  dash.calc('skill_weights', {
    inputs: ['mp_all'],
    title: 'Skill points per kill, death, suicide and assist',
    description:
      'Least squares fit of the Skill change on kills, enemy deaths, suicides and assists. matches after the first 50, leaving out short matches, delayed updates and long breaks.',
    fn: (matches) => {
      const N = cod.N,
        c = cod.rated(matches).filter((x) => x.clean && x.idx > 50);
      if (c.length < 30) return [];
      const f = cod.ols(
        c.map((x) => [x.kills, x.ed, N(x.r.suicides), N(x.r.assists), 1]),
        c.map((x) => x.d),
      );
      if (!f) return [];
      return ['Kill', 'Death caused by an enemy', 'Suicide', 'Assist'].map((input, i) => ({
        input,
        points: cod.rd(f.b[i], 2),
        margin: cod.rd(2 * f.se[i], 2),
        matches: f.n,
      }));
    },
  });
  dash.calc('skill_density', {
    inputs: ['mp_all'],
    title: 'Skill per net kill by kill density',
    description:
      'Matches are split into four equal groups by kills plus enemy deaths. Each row is the Skill gained per net kill in that group, holding the rating level fixed.',
    fn: (matches) => {
      const c = cod
        .rated(matches)
        .filter((x) => x.clean && x.idx > 50)
        .sort((a, b) => a.vol - b.vol);
      if (c.length < 80) return [];
      return ['Quietest quarter', 'Second quarter', 'Third quarter', 'Busiest quarter'].map((group, i) => {
        const m = c.slice(Math.floor((i * c.length) / 4), Math.floor(((i + 1) * c.length) / 4)),
          f = cod.ols(
            m.map((x) => [x.net, x.s, 1]),
            m.map((x) => x.d),
          );
        return {
          group,
          matches: m.length,
          kills_plus_deaths: cod.rd(cod.mean(m.map((x) => x.vol))),
          points_per_net_kill: cod.rd(f.b[0], 2),
        };
      });
    },
  });
  dash.calc('skill_experience', {
    inputs: ['mp_all'],
    title: 'Skill per net kill by experience',
    description: 'Skill gained per net kill in the first 50 rated matches and after the first 150.',
    fn: (matches) => {
      const c = cod.rated(matches).filter((x) => x.clean),
        row = (period, m) => ({
          period,
          matches: m.length,
          points_per_net_kill:
            m.length > 5
              ? cod.rd(
                  cod.ols(
                    m.map((x) => [x.net, 1]),
                    m.map((x) => x.d),
                  ).b[0],
                  2,
                )
              : null,
        });
      return [
        row(
          'First 50 matches',
          c.filter((x) => x.idx <= 50),
        ),
        row(
          'Matches 51 to 150',
          c.filter((x) => x.idx > 50 && x.idx <= 150),
        ),
        row(
          'After match 150',
          c.filter((x) => x.idx > 150),
        ),
      ];
    },
  });
  dash.calc('skill_lag', {
    inputs: ['mp_all'],
    title: 'Update lag: unchanged matches by turnaround',
    description:
      'Full length matches after the first 50, grouped by the seconds between that match ending and the next one starting.',
    fn: (matches) => {
      const c = cod.rated(matches).filter((x) => x.idx > 50 && x.d !== null && x.full),
        bins = [
          ['Under 50 seconds', 0, 50],
          ['50 to 70 seconds', 50, 70],
          ['70 to 100 seconds', 70, 100],
          ['100 seconds to 5 minutes', 100, 300],
          ['Over 5 minutes', 300, Infinity],
        ];
      return bins.map(([turnaround, lo, hi]) => {
        const m = c.filter((x) => x.gapMin * 60 >= lo && x.gapMin * 60 < hi);
        return {
          turnaround,
          matches: m.length,
          unchanged_pct: m.length ? cod.rd((100 * m.filter((x) => x.d === 0).length) / m.length, 1) : null,
        };
      });
    },
  });
  dash.calc('skill_lag_weights', {
    inputs: ['mp_all'],
    title: 'Update lag: where the previous match shows up',
    description:
      'Skill points per net kill for this match and for the match before it, split by what the earlier match did to the rating.',
    fn: (matches) => {
      const c = cod
        .rated(matches)
        .filter((x) => x.idx > 50 && x.d !== null && x.full && x.prev && x.prev.d !== null);
      const row = (previous_match, m) => {
        const f =
          m.length > 8
            ? cod.ols(
                m.map((x) => [x.net, x.prev.net, 1]),
                m.map((x) => x.d),
              )
            : null;
        return {
          previous_match,
          matches: m.length,
          this_match: f ? cod.rd(f.b[0], 2) : null,
          previous: f ? cod.rd(f.b[1], 2) : null,
          previous_margin: f ? cod.rd(2 * f.se[1], 2) : null,
        };
      };
      return [
        row(
          'Moved the rating',
          c.filter((x) => x.prev.d !== 0),
        ),
        row(
          'Full length, no change',
          c.filter((x) => x.prev.d === 0 && x.prev.full),
        ),
        row(
          'Short, no change',
          c.filter((x) => x.prev.d === 0 && !x.prev.full),
        ),
      ];
    },
  });

  // ---- Sessions ----
  // Numbers the sessions. A new session starts when more than gapMin minutes pass between the end of one
  // match and the start of the next. Returns { r, session, pos } for each match.
  cod.sessions = (matches, gapMin) => {
    const ms = (r) => Date.parse(r.utc.replace(' ', 'T') + 'Z');
    let s = 0,
      pos = 0,
      prevEnd = null;
    return matches.map((r) => {
      const t = ms(r);
      if (prevEnd === null || (t - prevEnd) / 60000 > gapMin) {
        s++;
        pos = 0;
      }
      pos++;
      prevEnd = t + cod.N(r.duration_s) * 1000;
      return { r, session: s, pos };
    });
  };
  // Proving Grounds is a training mode and is not rated.
  cod.counts = (r) => r.game_type !== 'Proving Grounds';
  // One summary row per session: its matches, K/D and the credited Skill change of the matches that keep()
  // accepts.
  cod.crSess = (matches, changes, keep) => {
    const ch = new Map(changes.map((c) => [c.match_no, c.change])),
      by = new Map();
    for (const x of cod.sessions(matches, dash.breakMin())) {
      if (!keep(x.r)) continue;
      if (!by.has(x.session)) by.set(x.session, []);
      by.get(x.session).push(x.r);
    }
    return Array.from(by, ([s, rows]) => {
      const a = cod.agg('Session ' + s, rows);
      let sk = 0;
      for (const r of rows) sk += ch.get(cod.N(r.match_no)) || 0;
      return {
        session: s,
        date: rows[0].local_date,
        weekday: rows[0].weekday,
        start: rows[0].local_time,
        matches: a.matches,
        hours: a.hours,
        win_pct: a.win_pct,
        kills: a.kills,
        deaths: a.deaths,
        kd: a.kd,
        skill_change: cod.rd(sk),
      };
    });
  };
  // Totals across a list of session rows.
  cod.crSum = (group, s) => ({
    group,
    matches: s.reduce((a, x) => a + x.matches, 0),
    sessions: s.length,
    median_matches: cod.median(s.map((x) => x.matches)),
    kd: cod.rd(
      s.reduce((a, x) => a + x.kills, 0) /
        Math.max(
          s.reduce((a, x) => a + x.deaths, 0),
          1,
        ),
      2,
    ),
    skill_change: s.reduce((a, x) => a + x.skill_change, 0),
    up_pct: cod.rd((100 * s.filter((x) => x.skill_change > 0).length) / Math.max(s.length, 1), 1),
    positive_kd_pct: cod.rd((100 * s.filter((x) => x.kd > 1).length) / Math.max(s.length, 1), 1),
  });
  dash.calc('cr_sessions', {
    inputs: ['mp_all', 'changes_view', 'mp'],
    title: 'Sessions',
    description:
      'Sessions start after a break. The break length is the one set on the How it works page, an hour by default. Only matches of the selected rating left after the filters are counted. Skill change is the sum of credited changes for those matches.',
    fn: (m, c, mp) => {
      const k = cod.keptSet(mp);
      return cod.crSess(m, c, (r) => k.has(cod.N(r.match_no)) && cod.counts(r));
    },
  });
  dash.calc('cr_session_summary', {
    inputs: ['cr_sessions'],
    title: 'Session summary',
    description:
      'Matches, sessions, K/D, credited Skill change, and the share of sessions that gained Skill or had a K/D above 1, for the selected rating.',
    fn: (a) => [cod.crSum(dash.rating() === 'co' ? 'Combat Outpost' : '6v6 modes', a)],
  });
  dash.calc('cr_log', {
    inputs: ['mp_all', 'skill_changes'],
    title: 'Match log',
    description:
      'Every multiplayer match with its session number, result, Skill going in, and the Skill change credited to it.',
    fn: (matches, changes) => {
      const ch = new Map(changes.map((c) => [c.match_no, c.change]));
      return cod
        .sessions(matches, dash.breakMin())
        .map((x) => {
          const r = x.r,
            n = cod.N(r.match_no),
            c = ch.get(n);
          return {
            match_no: n,
            session: x.session,
            local_date: r.local_date,
            local_time: r.local_time,
            game_type: r.game_type,
            map: r.map,
            match_outcome: r.match_outcome,
            kills: cod.N(r.kills),
            deaths: cod.N(r.deaths),
            kd: cod.rd(cod.N(r.kills) / Math.max(cod.N(r.deaths), 1), 2),
            score: cod.N(r.score),
            skill: cod.N(r.skill),
            change: c == null ? '' : cod.rd(c),
          };
        })
        .reverse();
    },
  });
  // Small helpers for credited-change rows: which rating a change belongs to, whether its map and mode are
  // shown, the sum of a list, and the mean with its standard error.
  cod.isCoChange = (c) => c.game_type === 'Combat Outpost';
  cod.unfiltered = (c) => {
    const f = dash.filters();
    return !f.maps.has(c.map) && !f.modes.has(c.game_type);
  };
  cod.sumChange = (v) => cod.rd(v.reduce((s, c) => s + c.change, 0));
  cod.st = (v) => {
    const n = v.length,
      mean = n ? v.reduce((a, b) => a + b, 0) / n : 0;
    return {
      n,
      mean,
      se: n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1) / n) : 0,
    };
  };
  dash.calc('gain_culled', {
    inputs: ['changes_view'],
    title: 'What the hidden matches did',
    description: 'Net credited Skill for each map or mode hidden by the filters in the selected rating.',
    fn: (all) => {
      const f = dash.filters(),
        co = dash.rating() === 'co';
      return cod
        .netBy(
          all.filter((c) => cod.isCoChange(c) === co && !cod.unfiltered(c)),
          (c) => (f.maps.has(c.map) ? c.map : c.game_type),
          1,
        )
        .map((r) => Object.assign(r, { net: cod.rd(r.net) }));
    },
  });

  // ---- Camo grind ----
  // Per-hour rates for a set of matches: XP, weapon XP and credited Skill. ch maps a match number to its
  // credited change.
  cod.rate = (label, rows, ch) => {
    const h = Math.max(cod.S(rows, 'duration_s') / 3600, 0.01);
    let sk = 0,
      n = 0;
    for (const r of rows) {
      const c = ch.get(cod.N(r.match_no));
      if (c != null) {
        sk += c;
        n++;
      }
    }
    return {
      set: label,
      name: label,
      matches: rows.length,
      hours: cod.rd(h, 1),
      xp_per_hour: cod.rd(cod.S(rows, 'total_xp') / h),
      weapon_xp_per_hour: cod.rd(cod.S(rows, 'weapon_xp') / h),
      skill_per_hour: cod.rd(sk / h, 1),
      skill_per_match: cod.rd(sk / Math.max(n, 1), 2),
      net_skill: cod.rd(sk),
      kd: cod.rd(cod.S(rows, 'kills') / Math.max(cod.S(rows, 'deaths'), 1), 2),
    };
  };
  dash.calc('grind_cost', {
    inputs: ['mp_track', 'changes_view'],
    title: 'Camo grind against a baseline',
    description:
      'XP per hour and Skill per hour for the camo grind and for a baseline, in the selected rating. A grind set by maps or modes is compared with all your other matches. A grind set by dates alone is compared with the same number of matches played just before it.',
    fn: (track, changes) => {
      const ch = new Map(changes.map((c) => [c.match_no, c.change])),
        rows = track.filter(cod.counts),
        g = rows.filter(dash.isGrind),
        def = dash.grind();
      if (!g.length) return [];
      let base = null,
        label = 'Your regular play';
      if (def.from && !def.maps.size && !def.modes.size) {
        const first = rows.findIndex(dash.isGrind),
          before = rows.slice(Math.max(0, first - g.length), first);
        if (before.length >= 30) {
          base = before;
          label = 'The ' + before.length + ' matches before it';
        }
      }
      if (!base) base = rows.filter(dash.isRegular);
      const per = (v) => v.map((r) => ch.get(cod.N(r.match_no))).filter((x) => x != null),
        se2 = (v) => {
          const m = cod.mean(v);
          return v.length > 1 ? v.reduce((s, x) => s + (x - m) * (x - m), 0) / (v.length - 1) / v.length : 0;
        },
        pg = per(g),
        pb = per(base),
        gap = pg.length && pb.length ? cod.mean(pg) - cod.mean(pb) : null;
      return [
        Object.assign(cod.rate('Camo grind', g, ch), {
          gap,
          gap_margin: gap === null ? null : 2 * Math.sqrt(se2(pg) + se2(pb)),
          credited: pg.length,
        }),
        cod.rate(label, base, ch),
      ];
    },
  });
  dash.calc('grind_by_map', {
    inputs: ['mp_track', 'changes_view'],
    title: 'XP and Skill per hour by map',
    description:
      'For each map with 20 or more matches in the selected rating: hours played, XP per hour, weapon XP per hour, Skill per hour, and how many of its matches fall in the camo grind.',
    fn: (track, changes) => {
      const ch = new Map(changes.map((c) => [c.match_no, c.change])),
        m = new Map();
      for (const r of track.filter(cod.counts)) {
        if (!m.has(r.map)) m.set(r.map, []);
        m.get(r.map).push(r);
      }
      return Array.from(m)
        .filter(([, v]) => v.length >= 20)
        .map(([k, v]) => Object.assign(cod.rate(k, v, ch), { grind_matches: v.filter(dash.isGrind).length }))
        .sort((a, b) => b.xp_per_hour - a.xp_per_hour);
    },
  });

  // ---- Map by mode grid ----
  dash.calc('pair_grid', {
    inputs: ['skill_changes_kept'],
    title: 'Skill per match by map and mode',
    description:
      'Average credited Skill change per match for each map, split by the modes that make up at least 10 percent of the shown matches, up to four. Each cell has a standard error. A cell is marked as unusual for its map only when two things hold: it is clear of zero by itself, and it differs from the other modes on the same map by more than twice the standard error of the difference.',
    fn: (changes) => {
      changes = changes.filter((c) => !c.est);
      const count = new Map();
      for (const c of changes) count.set(c.game_type, (count.get(c.game_type) || 0) + 1);
      const modes = Array.from(count)
        .filter(([, n]) => n / Math.max(changes.length, 1) >= 0.1)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k]) => k);
      const use = changes.filter((c) => modes.includes(c.game_type)),
        maps = new Map();
      for (const c of use) {
        if (!maps.has(c.map)) maps.set(c.map, []);
        maps.get(c.map).push(c);
      }
      const rows = Array.from(maps)
        .filter(([, v]) => v.length >= 20)
        .map(([map, v]) => {
          const cells = modes.map((g) => {
            const mine = v.filter((c) => c.game_type === g).map((c) => c.change),
              rest = v.filter((c) => c.game_type !== g).map((c) => c.change),
              a = cod.st(mine),
              b = cod.st(rest),
              o = Object.assign({ mode: g }, a);
            if (a.n >= 5 && b.n >= 5) {
              const diff = a.mean - b.mean,
                sed = Math.sqrt(a.se * a.se + b.se * b.se);
              Object.assign(o, {
                rest_mean: b.mean,
                rest_n: b.n,
                diff,
                outlier: Math.abs(diff) > 2 * sed && a.n >= 10 && Math.abs(a.mean) > 2 * a.se,
              });
            }
            return o;
          });
          return { map, all: cod.st(v.map((c) => c.change)), cells };
        })
        .sort((a, b) => b.all.mean - a.all.mean);
      return [{ modes, totals: modes.map((g) => count.get(g)), total: use.length, rows }];
    },
  });

  // ---- Winning ----
  dash.calc('win_effect', {
    inputs: ['mp', 'changes_view'],
    title: 'Does winning move the rating',
    description:
      'For the shown matches with a credited Skill change and a win or loss: how the rating moved in wins with more deaths than kills and in losses with more kills than deaths, the average change after wins and losses at similar kills minus deaths, and the value of a win once kills minus deaths is held equal.',
    fn: (mp, changes) => {
      const ch = new Map(changes.filter((c) => !c.est).map((c) => [c.match_no, c.change])),
        rows = [];
      for (const r of mp) {
        const d = ch.get(cod.N(r.match_no));
        if (d == null || (r.match_outcome !== 'win' && r.match_outcome !== 'loss')) continue;
        rows.push({
          d,
          win: r.match_outcome === 'win',
          net: cod.N(r.kills) - (cod.N(r.deaths) - cod.N(r.suicides)),
        });
      }
      if (rows.length < 10) return [{ matches: rows.length }];
      const side = (f, hit) => {
        const v = rows.filter(f);
        return { n: v.length, hit: v.filter(hit).length, avg: cod.mean(v.map((x) => x.d)) };
      };
      const bins = [
        ['-6 or worse', -1e9, -6],
        ['-5 to -1', -5, -1],
        ['0 to +4', 0, 4],
        ['+5 or better', 5, 1e9],
      ].map(([label, lo, hi]) => {
        const w = rows.filter((x) => x.win && x.net >= lo && x.net <= hi),
          l = rows.filter((x) => !x.win && x.net >= lo && x.net <= hi);
        return {
          label,
          win_n: w.length,
          win_avg: cod.mean(w.map((x) => x.d)),
          loss_n: l.length,
          loss_avg: cod.mean(l.map((x) => x.d)),
        };
      });
      const fit = cod.ols(
        rows.map((x) => [1, x.net, x.win ? 1 : 0]),
        rows.map((x) => x.d),
      );
      return [
        {
          matches: rows.length,
          won_outkilled: side(
            (x) => x.win && x.net < 0,
            (x) => x.d < 0,
          ),
          lost_ahead: side(
            (x) => !x.win && x.net > 0,
            (x) => x.d > 0,
          ),
          bins,
          win_worth: fit ? fit.b[2] : null,
          margin: fit ? 2 * fit.se[2] : null,
        },
      ];
    },
  });

  // ---- Movement across breaks ----
  dash.calc('skill_drift', {
    inputs: ['mp_all'],
    title: 'Unaccounted drift between sessions',
    description:
      'For each match after the first 50 that is followed by a break of an hour or more in the same rating: the part of the next Skill change that the kills and deaths of that match do not account for. This part is kept out of the credit given to the match.',
    fn: (matches) => {
      const co = cod.build(matches.filter((r) => r.game_type === 'Combat Outpost'));
      return cod
        .credit(cod.ratedSix(matches), true)
        .drift.concat(cod.credit(co, false).drift)
        .sort((a, b) => a.match_no - b.match_no);
    },
  });
  dash.calc('drift_panel', {
    inputs: ['mp_all'],
    title: 'Where the largest unexplained rating moves happen',
    description:
      'For the selected rating, after the first 50 matches: the surprise of each match is its Skill change minus what its kills and deaths would normally move. The typical size of the surprise is compared between matches followed by a break of an hour or more and all other matches, and the ten largest surprises are listed.',
    fn: (matches) => {
      const rows = cod.rated(matches),
        fit = rows.filter((x) => x.clean && x.idx > 50);
      let a = 0,
        b = 0;
      for (const x of fit) {
        a += x.d * x.net;
        b += x.net * x.net;
      }
      const rate = b ? a / b : 0,
        lf =
          fit.length > 20
            ? cod.ols(
                fit.map((x) => [1, x.net]),
                fit.map((x) => x.d),
              )
            : null,
        line = lf ? lf.b : [0, rate],
        exp = (x) => line[0] + line[1] * x.net;
      const use = rows
        .filter((x) => x.idx > 50 && x.d !== null && x.full && x.d !== 0 && !x.afterDelayed)
        .map((x) => ({
          date: x.r.local_date,
          mode: x.r.game_type,
          map: x.r.map,
          kills: x.kills,
          deaths: x.ed,
          expected: exp(x),
          actual: x.d,
          surprise: x.d - exp(x),
          gap: x.gapMin,
          brk: x.gapMin >= dash.breakMin(),
        }));
      const size = (v) =>
          v.length ? Math.sqrt(v.reduce((s, x) => s + x.surprise * x.surprise, 0) / v.length) : 0,
        br = use.filter((x) => x.brk),
        other = use.filter((x) => !x.brk);
      const top = use
        .slice()
        .sort((p, q) => Math.abs(q.surprise) - Math.abs(p.surprise))
        .slice(0, 10);
      const bucket = (label, lo, hi) => {
        const v = br.filter((x) => x.gap >= lo && x.gap < hi);
        return { label, matches: v.length, size: size(v), net: v.reduce((s, x) => s + x.surprise, 0) };
      };
      return [
        {
          matches: use.length,
          breaks: br.length,
          break_share: br.length / Math.max(use.length, 1),
          size_break: size(br),
          size_other: size(other),
          net: br.reduce((s, x) => s + x.surprise, 0),
          total: br.reduce((s, x) => s + Math.abs(x.surprise), 0),
          top,
          top_before_break: top.filter((x) => x.brk).length,
          buckets: [
            bucket('1 to 3 hours', 60, 180),
            bucket('3 to 12 hours', 180, 720),
            bucket('Over 12 hours', 720, Infinity),
          ],
        },
      ];
    },
  });
  // Session length against rating. Works on the shown matches with a credited change that is not an estimate.
  // Compares early and later matches of a session at every dividing line from 2 to 20, and fits one trend that needs no line.
  cod.sessionGain = (all, mp, changes) => {
    const kept = cod.keptSet(mp),
      ch = new Map(changes.filter((c) => !c.est).map((c) => [c.match_no, c.change])),
      rows = [],
      shown = new Map();
    for (const x of cod.sessions(all, dash.breakMin())) {
      const no = cod.N(x.r.match_no);
      if (!kept.has(no) || !cod.counts(x.r)) continue;
      shown.set(x.session, (shown.get(x.session) || 0) + 1);
      const d = ch.get(no);
      if (d == null) continue;
      rows.push({ s: x.session, p: x.pos, d });
    }
    const rng = [];
    rows.forEach((x, i) => {
      if (!i || rows[i - 1].s !== x.s) rng.push([i, i + 1]);
      else rng[rng.length - 1][1] = i + 1;
    });
    const def_cut = Math.max(2, Math.min(20, Math.round(cod.median(Array.from(shown.values())))));
    const out = { matches: rows.length, sessions: rng.length, def_cut };
    if (rows.length < 100 || rng.length < 10) return [out];
    out.cuts = [];
    for (let c = 2; c <= 20; c++) {
      const early = cod.st(rows.filter((x) => x.p <= c).map((x) => x.d)),
        later = cod.st(rows.filter((x) => x.p > c).map((x) => x.d)),
        ok = early.n > 0 && later.n > 0,
        gap = ok ? early.mean - later.mean : null,
        margin = ok ? 2 * Math.sqrt(early.se * early.se + later.se * later.se) : null;
      out.cuts.push({
        cut: c,
        early,
        later,
        gap,
        margin,
        clear: ok && early.n > 1 && later.n > 1 && Math.abs(gap) > margin,
      });
    }
    const fit = cod.ols(
      rows.map((x) => [1, Math.log2(x.p)]),
      rows.map((x) => x.d),
    );
    out.trend = fit ? { slope: fit.b[1], margin: 2 * fit.se[1] } : null;
    return [out];
  };
  dash.calc('session_gain', {
    inputs: ['mp_all', 'mp', 'skill_changes'],
    title: 'Do gains come early in a session',
    description:
      'For the shown matches with a credited Skill change that is not an estimate. The average change of matches up to a dividing line in the session, against the matches after it, for every line from 2 to 20. Also one trend fitted across all match positions, which needs no dividing line. Always uses raw changes.',
    fn: (all, mp, changes) => cod.sessionGain(all, mp, changes),
  });
  // ---- Anchoring ----
  // Theory: the Skill value is a stable rating plus a session swing. After a break of dash.breakMin()
  // minutes or more in a rating, the swing is cleared and the stable rating keeps a fixed share of it.
  // cod.anchor measures that from raw Skill values. Nothing here depends on how changes are credited.
  cod.anchor = (rows) => {
    const fit = rows.filter((x) => x.clean && x.idx > 50),
      lf =
        fit.length > 20
          ? cod.ols(
              fit.map((x) => [1, x.net]),
              fit.map((x) => x.d),
            )
          : null,
      exp = (x) => (lf ? lf.b[0] + lf.b[1] * x.net : 0);
    const T = dash.breakMin(),
      blocks = [],
      inplay = [];
    let cur = [];
    for (const x of rows) {
      cur.push(x);
      x.cum = x.s - cur[0].s;
      if (x.clean && x.idx > 50 && x.gapMin !== null && x.gapMin < T) inplay.push(x);
      if (x.gapMin !== null && x.gapMin >= T && x.d !== null) {
        const end = x.s + exp(x);
        const mid = cur[Math.floor(cur.length / 2)].s;
        blocks.push({
          early: mid - cur[0].s,
          late: end - mid,
          session: blocks.length + 1,
          date: cur[0].r.local_date,
          first: cod.N(cur[0].r.match_no),
          last: cod.N(x.r.match_no),
          matches: cur.length,
          idx: x.idx,
          start: cur[0].s,
          end,
          swing: end - cur[0].s,
          after: x.s + x.d,
          drift: x.s + x.d - end,
          gap: x.gapMin,
        });
        cur = [];
      }
    }
    const use = blocks.filter((b) => b.idx > 50),
      o =
        use.length >= cod.MIN_BREAKS
          ? cod.ols(
              use.map((b) => [1, b.swing]),
              use.map((b) => b.drift),
            )
          : null;
    const ok = !!o && o.r2 >= 0.5 && o.b[1] + 2 * o.se[1] < 0 && o.b[1] > -1;
    // Pull during play: does a match hand back part of what the session has moved so far? Zero means the swing is held until the break.
    const pf =
        inplay.length >= 50
          ? cod.ols(
              inplay.map((x) => [1, x.kills, x.ed, x.cum]),
              inplay.map((x) => x.d),
            )
          : null,
      pullCoef = pf ? pf.b[3] : null,
      pullMargin = pf ? 2 * pf.se[3] : null;
    const pullSeen = !!pf && pullCoef + pullMargin < 0,
      pullOk = pullSeen && inplay.length >= 150 && pullMargin <= -pullCoef / 2 && pullCoef > -1;
    return {
      pullN: inplay.length,
      pullCoef,
      pullMargin,
      pullSeen,
      pullOk,
      pull: pullOk ? -pullCoef : 0,
      usable: ok || pullOk,
      keep: ok ? 1 + o.b[1] : 1,
      blocks,
      used: use,
      breaks: use.length,
      slope: o ? o.b[1] : null,
      margin: o ? 2 * o.se[1] : null,
      intercept: o ? o.b[0] : null,
      r2: o ? o.r2 : null,
      ok,
      rho: ok ? 1 + o.b[1] : null,
      open: cur.length ? { first: cod.N(cur[0].r.match_no), matches: cur.length, start: cur[0].s } : null,
      exp,
    };
  };
  // Rating rows for one rating, chosen by flag and not by the switch in the bar.
  cod.trackRows = (matches, co) =>
    co ? cod.build(matches.filter((r) => r.game_type === 'Combat Outpost')) : cod.ratedSix(matches);
  dash.calc('anchor_six', {
    inputs: ['mp_all'],
    title: 'Anchoring, 6v6 modes',
    description:
      'Sessions of the 6v6 rating, split at breaks. For each: the Skill value at the start, the swing during the session, and the value after the break. A straight line fitted through swing against the change across the break gives the share of a swing that is kept.',
    fn: (m) => [cod.anchor(cod.trackRows(m, false))],
  });
  dash.calc('anchor_co', {
    inputs: ['mp_all'],
    title: 'Anchoring, Combat Outpost',
    description: 'The same measurement for the Combat Outpost rating.',
    fn: (m) => [cod.anchor(cod.trackRows(m, true))],
  });
  dash.calc('anchor', {
    inputs: ['anchor_six', 'anchor_co'],
    title: 'Anchoring, selected rating',
    description: 'The anchoring measurement for the rating picked in the switch.',
    fn: (six, co) => (dash.rating() === 'co' ? co : six),
  });
  // Stabilized credit. Inside each session a match keeps the fitted share of its raw change. Whatever the
  // session actually kept beyond that is shared equally among its matches, so a session always adds up
  // to what the stable rating did. The session still in progress has no break after it, so it is provisional.
  cod.stabilize = (changes, drift, a) => {
    if (!a.usable) return changes;
    const D = drift.slice().sort((p, q) => p.match_no - q.match_no);
    let di = 0;
    const out = [],
      put = (c, change, prov) => out.push(Object.assign({}, c, { change, raw: c.change, prov: !!prov }));
    // What is left of each match's own change at the end of its session. With a pull during play, a match first gets back
    // what the pull took from it, then fades by the pull for every match played after it. The break share applies last.
    const lasting = (rows) => {
      let cum = 0;
      return rows.map((c, j) => {
        const own = c.change + a.pull * cum;
        cum += c.change;
        return a.keep * own * Math.pow(1 - a.pull, rows.length - 1 - j);
      });
    };
    let i = 0,
      carried = 0;
    for (const b of a.blocks) {
      const rows = [];
      while (i < changes.length && changes[i].match_no <= b.last) rows.push(changes[i++]);
      while (di < D.length && D[di].match_no <= b.last) carried += D[di++].change;
      if (!rows.length) continue;
      const across = carried;
      carried = 0;
      const raw = rows.reduce((s, c) => s + c.change, 0),
        kept = raw + across,
        w = lasting(rows),
        share = (kept - w.reduce((s, v) => s + v, 0)) / rows.length;
      rows.forEach((c, j) => put(c, w[j] + share));
    }
    const open = changes.slice(i),
      w = lasting(open);
    open.forEach((c, j) => put(c, w[j], true));
    return out;
  };

  // ---- Raw and stabilized views ----
  dash.calc('skill_changes_stab', {
    inputs: ['skill_changes', 'skill_drift', 'anchor_six', 'anchor_co'],
    title: 'Stabilized Skill change credited to each match',
    description:
      'Each match credited with the part of its change that lasted past the next break. Within a session every match keeps the fitted share of its raw change, and the rest of what the session kept is shared equally. A rating with too few breaks to fit the share is left raw.',
    fn: (changes, drift, six, co) =>
      cod
        .stabilize(
          changes.filter((c) => !cod.isCoChange(c)),
          drift.filter((c) => !cod.isCoChange(c)),
          six[0],
        )
        .concat(cod.stabilize(changes.filter(cod.isCoChange), drift.filter(cod.isCoChange), co[0]))
        .sort((p, q) => p.match_no - q.match_no),
  });
  dash.calc('changes_view', {
    inputs: ['skill_changes', 'skill_changes_stab'],
    title: 'Skill changes in the selected view',
    description: 'Raw or stabilized credited changes, following the switch.',
    fn: (raw, stab) => (dash.view() === 'stab' ? stab : raw),
  });
  dash.calc('grind_summary', {
    inputs: ['skill_changes', 'skill_changes_stab', 'skill_drift', 'anchor_six', 'anchor_co', 'skill_audit'],
    title: 'Everything, regular play, camo grind and event maps, raw and stabilized',
    description:
      'Net credited Skill for each rating, split by the camo grind definition. Raw rows show changes as the export has them, with movement across breaks in its own column. Stabilized rows show what lasted. A few unfinished matches still show a change. Where it sits before a break it is counted as movement across the break. Where it follows another unfinished match it is credited to that match. The rest is not credited to any map or mode and sits in its own column. Everything is the sum of the columns, and equals the real change in the rating after the first rated match. The hide filters are ignored here.',
    fn: (raw, stab, drift, six, co, audit) => {
      const out = [];
      for (const [track, f, a, key] of [
        ['6v6 modes', (c) => !cod.isCoChange(c), six[0], '6v6 modes'],
        ['Combat Outpost', cod.isCoChange, co[0], 'Combat Outpost'],
      ]) {
        const d = drift.filter(f),
          au = audit.find((r) => r.track === key),
          loose = au ? au.unattributed_net : 0;
        if (!raw.some(f)) continue;
        const row = (view, src, dr) => {
          const v = src.filter(f),
            g = v.filter(dash.isGrind),
            ev = v.filter(dash.isEvent),
            r = v.filter(dash.isRegular);
          out.push({
            net_event: cod.sumChange(ev),
            event_matches: ev.length,
            key: track + ' ' + view,
            track,
            view,
            matches: v.length,
            net_all: cod.sumChange(v) + dr + loose,
            net_loose: loose,
            net_regular: cod.sumChange(r),
            net_grind: cod.sumChange(g),
            net_drift: dr,
          });
        };
        row('Raw', raw, cod.sumChange(d));
        if (a.usable) row('Stabilized', stab, 0);
      }
      return out;
    },
  });

  // ---- Evidence for anchoring ----
  dash.calc('anchor_gaps', {
    inputs: ['mp_all'],
    title: 'Unexplained rating move by length of gap',
    description:
      'For the selected rating, after the first 50 matches: the typical size of the Skill change that kills and deaths do not account for, grouped by the gap before the next match in that rating.',
    fn: (matches) => {
      const rows = cod.rated(matches),
        a = cod.anchor(rows),
        use = rows
          .filter((x) => x.idx > 50 && x.d !== null && x.full && x.d !== 0 && !x.afterDelayed)
          .map((x) => ({ gap: x.gapMin, s: x.d - a.exp(x) }));
      const edges = [0, 2, 5, 10, 20, 30, 45, 60, 120, 360, 720, Infinity],
        labels = [
          'Under 2 min',
          '2 to 5',
          '5 to 10',
          '10 to 20',
          '20 to 30',
          '30 to 45',
          '45 to 60',
          '1 to 2 h',
          '2 to 6 h',
          '6 to 12 h',
          'Over 12 h',
        ];
      return labels.map((label, i) => {
        const v = use.filter((x) => x.gap >= edges[i] && x.gap < edges[i + 1]),
          size = v.length ? Math.sqrt(v.reduce((s, x) => s + x.s * x.s, 0) / v.length) : 0,
          rel = v.length ? 2 / Math.sqrt(2 * v.length) : 0;
        return {
          label,
          from: edges[i],
          matches: v.length,
          size,
          lo: Math.max(size * (1 - rel), 0),
          hi: size * (1 + rel),
          net: v.reduce((s, x) => s + x.s, 0),
        };
      });
    },
  });
  dash.calc('anchor_checks', {
    inputs: ['anchor', 'mp_all'],
    title: 'Checks of the anchoring theory',
    description:
      'Predictions the two-layer theory makes, each tested on the sessions of the selected rating after the first 50 matches.',
    fn: (an, matches) => {
      const a = an[0],
        B = a.used;
      const rowOf = (check, expected, found, pass) => ({
        check,
        expected,
        found,
        verdict:
          pass === null
            ? 'Too few to say'
            : pass === 'refine'
              ? 'Refines the theory'
              : pass
                ? 'Holds'
                : 'Does not hold',
      });
      const pullRow = rowOf(
        'The rating you see is not pulled back while you play',
        'No lean against what the session has moved so far',
        a.pullCoef === null
          ? 'Too few matches inside sessions.'
          : (a.pullSeen
              ? 'Each match hands back about ' +
                Math.round(-100 * a.pullCoef) +
                '% of what the session has moved so far, give or take ' +
                Math.round(100 * a.pullMargin) +
                ' points. '
              : 'Per point the session has moved so far, the next match moves ' +
                a.pullCoef.toFixed(3) +
                ' beyond what its kills and deaths explain, give or take ' +
                a.pullMargin.toFixed(3) +
                '. ') +
              a.pullN +
              ' matches inside sessions.',
        a.pullCoef === null ? null : a.pullSeen ? 'refine' : true,
      );
      if (B.length < cod.MIN_BREAKS) return [pullRow];
      const line = (v) =>
          v.length >= 5
            ? cod.ols(
                v.map((b) => [1, b.swing]),
                v.map((b) => b.drift),
              )
            : null,
        f = (x) => x.toFixed(2),
        pm = (o) => (o ? f(o.b[1]) + ', give or take ' + f(2 * o.se[1]) : 'too few sessions'),
        near = (p, q) =>
          !!p && !!q && Math.abs(p.b[1] - q.b[1]) <= 2 * Math.sqrt(p.se[1] * p.se[1] + q.se[1] * q.se[1]);
      const all = line(B),
        up = line(B.filter((b) => b.swing > 0)),
        down = line(B.filter((b) => b.swing < 0)),
        short = line(B.filter((b) => b.matches <= 8)),
        long = line(B.filter((b) => b.matches > 8));
      const curve = cod.ols(
          B.map((b) => [1, b.swing, b.swing * b.swing]),
          B.map((b) => b.drift),
        ),
        mem = cod.ols(
          B.slice(1).map((b, i) => [1, b.swing, B[i].swing]),
          B.slice(1).map((b) => b.drift),
        ),
        len = cod.ols(
          B.map((b) => [1, b.swing, Math.log(b.gap)]),
          B.map((b) => b.drift),
        );
      const mean = cod.mean(B.map((b) => b.end)),
        lvl = cod.ols(
          B.map((b) => [1, b.end - mean]),
          B.map((b) => b.drift),
        ),
        both = cod.ols(
          B.map((b) => [1, b.swing, b.end - mean]),
          B.map((b) => b.drift),
        );
      const h = Math.floor(B.length / 2),
        first = line(B.slice(0, h)),
        act = B.slice(h).map((b) => b.drift),
        pred = B.slice(h).map((b) => first.b[0] + first.b[1] * b.swing),
        m2 = cod.mean(act),
        r2o =
          1 -
          act.reduce((s, y, i) => s + (y - pred[i]) * (y - pred[i]), 0) /
            Math.max(
              act.reduce((s, y) => s + (y - m2) * (y - m2), 0),
              1e-9,
            );
      const row = (check, expected, found, pass) => ({
          check,
          expected,
          found,
          verdict:
            pass === null
              ? 'Too few to say'
              : pass === 'refine'
                ? 'Refines the theory'
                : pass
                  ? 'Holds'
                  : 'Does not hold',
        }),
        pct = (x) => Math.round(100 * x) + '%';
      const kp = (s, se) => pct(1 + s) + ' kept, give or take ' + Math.round(200 * se) + ' points',
        L = B.filter((b) => b.matches >= 6),
        half =
          L.length >= 15
            ? cod.ols(
                L.map((b) => [1, b.early, b.late]),
                L.map((b) => b.drift),
              )
            : null,
        halfSame = half
          ? Math.abs(half.b[1] - half.b[2]) <=
            2 * Math.sqrt(half.se[1] * half.se[1] + half.se[2] * half.se[2])
          : null;
      return [
        row(
          'The change across a break follows the session swing',
          'A straight line, most of the movement explained',
          'Slope ' + pm(all) + '. Explains ' + pct(all.r2) + '.',
          all.r2 >= 0.7,
        ),
        row(
          'The line is straight, not curved',
          'No bend',
          'Bend term ' + curve.b[2].toFixed(4) + ', give or take ' + (2 * curve.se[2]).toFixed(4) + '.',
          Math.abs(curve.b[2]) <= 2 * curve.se[2],
        ),
        row(
          'Gains and losses are treated alike',
          'The same slope for both',
          'Gains ' + pm(up) + '. Losses ' + pm(down) + '.',
          up && down ? near(up, down) : null,
        ),
        row(
          'Short and long sessions keep the same share',
          'The same share for both, if the rating only moves at breaks',
          short && long
            ? 'Up to 8 matches: ' +
                kp(short.b[1], short.se[1]) +
                '. Over 8 matches: ' +
                kp(long.b[1], long.se[1]) +
                '.'
            : 'Too few sessions.',
          short && long ? (near(short, long) ? true : 'refine') : null,
        ),
        row(
          'Early and late matches of a session keep the same share',
          'The same share for both, if the rating only moves at breaks',
          half
            ? 'First half of a session: ' +
                kp(half.b[1], half.se[1]) +
                '. Second half: ' +
                kp(half.b[2], half.se[2]) +
                '. Sessions of 6 or more matches.'
            : 'Too few sessions of 6 or more matches.',
          half ? (halfSame ? true : 'refine') : null,
        ),
        pullRow,
        row(
          'Break length does not matter',
          'No effect once the break is long enough',
          'Effect of a longer break ' + f(len.b[2]) + ', give or take ' + f(2 * len.se[2]) + '.',
          Math.abs(len.b[2]) <= 2 * len.se[2],
        ),
        row(
          'No memory of earlier sessions',
          'The session before last adds nothing',
          'Previous session adds ' + f(mem.b[2]) + ', give or take ' + f(2 * mem.se[2]) + '.',
          Math.abs(mem.b[2]) <= 2 * mem.se[2],
        ),
        row(
          'It is not decay toward your average',
          'Distance from your average adds nothing',
          'Distance from average alone explains ' +
            pct(lvl.r2) +
            '. Added to the swing it contributes ' +
            f(both.b[2]) +
            ', give or take ' +
            f(2 * both.se[2]) +
            '.',
          Math.abs(both.b[2]) <= 2 * both.se[2] && lvl.r2 < all.r2,
        ),
        row(
          'The rule predicts sessions it has not seen',
          'The first half of your breaks predicts the second half',
          'Explains ' + pct(r2o) + ' of the second half.',
          r2o >= 0.6,
        ),
      ];
    },
  });
  dash.calc('anchor_ledger', {
    inputs: ['anchor'],
    title: 'Session ledger',
    description:
      'One row per session of the selected rating that was followed by a break: the Skill value it started at, the swing during it, the value after the break, the share of the swing that was kept, and how far the fitted rule missed.',
    fn: (an) => {
      const a = an[0];
      return a.blocks
        .map((b) => ({
          session: b.session,
          date: b.date,
          matches: b.matches,
          start: cod.rd(b.start),
          swing: cod.rd(b.swing),
          after: cod.rd(b.after),
          kept: cod.rd(b.after - b.start),
          kept_pct: Math.abs(b.swing) >= 10 ? cod.rd((100 * (b.after - b.start)) / b.swing) : '',
          miss: a.ok && b.idx > 50 ? cod.rd(b.drift - (a.intercept + a.slope * b.swing)) : '',
          gap_hours: cod.rd(b.gap / 60, 1),
        }))
        .reverse();
    },
  });
  dash.calc('anchor_compare', {
    inputs: ['skill_changes', 'skill_changes_stab'],
    title: 'Raw against stabilized',
    description:
      'Net credited Skill in the selected rating, raw and stabilized, for everything, regular play, the camo grind, and each map and mode with 30 or more matches.',
    fn: (raw, stab) => {
      const co = dash.rating() === 'co',
        f = (c) => cod.isCoChange(c) === co,
        R = raw.filter(f),
        S = new Map(stab.filter(f).map((c) => [c.match_no, c.change])),
        out = [];
      const add = (group, name, v) => {
        if (v.length)
          out.push({
            key: group + ' ' + name,
            group,
            name,
            matches: v.length,
            raw: cod.sumChange(v),
            stab: cod.rd(v.reduce((s, c) => s + (S.get(c.match_no) || 0), 0)),
          });
      };
      add('Play', 'Everything', R);
      add('Play', 'Regular', R.filter(dash.isRegular));
      add('Play', 'Camo grind', R.filter(dash.isGrind));
      add('Play', 'Event maps', R.filter(dash.isEvent));
      for (const [group, key] of [
        ['Mode', 'game_type'],
        ['Map', 'map'],
      ]) {
        const m = new Map();
        for (const c of R) {
          if (!m.has(c[key])) m.set(c[key], []);
          m.get(c[key]).push(c);
        }
        Array.from(m)
          .filter(([, v]) => v.length >= 30)
          .sort((p, q) => cod.sumChange(q[1]) - cod.sumChange(p[1]))
          .forEach(([k, v]) => add(group, k, v));
      }
      return out;
    },
  });
  // ---- What counted ----
  dash.calc('counted', {
    inputs: ['mp_all'],
    title: 'Which matches moved the rating',
    description:
      'Every match of the selected rating after the first, sorted into three groups: the rating moved on the next row, a full length match showed no change and its result landed a row late, or a short match showed no change and was thrown out. Also the share that moved the rating for each match length.',
    fn: (matches) => {
      const c = cod.rated(matches).filter((x) => x.idx > 1 && x.d !== null),
        late = c.filter((x) => x.delayed),
        out = c.filter((x) => !x.delayed && x.d === 0);
      const fit = cod.rated(matches).fit,
        edges = [0, 60, 120, 180, 240, 300, 420, 600, 900, Infinity],
        labels = [
          'Under 1 min',
          '1 to 2 min',
          '2 to 3 min',
          '3 to 4 min',
          '4 to 5 min',
          '5 to 7 min',
          '7 to 10 min',
          '10 to 15 min',
          'Over 15 min',
        ];
      const bins = labels.map((label, i) => {
        const m = c.filter((x) => x.dur >= edges[i] && x.dur < edges[i + 1]);
        return {
          label,
          from: edges[i],
          to: edges[i + 1],
          matches: m.length,
          moved: m.filter((x) => x.d !== 0).length,
          low: edges[i + 1] <= fit.cutoff,
        };
      });
      const quick = c.filter((x) => x.full && x.idx > 50 && x.gapMin * 60 < 70),
        slow = c.filter((x) => x.full && x.idx > 50 && x.gapMin * 60 >= 70),
        sh = (v) => (v.length ? (100 * v.filter((x) => x.d === 0).length) / v.length : null);
      const shorts = c.filter((x) => !x.full),
        au = cod.credit(cod.rated(matches), dash.rating() !== 'co').audit;
      const lateInfo = cod.rated(matches).late;
      return [
        {
          late_ok: lateInfo.ok,
          late_tested: lateInfo.tested,
          carry: lateInfo.carry,
          carry_margin: lateInfo.margin,
          late_s: cod.LATE_S,
          short_n: shorts.length,
          short_loss: shorts.filter((x) => x.r.match_outcome === 'loss').length,
          to_break: au.short_to_break,
          to_previous: au.short_to_previous,
          loose_n: au.unattributed_changes,
          loose_net: au.unattributed_net,
          total: c.length,
          on_time: c.length - late.length - out.length,
          late: late.length,
          out: out.length,
          short_moved: c.filter((x) => !x.full && x.d !== 0).length,
          bins,
          cutoff: fit.cutoff / 60,
          fitted: fit.fitted,
          below_n: fit.below,
          below_moved: fit.below_moved,
          above_n: fit.above,
          above_still: fit.above_still,
          quick_n: quick.length,
          quick_pct: sh(quick),
          slow_n: slow.length,
          slow_pct: sh(slow),
        },
      ];
    },
  });

  // ---- Unfinished matches: the fitted cutoff ----
  dash.calc('cutoff_fit', {
    inputs: ['mp_all'],
    title: 'Short match cutoff fitted for each rating',
    description:
      'For each rating, the match length that best separates matches that moved the rating from matches that did not. Every length from 1 to 20 minutes is tried in half minute steps. Shown with half and double that cutoff, and how many matches each one puts on the wrong side.',
    fn: (matches) => {
      const out = [];
      for (const [track, co] of [
        ['6v6 modes', false],
        ['Combat Outpost', true],
      ]) {
        const f = cod.trackRows(matches, co).fit;
        if (!f || f.matches < 50) continue;
        const near = (s) => f.tried.find((e) => e.cutoff === s),
          lo = near(Math.max(60, f.cutoff / 2 - ((f.cutoff / 2) % 30))),
          hi = near(Math.min(1200, f.cutoff * 2));
        out.push({
          track,
          cutoff_min: f.cutoff / 60,
          how: f.fitted ? 'Fitted' : 'Default, too few short matches',
          about_as_good: f.fitted
            ? (f.lo === f.hi ? 'Only ' + f.lo / 60 : f.lo / 60 + ' to ' + f.hi / 60) + ' minutes'
            : '',
          matches: f.matches,
          below: f.below,
          below_moved: f.below_moved,
          above: f.above,
          above_still: f.above_still,
          wrong: f.wrong,
          wrong_half: lo ? lo.wrong : null,
          wrong_double: hi ? hi.wrong : null,
        });
      }
      return out;
    },
  });
  // ---- Where the stable rating settles ----
  dash.calc('settle', {
    inputs: ['anchor', 'mp_all'],
    title: 'Where the stable rating settles',
    description:
      'For regular play sessions of the selected rating after the first 50 matches: the stable rating at the start against the rating the session kept. If sessions that start higher keep less, the fitted line crosses zero at the level the stable rating tends toward. A rating that wanders at random shows some of this pattern by itself, so the slope is compared with 2,000 random walks built from the same sessions.',
    fn: (an, matches) => {
      const a = an[0],
        rows = cod.rated(matches).filter((x) => x.full),
        none = [{ ok: false, sessions: 0 }];
      if (!a || !a.blocks.length) return none;
      const B = a.blocks
        .filter((b) => b.idx > 50)
        .map((b) => {
          const r = rows.filter((x) => cod.N(x.r.match_no) >= b.first && cod.N(x.r.match_no) <= b.last);
          return {
            start: b.start,
            kept: b.after - b.start,
            n: r.length,
            grind: r.filter((x) => dash.isGrind(x.r)).length,
          };
        })
        .filter((b) => b.n >= 3 && b.grind * 2 < b.n);
      const now = a.blocks[a.blocks.length - 1].after;
      if (B.length < 20) return [{ ok: false, sessions: B.length, now }];
      const slope = (v) => {
        const mx = cod.mean(v.map((p) => p[0])),
          my = cod.mean(v.map((p) => p[1]));
        let s = 0,
          q = 0;
        for (const p of v) {
          s += (p[0] - mx) * (p[1] - my);
          q += (p[0] - mx) * (p[0] - mx);
        }
        return q ? [s / q, my - (s / q) * mx] : [0, my];
      };
      const pts = B.map((b) => [b.start, b.kept]),
        obs = slope(pts);
      let seed = 20261216;
      const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
      let steeper = 0;
      const walks = [];
      for (let k = 0; k < 2000; k++) {
        const y = pts.map((p) => p[1]);
        for (let i = y.length - 1; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1));
          const t = y[i];
          y[i] = y[j];
          y[j] = t;
        }
        let x = pts[0][0];
        const v = [];
        for (const d of y) {
          v.push([x, d]);
          x += d;
        }
        const s = slope(v)[0];
        walks.push(s);
        if (s <= obs[0]) steeper++;
      }
      const zs = [];
      for (let k = 0; k < 1000; k++) {
        const v = pts.map(() => pts[Math.floor(rnd() * pts.length)]),
          s = slope(v);
        if (s[0] < 0) zs.push(-s[1] / s[0]);
      }
      zs.sort((p, q) => p - q);
      const chance = steeper / 2000,
        ok = obs[0] < 0 && chance <= 0.05 && zs.length >= 900,
        point = obs[0] < 0 ? -obs[1] / obs[0] : null;
      return [
        {
          ok,
          sessions: B.length,
          now,
          point,
          lo: zs.length ? zs[Math.floor(zs.length * 0.025)] : null,
          hi: zs.length ? zs[Math.floor(zs.length * 0.975)] : null,
          slope: obs[0],
          walk_slope: cod.median(walks),
          chance,
        },
      ];
    },
  });
  // ---- How much the patterns explain ----
  dash.calc('explained', {
    inputs: ['mp_all'],
    title: 'How much of the rating movement the patterns explain',
    description:
      'Every change in the selected rating from one row to the next, after the first 50 matches. A prediction is built up in steps: kills and deaths of the same row, then late updates and unfinished matches, then anchoring, then the adjustment for busy matches, then objective play. Objective play is not in the export, so it is inferred as the score of a match minus the score its kills and assists would give, scaled within each mode. Each step is scored by how much of the movement it accounts for. What is left over is tested against other columns in the file.',
    fn: (matches) => [cod.explain(cod.rated(matches))],
  });
  // Builds a prediction of every rating change in steps and scores each step by the share of movement it
  // accounts for. t is the rating rows of one rating. Returns the shares, the typical move before and after,
  // and how the leftover relates to other columns.
  cod.explain = (t) => {
    const a = cod.anchor(t),
      T = dash.breakMin(),
      rows = t.filter((x) => x.idx > 50 && x.d !== null);
    if (rows.length < 80) return { ok: false, matches: rows.length };
    const y = rows.map((x) => x.d),
      my = cod.mean(y),
      tss = y.reduce((s, v) => s + (v - my) * (v - my), 0),
      r2 = (p) => 1 - rows.reduce((s, x, i) => s + (x.d - p[i]) * (x.d - p[i]), 0) / tss;
    const f1 = cod.ols(
        rows.map((x) => [1, x.kills, x.ed]),
        y,
      ),
      p1 = rows.map((x) => f1.b[0] + f1.b[1] * x.kills + f1.b[2] * x.ed);
    const clean = rows.filter((x) => x.clean);
    if (clean.length < 40) return { ok: false, matches: rows.length };
    const f2 = cod.ols(
        clean.map((x) => [1, x.kills, x.ed]),
        clean.map((x) => x.d),
      ),
      own = (x) => f2.b[0] + f2.b[1] * x.kills + f2.b[2] * x.ed,
      timing = (x, fn) => (!x.full || x.delayed ? 0 : fn(x) + (x.afterDelayed && x.prev ? fn(x.prev) : 0));
    const last = new Map(a.blocks.map((b) => [b.last, b])),
      anchorPart = (x) => {
        const b = last.get(cod.N(x.r.match_no));
        if (b && a.slope !== null && x.gapMin !== null && x.gapMin >= T)
          return a.intercept + a.slope * b.swing;
        return a.pullSeen && x.full && !x.delayed && x.gapMin !== null && x.gapMin < T
          ? a.pullCoef * x.cum
          : 0;
      };
    const p2 = rows.map((x) => timing(x, own)),
      p3 = rows.map((x, i) => p2[i] + anchorPart(x));
    const dens = (x) => (x.kills + x.ed) / Math.max(x.dur / 60, 1),
      f4 = cod.ols(
        clean.map((x) => [1, x.kills, x.ed, x.kills * dens(x), x.ed * dens(x)]),
        clean.map((x) => x.d),
      ),
      own4 = (x) =>
        f4.b[0] + f4.b[1] * x.kills + f4.b[2] * x.ed + f4.b[3] * x.kills * dens(x) + f4.b[4] * x.ed * dens(x);
    // Objective play is not in the export. It is inferred: the score of a match, minus the score its kills and assists would give.
    // That leftover is put on one scale per mode, since modes pay out objective score very differently.
    const sc = clean.filter((x) => isFinite(cod.N(x.r.score))),
      sf =
        sc.length >= 40
          ? cod.ols(
              sc.map((x) => [x.kills, cod.N(x.r.assists)]),
              sc.map((x) => cod.N(x.r.score)),
            )
          : null,
      extra = (x) => (sf ? cod.N(x.r.score) - sf.b[0] * x.kills - sf.b[1] * cod.N(x.r.assists) : 0),
      byMode = new Map();
    for (const x of sc) {
      const k = x.r.game_type;
      if (!byMode.has(k)) byMode.set(k, []);
      byMode.get(k).push(extra(x));
    }
    const scale = new Map();
    for (const [k, v] of byMode) {
      if (v.length < 20) continue;
      const m = cod.mean(v),
        sd = Math.sqrt(v.reduce((s, q) => s + (q - m) * (q - m), 0) / (v.length - 1));
      if (sd > 0) scale.set(k, [m, sd]);
    }
    const obj = (x) => {
      const s = scale.get(x.r.game_type);
      return s && isFinite(cod.N(x.r.score)) ? (extra(x) - s[0]) / s[1] : 0;
    };
    const f5 =
        sf && scale.size
          ? cod.ols(
              clean.map((x) => [1, x.kills, x.ed, x.kills * dens(x), x.ed * dens(x), obj(x)]),
              clean.map((x) => x.d),
            )
          : null,
      own5 = (x) =>
        f5
          ? f5.b[0] +
            f5.b[1] * x.kills +
            f5.b[2] * x.ed +
            f5.b[3] * x.kills * dens(x) +
            f5.b[4] * x.ed * dens(x) +
            f5.b[5] * obj(x)
          : own4(x);
    const p5 = rows.map((x) => timing(x, own5) + anchorPart(x));
    const p4 = rows.map((x) => timing(x, own4) + anchorPart(x)),
      steps = [r2(p1), r2(p2), r2(p3), r2(p4), r2(p5)],
      inc = steps.map((v, i) => Math.max(0, v - (i ? Math.max(...steps.slice(0, i)) : 0))),
      total = Math.max(...steps);
    const res = rows.map((x, i) => x.d - p5[i]),
      C = rows.map((x, i) => ({ x, r: res[i] })).filter((o) => o.x.full && !o.x.delayed),
      margin = 2 / Math.sqrt(Math.max(C.length, 1));
    const corr = (g) => {
      const v = C.map((o) => g(o.x)),
        mv = cod.mean(v),
        mr = cod.mean(C.map((o) => o.r));
      let s = 0,
        p = 0,
        q = 0;
      C.forEach((o, i) => {
        s += (v[i] - mv) * (o.r - mr);
        p += (v[i] - mv) * (v[i] - mv);
        q += (o.r - mr) * (o.r - mr);
      });
      return p && q ? s / Math.sqrt(p * q) : 0;
    };
    const tests = [
      ['Winning the match', (x) => (x.r.match_outcome === 'win' ? 1 : 0)],
      ['Score', (x) => cod.N(x.r.score)],
      ['Assists', (x) => cod.N(x.r.assists)],
      ['Damage done', (x) => cod.N(x.r.damage_done)],
      ['Headshots', (x) => cod.N(x.r.headshots)],
      ['Longest streak', (x) => cod.N(x.r.longest_streak)],
      ['Match length', (x) => x.dur],
    ].map(([name, g]) => {
      const v = corr(g);
      return { name, link: v, clear: Math.abs(v) > margin };
    });
    return {
      ok: true,
      matches: rows.length,
      parts: [
        { name: 'Kills and deaths', share: inc[0] },
        { name: 'Late updates and unfinished matches', share: inc[1] },
        {
          name:
            a.pullSeen && a.slope === null
              ? 'Anchoring during play'
              : a.pullSeen
                ? 'Anchoring at breaks and during play'
                : 'Anchoring at breaks',
          share: inc[2],
        },
        { name: 'Busy match adjustment', share: inc[3] },
        { name: 'Objective play, estimated', share: inc[4] },
        { name: 'Not explained', share: 1 - total },
      ],
      objective: f5 ? { per_step: f5.b[5], margin: 2 * f5.se[5], modes: scale.size } : null,
      explained: total,
      typical: Math.sqrt(tss / rows.length),
      leftover: Math.sqrt(res.reduce((s, v) => s + v * v, 0) / res.length),
      tests,
      margin,
      tested: C.length,
    };
  };
  // ---- Two ratings side by side ----
  dash.calc('two_ratings', {
    inputs: ['mp_all'],
    title: 'The two ratings side by side',
    description:
      'The 6v6 rating and the Combat Outpost rating compared on the same measures, using every match of each. Also whether the two move together: the link between their changes on days when both were played at least three times.',
    fn: (matches) => {
      const side = (co) => {
        const t = cod.trackRows(matches, co);
        if (t.length < 20) return null;
        const a = cod.anchor(t),
          u = t.filter((x) => x.idx > 50),
          f = t.filter((x) => x.full),
          clean = u.filter((x) => x.clean),
          last = t[t.length - 1],
          e = cod.explain(t);
        const kd =
            clean.length >= 40
              ? cod.ols(
                  clean.map((x) => [1, x.kills, x.ed]),
                  clean.map((x) => x.d),
                )
              : null,
          win =
            clean.length >= 60
              ? cod.ols(
                  clean.map((x) => [1, x.kills, x.ed, x.r.match_outcome === 'win' ? 1 : 0]),
                  clean.map((x) => x.d),
                )
              : null,
          kills = f.reduce((s, x) => s + x.kills, 0),
          deaths = f.reduce((s, x) => s + x.ed, 0),
          secs = f.reduce((s, x) => s + x.dur, 0);
        return {
          matches: t.length,
          now: last.s,
          change: t.length > 1 ? last.s - t[co ? 0 : 1].s : 0,
          lo: u.length ? Math.min(...u.map((x) => x.s)) : null,
          hi: u.length ? Math.max(...u.map((x) => x.s)) : null,
          kd: deaths ? kills / deaths : null,
          kpm: secs ? kills / (secs / 60) : null,
          win_rate: f.length ? f.filter((x) => x.r.match_outcome === 'win').length / f.length : null,
          kill: kd ? kd.b[1] : null,
          death: kd ? kd.b[2] : null,
          win_worth: win ? win.b[3] : null,
          win_margin: win ? 2 * win.se[3] : null,
          cutoff: t.fit ? t.fit.cutoff / 60 : null,
          cutoff_fitted: !!(t.fit && t.fit.fitted),
          anchor: {
            ok: a.ok,
            keep: a.ok ? 1 + a.slope : null,
            breaks: a.breaks,
            pullSeen: a.pullSeen,
            pullOk: a.pullOk,
            back: a.pullCoef === null ? null : -a.pullCoef,
            usable: a.usable,
          },
          explained: e.ok ? e.explained : null,
          typical: e.ok ? e.typical : null,
        };
      };
      const six = side(false),
        co = side(true);
      if (!six || !co) return [{ ok: false }];
      const day = (flag) => {
        const m = new Map();
        for (const x of cod.trackRows(matches, flag)) {
          if (x.d === null) continue;
          const k = x.r.local_date,
            o = m.get(k) || { first: x.s, last: x.s, n: 0 };
          o.last = x.s + x.d;
          o.n++;
          m.set(k, o);
        }
        return m;
      };
      const A = day(false),
        B = day(true),
        days = Array.from(A.keys()).filter((k) => B.has(k) && A.get(k).n >= 3 && B.get(k).n >= 3),
        xs = days.map((k) => A.get(k).last - A.get(k).first),
        ys = days.map((k) => B.get(k).last - B.get(k).first);
      let link = null;
      if (days.length >= 8) {
        const mx = cod.mean(xs),
          my = cod.mean(ys);
        let s = 0,
          p = 0,
          q = 0;
        xs.forEach((x, i) => {
          s += (x - mx) * (ys[i] - my);
          p += (x - mx) * (x - mx);
          q += (ys[i] - my) * (ys[i] - my);
        });
        link = p && q ? s / Math.sqrt(p * q) : null;
      }
      return [
        {
          ok: true,
          six,
          co,
          days: days.length,
          link,
          margin: days.length ? 2 / Math.sqrt(days.length) : null,
        },
      ];
    },
  });
  // ---- Headline tiles ----
  dash.calc('net_tiles', {
    inputs: ['grind_summary', 'explained', 'anchor'],
    title: 'Net Skill for the selected rating and view',
    description:
      'The summary row for the rating and view picked in the bar: everything, regular play and camo grind, plus how much of the rating movement the patterns explain.',
    fn: (sum, ex, an) => {
      const name = dash.rating() === 'co' ? 'Combat Outpost' : '6v6 modes',
        usable = an[0] && an[0].usable,
        view = dash.view() === 'stab' && usable ? 'Stabilized' : 'Raw',
        r = sum.find((x) => x.track === name && x.view === view);
      const raw = sum.find((x) => x.track === name && x.view === 'Raw');
      return r
        ? [
            Object.assign(
              {
                explained: ex[0] && ex[0].ok ? ex[0].explained : null,
                view,
                raw_all: raw ? raw.net_all : null,
              },
              r,
            ),
          ]
        : [];
    },
  });
})();
