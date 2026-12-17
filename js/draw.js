// Drawings: text values, tables and the d3 charts. Each reads rows from dash.data.
(function () {
  'use strict';
  const dash = window.dash,
    d3 = window.d3;
  // Formats a value for a table cell. f is the data-fmt code of the column: i for a whole number, d1 or d2
  // for decimals, p for a percentage, s or none for text.
  const F = (v, f) => {
    if (v == null || v === '') return '';
    if (!f || f === 's') return String(v);
    const x = parseFloat(String(v).replace('%', ''));
    if (!Number.isFinite(x)) return String(v);
    if (f === 'i') return Math.round(x).toLocaleString('en-US');
    if (f === 'd1') return x.toFixed(1);
    if (f === 'd2') return x.toFixed(2);
    if (f === 'p') return x.toFixed(1) + '%';
    return String(v);
  };
  // The rows of a dash.data result, or an empty list if it failed.
  const rowsOf = (g) => (g.status === 'ok' && Array.isArray(g.data) ? g.data : []);

  // ---- Text and tables ----
  // A single value from the first row of a calculation. The field is named by data-field.
  dash.draw('val', (el) => {
    const g = dash.data(String(el.dataset.source || '').split(' ')[0]);
    if (g.status !== 'loading') el.classList.remove('dash-skeleton');
    const row = rowsOf(g)[+(el.dataset.row || 0)];
    const text = row ? F(row[el.dataset.field], el.dataset.fmt) : '';
    el.textContent = text || '—';
  });
  // Fills a table body. Columns are described by the th elements of the table: data-field names the field,
  // data-fmt its format, and data-bar draws a bar behind the number.
  dash.draw('rows', (tb) => {
    const table = tb.closest('table');
    if (!table) return;
    const g = dash.data(table.dataset.source);
    const ths = Array.from(table.querySelectorAll('thead th'));
    const keys = String(table.dataset.rowKey || '')
      .split(',')
      .filter(Boolean);
    if (g.status === 'error') {
      const tr = document.createElement('tr'),
        td = document.createElement('td');
      td.colSpan = Math.max(ths.length, 1);
      td.textContent = 'This table failed to load.';
      tr.append(td);
      tb.replaceChildren(tr);
      return;
    }
    const barMax = new Map();
    for (const th of ths)
      if (th.dataset.bar)
        barMax.set(th, Math.max(0, ...rowsOf(g).map((r) => Math.abs(parseFloat(r[th.dataset.field]) || 0))));
    tb.replaceChildren(
      ...rowsOf(g).map((r) => {
        const tr = document.createElement('tr');
        if (keys.length) tr.dataset.key = keys.map((k) => encodeURIComponent(r[k])).join(',');
        for (const th of ths) {
          const td = document.createElement('td'),
            f = th.dataset.fmt;
          td.textContent = F(r[th.dataset.field], f);
          if (th.dataset.bar) {
            const v = parseFloat(r[th.dataset.field]),
              share = Number.isFinite(v) && barMax.get(th) ? Math.min(Math.abs(v) / barMax.get(th), 1) : 0;
            if (th.dataset.bar === 'signed') {
              const a = v < 0 ? 50 - 50 * share : 50,
                b = v < 0 ? 50 : 50 + 50 * share;
              td.style.background =
                'linear-gradient(90deg, transparent ' +
                a +
                '%, ' +
                (v < 0 ? 'var(--bar-loss)' : 'var(--bar-gain)') +
                ' ' +
                a +
                '%, ' +
                (v < 0 ? 'var(--bar-loss)' : 'var(--bar-gain)') +
                ' ' +
                b +
                '%, transparent ' +
                b +
                '%)';
            } else
              td.style.background =
                'linear-gradient(90deg, var(--bar-plain) ' +
                100 * share +
                '%, transparent ' +
                100 * share +
                '%)';
          }
          if (f && f !== 's') td.className = 'cod-num';
          tr.append(td);
        }
        return tr;
      }),
    );
  });

  // ---- Chart helpers ----
  // Shows a short message in place of a chart whose data failed to load. Returns true if it did.
  const chartFail = (el, g) => {
    if (g.status === 'ok') return false;
    el.replaceChildren(document.createTextNode(g.status === 'error' ? 'This chart failed to load.' : '—'));
    return true;
  };
  // Shows a line of text in place of a chart that has nothing to draw. The cod-empty class drops the space
  // the chart would have taken.
  const emptyNote = (el, text) => {
    el.classList.add('cod-empty');
    el.replaceChildren(document.createTextNode(text));
  };
  // A tooltip element, how to place it near the pointer, and how to fill it with lines of text.
  const makeTip = () => {
    const t = document.createElement('div');
    t.className = 'cod-tip';
    t.hidden = true;
    return t;
  };
  const placeTip = (tip, el, px, py) => {
    tip.hidden = false;
    const w = tip.offsetWidth,
      bw = el.clientWidth;
    tip.style.left = Math.max(0, Math.min(bw - w, px + 12)) + 'px';
    tip.style.top = Math.max(0, py - tip.offsetHeight - 8) + 'px';
  };
  const tipLines = (tip, lines) =>
    tip.replaceChildren(
      ...lines.map((s, i) => {
        const d = document.createElement('div');
        d.textContent = s;
        if (i === 0) d.className = 'cod-tip-h';
        return d;
      }),
    );

  // ---- Charts on the report ----
  // The Skill value going into each match of one rating, with a smoothed line. data-track picks the rating.
  dash.draw('skillchart', (el) => {
    const g = dash.data('mp_all');
    if (chartFail(el, g)) return;
    const co = el.dataset.track === 'co';
    const rows = g.data
      .filter((r) => r.game_type !== 'Proving Grounds' && (r.game_type === 'Combat Outpost') === co)
      .map((r, n) => ({ i: n + 1, s: +r.skill, mode: r.game_type, date: r.local_date, t: co ? 0 : 1 }));
    if (!rows.length) {
      el.replaceChildren(document.createTextNode('—'));
      return;
    }
    const w = Math.max(el.clientWidth, 240),
      h = 300,
      m = { top: 12, right: 30, bottom: 30, left: 46 };
    const x = d3
      .scaleLinear()
      .domain(d3.extent(rows, (d) => d.i))
      .range([m.left, w - m.right]);
    const y = d3
      .scaleLinear()
      .domain(d3.extent(rows, (r) => r.s))
      .nice()
      .range([h - m.bottom, m.top]);
    const svg = d3
      .create('svg')
      .attr('width', w)
      .attr('height', h)
      .attr('role', 'img')
      .attr(
        'aria-label',
        co
          ? 'Line chart of the Combat Outpost Skill value going into each Combat Outpost match.'
          : 'Line chart of the shared Skill value going into each match in all other modes.',
      );
    const yt = y.ticks(6),
      // Match numbers are whole, so ticks that fall between two matches are dropped.
      xt = x.ticks(Math.max(2, Math.floor(w / 110))).filter(Number.isInteger);
    svg
      .append('g')
      .selectAll('line')
      .data(yt)
      .join('line')
      .attr('x1', m.left)
      .attr('x2', w - m.right)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .style('stroke', (d) => (d === 0 ? 'var(--chart-reference)' : 'var(--chart-grid)'));
    svg
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(yt)
      .join('text')
      .attr('x', m.left - 6)
      .attr('y', (d) => y(d))
      .attr('dy', '0.32em')
      .attr('text-anchor', 'end')
      .text((d) => d);
    svg
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(xt)
      .join('text')
      .attr('x', (d) => x(d))
      .attr('y', h - 10)
      .attr('text-anchor', 'middle')
      .text((d) => 'Match ' + d);
    const line = d3
      .line()
      .x((d) => x(d.i))
      .y((d) => y(d.s));
    const k = 7,
      avg = rows.map((d, i) => {
        const a = Math.max(0, i - k),
          b = Math.min(rows.length - 1, i + k);
        let s = 0;
        for (let j = a; j <= b; j++) s += rows[j].s;
        return { i: d.i, s: s / (b - a + 1) };
      });
    svg
      .append('path')
      .attr('d', line(rows))
      .attr('fill', 'none')
      .attr('stroke-width', 1)
      .style('stroke', 'var(--chart-muted)');
    svg
      .append('path')
      .attr(
        'd',
        d3
          .line()
          .x((d) => x(d.i))
          .y((d) => y(d.s))
          .curve(d3.curveMonotoneX)(avg),
      )
      .attr('fill', 'none')
      .attr('stroke-width', 2.2)
      .style('stroke', dash.colors[co ? 0 : 1]);
    const dot = svg.append('circle').attr('r', 4).style('display', 'none');
    const tip = makeTip();
    svg
      .on('pointermove', (ev) => {
        const [px, py] = d3.pointer(ev, el);
        const i0 = x.invert(px);
        let best = null,
          bd = Infinity;
        for (const d of rows) {
          const dx = Math.abs(d.i - i0);
          if (dx > 12) continue;
          const dist = dx * 2 + Math.abs(y(d.s) - py) / 6;
          if (dist < bd) {
            bd = dist;
            best = d;
          }
        }
        if (!best) {
          tip.hidden = true;
          dot.style('display', 'none');
          return;
        }
        dot
          .style('display', null)
          .attr('cx', x(best.i))
          .attr('cy', y(best.s))
          .style('fill', dash.colors[best.t]);
        tipLines(tip, ['Skill ' + best.s, best.mode, 'Match ' + best.i + ', ' + best.date]);
        placeTip(tip, el, x(best.i), y(best.s));
      })
      .on('pointerleave', () => {
        tip.hidden = true;
        dot.style('display', 'none');
      });
    el.replaceChildren(svg.node(), tip);
  });
  // Running Skill change, one line per map or mode. The largest gains and losses are colored and labelled,
  // the rest are grey. data-source picks the series.
  dash.draw('gainchart', (el) => {
    const g = dash.data(el.dataset.source);
    if (chartFail(el, g)) return;
    if (!rowsOf(g).length) {
      emptyNote(el, 'Not enough matches for this chart. It needs a group with 20 or more shown matches.');
      return;
    }
    const by = new Map();
    for (const r of rowsOf(g)) {
      if (!by.has(r.name)) by.set(r.name, []);
      by.get(r.name).push(r);
    }
    const smooth = (pts) => {
      const n = pts.length,
        k = Math.max(1, Math.round(n / 15));
      return pts.map((p, i) => {
        const half = Math.min(k, i, n - 1 - i);
        let s = 0;
        for (let j = i - half; j <= i + half; j++) s += pts[j].cumulative;
        return {
          name: p.name,
          cumulative: p.cumulative,
          matches_so_far: p.matches_so_far,
          share: (100 * p.matches_so_far) / pts[n - 1].matches_so_far,
          smooth: s / (2 * half + 1),
        };
      });
    };
    const series = Array.from(by, ([name, raw]) => {
      const pts = smooth(raw.filter((p, i) => i === 0 || p.matches_so_far !== raw[i - 1].matches_so_far));
      return { name, pts, final: pts[pts.length - 1].cumulative };
    }).sort((a, b) => b.final - a.final);
    if (!series.length) {
      el.replaceChildren(document.createTextNode('—'));
      return;
    }
    const hi = +(el.dataset.highlight || 0),
      n = series.length;
    series.forEach((s, i) => {
      s.on = !hi || i < hi || i >= n - hi;
    });
    let ci = 0;
    series.forEach((s) => {
      s.color = s.on ? dash.colors[ci++ % dash.colors.length] : 'var(--chart-muted)';
    });
    const labelOf = (s) => s.name + ' ' + (s.final > 0 ? '+' : '') + Math.round(s.final);
    const w = Math.max(el.clientWidth, 240),
      h = 340;
    const longest =
      d3.max(
        series.filter((s) => s.on),
        (s) => labelOf(s).length,
      ) || 0;
    const m = { top: 12, right: Math.min(Math.round(w * 0.42), 16 + longest * 7.2), bottom: 30, left: 46 };
    const all = series.flatMap((s) => s.pts);
    const x = d3
      .scaleLinear()
      .domain([0, 100])
      .range([m.left, w - m.right]);
    const y = d3
      .scaleLinear()
      .domain(d3.extent(all, (d) => d.smooth))
      .nice()
      .range([h - m.bottom, m.top]);
    const svg = d3
      .create('svg')
      .attr('width', w)
      .attr('height', h)
      .attr('role', 'img')
      .attr(
        'aria-label',
        'Line chart of running Skill change, one line per group, each starting at zero. Highest ' +
          labelOf(series[0]) +
          '. Lowest ' +
          labelOf(series[n - 1]) +
          '.',
      );
    const yt = y.ticks(6),
      xt = x.ticks(Math.max(2, Math.floor((w - m.right) / 110)));
    svg
      .append('g')
      .selectAll('line')
      .data(yt)
      .join('line')
      .attr('x1', m.left)
      .attr('x2', w - m.right)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .style('stroke', (d) => (d === 0 ? 'var(--chart-reference)' : 'var(--chart-grid)'));
    svg
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(yt)
      .join('text')
      .attr('x', m.left - 6)
      .attr('y', (d) => y(d))
      .attr('dy', '0.32em')
      .attr('text-anchor', 'end')
      .text((d) => (d > 0 ? '+' : '') + d);
    svg
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(xt)
      .join('text')
      .attr('x', (d) => x(d))
      .attr('y', h - 10)
      .attr('text-anchor', 'middle')
      .text((d) => d + '%');
    const line = d3
      .line()
      .x((d) => x(d.share))
      .y((d) => y(d.smooth))
      .curve(d3.curveMonotoneX);
    const paths = svg
      .append('g')
      .selectAll('path')
      .data(series.slice().sort((a, b) => a.on - b.on))
      .join('path')
      .attr('d', (s) => line(s.pts))
      .attr('fill', 'none')
      .attr('stroke-width', (s) => (s.on ? 1.8 : 1))
      .style('stroke', (s) => s.color);
    const labels = series
      .filter((s) => s.on)
      .map((s) => ({ s, y: y(s.final) }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 13);
    for (let i = labels.length - 2; i >= 0; i--)
      labels[i].y = Math.min(labels[i].y, labels[i + 1].y - 13, h - m.bottom);
    svg
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(labels)
      .join('text')
      .attr('x', w - m.right + 6)
      .attr('y', (d) => d.y)
      .attr('dy', '0.32em')
      .style('fill', (d) => d.s.color)
      .text((d) => labelOf(d.s));
    const dot = svg.append('circle').attr('r', 4).style('display', 'none');
    const tip = makeTip();
    svg
      .on('pointermove', (ev) => {
        const [px, py] = d3.pointer(ev, el);
        const mx = x.invert(Math.max(m.left, Math.min(w - m.right, px)));
        let best = null,
          bd = Infinity,
          bp = null;
        for (const s of series) {
          let p = s.pts[0];
          for (const q of s.pts) {
            if (q.share <= mx) p = q;
            else break;
          }
          const dist = Math.abs(y(p.smooth) - py);
          if (dist < bd) {
            bd = dist;
            best = s;
            bp = p;
          }
        }
        if (!best || bd > 40) {
          tip.hidden = true;
          dot.style('display', 'none');
          paths.attr('stroke-width', (s) => (s.on ? 1.8 : 1));
          return;
        }
        paths.attr('stroke-width', (s) => (s === best ? 3 : s.on ? 1.8 : 1));
        dot
          .style('display', null)
          .attr('cx', x(bp.share))
          .attr('cy', y(bp.smooth))
          .style('fill', best.on ? best.color : 'var(--color-fg)');
        tipLines(tip, [
          best.name,
          'Running change ' + (bp.cumulative > 0 ? '+' : '') + Math.round(bp.cumulative),
          'After ' + bp.matches_so_far + ' of ' + best.pts[best.pts.length - 1].matches_so_far + ' matches',
        ]);
        placeTip(tip, el, x(bp.share), y(bp.smooth));
      })
      .on('pointerleave', () => {
        tip.hidden = true;
        dot.style('display', 'none');
        paths.attr('stroke-width', (s) => (s.on ? 1.8 : 1));
      });
    el.replaceChildren(svg.node(), tip);
  });
  // A bar per row, blue above zero and orange below. Used for Skill change per session.
  dash.draw('barchart', (el) => {
    const g = dash.data(el.dataset.source);
    if (chartFail(el, g)) return;
    const rows = rowsOf(g),
      xf = el.dataset.x,
      vf = el.dataset.field,
      fmt = el.dataset.fmt || 'd2';
    if (!rows.length) {
      el.replaceChildren(document.createTextNode('—'));
      return;
    }
    const ref = el.dataset.ref == null ? 0 : +el.dataset.ref,
      split = el.dataset.split === '1',
      sign = el.dataset.sign === '1';
    const show = (v) => (sign && v > 0 ? '+' : '') + F(v, fmt);
    const w = Math.max(el.clientWidth, 240),
      h = 220,
      m = { top: 10, right: 8, bottom: 28, left: 40 };
    const x = d3
      .scaleBand()
      .domain(rows.map((r) => String(r[xf])))
      .range([m.left, w - m.right])
      .padding(rows.length > 40 ? 0.1 : 0.2);
    const ext = d3.extent(rows, (r) => +r[vf]);
    const y = d3
      .scaleLinear()
      .domain([Math.min(ext[0], ref), Math.max(ext[1], ref)])
      .nice()
      .range([h - m.bottom, m.top]);
    const hiRow = rows.reduce((a, r) => (+r[vf] > +a[vf] ? r : a)),
      loRow = rows.reduce((a, r) => (+r[vf] < +a[vf] ? r : a));
    const svg = d3
      .create('svg')
      .attr('width', w)
      .attr('height', h)
      .attr('role', 'img')
      .attr(
        'aria-label',
        'Bar chart of ' +
          el.dataset.label +
          '. Highest ' +
          show(+hiRow[vf]) +
          ' at ' +
          el.dataset.xlabel +
          ' ' +
          hiRow[xf] +
          '. Lowest ' +
          show(+loRow[vf]) +
          ' at ' +
          el.dataset.xlabel +
          ' ' +
          loRow[xf] +
          '.',
      );
    const yt = y.ticks(4);
    svg
      .append('g')
      .selectAll('line')
      .data(yt)
      .join('line')
      .attr('x1', m.left)
      .attr('x2', w - m.right)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .style('stroke', 'var(--chart-grid)');
    svg
      .append('line')
      .attr('x1', m.left)
      .attr('x2', w - m.right)
      .attr('y1', y(ref))
      .attr('y2', y(ref))
      .style('stroke', 'var(--chart-reference)');
    svg
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(yt)
      .join('text')
      .attr('x', m.left - 6)
      .attr('y', (d) => y(d))
      .attr('dy', '0.32em')
      .attr('text-anchor', 'end')
      .text((d) => (sign && d > 0 ? '+' : '') + d);
    const step = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((w - m.left) / 46))));
    svg
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(rows.filter((r, i) => i % step === 0))
      .join('text')
      .attr('x', (r) => x(String(r[xf])) + x.bandwidth() / 2)
      .attr('y', h - 9)
      .attr('text-anchor', 'middle')
      .text((r) => r[xf]);
    const tip = makeTip();
    svg
      .append('g')
      .selectAll('rect')
      .data(rows)
      .join('rect')
      .attr('x', (r) => x(String(r[xf])))
      .attr('width', x.bandwidth())
      .attr('y', (r) => Math.min(y(+r[vf]), y(ref)))
      .attr('height', (r) => Math.max(1, Math.abs(y(+r[vf]) - y(ref))))
      .style('fill', (r) => dash.colors[split && +r[vf] < ref ? 1 : 0])
      .on('pointermove', (ev, r) => {
        const lines = [
          el.dataset.xlabel + ' ' + r[xf] + (r.date ? ', ' + r.date : ''),
          el.dataset.vlabel + ' ' + show(+r[vf]),
        ];
        if (r.matches != null) lines.push(r.matches + ' matches');
        tipLines(tip, lines);
        const [px, py] = d3.pointer(ev, el);
        placeTip(tip, el, px, py);
      })
      .on('pointerleave', () => {
        tip.hidden = true;
      });
    el.replaceChildren(svg.node(), tip);
  });

  // ---- Result panel helpers ----
  // el3 makes an element with a class and text. sg formats a number with its sign. ratingName names the
  // selected rating. tile3 makes a stat tile with a label, a value and a line of small print.
  const el3 = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const sg = (v, p) => (v > 0 ? '+' : '') + v.toFixed(p == null ? 1 : p);
  const ratingName = () => (dash.rating() === 'co' ? 'Combat Outpost' : 'the 6v6 modes');
  const tile3 = (label, value, sub, warn) => {
    const t = el3('div', 'cod-card');
    t.append(
      el3('span', 'cod-k', label),
      el3('span', 'cod-v cod-v-sm', value),
      el3('span', warn ? 'cod-sub cod-warn' : 'cod-sub', sub),
    );
    return t;
  };

  // ---- Result panels on the report ----
  // Does winning move the rating: the answer, two tiles and a table of wins against losses at the same kills
  // minus deaths.
  dash.draw('winpanel', (el) => {
    const g = dash.data('win_effect'),
      d = rowsOf(g)[0];
    if (!d || d.matches < 60 || d.win_worth == null) {
      el.replaceChildren(
        el3('p', 'cod-answer', 'Not enough matches to say.'),
        el3(
          'p',
          'cod-muted',
          'This needs at least 60 shown matches with a win or a loss. There are ' + (d ? d.matches : 0) + '.',
        ),
      );
      return;
    }
    const flat = Math.abs(d.win_worth) <= d.margin;
    const answer = !flat
      ? d.win_worth > 0
        ? 'A little. A win adds to the rating beyond kills and deaths.'
        : 'Not in the way you would expect.'
      : d.margin <= 2.5
        ? 'No. Kills and deaths do.'
        : 'No sign of it, on fewer matches.';
    const side = (label, verb, s) =>
      s.n >= 30
        ? tile3(
            label,
            'Rating ' + verb + ' ' + Math.round((100 * s.hit) / s.n) + '% of the time',
            s.n + ' matches, average ' + sg(s.avg),
          )
        : tile3(
            label,
            'Rating ' + verb + ' in ' + s.hit + ' of ' + s.n,
            'Too few matches for a percentage.' + (s.n ? ' Average ' + sg(s.avg) + '.' : ''),
            true,
          );
    const tiles = el3('div', 'cod-cards cod-cards-2');
    tiles.append(
      side('You won, but died more than you killed', 'fell', d.won_outkilled),
      side('You lost, but killed more than you died', 'rose', d.lost_ahead),
    );
    const table = el3('table', 'cod-table'),
      head = el3('tr');
    ['Kills minus deaths', 'Rating after a win', 'Rating after a loss', 'Gap'].forEach((t, i) => {
      const th = el3('th', null, t);
      if (i) th.dataset.fmt = 'd1';
      head.append(th);
    });
    const thead = el3('thead'),
      tbody = el3('tbody');
    thead.append(head);
    for (const b of d.bins) {
      const tr = el3('tr'),
        thin = Math.min(b.win_n, b.loss_n) < 20;
      tr.append(el3('td', null, b.label));
      for (const [n, avg] of [
        [b.win_n, b.win_avg],
        [b.loss_n, b.loss_avg],
      ]) {
        const td = el3('td', 'cod-num' + (n < 10 ? ' cod-thin' : ''), n ? sg(avg) + ' ' : '');
        td.append(el3('span', 'cod-n', '(' + n + ')'));
        tr.append(td);
      }
      tr.append(
        el3(
          'td',
          'cod-num' + (thin ? ' cod-thin' : ''),
          b.win_n && b.loss_n ? sg(b.win_avg - b.loss_avg) : '',
        ),
      );
      tbody.append(tr);
    }
    table.append(thead, tbody);
    const scroll = el3('div', 'cod-scroll');
    scroll.append(table);
    el.replaceChildren(
      el3('p', 'cod-answer', answer),
      tiles,
      el3('p', 'cod-muted', 'Same kills minus deaths, win against loss'),
      scroll,
      el3(
        'p',
        'cod-muted',
        'With kills and deaths held equal, a win is worth ' +
          sg(d.win_worth) +
          ' points, give or take ' +
          d.margin.toFixed(1) +
          '. ' +
          (flat ? 'That cannot be told apart from zero.' : 'That is clear of zero.') +
          ' Based on ' +
          d.matches.toLocaleString('en-US') +
          ' shown matches in ' +
          ratingName() +
          '. Match counts are in brackets. Greyed figures rest on fewer than 20 matches.',
      ),
    );
  });
  // What the camo grind bought and cost: XP per hour against a baseline, and whether the rating clearly did
  // worse.
  dash.draw('grindpanel', (el) => {
    const rows = rowsOf(dash.data('grind_cost')),
      g = rows[0],
      b = rows[1];
    const gblock = el.closest('.cod-block');
    if (gblock) gblock.hidden = !g;
    if (!g) {
      el.replaceChildren(
        el3('p', 'cod-answer', 'No camo grind in this rating.'),
        el3(
          'p',
          'cod-muted',
          'Use "Define your camo grind" at the top to pick the maps, modes or dates you spent grinding. This panel then compares that play with the rest.',
        ),
      );
      return;
    }
    if (g.matches < 30 || !b || b.matches < 30) {
      el.replaceChildren(
        el3('p', 'cod-answer', 'Not enough matches to say.'),
        el3(
          'p',
          'cod-muted',
          'The camo grind has ' +
            g.matches +
            ' matches in this rating and the baseline has ' +
            (b ? b.matches : 0) +
            '. Each needs at least 30.',
        ),
      );
      return;
    }
    const ratio = g.xp_per_hour / Math.max(b.xp_per_hour, 1),
      wratio = g.weapon_xp_per_hour / Math.max(b.weapon_xp_per_hour, 1),
      more = ratio >= 1.15,
      known = g.gap !== null && g.credited >= 30,
      worse = known && g.gap + g.gap_margin < 0,
      better = known && g.gap - g.gap_margin > 0;
    const answer =
      (more ? ratio.toFixed(1) + ' times the XP per hour.' : 'No extra XP per hour.') +
      (worse
        ? ' Your rating did worse there.'
        : better
          ? ' Your rating did better there too.'
          : ' Its effect on your rating cannot be told.');
    const k = (v) => Math.round(v).toLocaleString('en-US'),
      tiles = el3('div', 'cod-cards cod-cards-3');
    tiles.append(
      tile3(
        'XP per hour in the camo grind',
        k(g.xp_per_hour),
        ratio.toFixed(1) + ' times the ' + k(b.xp_per_hour) + ' of the baseline',
      ),
      tile3(
        'Weapon XP per hour in the camo grind',
        k(g.weapon_xp_per_hour),
        wratio.toFixed(1) + ' times the ' + k(b.weapon_xp_per_hour) + ' of the baseline',
      ),
      tile3(
        'Skill per match against the baseline',
        g.gap === null ? 'Cannot tell' : sg(g.gap),
        g.gap === null
          ? ''
          : 'Give or take ' +
              g.gap_margin.toFixed(1) +
              '. Per hour: ' +
              sg(g.skill_per_hour) +
              ' against ' +
              sg(b.skill_per_hour),
      ),
    );
    const extra = (g.xp_per_hour - b.xp_per_hour) * g.hours;
    el.replaceChildren(
      el3('p', 'cod-answer', answer),
      tiles,
      el3(
        'p',
        'cod-muted',
        'Over ' +
          g.hours.toFixed(1) +
          ' hours of camo grind you earned about ' +
          (Math.abs(extra) >= 1e6
            ? (Math.abs(extra) / 1e6).toFixed(1) + ' million'
            : k(Math.round(Math.abs(extra) / 1000) * 1000)) +
          (extra >= 0 ? ' more' : ' less') +
          ' XP than the same hours would have earned at the baseline rate, and the rating moved ' +
          sg(g.net_skill, 0) +
          '. This compares two kinds of play. It does not prove the grind caused the difference. Baseline: ' +
          b.set.charAt(0).toLowerCase() +
          b.set.slice(1) +
          ', ' +
          b.matches.toLocaleString('en-US') +
          ' matches. Rating: ' +
          ratingName() +
          '. The filters are ignored here.',
      ),
    );
  });
  // Skill per match for each map (rows) and mode (columns). Each cell is a dot with its likely range. A
  // violet frame marks a mode that is unusual for its map.
  dash.draw('pairgrid', (el) => {
    const d = rowsOf(dash.data('pair_grid'))[0];
    if (!d || !d.rows.length || !d.modes.length) {
      emptyNote(el, 'Not enough matches for this view. It needs maps with 20 or more shown matches.');
      return;
    }
    const cols = ['All shown'].concat(d.modes),
      tot = [d.total].concat(d.totals),
      W = Math.max(el.clientWidth, 150 + cols.length * 120),
      rh = 26,
      top = 44,
      LBL = 112,
      PW = (W - LBL) / cols.length,
      NW = 28,
      PAD = 10,
      lo = -22,
      hi = 22,
      H = top + d.rows.length * rh + 26;
    const px = (c, v) => {
      const a = LBL + c * PW + NW,
        b = LBL + (c + 1) * PW - PAD;
      return a + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (b - a);
    };
    const gain = dash.colors[0],
      loss = dash.colors[1],
      vio = dash.colors[4],
      mute = 'var(--chart-muted)';
    const svg = d3
      .create('svg')
      .attr('width', W)
      .attr('height', H)
      .attr('role', 'img')
      .attr(
        'aria-label',
        'Skill per match for ' +
          d.rows.length +
          ' maps, one column per mode. Violet frames mark modes that are unusually good or bad for their map.',
      );
    d.rows.forEach((r, i) => {
      if (i % 2 === 0)
        svg
          .append('rect')
          .attr('x', 0)
          .attr('y', top + i * rh)
          .attr('width', W)
          .attr('height', rh)
          .style('fill', 'var(--color-fg)')
          .attr('opacity', 0.03);
    });
    cols.forEach((c, ci) => {
      const x0 = LBL + ci * PW,
        ax = svg.append('g').attr('class', 'cod-axis');
      ax.append('text')
        .attr('x', x0 + NW)
        .attr('y', 14)
        .attr('class', 'cod-colhead')
        .text(c);
      ax.append('text')
        .attr('x', x0 + NW)
        .attr('y', 30)
        .text(tot[ci].toLocaleString('en-US') + ' matches');
      for (const t of [-20, -10, 10, 20])
        svg
          .append('line')
          .attr('x1', px(ci, t))
          .attr('x2', px(ci, t))
          .attr('y1', top)
          .attr('y2', H - 24)
          .style('stroke', 'var(--chart-grid)');
      svg
        .append('line')
        .attr('x1', px(ci, 0))
        .attr('x2', px(ci, 0))
        .attr('y1', top)
        .attr('y2', H - 24)
        .style('stroke', 'var(--chart-reference)')
        .attr('stroke-dasharray', '6 4');
      for (const t of [-20, 0, 20])
        ax.append('text')
          .attr('x', px(ci, t))
          .attr('y', H - 8)
          .attr('text-anchor', 'middle')
          .text((t > 0 ? '+' : '') + t);
    });
    d.rows.forEach((r, i) => {
      const y = top + i * rh + rh / 2;
      svg
        .append('g')
        .attr('class', 'cod-axis')
        .append('text')
        .attr('x', 4)
        .attr('y', y + 4)
        .attr('class', 'cod-rowhead')
        .text(r.map);
      [Object.assign({ mode: 'all shown modes' }, r.all)].concat(r.cells).forEach((c, ci) => {
        const x0 = LBL + ci * PW,
          g = svg.append('g');
        g.append('g')
          .attr('class', 'cod-axis')
          .append('text')
          .attr('x', x0 + NW - 6)
          .attr('y', y + 4)
          .attr('text-anchor', 'end')
          .text(c.n);
        if (c.n < 5) {
          g.append('g')
            .attr('class', 'cod-axis')
            .append('text')
            .attr('x', px(ci, 0) + 6)
            .attr('y', y + 4)
            .text('too few');
          return;
        }
        const a = c.mean - 2 * c.se,
          b = c.mean + 2 * c.se,
          clear = (a > 0 || b < 0) && c.n >= 10,
          col = clear ? (c.mean > 0 ? gain : loss) : mute;
        let tip =
          r.map +
          ', ' +
          c.mode +
          ': ' +
          sg(c.mean) +
          ' per match over ' +
          c.n +
          ' matches. Likely range ' +
          sg(a) +
          ' to ' +
          sg(b) +
          '.';
        if (c.rest_mean != null) {
          const xo = px(ci, c.rest_mean),
            xm = px(ci, c.mean),
            dir = c.diff > 0 ? 1 : -1,
            yb = y + 8;
          tip += c.outlier
            ? ' Outlier: unusually ' +
              (c.diff > 0 ? 'good' : 'bad') +
              ' for this map. The other modes here average ' +
              sg(c.rest_mean) +
              ' over ' +
              c.rest_n +
              ' matches, a gap of ' +
              sg(c.diff) +
              '.'
            : ' Other modes here: ' + sg(c.rest_mean) + ' over ' + c.rest_n + '.';
          if (c.outlier) {
            g.append('rect')
              .attr('x', x0 + NW - 2)
              .attr('y', y - rh / 2 + 2)
              .attr('width', PW - NW - PAD + 4)
              .attr('height', rh - 4)
              .attr('rx', 3)
              .style('fill', vio)
              .attr('fill-opacity', 0.14)
              .style('stroke', vio)
              .attr('stroke-width', 1.5);
            g.append('line')
              .attr('x1', xo)
              .attr('x2', xm - dir * 6)
              .attr('y1', yb)
              .attr('y2', yb)
              .style('stroke', vio)
              .attr('stroke-width', 2);
            g.append('polygon')
              .attr(
                'points',
                xm + ',' + yb + ' ' + (xm - dir * 7) + ',' + (yb - 4) + ' ' + (xm - dir * 7) + ',' + (yb + 4),
              )
              .style('fill', vio);
          }
          g.append('line')
            .attr('x1', xo)
            .attr('x2', xo)
            .attr('y1', y - 7)
            .attr('y2', y + (c.outlier ? 10 : 7))
            .style('stroke', c.outlier ? vio : mute)
            .attr('stroke-width', 2);
        }
        g.append('line')
          .attr('x1', px(ci, a))
          .attr('x2', px(ci, b))
          .attr('y1', y - 2)
          .attr('y2', y - 2)
          .style('stroke', col)
          .attr('stroke-width', 2)
          .attr('stroke-linecap', 'round')
          .attr('opacity', clear ? 1 : 0.8);
        g.append('circle')
          .attr('cx', px(ci, c.mean))
          .attr('cy', y - 2)
          .attr('r', clear ? 4.5 : 4)
          .style('fill', clear ? col : 'var(--color-panel)')
          .style('stroke', col)
          .attr('stroke-width', clear ? 0 : 2);
        g.append('rect')
          .attr('x', x0 + NW)
          .attr('y', y - rh / 2)
          .attr('width', PW - NW - PAD)
          .attr('height', rh)
          .attr('fill', 'transparent')
          .append('title')
          .text(tip);
      });
    });
    el.replaceChildren(svg.node());
  });
  // The chosen dividing line and threshold live here so they survive a redraw.
  // The dividing line goes back to its default when the default changes with the rating, play or filters.
  // The dividing line the visitor picked in the session panel, kept across redraws.
  let sgCut = null,
    sgCutDef = null;
  // Do gains come early in a session: one trend, then early matches against later ones for a dividing line
  // the visitor picks. The strip shows the result at every dividing line.
  dash.draw('sessionpanel', (el) => {
    const d = rowsOf(dash.data('session_gain'))[0];
    if (!d || !d.cuts) {
      el.replaceChildren(
        el3('p', 'cod-answer', 'Not enough matches to say.'),
        el3(
          'p',
          'cod-muted',
          'This needs at least 100 shown matches with a credited change, spread over at least 10 sessions. There are ' +
            (d ? d.matches : 0) +
            ' in ' +
            (d ? d.sessions : 0) +
            ' sessions in ' +
            ratingName() +
            '.',
        ),
      );
      return;
    }
    if (sgCutDef !== d.def_cut || sgCut == null) {
      sgCutDef = d.def_cut;
      sgCut = d.def_cut;
    }
    const s1 = (v) => sg(Math.round(v * 10) / 10 + 0),
      cnt = (n, w) => n.toLocaleString('en-US') + ' ' + w + (n === 1 ? '' : w.endsWith('match') ? 'es' : 's');
    const gain = dash.colors[0],
      loss = dash.colors[1],
      mute = 'var(--chart-muted)',
      W = Math.max(el.clientWidth, 290);
    const slider = (id, min, max, step, value) => {
      const wrap = el3('div', 'cod-slide'),
        lab = el3('label'),
        inp = document.createElement('input');
      lab.htmlFor = id;
      inp.type = 'range';
      inp.id = id;
      inp.min = min;
      inp.max = max;
      inp.step = step;
      inp.value = value;
      wrap.append(lab, inp);
      return { wrap, lab, inp };
    };
    const legend = (items) => {
      const l = el3('div', 'cod-lg sg-legend');
      for (const [cls, text] of items) {
        const sp = el3('span');
        sp.append(el3('i', cls), document.createTextNode(text));
        l.append(sp);
      }
      return l;
    };
    const dim = (t, on) => {
      if (on) t.classList.add('cod-dim');
      return t;
    };
    const axis = (svg, y, x1, x2, labels) => {
      const yt = y.ticks(5);
      svg
        .append('g')
        .selectAll('line')
        .data(yt.filter((t) => t !== 0))
        .join('line')
        .attr('x1', x1)
        .attr('x2', x2)
        .attr('y1', (t) => y(t))
        .attr('y2', (t) => y(t))
        .style('stroke', 'var(--chart-grid)');
      svg
        .append('line')
        .attr('x1', x1)
        .attr('x2', x2)
        .attr('y1', y(0))
        .attr('y2', y(0))
        .style('stroke', 'var(--chart-reference)')
        .attr('stroke-dasharray', '6 4');
      if (labels)
        svg
          .append('g')
          .attr('class', 'cod-axis')
          .selectAll('text')
          .data(yt)
          .join('text')
          .attr('x', x1 - 6)
          .attr('y', (t) => y(t))
          .attr('dy', '0.32em')
          .attr('text-anchor', 'end')
          .text((t) => (t > 0 ? '+' : '') + t);
    };
    const dot = (g, cx, cy, col, filled) =>
      g
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', filled ? 4.5 : 4)
        .style('fill', filled ? col : 'var(--color-panel)')
        .style('stroke', col)
        .attr('stroke-width', filled ? 0 : 2);

    // Part 1: early against later.
    const t = d.trend,
      down = t && t.slope < -t.margin,
      up = t && t.slope > t.margin;
    const answer = down
      ? 'Yes. The gains come early in a session.'
      : up
        ? 'No. You gain more as a session goes on.'
        : 'No clear pattern.';
    const trend = !t
      ? 'There is no trend to report, because every match has the same match number.'
      : 'Each time the match number in a session doubles, the change per match ' +
        (t.slope < 0 ? 'falls' : 'rises') +
        ' by about ' +
        Math.abs(t.slope).toFixed(1) +
        ' points, give or take ' +
        t.margin.toFixed(1) +
        '.' +
        (down || up ? '' : ' That cannot be told apart from zero.') +
        ' That figure uses no dividing line.';
    const c1 = slider('sg-cut', 2, 20, 1, sgCut),
      tiles1 = el3('div', 'cod-cards cod-cards-3');
    tiles1.setAttribute('aria-live', 'polite');
    const m1 = { top: 10, right: 8, bottom: 42, left: 40 },
      H1 = 210,
      valid = d.cuts.filter((c) => c.gap != null);
    const x1 = d3
      .scaleBand()
      .domain(d.cuts.map((c) => c.cut))
      .range([m1.left, W - m1.right]);
    const y1 = d3
      .scaleLinear()
      .domain([
        Math.min(
          0,
          d3.min(valid, (c) => c.gap - c.margin),
        ),
        Math.max(
          0,
          d3.max(valid, (c) => c.gap + c.margin),
        ),
      ])
      .nice()
      .range([H1 - m1.bottom, m1.top]);
    const clearCuts = valid.filter((c) => c.clear).map((c) => c.cut);
    const svg1 = d3
      .create('svg')
      .attr('width', W)
      .attr('height', H1)
      .attr('role', 'img')
      .attr(
        'aria-label',
        'Gap between early and later matches for every dividing line from 2 to 20. ' +
          (clearCuts.length
            ? 'The gap is clear at ' +
              cnt(clearCuts.length, 'dividing line') +
              ', from ' +
              clearCuts[0] +
              ' to ' +
              clearCuts[clearCuts.length - 1] +
              '.'
            : 'The gap is not clear at any dividing line.'),
      );
    const shade1 = svg1
      .append('rect')
      .attr('class', 'sg-shade')
      .attr('y', m1.top)
      .attr('width', x1.bandwidth())
      .attr('height', H1 - m1.bottom - m1.top)
      .style('fill', 'var(--accent)')
      .attr('opacity', 0.16);
    axis(svg1, y1, m1.left, W - m1.right, true);
    const xstep = x1.bandwidth() < 17 ? 2 : 1;
    svg1
      .append('g')
      .attr('class', 'cod-axis')
      .selectAll('text')
      .data(d.cuts.filter((c) => (c.cut - 2) % xstep === 0))
      .join('text')
      .attr('x', (c) => x1(c.cut) + x1.bandwidth() / 2)
      .attr('y', H1 - m1.bottom + 16)
      .attr('text-anchor', 'middle')
      .text((c) => c.cut);
    svg1
      .append('g')
      .attr('class', 'cod-axis')
      .append('text')
      .attr('x', (m1.left + W - m1.right) / 2)
      .attr('y', H1 - 6)
      .attr('text-anchor', 'middle')
      .text('Last match counted as early');
    for (const c of d.cuts) {
      const g = svg1.append('g').attr('data-cut', c.cut),
        cx = x1(c.cut) + x1.bandwidth() / 2;
      let tip =
        'Dividing line after match ' +
        c.cut +
        '. Matches 1 to ' +
        c.cut +
        ': ' +
        (c.early.n ? s1(c.early.mean) + ' per match over ' + cnt(c.early.n, 'match') : 'no matches') +
        '. Match ' +
        (c.cut + 1) +
        ' onward: ' +
        (c.later.n ? s1(c.later.mean) + ' per match over ' + cnt(c.later.n, 'match') : 'no matches') +
        '.';
      if (c.gap != null) {
        const col = c.clear ? (c.gap > 0 ? gain : loss) : mute;
        tip +=
          ' Gap ' +
          s1(c.gap) +
          ', give or take ' +
          c.margin.toFixed(1) +
          '. ' +
          (c.clear ? 'Clear.' : 'Cannot be told apart from zero.');
        g.append('line')
          .attr('x1', cx)
          .attr('x2', cx)
          .attr('y1', y1(c.gap - c.margin))
          .attr('y2', y1(c.gap + c.margin))
          .style('stroke', col)
          .attr('stroke-width', 2)
          .attr('stroke-linecap', 'round')
          .attr('opacity', c.clear ? 1 : 0.8);
        dot(g, cx, y1(c.gap), col, c.clear);
      }
      g.append('rect')
        .attr('class', 'sg-hit')
        .attr('x', x1(c.cut))
        .attr('y', m1.top)
        .attr('width', x1.bandwidth())
        .attr('height', H1 - m1.bottom - m1.top + 20)
        .attr('fill', 'transparent')
        .on('click', () => {
          sgCut = c.cut;
          c1.inp.value = c.cut;
          show1();
        })
        .append('title')
        .text(tip);
    }
    function show1() {
      const c = d.cuts[sgCut - 2],
        side = (label, s) => tile3(label, s.n ? s1(s.mean) + ' per match' : 'No matches', cnt(s.n, 'match'));
      c1.lab.textContent = 'Dividing line: after match ' + sgCut;
      c1.inp.setAttribute('aria-valuetext', 'After match ' + sgCut);
      tiles1.replaceChildren(
        side('Matches 1 to ' + sgCut + ' of a session', c.early),
        side('Match ' + (sgCut + 1) + ' onward', c.later),
        c.gap == null
          ? dim(tile3('Gap at this cut', 'No gap to show', 'One side has no matches.'), true)
          : dim(
              tile3(
                'Gap at this cut',
                s1(c.gap) + ' per match',
                (c.clear ? 'Clear.' : 'Cannot be told apart from zero.') +
                  ' Give or take ' +
                  c.margin.toFixed(1) +
                  '.',
              ),
              !c.clear,
            ),
      );
      shade1.attr('x', x1(sgCut)).attr('data-cut', sgCut);
    }
    c1.inp.addEventListener('input', () => {
      sgCut = Math.max(2, Math.min(20, Math.round(+c1.inp.value) || 2));
      show1();
    });
    const strip1 = el3('div', 'cod-scroll sg-strip');
    strip1.append(svg1.node());

    show1();
    el.replaceChildren(
      el3('p', 'cod-answer', answer),
      el3('p', 'cod-muted', trend),
      el3('h3', null, 'Early matches against later ones'),
      el3(
        'p',
        'cod-muted',
        'Pick a dividing line. The gap is the average change per match up to the line, minus the average after it. A gap above zero means the early matches did better.',
      ),
      c1.wrap,
      tiles1,
      legend([
        ['lg-dot lg-gain', 'Early matches clearly better'],
        ['lg-dot lg-loss', 'Later matches clearly better'],
        ['lg-dot lg-open', 'Cannot tell'],
      ]),
      strip1,
      el3(
        'p',
        'cod-muted',
        'One dot for each dividing line. The line through a dot is its give or take. The shaded column is the line you picked. Point at a column for its numbers, or click it to pick it.',
      ),
      el3(
        'p',
        'cod-muted',
        'Rating: ' +
          ratingName() +
          '. Based on ' +
          cnt(d.matches, 'credited match') +
          ' in ' +
          cnt(d.sessions, 'session') +
          '. This panel always uses raw changes, as you saw them during play. A session ends at a break, as set on the How it works page. The match number counts every match of the session, including matches that are not shown.',
      ),
    );
  });

  // ---- How it works: anchoring ----
  // An empty svg of a given size with an accessible label.
  const svgBase = (el, W, H, label) =>
    d3.create('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', label);
  // Is the rating anchored, and when: the share kept across a break and the share handed back per match
  // during play.
  dash.draw('anchorpanel', (el) => {
    const a = rowsOf(dash.data('anchor'))[0],
      pct = (v) => Math.round(100 * v),
      T = dash.breakMin(),
      brk = T >= 60 ? T / 60 + (T === 60 ? ' hour' : ' hours') : T + ' minutes';
    if (!a) {
      el.replaceChildren(el3('p', 'cod-answer', 'Not enough matches to say.'));
      return;
    }
    const pts = (n) => n + (n === 1 ? ' point' : ' points'),
      dr = rowsOf(dash.data('drift_panel'))[0];
    const tiles = el3('div', 'cod-cards cod-cards-3'),
      enough = a.breaks >= window.cod.MIN_BREAKS,
      back = a.pullCoef === null ? null : -a.pullCoef;
    tiles.append(
      enough
        ? tile3(
            'Kept across a break',
            pct(1 + a.slope) + '% of the session swing',
            'Give or take ' + pts(pct(a.margin)) + '. Fits ' + pct(a.r2) + '% of ' + a.breaks + ' breaks',
          )
        : tile3(
            'Kept across a break',
            'Cannot tell',
            'Needs ' + window.cod.MIN_BREAKS + ' breaks after the first 50 matches. There are ' + a.breaks,
          ),
      back === null
        ? tile3(
            'Handed back per match during play',
            'Cannot tell',
            'Needs 50 matches inside sessions. There are ' + a.pullN,
          )
        : tile3(
            'Handed back per match during play',
            a.pullSeen ? 'About ' + pct(back) + '%' : 'None found',
            'Give or take ' + pts(pct(a.pullMargin)) + '. ' + a.pullN + ' matches inside sessions',
          ),
      tile3('A break is a gap of at least', brk, 'Counted since your last match in this rating'),
    );
    if (dr && dr.top && dr.top.length >= 5)
      tiles.append(
        tile3(
          'Largest unexplained moves',
          dr.top_before_break + ' of ' + dr.top.length + ' came before a break',
          'Only ' + Math.round(100 * dr.break_share) + '% of matches are followed by one',
        ),
      );
    const answer =
      a.ok && a.pullOk
        ? 'Yes. During play and again at breaks.'
        : a.ok
          ? 'Yes. About ' + pct(1 + a.slope) + '% of what a session does is still there when you come back.'
          : a.pullOk
            ? 'Yes, during play. Each match hands back about ' +
              pct(back) +
              '% of what the session has moved.'
            : a.pullSeen
              ? 'Probably, during play. It is not firm enough to use yet.'
              : 'No clear sign of it in your history.';
    const notes = [];
    if (a.ok)
      notes.push(
        'After a break the rating is recalculated. It keeps about ' +
          pct(1 + a.slope) +
          '% of the session swing and drops the rest. Gain 100 in a session and you come back about ' +
          (100 - pct(1 + a.slope)) +
          ' lower. Lose 100 and you come back about ' +
          (100 - pct(1 + a.slope)) +
          ' higher.',
      );
    else if (enough)
      notes.push('The change across a break does not follow the session swing closely enough to fit a rule.');
    if (a.pullSeen)
      notes.push(
        'During play, each match hands back about ' +
          pct(back) +
          '% of what the session has moved so far. A gain from ten matches earlier is down to about ' +
          pct(Math.pow(1 - Math.min(back, 0.99), 10)) +
          '% of its size.' +
          (a.pullOk
            ? ''
            : ' The margin is too wide to use this for crediting. That needs 150 matches inside sessions and a margin under half the size of the effect.'),
      );
    else if (back !== null)
      notes.push('During play the rating holds its swing. No match by match pull back was found.');
    notes.push(
      a.usable
        ? 'The Stabilized view uses ' +
            (a.ok && a.pullOk ? 'both' : a.ok ? 'the break rule' : 'the pull during play') +
            ' for this rating.'
        : 'The Stabilized view is switched off for this rating.',
    );
    el.replaceChildren(el3('p', 'cod-answer', answer), tiles, ...notes.map((n) => el3('p', 'cod-muted', n)));
  });
  // One dot per session: how far it moved the rating against how far the rating moved across the break after
  // it.
  dash.draw('anchorscatter', (el) => {
    const a = rowsOf(dash.data('anchor'))[0],
      P = a ? a.used : [];
    if (P.length < 5) {
      el.replaceChildren(document.createTextNode('Not enough sessions followed by a break.'));
      return;
    }
    const W = Math.max(el.clientWidth, 280),
      H = Math.min(Math.max(W * 0.62, 260), 440),
      m = { l: 56, r: 24, t: 12, b: 44 },
      lim = Math.max(
        40,
        Math.ceil(d3.max(P, (p) => Math.max(Math.abs(p.swing), Math.abs(p.drift))) / 20) * 20,
      );
    const x = d3.scaleLinear([-lim, lim], [m.l, W - m.r]),
      y = d3.scaleLinear([-lim, lim], [H - m.b, m.t]),
      svg = svgBase(
        el,
        W,
        H,
        'Each dot is one session: how far it moved the rating against how far the rating moved across the break after it.' +
          (a.ok ? ' The dots follow a line with slope ' + a.slope.toFixed(2) + '.' : ''),
      );
    const ticks = x.ticks(5),
      ax = svg.append('g').attr('class', 'cod-axis');
    for (const t of ticks) {
      svg
        .append('line')
        .attr('x1', x(t))
        .attr('x2', x(t))
        .attr('y1', m.t)
        .attr('y2', H - m.b)
        .style('stroke', 'var(--chart-grid)');
      svg
        .append('line')
        .attr('x1', m.l)
        .attr('x2', W - m.r)
        .attr('y1', y(t))
        .attr('y2', y(t))
        .style('stroke', 'var(--chart-grid)');
      ax.append('text')
        .attr('x', x(t))
        .attr('y', H - m.b + 16)
        .attr('text-anchor', 'middle')
        .text((t > 0 ? '+' : '') + t);
      ax.append('text')
        .attr('x', m.l - 8)
        .attr('y', y(t) + 4)
        .attr('text-anchor', 'end')
        .text((t > 0 ? '+' : '') + t);
    }
    const ref = (x1, y1, x2, y2) =>
      svg
        .append('line')
        .attr('x1', x(x1))
        .attr('y1', y(y1))
        .attr('x2', x(x2))
        .attr('y2', y(y2))
        .style('stroke', 'var(--chart-reference)')
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '6 4');
    ref(-lim, 0, lim, 0);
    ref(-lim, lim, lim, -lim);
    ax.append('text')
      .attr('x', W - m.r - 6)
      .attr('y', y(0) - 7)
      .attr('text-anchor', 'end')
      .text('Everything kept');
    ax.append('text')
      .attr('x', x(lim * 0.9))
      .attr('y', y(-lim * 0.9) + 16)
      .attr('text-anchor', 'end')
      .text('Everything handed back');
    if (a.slope != null)
      svg
        .append('line')
        .attr('x1', x(-lim))
        .attr('y1', y(a.intercept - a.slope * lim))
        .attr('x2', x(lim))
        .attr('y2', y(a.intercept + a.slope * lim))
        .style('stroke', dash.colors[0])
        .attr('stroke-width', 2);
    ax.append('text')
      .attr('x', (m.l + W - m.r) / 2)
      .attr('y', H - 6)
      .attr('text-anchor', 'middle')
      .text('How far the session moved the rating');
    ax.append('text')
      .attr('transform', 'translate(13 ' + (m.t + H - m.b) / 2 + ') rotate(-90)')
      .attr('text-anchor', 'middle')
      .text('Change across the break');
    const tip = makeTip();
    svg
      .append('g')
      .selectAll('circle')
      .data(P)
      .join('circle')
      .attr('cx', (p) => x(p.swing))
      .attr('cy', (p) => y(Math.max(-lim, Math.min(lim, p.drift))))
      .attr('r', 4.5)
      .style('fill', dash.colors[0])
      .style('stroke', 'var(--color-panel)')
      .attr('stroke-width', 1.5)
      .on('pointermove', (ev, p) => {
        tipLines(tip, [
          p.date + ', ' + p.matches + (p.matches === 1 ? ' match' : ' matches'),
          'Session moved the rating ' + sg(p.swing, 0),
          'Across the break it moved ' +
            sg(p.drift, 0) +
            (Math.abs(p.swing) >= 10
              ? ', so ' + Math.round(100 * (1 + p.drift / p.swing)) + '% was kept'
              : ''),
        ]);
        const [px, py] = d3.pointer(ev, el);
        placeTip(tip, el, px, py);
      })
      .on('pointerleave', () => {
        tip.hidden = true;
      });
    el.replaceChildren(svg.node(), tip);
  });
  // The break lengths, in minutes, that the slider offers.
  const BREAK_STEPS = [30, 45, 60, 90, 120, 180, 360];
  // The typical unexplained move for each length of gap before the next match, with the slider that sets how
  // long a gap counts as a break.
  dash.draw('gapstrip', (el) => {
    const B = rowsOf(dash.data('anchor_gaps')),
      T = dash.breakMin();
    if (!B.length || d3.sum(B, (b) => b.matches) < 100) {
      emptyNote(el, 'Not enough matches for this view.');
      return;
    }
    const head = el3('div', 'cod-slide'),
      label = el3('label'),
      input = document.createElement('input'),
      words = (v) =>
        'A break is a gap of at least ' +
        (v >= 60 ? v / 60 + (v === 60 ? ' hour' : ' hours') : v + ' minutes');
    label.textContent = words(T);
    input.type = 'range';
    input.id = 'break-slider';
    input.min = 0;
    input.max = BREAK_STEPS.length - 1;
    input.step = 1;
    input.value = Math.max(0, BREAK_STEPS.indexOf(T));
    label.htmlFor = 'break-slider';
    input.setAttribute('aria-valuetext', words(T));
    input.addEventListener('input', () => {
      label.textContent = words(BREAK_STEPS[+input.value]);
    });
    input.addEventListener('change', () => window.App.set({ brk: BREAK_STEPS[+input.value] }));
    head.append(label, input);
    const W = Math.max(el.clientWidth, 520),
      H = 230,
      m = { l: 40, r: 8, t: 10, b: 80 },
      hi = Math.max(
        20,
        d3.max(B, (b) => Math.min(b.hi, b.size * 1.8)),
      ),
      bw = (W - m.l - m.r) / B.length,
      y = d3.scaleLinear([0, hi], [H - m.b, m.t]).clamp(true),
      base = B[0].size;
    const svg = svgBase(
        el,
        W,
        H,
        'Typical unexplained rating move for each length of gap before the next match. Back to back matches are about ' +
          Math.round(base) +
          '.',
      ),
      ax = svg.append('g').attr('class', 'cod-axis'),
      first = B.findIndex((b) => b.from >= T);
    if (first >= 0)
      svg
        .append('rect')
        .attr('x', m.l + first * bw)
        .attr('y', m.t)
        .attr('width', W - m.r - (m.l + first * bw))
        .attr('height', H - m.t - 18)
        .attr('rx', 3)
        .style('fill', 'var(--color-fg)')
        .attr('opacity', 0.07);
    for (const t of y.ticks(4)) {
      svg
        .append('line')
        .attr('x1', m.l)
        .attr('x2', W - m.r)
        .attr('y1', y(t))
        .attr('y2', y(t))
        .style('stroke', 'var(--chart-grid)');
      ax.append('text')
        .attr('x', m.l - 8)
        .attr('y', y(t) + 4)
        .attr('text-anchor', 'end')
        .text(t);
    }
    B.forEach((b, i) => {
      const cx = m.l + i * bw + bw / 2,
        clear = i > 0 && b.matches >= 5 && b.lo > base,
        g = svg.append('g'),
        parts = b.label.split(' '),
        l1 = parts.length > 2 ? parts.slice(0, 2).join(' ') : parts[0],
        l2 = parts.length > 2 ? parts.slice(2).join(' ') : parts.slice(1).join(' ');
      if (b.matches) {
        g.append('rect')
          .attr('x', cx - Math.min(13, bw / 2 - 2))
          .attr('y', y(b.size))
          .attr('width', Math.min(26, bw - 4))
          .attr('height', y(0) - y(b.size))
          .attr('rx', 3)
          .style('fill', clear ? dash.colors[4] : 'var(--chart-muted)')
          .attr('opacity', clear ? 1 : 0.75);
        g.append('line')
          .attr('x1', cx)
          .attr('x2', cx)
          .attr('y1', y(b.hi))
          .attr('y2', y(b.lo))
          .style('stroke', 'var(--color-fg)')
          .attr('stroke-width', 1.5)
          .attr('opacity', 0.7);
      }
      const t = g.append('g').attr('class', 'cod-axis');
      t.append('text')
        .attr('x', cx)
        .attr('y', H - m.b + 16)
        .attr('text-anchor', 'middle')
        .text(l1);
      t.append('text')
        .attr('x', cx)
        .attr('y', H - m.b + 30)
        .attr('text-anchor', 'middle')
        .text(l2);
      t.append('text')
        .attr('x', cx)
        .attr('y', H - m.b + 46)
        .attr('text-anchor', 'middle')
        .attr('class', 'cod-n')
        .text(b.matches);
      g.append('rect')
        .attr('x', cx - bw / 2)
        .attr('y', m.t)
        .attr('width', bw)
        .attr('height', H - m.b - m.t)
        .attr('fill', 'transparent')
        .append('title')
        .text(
          b.label +
            ': typical unexplained move about ' +
            b.size.toFixed(1) +
            ' either way over ' +
            b.matches +
            ' matches. Net ' +
            sg(b.net, 0) +
            '.',
        );
    });
    svg
      .append('line')
      .attr('x1', m.l)
      .attr('x2', W - m.r)
      .attr('y1', y(base))
      .attr('y2', y(base))
      .style('stroke', 'var(--chart-reference)')
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '6 4');
    ax.append('text')
      .attr('x', (m.l + W - m.r) / 2)
      .attr('y', H - 4)
      .attr('text-anchor', 'middle')
      .text('Gap before the next match in this rating, with match counts beneath');
    const scroll = el3('div', 'cod-scroll');
    scroll.append(svg.node());
    el.replaceChildren(head, scroll);
  });
  // The rating at the start of each session, joined by a line, with a spike for each session's swing and a
  // band where the stable rating settles.
  dash.draw('stabletimeline', (el) => {
    const a = rowsOf(dash.data('anchor'))[0],
      B = a ? a.blocks : [];
    if (B.length < 5) {
      el.replaceChildren(document.createTextNode('Not enough sessions for this view.'));
      return;
    }
    const W = Math.max(el.clientWidth, 280),
      H = 300,
      m = { l: 46, r: 12, t: 12, b: 30 },
      pts = B.map((b, i) => ({ i, b })),
      lastAfter = B[B.length - 1].after;
    const st = rowsOf(dash.data('settle'))[0] || { ok: false };
    const ys = B.flatMap((b) => [b.start, b.end]).concat(lastAfter),
      x = d3.scaleLinear([0, B.length], [m.l, W - m.r]),
      y = d3.scaleLinear(d3.extent(ys.concat(st.ok ? [st.lo, st.hi] : [])), [H - m.b, m.t]).nice();
    const svg = svgBase(
        el,
        W,
        H,
        'The stable rating at the start of each session, joined by a line. A thin spike from each point shows how far that session swung.',
      ),
      ax = svg.append('g').attr('class', 'cod-axis');
    for (const t of y.ticks(5)) {
      svg
        .append('line')
        .attr('x1', m.l)
        .attr('x2', W - m.r)
        .attr('y1', y(t))
        .attr('y2', y(t))
        .style('stroke', t === 0 ? 'var(--chart-reference)' : 'var(--chart-grid)');
      ax.append('text')
        .attr('x', m.l - 6)
        .attr('y', y(t) + 4)
        .attr('text-anchor', 'end')
        .text(t);
    }
    const step = Math.max(1, Math.ceil(B.length / Math.max(2, Math.floor(W / 110))));
    B.forEach((b, i) => {
      if (i % step === 0)
        ax.append('text')
          .attr('x', x(i))
          .attr('y', H - 10)
          .attr('text-anchor', 'middle')
          .text(b.date.slice(5));
    });
    if (st.ok) {
      svg
        .append('rect')
        .attr('x', m.l)
        .attr('width', W - m.r - m.l)
        .attr('y', y(st.hi))
        .attr('height', Math.max(1, y(st.lo) - y(st.hi)))
        .style('fill', dash.colors[4])
        .attr('opacity', 0.16);
      svg
        .append('line')
        .attr('x1', m.l)
        .attr('x2', W - m.r)
        .attr('y1', y(st.point))
        .attr('y2', y(st.point))
        .style('stroke', dash.colors[4])
        .attr('stroke-width', 1.5);
      ax.append('text')
        .attr('x', m.l + 8)
        .attr('y', y(st.hi) - 6)
        .text('Settles around ' + Math.round(st.point));
    }
    svg
      .append('g')
      .selectAll('line')
      .data(pts)
      .join('line')
      .attr('x1', (p) => x(p.i))
      .attr('x2', (p) => x(p.i))
      .attr('y1', (p) => y(p.b.start))
      .attr('y2', (p) => y(p.b.end))
      .style('stroke', (p) => dash.colors[p.b.swing >= 0 ? 0 : 1])
      .attr('stroke-width', 2)
      .attr('opacity', 0.55);
    svg
      .append('path')
      .attr(
        'd',
        d3
          .line()
          .x((p) => x(p.i))
          .y((p) => y(p.s))(B.map((b, i) => ({ i, s: b.start })).concat({ i: B.length, s: lastAfter })),
      )
      .attr('fill', 'none')
      .style('stroke', 'var(--color-fg)')
      .attr('stroke-width', 2);
    const tip = makeTip();
    svg
      .append('g')
      .selectAll('circle')
      .data(pts)
      .join('circle')
      .attr('cx', (p) => x(p.i))
      .attr('cy', (p) => y(p.b.start))
      .attr('r', 3)
      .style('fill', 'var(--color-fg)')
      .on('pointermove', (ev, p) => {
        tipLines(tip, [
          p.b.date + ', ' + p.b.matches + (p.b.matches === 1 ? ' match' : ' matches'),
          'Started at ' + Math.round(p.b.start) + ', swung ' + sg(p.b.swing, 0),
          'Came back at ' + Math.round(p.b.after),
        ]);
        const [px, py] = d3.pointer(ev, el);
        placeTip(tip, el, px, py);
      })
      .on('pointerleave', () => {
        tip.hidden = true;
      });
    const R = (v) => Math.round(v),
      where = !st.ok ? '' : st.now < st.lo ? 'below it' : st.now > st.hi ? 'above it' : 'inside that range';
    const note = el3(
      'p',
      'cod-muted',
      st.ok
        ? 'Your stable rating settles around ' +
            R(st.point) +
            ', somewhere between ' +
            R(st.lo) +
            ' and ' +
            R(st.hi) +
            '. It is at ' +
            R(st.now) +
            ' now, ' +
            where +
            '. Sessions that start below that level tend to keep a gain, and sessions that start above it tend to give some back. From ' +
            st.sessions +
            ' regular play sessions. A rating that wandered at random would show a slope this steep ' +
            (st.chance < 0.005 ? 'less than 1' : Math.round(100 * st.chance)) +
            '% of the time.'
        : st.sessions >= 20
          ? 'No clear level it settles at. From ' + st.sessions + ' regular play sessions.'
          : 'Not enough regular play sessions to say where the stable rating settles. This needs 20 and there are ' +
            (st.sessions || 0) +
            '.',
    );
    el.replaceChildren(svg.node(), tip, note);
  });

  // ---- How it works: late updates, unfinished matches, what is explained ----
  // A whole number with thousands separators.
  const fint = (v) => Math.round(v).toLocaleString('en-US');
  // How many matches counted on time, late or not at all, and the share that counted for each match length.
  dash.draw('countedpanel', (el) => {
    const k = rowsOf(dash.data('counted'))[0];
    if (!k || k.total < 100) {
      el.replaceChildren(el3('p', 'cod-answer', 'Not enough matches to say.'));
      return;
    }
    const pc = (n) => Math.round((100 * n) / k.total) + '%',
      tiles = el3('div', 'cod-cards cod-cards-3');
    tiles.append(
      tile3('Counted on time', fint(k.on_time), pc(k.on_time) + ' of ' + fint(k.total) + ' matches'),
      tile3(
        'Counted one match late',
        fint(k.late),
        k.late_ok
          ? 'Full length, next match started within ' + k.late_s + ' seconds'
          : 'No late updates found in this rating',
      ),
      tile3(
        'Unfinished and thrown out',
        fint(k.out),
        'Never moved the rating. Most are under ' + k.cutoff + ' minutes',
      ),
    );
    const share = Math.round((10 * (k.on_time + k.late)) / k.total),
      answer =
        (share >= 10 ? 'Nearly all of them.' : share + ' in 10.') +
        (k.fitted ? ' A match you leave before ' + k.cutoff + ' minutes rarely counts.' : '');
    const grid = el3('div', 'cnt-grid');
    for (const b of k.bins) {
      if (!b.matches) continue;
      const p = Math.round((100 * b.moved) / b.matches),
        track = el3('div', 'cnt-track'),
        fill = el3('div', b.low ? 'cnt-fill cnt-low' : 'cnt-fill');
      fill.style.width = p + '%';
      track.append(fill);
      grid.append(el3('div', 'cnt-lab', b.label), track, el3('div', 'cnt-val', p + '% of ' + b.matches));
    }
    el.replaceChildren(
      el3('p', 'cod-answer', answer),
      tiles,
      el3('p', 'cod-muted', 'Share of matches that moved the rating, by match length'),
      grid,
      el3(
        'p',
        'cod-muted',
        k.short_n
          ? k.short_loss +
              ' of the ' +
              k.short_n +
              ' matches under the cutoff are recorded as a loss. A match joined near its end would sometimes be a win, so these look like matches that were left or dropped, not matches that were short.' +
              (k.below_moved
                ? ' ' +
                  k.below_moved +
                  ' of them still show a change. ' +
                  (k.to_break
                    ? 'Right before a break, counted as movement across it: ' + k.to_break + '. '
                    : '') +
                  (k.below_moved - k.to_break - k.to_previous - k.loose_n > 0
                    ? 'After a full match that showed no change, credited to it as a late update: ' +
                      (k.below_moved - k.to_break - k.to_previous - k.loose_n) +
                      '. '
                    : '') +
                  (k.to_previous
                    ? 'After another unfinished match, credited to that match: ' + k.to_previous + '. '
                    : '') +
                  (k.loose_n
                    ? 'Could not be placed and left uncredited: ' +
                      k.loose_n +
                      ', net ' +
                      sg(k.loose_net, 0) +
                      '.'
                    : '')
                : '')
          : '',
      ),
      el3(
        'p',
        'cod-muted',
        (k.fitted
          ? 'The cutoff for this rating is fitted from your file at ' +
            k.cutoff +
            ' minutes. Of ' +
            k.below_n +
            ' shorter matches, ' +
            k.below_moved +
            ' moved the rating. Of ' +
            fint(k.above_n) +
            ' longer ones, ' +
            k.above_still +
            ' did not. '
          : 'There are too few short matches to fit a cutoff for this rating, so the site uses 3 minutes. ') +
          'Grey bars are lengths below the cutoff. A match that is thrown out is not credited to any map or mode. Rating: ' +
          ratingName() +
          ', every match after the first. The play switch and the hide filters are ignored here.',
      ),
    );
  });
  // Do some matches update the rating a row late.
  dash.draw('latepanel', (el) => {
    const k = rowsOf(dash.data('counted'))[0];
    if (!k) {
      el.replaceChildren(el3('p', 'cod-answer', 'Not enough matches to say.'));
      return;
    }
    const tiles = el3('div', 'cod-cards cod-cards-3'),
      few = k.late_tested < 10;
    tiles.append(
      tile3(
        'Next match started within 70 seconds',
        k.quick_pct == null ? 'none' : Math.round(k.quick_pct) + '% showed no change',
        fint(k.quick_n) +
          ' matches. With a longer wait: ' +
          (k.slow_pct == null ? 'none' : Math.round(k.slow_pct) + '% of ' + fint(k.slow_n)),
      ),
      tile3(
        'Do its kills show up one row later?',
        few ? 'Cannot tell' : k.late_ok ? 'Yes' : 'No clear sign',
        few
          ? 'Needs 10 such matches. There are ' + k.late_tested
          : sg(k.carry, 2) + ' Skill per net kill on the next row, give or take ' + k.carry_margin.toFixed(2),
      ),
      tile3(
        'Matches treated as a late update',
        fint(k.late),
        k.late_ok
          ? 'Full length, no change, next match within ' + k.late_s + ' seconds'
          : 'None, because the test above did not pass',
      ),
    );
    el.replaceChildren(
      el3(
        'p',
        'cod-answer',
        k.late_ok
          ? 'Yes. The change lands one row later.'
          : few
            ? 'Not enough quick restarts to say.'
            : 'No clear sign of it in this rating.',
      ),
      tiles,
      el3(
        'p',
        'cod-muted',
        k.late_ok
          ? 'When the next match starts soon after one ends, the new row still shows the old rating. The kills and deaths of the earlier match then show up in the change on the following row. The site moves that share back to the match that earned it. A full length match that shows no change after a longer wait is treated as unfinished, not late.'
          : 'Full length matches that showed no change do not clearly pass their result to the next row in this rating. They are treated as unfinished matches and nothing is moved.',
      ),
      el3(
        'p',
        'cod-muted',
        'Rating: ' + ratingName() + '. The play switch and the hide filters are ignored here.',
      ),
    );
  });
  // A small table built from header and body arrays. Each cell is [text, isNumber].
  const simpleTable = (heads, body) => {
    const t = el3('table', 'cod-table'),
      h = el3('tr'),
      th = el3('thead'),
      tb = el3('tbody');
    heads.forEach(([text, numeric]) => {
      const c = el3('th', null, text);
      if (numeric) c.dataset.fmt = 'd1';
      h.append(c);
    });
    th.append(h);
    body.forEach((cells) => {
      const tr = el3('tr');
      cells.forEach(([text, numeric]) => tr.append(el3('td', numeric ? 'cod-num' : '', text)));
      tb.append(tr);
    });
    t.append(th, tb);
    const s = el3('div', 'cod-scroll');
    s.append(t);
    return s;
  };
  // How much of the rating's movement each pattern explains, as a stacked bar, and what the leftover was
  // tested against.
  dash.draw('explainpanel', (el) => {
    const k = rowsOf(dash.data('explained'))[0];
    if (!k || !k.ok) {
      el.replaceChildren(
        el3('p', 'cod-answer', 'Not enough matches to say.'),
        el3(
          'p',
          'cod-muted',
          'This needs 80 rating changes after the first 50 matches in ' + ratingName() + '.',
        ),
      );
      return;
    }
    const pct = (v) => Math.round(100 * v),
      e = pct(k.explained),
      answer =
        e >= 70
          ? 'About ' + e + '%.'
          : e >= 50
            ? 'About ' + e + '%. A large part is unexplained.'
            : 'Only about ' + e + "%. Read this rating's results as rough.";
    const colors = [
        dash.colors[0],
        dash.colors[2],
        dash.colors[4],
        dash.colors[3],
        dash.colors[1],
        'var(--chart-muted)',
      ],
      bar = el3('div', 'ex-bar'),
      lg = el3('div', 'cod-lg ex-legend');
    k.parts.forEach((p, i) => {
      const v = pct(p.share);
      const item = el3('span'),
        sw = el3('i', 'ex-sw');
      sw.style.background = colors[i];
      item.append(sw, document.createTextNode(p.name + ' ' + v + '%'));
      lg.append(item);
      if (v < 1) return;
      const s = el3('div', 'ex-seg', v >= 5 ? v + '%' : '');
      s.style.flex = v + ' 0 0';
      s.style.background = colors[i];
      s.title = p.name + ': ' + v + '%';
      bar.append(s);
    });
    const tiles = el3('div', 'cod-cards cod-cards-3');
    tiles.append(
      tile3('Explained by the patterns', e + '%', fint(k.matches) + ' rating changes'),
      tile3('Typical move per match', k.typical.toFixed(1) + ' points', 'Before anything is explained'),
      tile3(
        'Typical move left unexplained',
        k.leftover.toFixed(1) + ' points',
        'After every pattern is applied',
      ),
    );
    const linked = k.tests.filter((t) => t.clear);
    el.replaceChildren(
      el3('p', 'cod-answer', answer),
      tiles,
      lg,
      bar,
      el3(
        'p',
        'cod-muted',
        k.objective
          ? 'Objective play is not in the export. It is inferred from each match: its score, minus the score its kills and assists would give, compared with your other matches in the same mode. ' +
              (Math.abs(k.objective.per_step) <= k.objective.margin
                ? 'It shows no clear effect on your rating (' +
                  (Math.abs(k.objective.per_step) < 0.05 ? '0.0' : sg(k.objective.per_step, 1)) +
                  ' Skill for a strong objective match, give or take ' +
                  k.objective.margin.toFixed(1) +
                  ').'
                : 'A strong objective match moves your rating by ' +
                  (Math.abs(k.objective.per_step) < 0.05 ? '0.0' : sg(k.objective.per_step, 1)) +
                  ', give or take ' +
                  k.objective.margin.toFixed(1) +
                  '.')
          : 'Objective play could not be estimated for this rating.',
      ),
      el3(
        'p',
        'cod-muted',
        'Is the unexplained part linked to anything else in the file? Zero means no link. Anything inside ' +
          sg(-k.margin, 2) +
          ' to ' +
          sg(k.margin, 2) +
          ' is what chance gives on ' +
          fint(k.tested) +
          ' matches.',
      ),
      simpleTable(
        [
          ['Tested against', false],
          ['Link to the unexplained part', true],
          ['Reading', false],
        ],
        k.tests.map((t) => [[t.name], [sg(t.link, 2), true], [t.clear ? 'Linked' : 'No link']]),
      ),
      el3(
        'p',
        'cod-muted',
        (linked.length
          ? 'Linked: ' +
            linked.map((t) => t.name.toLowerCase()).join(', ') +
            '. That points to something the patterns miss. '
          : 'None of these seven columns is linked to the unexplained part. One guess is the strength of the lobby, which the file does not record. ') +
          'Rating: ' +
          ratingName() +
          ', every change after the first 50 matches. The play switch and the hide filters are ignored here.',
      ),
    );
  });

  // ---- Headline blocks on the report ----
  // The two ratings side by side. Most values are buttons that jump to the panel the number comes from.
  dash.draw('tworatings', (el) => {
    const k = rowsOf(dash.data('two_ratings'))[0],
      block = el.closest('.cod-block');
    if (!k || !k.ok) {
      if (block) block.hidden = true;
      return;
    }
    if (block) block.hidden = false;
    const pct = (v) => Math.round(100 * v) + '%',
      none = 'Cannot tell';
    // Each value is a button that switches to that rating and jumps to the panel the number comes from.
    const cell = (text, rating, page, target) => {
      const td = el3('td', 'cod-num');
      if (!target || text === none) {
        td.textContent = text;
        return td;
      }
      const b = el3('button', 'go', text);
      b.type = 'button';
      b.dataset.go = target;
      b.dataset.rating = rating;
      b.dataset.page = page;
      b.title = 'Show where this comes from';
      td.append(b);
      return td;
    };
    const anchorText = (a) =>
      a.ok && a.pullOk
        ? 'At breaks and during play'
        : a.ok
          ? 'At breaks, ' + pct(a.keep) + ' kept'
          : a.pullOk
            ? 'During play, ' + pct(a.back) + ' back per match'
            : a.pullSeen
              ? 'Probably during play'
              : a.breaks < window.cod.MIN_BREAKS
                ? none
                : 'No sign of it';
    const rows = [
      ['Matches', (s) => fint(s.matches), null, null],
      [
        'Rating now',
        (s) => sg(s.now, 0),
        'report',
        (r) => (r === 'co' ? 'cod-skill-chart' : 'cod-skill-chart-rest'),
      ],
      ['Change since the first rated match', (s) => sg(s.change, 0), 'report', () => 'cod-net'],
      [
        'Range after the first 50 matches',
        (s) => (s.lo === null ? none : sg(s.lo, 0) + ' to ' + sg(s.hi, 0)),
        'report',
        (r) => (r === 'co' ? 'cod-skill-chart' : 'cod-skill-chart-rest'),
      ],
      ['K/D', (s) => (s.kd === null ? none : s.kd.toFixed(2)), null, null],
      ['Kills per minute', (s) => (s.kpm === null ? none : s.kpm.toFixed(1)), null, null],
      [
        'What a kill and a death are worth',
        (s) => (s.kill === null ? none : sg(s.kill, 1) + ' and ' + sg(s.death, 1)),
        'how',
        () => 'cod-rules',
      ],
      [
        'What a win adds on top',
        (s) =>
          s.win_worth === null
            ? none
            : Math.abs(s.win_worth) <= s.win_margin
              ? 'Nothing clear'
              : sg(s.win_worth, 1),
        'report',
        () => 'cod-win',
      ],
      [
        'Typical move per match',
        (s) => (s.typical === null ? none : s.typical.toFixed(0) + ' points'),
        'how',
        () => 'pat-explain-panel',
      ],
      ['Anchoring', (s) => anchorText(s.anchor), 'how', () => 'anc-panel'],
      [
        'Unfinished below',
        (s) => (s.cutoff === null ? none : s.cutoff + ' minutes'),
        'how',
        () => 'pat-short-panel',
      ],
      [
        'Explained by the patterns',
        (s) => (s.explained === null ? none : pct(s.explained)),
        'how',
        () => 'pat-explain-panel',
      ],
    ];
    const t = el3('table', 'cod-table two-table'),
      th = el3('thead'),
      hr = el3('tr'),
      tb = el3('tbody');
    hr.append(el3('th', null, ''), el3('th', null, '6v6 modes'), el3('th', null, 'Combat Outpost'));
    hr.children[1].dataset.fmt = 'd1';
    hr.children[2].dataset.fmt = 'd1';
    th.append(hr);
    for (const [label, val, page, target] of rows) {
      const tr = el3('tr');
      tr.append(
        el3('td', null, label),
        cell(val(k.six), 'six', page, target && target('six')),
        cell(val(k.co), 'co', page, target && target('co')),
      );
      tb.append(tr);
    }
    t.append(th, tb);
    const scroll = el3('div', 'cod-scroll');
    scroll.append(t);
    const together =
      k.link === null
        ? 'There are too few days with both ratings played to say whether they move together.'
        : Math.abs(k.link) <= k.margin
          ? 'These are separate ratings. On the ' +
            k.days +
            ' days you played both, a good day in one said nothing about the other (link ' +
            sg(k.link, 2) +
            ', where anything inside ' +
            k.margin.toFixed(2) +
            ' is what chance gives).'
          : 'On the ' +
            k.days +
            ' days you played both, the two ratings moved ' +
            (k.link > 0 ? 'together' : 'in opposite directions') +
            ' (link ' +
            sg(k.link, 2) +
            ', chance gives up to ' +
            k.margin.toFixed(2) +
            ').';
    el.replaceChildren(
      scroll,
      el3(
        'p',
        'cod-muted',
        together +
          ' Every match of each rating is used. The play switch and the hide filters are ignored here.',
      ),
    );
  });
  // A link-styled button that switches page and rating, then scrolls to a panel. The click is handled in
  // app.js.
  const goBtn = (text, target, page, rating) => {
    const b = el3('button', 'go', text);
    b.type = 'button';
    b.dataset.go = target;
    b.dataset.page = page;
    b.dataset.rating = rating || dash.rating();
    return b;
  };
  // Net Skill tiles for the selected rating and view.
  dash.draw('nettiles', (el) => {
    const k = rowsOf(dash.data('net_tiles'))[0];
    if (!k) {
      el.replaceChildren(el3('p', 'cod-muted', 'No credited matches in this rating.'));
      return;
    }
    const tiles = el3('div', 'cod-cards cod-cards-4'),
      stab = k.view === 'Stabilized',
      hasGrind = k.net_grind !== 0;
    tiles.append(
      tile3('All play', sg(k.net_all, 0), 'Your rating since the first rated match'),
      tile3('Regular play', sg(k.net_regular, 0), fint(k.matches) + ' credited matches in total'),
    );
    if (hasGrind) tiles.append(tile3('Camo grind', sg(k.net_grind, 0), 'As you defined it'));
    if (k.event_matches)
      tiles.append(
        tile3(
          'Event maps',
          sg(k.net_event, 0),
          fint(k.event_matches) + ' credited matches on maps outside the regular pool',
        ),
      );
    const t = tile3(
      'Explained by the patterns',
      k.explained === null ? 'Cannot tell' : Math.round(100 * k.explained) + '%',
      '',
    );
    if (k.explained !== null) {
      const s = t.lastElementChild;
      s.textContent = '';
      s.append(goBtn('See what is and is not explained', 'pat-explain-panel', 'how'));
    }
    tiles.append(t);
    const rest = [];
    if (!stab && k.net_drift)
      rest.push(sg(k.net_drift, 0) + ' moved across breaks and belongs to no single match');
    if (k.net_loose) rest.push(sg(k.net_loose, 0) + ' sat on unfinished matches and could not be placed');
    el.replaceChildren(
      tiles,
      el3(
        'p',
        'cod-muted',
        'Net Skill, ' +
          (stab
            ? 'stabilized: each match is counted for what lasted past the next break.'
            : 'raw: each change is counted as you saw it.') +
          (rest.length ? ' All play also includes ' + rest.join(', and ') + '.' : '') +
          (stab && k.raw_all !== null && Math.abs(k.raw_all - k.net_all) >= 3
            ? ' Your rating itself moved ' +
              sg(k.raw_all, 0) +
              '. The gap is the session still in progress. It has no break after it yet, so its matches are counted provisionally.'
            : '') +
          ' These tiles ignore the hide filters.',
      ),
    );
  });
  // The answer line above a gained-and-lost chart: the best and the worst group.
  dash.draw('gainanswer', (el) => {
    const rows = rowsOf(dash.data(el.dataset.source)).filter((r) => r.matches >= 20);
    if (rows.length < 2) {
      el.textContent = '';
      return;
    }
    const best = rows.reduce((a, b) => (b.net > a.net ? b : a)),
      worst = rows.reduce((a, b) => (b.net < a.net ? b : a)),
      parts = [];
    if (best.net > 0) parts.push(best.name + ' gave you ' + Math.round(best.net) + '.');
    if (worst.net < 0 && worst !== best) parts.push(worst.name + ' cost you ' + Math.round(-worst.net) + '.');
    el.textContent = parts.join(' ') || 'Nothing here moved your rating much.';
  });
  // The answer line above the map by mode grid: maps that are clear of zero and modes that are unusual for
  // their map.
  dash.draw('gridanswer', (el) => {
    const g = rowsOf(dash.data('pair_grid'))[0];
    if (!g || !g.rows) {
      el.textContent = '';
      return;
    }
    const clear = g.rows.filter((r) => r.all.n >= 10 && Math.abs(r.all.mean) > 2 * r.all.se),
      up = clear.filter((r) => r.all.mean > 0).map((r) => r.map),
      down = clear.filter((r) => r.all.mean < 0).map((r) => r.map),
      odd = [];
    for (const r of g.rows) for (const c of r.cells) if (c.outlier) odd.push(c.mode + ' on ' + r.map);
    el.textContent =
      (up.length ? 'Clear gain: ' + up.join(', ') + '. ' : '') +
      (down.length ? 'Clear loss: ' + down.join(', ') + '. ' : '') +
      (!up.length && !down.length ? 'No map is clear of zero. ' : '') +
      (odd.length ? 'Unusual for its map: ' + odd.join(', ') + '.' : '');
  });
  // Does playing the objective move the rating, with kills and deaths held equal.
  dash.draw('objpanel', (el) => {
    const co = dash.rating() === 'co',
      rows = rowsOf(dash.data('objective_skill')).filter(
        (r) => (r.name === 'Combat Outpost') === co && r.matches >= 30 && r.name !== 'Team Deathmatch',
      );
    if (!rows.length) {
      el.replaceChildren(
        el3('p', 'cod-answer', 'Not enough matches to say.'),
        el3(
          'p',
          'cod-muted',
          'This needs a mode with an objective and at least 30 matches in ' + ratingName() + '.',
        ),
      );
      return;
    }
    const lim = (r) => 2 / Math.sqrt(r.matches),
      no = rows.filter((r) => r.objective < -lim(r));
    const ex = rowsOf(dash.data('explained'))[0],
      ob = ex && ex.ok ? ex.objective : null;
    const answer = !ob
      ? 'Cannot tell from this file.'
      : Math.abs(ob.per_step) <= ob.margin
        ? 'No. Once kills and deaths are counted, objective play adds nothing clear.'
        : ob.per_step > 0
          ? 'Yes. Objective play adds to your rating beyond kills and deaths.'
          : 'No. Beyond kills and deaths, more objective play went with a lower rating change.';
    const tiles = el3('div', 'cod-cards cod-cards-3');
    if (ob)
      tiles.append(
        tile3(
          'A strong objective match is worth',
          (Math.abs(ob.per_step) < 0.05 ? '0.0' : sg(ob.per_step, 1)) + ' Skill',
          'Give or take ' + ob.margin.toFixed(1) + ', with kills and deaths held equal',
        ),
        tile3(
          'Share of your rating movement it explains',
          Math.round(100 * ex.parts.find((p) => p.name.indexOf('Objective') === 0).share) + '%',
          'Kills and deaths explain ' + Math.round(100 * ex.parts[0].share) + '%',
        ),
      );
    el.replaceChildren(
      el3('p', 'cod-answer', answer),
      tiles,
      el3('p', 'cod-muted', 'By mode, before kills and deaths are counted:'),
      simpleTable(
        [
          ['Mode', false],
          ['Matches', true],
          ['Link with objective score', true],
          ['Link with K/D', true],
          ['Reading', false],
        ],
        rows
          .sort((a, b) => b.matches - a.matches)
          .map((r) => [
            [r.name],
            [fint(r.matches), true],
            [sg(r.objective, 2), true],
            [sg(r.kd, 2), true],
            [
              Math.abs(r.objective) <= lim(r)
                ? 'No link'
                : r.objective > 0
                  ? 'Goes with a higher change'
                  : 'Goes with a lower change',
            ],
          ]),
      ),
      el3(
        'p',
        'cod-muted',
        (no.length
          ? 'A lower change in a mode does not mean the objective is punished. Time spent on the objective can cost kills, and kills are what move the rating. '
          : '') +
          "The export has no hill time, capture or tag fields. Objective score is estimated: each match's score with the part explained by kills and assists removed. A strong objective match is one a full step above your average for that mode. A link is a correlation with the change in Skill after the match. Zero means no link and 1 means they move together exactly. K/D is shown for scale. Matches of 3 minutes or longer. Rating: " +
          ratingName() +
          '.',
      ),
    );
  });
  // What a kill, a death, an assist and a suicide are worth.
  dash.draw('worthpanel', (el) => {
    const rows = rowsOf(dash.data('skill_weights')),
      get = (n) => rows.find((r) => r.input.indexOf(n) === 0),
      k = get('Kill'),
      de = get('Death'),
      as = get('Assist'),
      su = get('Suicide');
    if (!k || k.points == null) {
      el.replaceChildren(el3('p', 'cod-answer', 'Not enough matches to say.'));
      return;
    }
    const nothing = (r) => r && r.points != null && Math.abs(r.points) <= r.margin;
    // With no kills or deaths to compare, or none that stand out from the noise, no worth is claimed.
    if (nothing(k) && (!de || nothing(de))) {
      el.replaceChildren(
        el3('p', 'cod-answer', 'Cannot tell from this file. Kills and deaths show no clear worth.'),
      );
      return;
    }
    const tiles = el3('div', 'cod-cards cod-cards-4');
    for (const [label, r] of [
      ['A kill', k],
      ['A death', de],
      ['An assist', as],
      ['A suicide', su],
    ])
      tiles.append(
        tile3(
          label,
          !r || r.points == null ? 'Cannot tell' : sg(r.points, 2),
          !r || r.points == null
            ? ''
            : 'Give or take ' + r.margin.toFixed(2) + (nothing(r) ? '. Nothing clear' : ''),
        ),
      );
    el.replaceChildren(
      el3(
        'p',
        'cod-answer',
        'A kill is worth ' +
          sg(k.points, 1) +
          '. A death costs ' +
          Math.abs(de.points).toFixed(1) +
          '.' +
          (nothing(as) && nothing(su)
            ? ' Assists and suicides count for nothing clear.'
            : nothing(as)
              ? ' Assists count for nothing clear.'
              : ''),
      ),
      tiles,
      el3(
        'p',
        'cod-muted',
        'Skill points per event, worked out from ' +
          fint(k.matches) +
          ' clean matches after the first 50. Clean means full length, on time, and not followed by a break. Deaths are deaths caused by an enemy. Rating: ' +
          ratingName() +
          '.',
      ),
    );
  });
  // Are there two ratings: the average jump between matches under three ways of grouping modes.
  dash.draw('splitpanel', (el) => {
    const rows = rowsOf(dash.data('skill_groupings'));
    if (rows.length < 3) {
      el.replaceChildren(el3('p', 'cod-answer', 'Not enough matches to say.'));
      return;
    }
    const one = rows[0],
      two = rows[1],
      each = rows[2],
      yes = two.mean_change < one.mean_change && two.mean_change < each.mean_change,
      tiles = el3('div', 'cod-cards cod-cards-3');
    tiles.append(
      tile3(
        'One rating for everything',
        one.mean_change.toFixed(1),
        'Average jump from one match to the next',
      ),
      tile3(
        'Two ratings: Combat Outpost and the rest',
        two.mean_change.toFixed(1),
        'Average jump from one match to the next',
      ),
      tile3(
        'A rating for every mode',
        each.mean_change.toFixed(1),
        'Average jump from one match to the next',
      ),
    );
    el.replaceChildren(
      el3('p', 'cod-answer', yes ? 'Yes. Combat Outpost has its own rating.' : 'Not clear in this file.'),
      tiles,
      el3(
        'p',
        'cod-muted',
        'A rating should carry over from one match to the next with only a small step. The grouping with the smallest average jump is the one the game uses. This uses every match in the file.',
      ),
    );
  });
  // One sentence that sums up the sessions.
  dash.draw('sesssentence', (el) => {
    const r = rowsOf(dash.data('cr_session_summary'))[0];
    if (!r || !r.sessions) {
      el.textContent = 'No sessions to show.';
      return;
    }
    el.textContent =
      fint(r.sessions) +
      (r.sessions === 1 ? ' session. ' : ' sessions. ') +
      (r.up_pct == null || r.sessions === 1 ? '' : Math.round(r.up_pct) + '% of them gained Skill. ') +
      'A typical session is ' +
      Math.round(r.median_matches) +
      ' matches.';
  });
  // How many of the anchoring checks hold.
  dash.draw('checksummary', (el) => {
    const rows = rowsOf(dash.data('anchor_checks')),
      holds = rows.filter((r) => r.verdict === 'Holds').length,
      ref = rows.filter((r) => r.verdict === 'Refines the theory').length,
      fail = rows.filter((r) => r.verdict === 'Does not hold').length;
    el.textContent = rows.length
      ? holds +
        ' of ' +
        rows.length +
        ' checks hold.' +
        (ref ? ' ' + ref + (ref === 1 ? ' adds' : ' add') + ' a detail the simple form misses.' : '') +
        (fail
          ? ' ' +
            fail +
            ' ' +
            (fail === 1 ? 'does' : 'do') +
            ' not hold, which is a reason to doubt the result on this file.'
          : '')
      : 'Not enough breaks to run the checks.';
  });
  // Color the legend swatches that name a series color by index.
  document.querySelectorAll('.cod-sw').forEach((el) => {
    el.style.background = dash.colors[+el.dataset.series || 0];
  });
})();
