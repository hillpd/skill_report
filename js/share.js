// Share buttons. Each chart and result panel gets "Copy image" and "Save image".
// The image is drawn in the browser on a canvas. Nothing is uploaded.
(() => {
  // Shown in the footer of every shared image. Set the address once the site has one.
  const SITE = {
    name: 'SKILL_REPORT',
    url: 'hillpd.github.io/skill_report',
    report: 'https://github.com/hillpd/skill_report/issues/new/choose',
  };
  // report: address of the page where problems are reported. The link on the landing page stays hidden while this is empty.

  // Drawings that do not get share buttons: plain values, tables and one-line answers.
  const SKIP = new Set(['rows', 'val', 'gainanswer', 'gridanswer', 'sesssentence', 'checksummary']);
  // The style properties copied onto a chart before it is turned into an image.
  const PROPS = [
    'fill',
    'stroke',
    'stroke-width',
    'stroke-dasharray',
    'stroke-linecap',
    'stroke-linejoin',
    'opacity',
    'fill-opacity',
    'stroke-opacity',
    'font-family',
    'font-size',
    'font-weight',
    'text-anchor',
    'dominant-baseline',
    'visibility',
    'display',
  ];
  // Padding of the image in CSS pixels, and the pixel density it is drawn at.
  const PAD = 24,
    SCALE = 2;
  // Reads a color or font variable from the stylesheet.
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // True when an element takes up space on the page.
  const shown = (e) => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);

  // An SVG chart as an image. Styles come from the page stylesheet, so they are copied onto a clone first.
  const svgImage = (svg) =>
    new Promise((resolve, reject) => {
      const box = svg.getBoundingClientRect(),
        copy = svg.cloneNode(true),
        src = [svg, ...svg.querySelectorAll('*')],
        dst = [copy, ...copy.querySelectorAll('*')];
      // Presentation attributes, not a style attribute: the page's security policy blocks inline styles.
      src.forEach((node, i) => {
        const cs = getComputedStyle(node);
        dst[i].removeAttribute('style');
        dst[i].removeAttribute('class');
        for (const p of PROPS) dst[i].setAttribute(p, cs.getPropertyValue(p));
      });
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      copy.setAttribute('width', box.width);
      copy.setAttribute('height', box.height);
      const img = new Image();
      img.onload = () => resolve({ img, w: box.width, h: box.height });
      img.onerror = () => reject(new Error('chart could not be drawn'));
      img.src =
        'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    });

  // Breaks text into lines that fit a width, measured with the canvas.
  const wrap = (ctx, text, width) => {
    const out = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
      const t = line ? line + ' ' + word : word;
      if (line && ctx.measureText(t).width > width) {
        out.push(line);
        line = word;
      } else line = t;
    }
    if (line) out.push(line);
    return out;
  };

  // One line that says what the image shows: game, rating, play, view, match count and dates.
  const contextLine = (block) => {
    const rating = document.querySelector('#rating button[aria-pressed="true"]'),
      name = rating ? rating.textContent.replace(/\s*[\d,]+$/, '') : '',
      parts = ['Modern Warfare 4', name];
    const method = block.closest('#page-how'),
      rows = window.dash.data(method ? 'mp_track' : 'mp').data || [];
    if (!method) {
      const play = document.querySelector('#play:not([hidden]) button[aria-pressed="true"]'),
        view = document.querySelector('#view button[aria-pressed="true"]:not(:disabled)');
      if (play && play.dataset.pick !== 'all')
        parts.push(play.dataset.pick === 'reg' ? 'regular play' : 'camo grind');
      if (view) parts.push(view.dataset.pick === 'stab' ? 'stabilized' : 'raw');
    }
    if (rows.length)
      parts.push(
        rows.length.toLocaleString('en-US') + ' matches',
        rows[0].local_date + ' to ' + rows[rows.length - 1].local_date,
      );
    return parts.join(' · ');
  };

  // Builds the image for one block of the page: title, answer line, context, tiles, charts and legends, then
  // the footer with the wordmark. Returns a canvas.
  const card = async (block) => {
    const family = getComputedStyle(document.body).fontFamily,
      mono = css('--mono') || 'monospace',
      fg = css('--color-fg') || '#dfe2e7',
      muted = css('--text-secondary') || '#a4abb6',
      accent = css('--accent') || '#e0b35a',
      panel2 = css('--panel-2') || '#1b1f26';
    const sec = block.closest('.cod-sec'),
      head = block.querySelector('h3, .cod-q') || (sec ? sec.querySelector('h2') : null),
      answer = block.querySelector('.cod-answer');
    const tiles = [...block.querySelectorAll('.cod-card')]
      .filter(shown)
      .map((t) => [...t.children].map((c) => c.textContent.trim()));
    const pieces = [];
    for (const node of block.querySelectorAll('svg, .cod-legend, .cod-lg, .cod-legend2, .ex-bar')) {
      if (
        !shown(node) ||
        node.closest('.share') ||
        (node.tagName.toLowerCase() !== 'svg' && node.querySelector('.cod-legend, .cod-lg'))
      )
        continue;
      if (node.classList.contains('ex-bar')) {
        pieces.push({
          kind: 'bar',
          segs: [...node.children].map((c) => ({
            w: c.getBoundingClientRect().width,
            color: getComputedStyle(c).backgroundColor,
            text: c.textContent,
          })),
        });
        continue;
      }
      if (node.tagName.toLowerCase() === 'svg')
        pieces.push(Object.assign({ kind: 'svg' }, await svgImage(node)));
      else
        pieces.push({
          kind: 'legend',
          items: [...node.children]
            .map((item) => {
              const sw = item.firstElementChild,
                cs = sw ? getComputedStyle(sw) : null,
                box = sw ? sw.getBoundingClientRect() : null,
                shape = !cs
                  ? 'square'
                  : parseFloat(cs.borderTopLeftRadius) >= 4
                    ? 'dot'
                    : box && box.width <= 4
                      ? 'tick'
                      : 'square',
                bg =
                  cs && cs.borderTopWidth !== '0px'
                    ? cs.borderTopColor
                    : cs && cs.backgroundColor !== 'rgba(0, 0, 0, 0)'
                      ? cs.backgroundColor
                      : null;
              return { color: bg, shape, text: item.textContent.trim() };
            })
            .filter((x) => x.color || x.text),
        });
    }
    const widest = Math.max(0, ...pieces.filter((p) => p.kind === 'svg').map((p) => p.w)),
      W = Math.round(Math.min(Math.max(widest, 620), 1400) + PAD * 2),
      inner = W - PAD * 2;
    const measure = document.createElement('canvas').getContext('2d'),
      font = (size, weight) => (weight || 400) + ' ' + size + 'px ' + family;
    const ops = [];
    let y = PAD;
    const text = (str, size, weight, color, gap) => {
      measure.font = font(size, weight);
      for (const line of wrap(measure, str, inner)) {
        y += size * 1.3;
        const at = y;
        ops.push((c) => {
          c.font = font(size, weight);
          c.fillStyle = color;
          c.fillText(line, PAD, at - size * 0.3);
        });
      }
      y += gap;
    };
    if (head)
      text(
        head.textContent.trim(),
        answer ? 13 : 17,
        answer ? 400 : 700,
        answer ? muted : fg,
        answer ? 2 : 4,
      );
    if (answer) text(answer.textContent.trim(), 20, 700, fg, 4);
    const ctxLine = contextLine(block);
    if (ctxLine) text(ctxLine, 12, 400, muted, 10);
    if (tiles.length) {
      const cols = Math.min(tiles.length, 3),
        gap = 10,
        tw = (inner - gap * (cols - 1)) / cols;
      measure.font = font(12);
      const subs = tiles.map((t) => wrap(measure, t[2] || '', tw - 24).slice(0, 3));
      measure.font = font(11);
      const labs = tiles.map((t) => wrap(measure, (t[0] || '').toUpperCase(), tw - 24).slice(0, 2));
      const th =
        44 + 14 * Math.max(...labs.map((l) => l.length)) + 16 * Math.max(...subs.map((l) => l.length), 1);
      tiles.forEach((t, i) => {
        const x = PAD + (i % cols) * (tw + gap),
          top = y + Math.floor(i / cols) * (th + gap);
        ops.push((c) => {
          c.fillStyle = panel2;
          c.fillRect(x, top, tw, th);
          let ty = top + 18;
          c.fillStyle = muted;
          c.font = font(11);
          for (const l of labs[i]) {
            c.fillText(l, x + 12, ty);
            ty += 14;
          }
          c.fillStyle = fg;
          c.font = font(18, 700);
          let val = t[1] || '';
          while (val.length > 4 && c.measureText(val).width > tw - 24) val = val.slice(0, -2);
          c.fillText(val === (t[1] || '') ? val : val + '…', x + 12, ty + 12);
          ty += 32;
          c.fillStyle = muted;
          c.font = font(12);
          for (const l of subs[i]) {
            c.fillText(l, x + 12, ty);
            ty += 16;
          }
        });
      });
      y += Math.ceil(tiles.length / cols) * (th + gap) + 6;
    }
    for (const p of pieces) {
      if (p.kind === 'bar') {
        const total = p.segs.reduce((q, g) => q + g.w, 0) || 1,
          top = y + 4;
        let bx = PAD;
        for (const g of p.segs) {
          const bw = (inner * g.w) / total,
            at = bx;
          ops.push((c) => {
            c.fillStyle = g.color;
            c.fillRect(at, top, Math.max(bw - 2, 1), 26);
            if (g.text && bw > 34) {
              c.fillStyle = '#0d0f12';
              c.font = font(12, 700);
              c.fillText(g.text, at + bw / 2 - c.measureText(g.text).width / 2, top + 18);
            }
          });
          bx += bw;
        }
        y += 40;
        continue;
      }
      if (p.kind === 'svg') {
        const s = Math.min(1, inner / p.w),
          top = y;
        ops.push((c) => c.drawImage(p.img, PAD, top, p.w * s, p.h * s));
        y += p.h * s + 10;
        continue;
      }
      measure.font = font(12);
      let x = PAD;
      y += 16;
      for (const it of p.items) {
        const w = (it.color ? 16 : 0) + measure.measureText(it.text).width + 16;
        if (x + w > W - PAD && x > PAD) {
          x = PAD;
          y += 18;
        }
        const ax = x,
          ay = y;
        ops.push((c) => {
          if (it.color) {
            c.fillStyle = it.color;
            if (it.shape === 'dot') {
              c.beginPath();
              c.arc(ax + 5, ay - 5, 5, 0, 6.2832);
              c.fill();
            } else if (it.shape === 'tick') c.fillRect(ax + 4, ay - 11, 2, 12);
            else c.fillRect(ax, ay - 10, 10, 10);
          }
          c.fillStyle = muted;
          c.font = font(12);
          c.fillText(it.text, ax + (it.color ? 16 : 0), ay);
        });
        x += w;
      }
      y += 12;
    }
    y += 6;
    const line = y;
    y += 26;
    const foot = y;
    y += PAD - 8;
    const canvas = document.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = Math.round(y) * SCALE;
    const c = canvas.getContext('2d');
    c.scale(SCALE, SCALE);
    c.fillStyle = css('--page-bg') || '#0d0f12';
    c.fillRect(0, 0, W, y);
    c.textBaseline = 'alphabetic';
    for (const op of ops) op(c);
    c.fillStyle = css('--color-border-line') || '#252a32';
    c.fillRect(PAD, line, inner, 1);
    // The wordmark, and the corner brackets that mark an image as coming from this site.
    if (window.Brand) window.Brand.draw(c, PAD, foot - 11, 11, fg, accent);
    else {
      c.font = font(12, 700);
      c.fillStyle = accent;
      c.fillText(SITE.name, PAD, foot);
    }
    c.fillStyle = accent;
    const k = 18,
      t = 3;
    c.fillRect(8, 8, k, t);
    c.fillRect(8, 8, t, k);
    c.fillRect(W - 8 - k, y - 8 - t, k, t);
    c.fillRect(W - 8 - t, y - 8 - k, t, k);
    c.font = '12px ' + mono;
    c.fillStyle = muted;
    const note = SITE.url || 'MADE FROM AN ACTIVISION DATA EXPORT';
    c.fillText(note, W - PAD - 14 - c.measureText(note).width, foot);
    return canvas;
  };

  // A canvas as a PNG blob.
  const toBlob = (canvas) =>
    new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'),
    );
  // A file name made from the block's title.
  const fileName = (block) => {
    const sec = block.closest('section, .cod-sec'),
      head = block.querySelector('h3, .cod-q') || (sec ? sec.querySelector('h2') : null);
    return (
      ((head ? head.textContent : 'chart')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60) || 'chart') + '.png'
    );
  };
  // Shows a short message on a button, then restores its label.
  const flash = (btn, text) => {
    const old = btn.dataset.label;
    btn.textContent = text;
    setTimeout(() => {
      btn.textContent = old;
    }, 1600);
  };

  // Copying an image needs a secure context and the async clipboard. Sharing needs a device that can share
  // files. Buttons for what is missing are not shown.
  const canCopy = window.isSecureContext && navigator.clipboard && typeof window.ClipboardItem === 'function';
  let canShare = false;
  try {
    canShare =
      !!navigator.canShare &&
      navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }) &&
      matchMedia('(pointer: coarse)').matches;
  } catch (e) {
    canShare = false;
  }

  // What each button does. All three build the same image.
  const actions = {
    copy: async (block) => {
      const blob = card(block).then(toBlob);
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      } catch (e) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': await blob })]);
      }
      return 'Copied';
    },
    save: async (block) => {
      const url = URL.createObjectURL(await toBlob(await card(block))),
        a = document.createElement('a');
      a.href = url;
      a.download = fileName(block);
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return 'Saved';
    },
    share: async (block) => {
      const file = new File([await toBlob(await card(block))], fileName(block), { type: 'image/png' });
      await navigator.share({ files: [file] });
      return 'Shared';
    },
  };

  // Makes one share button for a block.
  const button = (block, kind, label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'share-btn';
    b.textContent = label;
    b.dataset.label = label;
    b.dataset.share = kind;
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        flash(b, await actions[kind](block));
      } catch (e) {
        if (!e || e.name !== 'AbortError') flash(b, 'Did not work');
      }
      b.disabled = false;
    });
    return b;
  };

  // Adds the buttons to every block that holds a chart or a result panel.
  const attach = () => {
    const seen = new Set();
    for (const el of document.querySelectorAll('[data-draw]')) {
      if (SKIP.has(el.dataset.draw)) continue;
      const block = el.closest('.cod-block, .cod-panel');
      if (!block || seen.has(block) || block.querySelector(':scope > .share')) continue;
      seen.add(block);
      const row = document.createElement('div');
      row.className = 'share';
      if (canCopy) row.append(button(block, 'copy', 'Copy image'));
      row.append(button(block, 'save', 'Save image'));
      if (canShare) row.append(button(block, 'share', 'Share'));
      block.classList.add('has-share');
      block.prepend(row);
    }
  };

  window.Share = { card, site: SITE };
  // The Report a problem link on the landing page. Hidden until SITE.report holds an https address.
  const link = document.getElementById('report-link');
  if (link && /^https:\/\//.test(SITE.report)) {
    link.href = SITE.report;
    link.hidden = false;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach);
  else attach();
})();
