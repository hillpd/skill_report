// The SKILL_REPORT wordmark as shapes. No font file is loaded and nothing is fetched.
// Letterforms are from JetBrains Mono ExtraBold (SIL Open Font License 1.1), converted to outlines.
(() => {
  const DATA = {
    width: 7200,
    cap: 730,
    height: 990,
    parts: [
      {
        d: 'M300 740Q223 740 166 714Q109 688 78 641Q47 594 47 530H197Q197 567 225.5 588.5Q254 610 303 610Q350 610 376.5 589Q403 568 403 531Q403 499 383 476Q363 453 327 445L253 428Q160 406 108.5 346.5Q57 287 57 201Q57 137 86.5 89.5Q116 42 170 16Q224 -10 298 -10Q410 -10 475.5 45.5Q541 101 541 195H391Q391 160 366.5 140Q342 120 296 120Q253 120 230 139.5Q207 159 207 195Q207 227 225.5 249.5Q244 272 278 280L356 298Q453 320 503 377.5Q553 435 553 524Q553 588 521.5 637Q490 686 433.5 713Q377 740 300 740ZM665 730V0H815V283H886L1006 0H1169L1019 349L1175 730H1010L886 421H815V730ZM1280 730V600H1425V130H1280V0H1720V130H1575V600H1720V730ZM1895 730V0H2045V590H2340V730ZM2495 730V0H2645V590H2940V730Z',
        accent: false,
      },
      { d: 'M3060 895V755H3540V895Z', accent: true },
      {
        d: 'M3665 730V0H3900Q3978 0 4035 27Q4092 54 4123.5 104Q4155 154 4155 222Q4155 293 4120.5 349Q4086 405 4027 430L4165 730H4002L3884 454H3814V730ZM3814 324H3900Q3950 324 3977.5 299Q4005 274 4005 229Q4005 182 3977.5 156Q3950 130 3900 130H3814ZM4280 730V0H4730V128H4427V292H4695V420H4427V602H4730V730ZM4866 730V0H5115Q5192 0 5249.5 29Q5307 58 5338.5 110Q5370 162 5370 232Q5370 301 5338 353.5Q5306 406 5249 435Q5192 464 5115 464H5016V730ZM5016 329H5115Q5163 329 5191.5 302.5Q5220 276 5220 232Q5220 188 5191.5 161.5Q5163 135 5115 135H5016ZM5700 740Q5627 740 5573 712.5Q5519 685 5489.5 635.5Q5460 586 5460 520V210Q5460 144 5489.5 94.5Q5519 45 5573 17.5Q5627 -10 5700 -10Q5774 -10 5827.5 17.5Q5881 45 5910.5 94.5Q5940 144 5940 210V520Q5940 586 5910.5 635.5Q5881 685 5827.5 712.5Q5774 740 5700 740ZM5700 610Q5745 610 5767.5 586.5Q5790 563 5790 520V210Q5790 166 5768 143Q5746 120 5700 120Q5654 120 5632 143Q5610 166 5610 210V520Q5610 563 5632.5 586.5Q5655 610 5700 610ZM6065 730V0H6300Q6378 0 6435 27Q6492 54 6523.5 104Q6555 154 6555 222Q6555 293 6520.5 349Q6486 405 6427 430L6565 730H6402L6284 454H6214V730ZM6214 324H6300Q6350 324 6377.5 299Q6405 274 6405 229Q6405 182 6377.5 156Q6350 130 6300 130H6214ZM6825 730V140H6640V0H7160V140H6975V730Z',
        accent: false,
      },
    ],
    mark: {
      width: 1200,
      parts: [
        {
          d: 'M300 740Q223 740 166 714Q109 688 78 641Q47 594 47 530H197Q197 567 225.5 588.5Q254 610 303 610Q350 610 376.5 589Q403 568 403 531Q403 499 383 476Q363 453 327 445L253 428Q160 406 108.5 346.5Q57 287 57 201Q57 137 86.5 89.5Q116 42 170 16Q224 -10 298 -10Q410 -10 475.5 45.5Q541 101 541 195H391Q391 160 366.5 140Q342 120 296 120Q253 120 230 139.5Q207 159 207 195Q207 227 225.5 249.5Q244 272 278 280L356 298Q453 320 503 377.5Q553 435 553 524Q553 588 521.5 637Q490 686 433.5 713Q377 740 300 740Z',
          accent: false,
        },
        { d: 'M660 895V755H1140V895Z', accent: true },
      ],
    },
  };
  const NS = 'http://www.w3.org/2000/svg';
  // kind: 'word' for SKILL_REPORT, 'mark' for S_. The underscore takes the accent color, the rest the text color.
  const svg = (kind) => {
    const src = kind === 'mark' ? DATA.mark : DATA,
      el = document.createElementNS(NS, 'svg');
    el.setAttribute('viewBox', '0 0 ' + src.width + ' ' + DATA.height);
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'Skill Report');
    el.setAttribute('class', 'brand-svg');
    for (const p of src.parts) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', p.d);
      path.setAttribute('class', p.accent ? 'brand-accent' : 'brand-ink');
      el.append(path);
    }
    return el;
  };
  // Draws the wordmark on a canvas with its cap height set to capPx. Returns the width it took.
  const draw = (ctx, x, y, capPx, ink, accent) => {
    const s = capPx / DATA.cap;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    for (const p of DATA.parts) {
      ctx.fillStyle = p.accent ? accent : ink;
      ctx.fill(new Path2D(p.d));
    }
    ctx.restore();
    return DATA.width * s;
  };
  const mount = () =>
    document.querySelectorAll('[data-brand]').forEach((el) => {
      if (!el.firstChild) el.append(svg(el.dataset.brand));
    });
  window.Brand = { svg, draw, width: (capPx) => (DATA.width * capPx) / DATA.cap };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
