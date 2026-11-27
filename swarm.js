(() => {
  'use strict';

  const root = document.documentElement;
  const skip = document.querySelector('.swarm-skip');
  const replay = document.querySelector('.swarm-replay');
  const main = document.querySelector('main');
  if (!skip || !replay || !main) return;

  const header = document.querySelector('body > header');
  const footer = document.querySelector('body > footer');
  const hero = main.querySelector('#hero [data-swarm-part="name"]')?.closest('#hero');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobileLayout = matchMedia('(max-width: 768px)');
  if (!hero && header) {
    header.dataset.swarmPart = 'header';
    for (const [selector, kind] of [
      ['.nav-logo', 'logo'], ['.nav-toggle', 'toggle'], ['.nav-links > li', 'nav']
    ]) {
      for (const element of header.querySelectorAll(selector)) element.dataset.swarmPart = kind;
    }
  }
  const parts = [...document.querySelectorAll('[data-swarm-part], [data-swarm-label]')];
  const part = id => parts.find(element => element.dataset.swarmPart === id);
  const group = id => parts.filter(element => element.dataset.swarmPart === id);
  const track = part('track');
  const job = (start, arrive, end, tool) => ({ start, arrive, end, ...tool });
  const scrollParts = [];
  const cardOwners = new Map();
  collectScrollParts(main);
  if (footer) collectScrollParts(footer);
  let activeRun;

  const point = (x, y) => ({ x, y });
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const smooth = t => t * t * (3 - 2 * t);
  const between = (a, b, t) => point(mix(a.x, b.x, t), mix(a.y, b.y, t));
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
  const openingPace = 1.1;
  const playbackRate = 1.05;

  function collectScrollParts(container, card = null) {
    for (const element of container.children) {
      if (element === hero || element.matches('[hidden], [aria-hidden="true"], script, style, template, noscript')) continue;
      let kind = element.dataset.swarmScroll || inferPart(element);
      if (card && kind === 'card') kind = '';
      if (kind) {
        element.dataset.swarmScroll = kind;
        scrollParts.push(element);
        if (card) cardOwners.set(element, card);
      }
      if (!kind || kind === 'card') collectScrollParts(element, kind === 'card' ? element : card);
    }
  }

  function inferPart(element) {
    if (element.matches('h1, h2, h3, h4, h5, h6')) return 'title';
    if (element.matches('article, figure, table, details, form, picture, img, video')) return 'card';
    if (element.matches('p, li, dt, dd, blockquote, pre, a, button, td, th, .project-tags')) return 'copy';
    if (!element.children.length && element.textContent.trim()) return 'copy';
    return '';
  }

  function travel(from, to, progress, bend) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const curve = Math.min(76, length * 0.28) * bend;
    const t = smooth(progress);
    const offset = 4 * t * (1 - t) * curve;
    const correction = progress > 0.7
      ? Math.sin((progress - 0.7) * Math.PI / 0.3) * Math.min(5, length * 0.045) * bend
      : 0;
    return point(
      mix(from.x, to.x, t) - dy / length * offset + dx / length * correction,
      mix(from.y, to.y, t) + dx / length * offset + dy / length * correction
    );
  }

  function reveal(element, clip) {
    element.dataset.swarmVisible = '';
    if (clip) element.style.setProperty('--swarm-clip', clip);
    else element.style.removeProperty('--swarm-clip');
  }

  function resetPart(element) {
    delete element.dataset.swarmVisible;
    element.style.removeProperty('--swarm-clip');
    element.style.removeProperty('--swarm-translate');
    if (element === track) clearTrackDrawing(element);
  }

  function rect(element) {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left, y: top, w: width, h: height };
  }

  function line(ctx, a, b) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  function selection(ctx, box) {
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    for (const x of [box.x, box.x + box.w]) {
      for (const y of [box.y, box.y + box.h]) {
        ctx.clearRect(x - 3, y - 3, 6, 6);
        ctx.strokeRect(x - 2.5, y - 2.5, 5, 5);
      }
    }
  }

  function guide(ctx, from, to) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([4, 5]);
    line(ctx, from, to);
    ctx.restore();
  }

  function drawCursor(ctx, worker, position, tool, width, height, shift, top) {
    const { x, y } = position;
    const edge = Math.min(x + 8, width + 8 - x, y + shift - top + 8, height + 8 - y - shift);
    const alpha = smooth(clamp(edge / 30, 0, 1));
    if (alpha === 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.strokeStyle = worker.color;
    ctx.fillStyle = worker.color;
    ctx.lineWidth = 1.25;

    if (tool === 'type') {
      line(ctx, point(x, y - 8), point(x, y + 8));
      line(ctx, point(x - 3, y - 8), point(x + 3, y - 8));
      line(ctx, point(x - 3, y + 8), point(x + 3, y + 8));
    } else if (tool === 'draw') {
      line(ctx, point(x - 6, y), point(x + 6, y));
      line(ctx, point(x, y - 6), point(x, y + 6));
    } else {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5, y + 17);
      ctx.lineTo(x + 9, y + 11);
      ctx.lineTo(x + 16, y + 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0d1117';
      ctx.stroke();
    }

    ctx.font = '600 11px monospace';
    const labelWidth = Math.ceil(ctx.measureText(worker.name).width) + 12;
    const labelX = clamp(x + 13, 4, width - labelWidth - 4);
    const labelY = clamp(y + shift + 12, top + 4, height - 23) - shift;
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(labelX, labelY, labelWidth, 19, 4);
      ctx.fill();
    } else {
      ctx.fillRect(labelX, labelY, labelWidth, 19);
    }
    ctx.fillStyle = '#0d1117';
    ctx.textBaseline = 'middle';
    ctx.fillText(worker.name, labelX + 6, labelY + 10);
    ctx.restore();
  }

  // Every tool couples its tip and guides to the same progress that reveals the DOM.
  function headerRule(element, width) {
    const { h } = rect(element);
    return {
      from: point(0, h - 1),
      to: point(width, h - 1),
      tool: 'draw',
      work(progress, ctx) {
        const x = width * progress;
        reveal(element, progress === 1 ? null : `inset(0 ${width - x}px 0 0)`);
        if (ctx) line(ctx, point(0, h - 1), point(x, h - 1));
        return point(x, h - 1);
      }
    };
  }

  function heroFrame(element, width, height, headerHeight, contentLeft, mobile) {
    const surface = rect(element);
    const y = headerHeight + 1;
    const from = point(1, y);
    const to = point(width - 1, height - 1);
    return {
      from,
      to,
      tool: 'draw',
      work(progress, ctx) {
        const tip = between(from, to, smooth(progress));
        element.style.setProperty('--swarm-grid', progress === 1
          ? 'none'
          : `inset(0 ${Math.max(0, surface.w - tip.x)}px ${Math.max(0, surface.h - tip.y)}px 0)`);
        if (ctx) {
          selection(ctx, { x: from.x, y, w: tip.x - from.x, h: tip.y - y });
          if (!mobile && tip.x > contentLeft) guide(ctx, point(contentLeft, y), point(contentLeft, tip.y));
        }
        return tip;
      }
    };
  }

  function glow(element, width) {
    const target = point(width * 0.5, rect(element).h * 0.35);
    return {
      from: target,
      to: target,
      tool: 'draw',
      work(progress, ctx) {
        const radius = 460 * smooth(progress);
        element.style.setProperty('--swarm-glow', progress === 1
          ? 'none'
          : `circle(${radius}px at 50% 35%)`);
        if (ctx) {
          ctx.save();
          ctx.globalAlpha = 0.5 * (1 - progress);
          ctx.beginPath();
          ctx.arc(target.x, target.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        return target;
      }
    };
  }

  function place(element, offset, mobile, onPlace) {
    const box = rect(element);
    const anchor = point(Math.min(box.w * 0.5, 28), box.h / 2);
    const from = point(box.x + anchor.x + offset.x, box.y + anchor.y + offset.y);
    const to = point(box.x + anchor.x, box.y + anchor.y);
    return {
      from,
      to,
      work(progress, ctx) {
        const settle = clamp(progress / 0.82, 0, 1);
        const remaining = 1 - smooth(settle);
        const dx = offset.x * remaining;
        const dy = offset.y * remaining;
        const moved = { ...box, x: box.x + dx, y: box.y + dy };
        if (progress === 1) {
          element.style.removeProperty('--swarm-translate');
          reveal(element);
          onPlace?.();
        } else {
          element.style.setProperty('--swarm-translate', `${dx}px ${dy}px`);
          const edge = (1 - smooth(clamp(progress / 0.64, 0, 1))) * 100;
          reveal(element, edge ? `inset(0 ${edge}% 0 0)` : null);
        }
        if (ctx) {
          selection(ctx, moved);
          if (!mobile && settle > 0.65) {
            guide(ctx, point(box.x, box.y - 14), point(box.x, box.y + box.h + 14));
          }
        }
        return point(moved.x + anchor.x, moved.y + anchor.y);
      }
    };
  }

  // Measure the existing glyphs once and clip the real element in reading order.
  function type(element) {
    if (!element) return null;
    const box = rect(element);
    const range = document.createRange();
    const textNodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const steps = [];
    let row;
    let ticks = 0;

    for (let text = textNodes.nextNode(); text; text = textNodes.nextNode()) {
      if (text.parentElement.closest('[hidden], [aria-hidden="true"]') || !text.data.trim()) continue;
      const glyphs = segmenter
        ? Array.from(segmenter.segment(text.data), ({ segment }) => segment)
        : Array.from(text.data);
      let offset = 0;
      for (const glyph of glyphs) {
        range.setStart(text, offset);
        offset += glyph.length;
        range.setEnd(text, offset);
        const mark = range.getBoundingClientRect();
        if (!mark.width || !mark.height) continue;
        const center = mark.top + mark.height / 2 - box.y;
        if (!row || Math.abs(row.center - center) > Math.max(2, mark.height * 0.35)) {
          if (row) {
            row.bottom = (row.center + center) / 2;
            ticks += 4;
          }
          row = { center, top: row?.bottom ?? 0, bottom: box.h };
        }
        ticks += /\s/u.test(glyph) ? 0.7 : 1;
        steps.push({ row, left: mark.left - box.x, right: mark.right - box.x, at: ticks });
        if (/[.!?]/u.test(glyph)) ticks += 0.9;
      }
    }
    if (!steps.length) return null;

    const first = steps[0];
    const last = steps.at(-1);
    const from = point(box.x + first.left, box.y + first.row.center);
    const to = point(box.x + last.right, box.y + last.row.center);
    const left = element.matches('li, blockquote') ? '-24px' : '0px';
    let shown = -1;
    return {
      from,
      to,
      glyphs: steps.length,
      tool: 'type',
      work(progress, ctx) {
        if (progress === 1) {
          reveal(element);
          return to;
        }
        const time = progress * (ticks + 1.5);
        let low = 0;
        let high = steps.length;
        while (low < high) {
          const middle = (low + high) >>> 1;
          if (steps[middle].at <= time) low = middle + 1;
          else high = middle;
        }
        if (low === 0) return from;
        const { row, right, at } = steps[low - 1];
        if (low !== shown) {
          const top = `${row.top}px`;
          const bottom = `${row.bottom}px`;
          const edge = `${right}px`;
          reveal(element, `polygon(${left} 0, 100% 0, 100% ${top}, ${edge} ${top}, ${edge} ${bottom}, ${left} ${bottom})`);
          shown = low;
        }
        const caret = point(box.x + right, box.y + row.center);
        const next = steps[low];
        if (next && next.row !== row) {
          const progress = clamp((time - at) / (next.at - at), 0, 1);
          return travel(caret, point(box.x + next.left, box.y + next.row.center), progress, 0.16);
        }
        if (ctx && next) {
          ctx.save();
          ctx.globalAlpha = 0.42;
          line(ctx, point(caret.x, box.y + row.top), point(caret.x, box.y + row.bottom));
          ctx.restore();
        }
        return caret;
      }
    };
  }

  function placeButton(element, offset, mobile) {
    const shell = place(element, offset, mobile);
    const label = type(element.querySelector('[data-swarm-label]'));
    if (!label) return shell;
    let placed = false;
    return {
      from: shell.from,
      to: label.to,
      tool: progress => progress >= 0.52 ? 'type' : null,
      work(progress, ctx) {
        if (progress < 0.42) return shell.work(progress / 0.42, ctx);
        if (!placed) {
          shell.work(1);
          placed = true;
        }
        if (progress < 0.52) return travel(shell.to, label.from, (progress - 0.42) / 0.1, 0.3);
        return label.work((progress - 0.52) / 0.48, ctx);
      }
    };
  }

  function clearTrackDrawing(element) {
    element.style.removeProperty('--swarm-track-dash');
    element.style.removeProperty('--swarm-track-details');
  }

  function drawTrack(element) {
    const path = element?.querySelector('#race-line[d]');
    if (!path) return null;
    const matrix = element.getScreenCTM();
    const length = path.getTotalLength();
    if (!matrix || !length) return null;

    const tipAt = distance => path.getPointAtLength(distance).matrixTransform(matrix);
    const start = tipAt(0);
    const paintEnd = 0.9;
    return {
      from: start,
      to: start,
      tool: 'draw',
      work(progress) {
        if (progress === 1) {
          clearTrackDrawing(element);
          reveal(element);
          return start;
        }

        // Paint the pavement first, then bring in the kerbs, runoff, and markings.
        const distance = length * Math.min(progress / paintEnd, 1);
        const details = clamp((progress - paintEnd) / (1 - paintEnd), 0, 1);
        element.style.setProperty('--swarm-track-dash', `${distance} ${length}`);
        element.style.setProperty('--swarm-track-details', details);
        reveal(element);
        return tipAt(distance);
      }
    };
  }

  function navTextJobs(mobile, firstStart, step) {
    const elements = mobile ? [part('toggle')] : group('nav');
    return elements.filter(Boolean).map((element, index) => {
      const start = firstStart + index * step;
      const tool = (!mobile && type(element)) || place(element, point(0, -16), mobile);
      return job(start, start + (index ? 0.08 : 0.13), start + step - 0.015, tool);
    });
  }

  function storyboard(width, height, mobile) {
    const name = part('name');
    const rule = headerRule(header, width);
    const frame = heroFrame(hero, width, height, rect(header).h, rect(name).x, mobile);
    const light = glow(hero, width);
    const logo = type(part('logo'));
    const terminal = place(part('terminal'), point(-15, -12), mobile, () => {
      document.dispatchEvent(new Event('swarm:terminal'));
    });
    const title = type(name);
    const role = type(part('role'));
    const intro = type(part('intro'));
    const car = place(part('car'), point(mobile ? 12 : 20, 12), mobile);
    const buttons = group('button').map((element, index) => {
      const start = mobile ? 2.50 + index * 0.41 : 2.82 + index * 0.50;
      const offset = point(index % 2 === 0 ? -20 : 24, mobile ? 18 : 25);
      return job(start, start + (index === 0 ? 0.19 : 0.12), start + (mobile ? 0.39 : 0.48),
        placeButton(element, offset, mobile));
    });
    const lanes = mobile ? [
      {
        name: 'Layout', color: '#65df8c', bend: 0.8,
        entry: point(-30, 72), exit: point(width + 40, height * 0.62), leave: 4.64, gone: 5,
        jobs: [
          ...[job(0, 0.22, 0.51, rule), job(0.52, 0.66, 0.91, logo),
            ...navTextJobs(true, 0.91, 0.35)].map(task => ({ ...task, fixed: true })),
          job(1.26, 1.48, 1.97, frame), job(1.99, 2.2, 2.49, light),
          ...buttons, job(4.15, 4.37, 4.62, car)
        ]
      },
      {
        name: 'Type', color: '#ffc777', bend: -0.8,
        entry: point(-30, height * 0.45), exit: point(-40, height * 0.65), leave: 3.75, gone: 4.31,
        jobs: [
          job(0.52, 0.87, 1.14, terminal), job(1.25, 1.5, 2.16, title),
          job(2.17, 2.33, 2.81, role), job(2.82, 2.98, 3.72, intro)
        ]
      }
    ] : [
      {
        name: 'Layout', color: '#65df8c', bend: 0.75,
        entry: point(-36, 120), exit: point(width + 42, height * 0.48), leave: 2.87, gone: 3.64,
        jobs: [job(0.07, 0.44, 1.5, frame), job(1.54, 2.1, 2.85, light)]
      },
      {
        name: 'Navigation', color: '#73ccff', bend: -0.75, fixed: true,
        entry: point(74, -34), exit: point(width * 0.87, -40), leave: 3.64, gone: 4.13,
        jobs: [job(0.02, 0.33, 0.86, rule), job(0.86, 1.23, 1.61, logo), ...navTextJobs(false, 1.61, 0.335)]
      },
      {
        name: 'Type', color: '#ffc777', bend: -1,
        entry: point(-36, height * 0.6), exit: point(-48, height * 0.38), leave: 4.69, gone: 5.26,
        jobs: [
          job(0.48, 0.98, 1.37, terminal), job(1.38, 1.67, 2.57, title),
          job(2.58, 2.81, 3.48, role), job(3.49, 3.7, 4.65, intro)
        ]
      },
      {
        name: 'Components', color: '#c3a6ff', bend: 0.9,
        entry: point(width * 0.49, height + 32), exit: point(width + 55, height * 0.84),
        leave: 5.91, gone: 6.5,
        jobs: [...buttons, job(4.82, 5.19, 5.89, car)]
      }
    ];

    const pavement = drawTrack(track);
    if (pavement) {
      const draw = mobile ? job(2.49, 2.79, 4.29, pavement) : job(3.48, 3.75, 5.13, pavement);
      lanes.push({
        name: 'Track', color: '#72d9c2', bend: -0.85,
        entry: point(width + 34, draw.from.y + 55), exit: point(width + 40, draw.to.y - 40),
        leave: draw.end, gone: draw.end + 0.44, jobs: [draw]
      });
    }

    return lanes.map(worker => ({ ...worker, index: 0 }));
  }

  function openingStoryboard(width, height, mobile) {
    if (hero) return {
      workers: storyboard(width, height, mobile),
      duration: mobile ? 5 : 6.5
    };
    if (!header) return { workers: [], duration: 0 };

    const logo = part('logo');
    const jobs = [job(0, 0.17, 0.52, headerRule(header, width))];
    if (logo) jobs.push(job(0.52, 0.66, 0.88, type(logo) || place(logo, point(-12, 0), mobile)));
    jobs.push(...navTextJobs(mobile, jobs.at(-1).end, mobile ? 0.32 : 0.28));
    const leave = jobs.at(-1).end;
    return {
      duration: leave + 0.26,
      workers: [{
        name: 'Navigation', color: '#73ccff', bend: -0.75, index: 0, fixed: true,
        entry: point(44, -28), exit: point(width + 36, 41),
        leave, gone: leave + 0.26, jobs
      }]
    };
  }

  function drawScrollPart(box, element) {
    const card = element.dataset.swarmScroll === 'card';
    const from = point(box.x, box.y + (card ? 0 : box.h / 2));
    const to = point(box.x + box.w, card ? box.y + box.h : from.y);

    return {
      from,
      to,
      tool: 'draw',
      work(progress, ctx) {
        const tip = between(from, to, smooth(progress));
        const right = Math.max(0, box.x + box.w - tip.x);
        const bottom = card ? Math.max(0, box.y + box.h - tip.y) : 0;
        reveal(element, progress === 1 ? null : `inset(0 ${right}px ${bottom}px 0)`);
        if (ctx && card) selection(ctx, { x: box.x, y: box.y, w: tip.x - box.x, h: tip.y - box.y });
        if (ctx && !card) guide(ctx, from, tip);
        return tip;
      }
    };
  }

  function scrollStoryboard(entries, width, height, top, mobile, onBuilt) {
    const lanes = [
      { name: 'Type', color: '#ffc777', bend: -0.85, side: -1, jobs: [], index: 0 },
      { name: 'Layout', color: '#65df8c', bend: 0.8, side: 1, jobs: [], index: 0 }
    ];
    if (!mobile) {
      lanes.push(
        { name: 'Components', color: '#c3a6ff', bend: -0.7, side: 1, jobs: [], index: 0 },
        { name: 'Details', color: '#ff9dad', bend: 0.66, side: -1, jobs: [], index: 0 }
      );
    }

    const groups = new Map();
    for (const entry of entries) {
      const key = cardOwners.get(entry.element) || entry.element;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }

    const nextStart = lane => lane.jobs.at(-1)?.end ?? 0;
    for (const [key, group] of groups) {
      const card = key.dataset.swarmScroll === 'card';
      const worker = !card && key.dataset.swarmScroll === 'title'
        ? lanes[0]
        : lanes.reduce((first, next) => nextStart(first) <= nextStart(next) ? first : next);
      const tasks = group.map(entry => {
        const { element, box } = entry;
        const text = element.dataset.swarmScroll === 'card' ? null : type(element);
        const tool = text || drawScrollPart(box, element);
        const work = text ? clamp(0.18 + text.glyphs / 100, 0.27, 1.18) : 0.39;
        return { ...entry, ...tool, workSeconds: work };
      });
      // Let short labels breathe and bound the time it takes to read a dense card.
      const textTime = tasks.reduce((sum, task) => sum + (task.glyphs ? task.workSeconds : 0), 0);
      const textScale = textTime > 0 ? Math.min(1, (mobile ? 2.2 : 2.4) / textTime) : 1;

      for (const task of tasks) {
        const start = nextStart(worker);
        const last = worker.jobs.at(-1);
        const distance = last ? Math.hypot(task.from.x - last.to.x, task.from.y - last.to.y) : 0;
        const arrive = start + (last ? clamp(distance / (card ? 1900 : 1400), 0.06, card ? 0.12 : 0.24) : 0.24);
        const end = arrive + task.workSeconds * (task.glyphs ? textScale : 1);
        worker.jobs.push({
          ...task, start, arrive, end,
          work(progress, ctx) {
            const tip = task.work(progress, ctx);
            if (progress === 1) onBuilt(task.element);
            return tip;
          }
        });
      }
    }

    const workers = lanes.filter(lane => lane.jobs.length);
    for (const worker of workers) {
      const first = worker.jobs[0];
      const last = worker.jobs.at(-1);
      const edge = worker.side < 0 ? -36 : width + 38;
      worker.entry = point(edge, clamp(first.from.y - 30, top + 8, height - 14));
      worker.exit = point(edge, clamp(last.to.y + 28, top + 8, height - 14));
      worker.leave = last.end;
      worker.gone = last.end + 0.34;
    }
    return { workers, duration: Math.max(...workers.map(worker => worker.gone)) };
  }

  function drawWorker(ctx, worker, seconds, width, height, shift = 0, top = 0) {
    const jobs = worker.jobs;
    let current = jobs[worker.index];
    while (current && (current.cancelled || seconds >= current.end)) {
      if (!current.cancelled) {
        current.work(1);
        worker.lastDone = current;
      }
      current = jobs[++worker.index];
    }

    const previous = worker.lastDone;
    if (!current && (seconds >= worker.gone || !previous)) return;
    if (current && seconds < current.start && !previous) return;
    const offsetFor = task => (task?.fixed ?? worker.fixed) ? 0 : shift;
    const task = current || previous;
    const offset = offsetFor(task);
    const edge = (task.fixed ?? worker.fixed) ? 0 : top;
    const origin = previous
      ? point(previous.to.x, previous.to.y + offsetFor(previous) - offset)
      : worker.entry;

    ctx.save();
    if (edge) {
      ctx.beginPath();
      ctx.rect(0, edge, width, height - edge);
      ctx.clip();
    }
    ctx.translate(0, offset);
    ctx.strokeStyle = worker.color;
    ctx.lineWidth = 1;

    let tip;
    let tool;
    if (!current) {
      const progress = clamp((seconds - worker.leave) / (worker.gone - worker.leave), 0, 1);
      tip = travel(origin, worker.exit, progress, worker.bend);
    } else if (seconds >= current.arrive) {
      const progress = (seconds - current.arrive) / (current.end - current.arrive);
      tip = current.work(progress, ctx);
      tool = typeof current.tool === 'function' ? current.tool(progress) : current.tool;
    } else {
      const progress = clamp((seconds - current.start) / (current.arrive - current.start), 0, 1);
      tip = travel(origin, current.from, progress, worker.bend);
    }
    drawCursor(ctx, worker, tip, tool, width, height, offset, edge);
    ctx.restore();
  }

  function start(fromReplay) {
    if (activeRun || document.hidden || reducedMotion.matches) return;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      document.dispatchEvent(new Event('swarm:ready'));
      return;
    }

    const listeners = new AbortController();
    const { signal } = listeners;
    const remaining = new Set(scrollParts);
    let frameId;
    let openingDeadline;
    let waveDeadline;
    let opening;
    let wave;
    let scannedAt;
    const run = { finish };
    activeRun = run;

    function finish() {
      if (activeRun !== run) return;
      const needsHandoff = root.dataset.swarm !== 'scroll';
      activeRun = undefined;
      cancelAnimationFrame(frameId);
      clearTimeout(openingDeadline);
      clearTimeout(waveDeadline);
      listeners.abort();
      canvas.remove();
      delete root.dataset.swarm;
      for (const element of [...parts, ...scrollParts]) resetPart(element);
      hero?.style.removeProperty('--swarm-grid');
      hero?.style.removeProperty('--swarm-glow');
      if (document.activeElement === skip) {
        const target = document.querySelector('.nav-logo') || replay;
        target.focus({ preventScroll: true });
      }
      if (needsHandoff) document.dispatchEvent(new Event('swarm:end'));
    }

    function finishOpening() {
      if (!opening) return;
      opening = undefined;
      clearTimeout(openingDeadline);
      scannedAt = undefined;
      root.dataset.swarm = 'scroll';
      parts.forEach(resetPart);
      hero?.style.removeProperty('--swarm-grid');
      hero?.style.removeProperty('--swarm-glow');
      document.dispatchEvent(new Event('swarm:end'));
    }

    function complete(element) {
      reveal(element);
      remaining.delete(element);
    }

    function endWave() {
      clearTimeout(waveDeadline);
      wave = undefined;
      scannedAt = undefined;
    }

    try {
      const mobile = mobileLayout.matches;
      const width = root.clientWidth;
      let height = window.innerHeight;
      const top = header && getComputedStyle(header).position === 'fixed' ? rect(header).h : 0;
      const scale = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
      root.dataset.swarm = 'building';
      openingDeadline = setTimeout(finish, 8500);
      document.dispatchEvent(new Event('swarm:ready'));
      document.dispatchEvent(new Event('swarm:start'));

      if (fromReplay) window.scrollTo({ top: 0, behavior: 'instant' });
      opening = {
        ...openingStoryboard(width, height, mobile),
        origin: window.scrollY,
        updated: performance.now(),
        time: 0,
        speed: 1
      };
      canvas.className = 'swarm-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      function sizeCanvas() {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        ctx.scale(scale, scale);
      }
      sizeCanvas();
      document.body.append(canvas);

      if (fromReplay) skip.focus({ preventScroll: true });
      else if (window.scrollY > 2 || location.hash) finishOpening();
      skip.addEventListener('click', finish, { signal });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          finish();
        }
      }, { signal });
      document.addEventListener('focusin', event => {
        const target = event.target;
        if (target.closest('[data-swarm-part]')) finishOpening();
        for (let part = target.closest('[data-swarm-scroll]'); part; part = cardOwners.get(part)) {
          if (!remaining.has(part)) continue;
          complete(part);
          const job = wave?.jobs.find(entry => entry.element === part);
          if (job) job.cancelled = true;
          requestFrame();
        }
      }, { signal });
      function releaseOpeningForControl(event) {
        const control = event.target.closest('a, button');
        if (control && control !== skip && control !== replay) finishOpening();
      }
      document.addEventListener('pointerdown', releaseOpeningForControl, { capture: true, signal });
      document.addEventListener('click', releaseOpeningForControl, { capture: true, signal });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) finish();
      }, { signal });
      window.addEventListener('scroll', requestFrame, { passive: true, signal });
      window.addEventListener('resize', () => {
        if (root.clientWidth !== width) {
          finish();
          return;
        }
        if (height === window.innerHeight) return;
        // Phone browser chrome can change the viewport height during ordinary scrolling.
        height = window.innerHeight;
        scannedAt = undefined;
        sizeCanvas();
        requestFrame();
      }, { passive: true, signal });
      for (const event of ['orientationchange', 'pagehide']) {
        window.addEventListener(event, finish, { passive: true, signal });
      }

      function requestFrame() {
        if (activeRun === run && frameId === undefined) frameId = requestAnimationFrame(frame);
      }

      function updateWave(now, scroll) {
        // Adjust the stored job positions by the scroll delta.
        if (wave) {
          const shift = wave.origin - scroll;
          const section = wave.section.getBoundingClientRect();
          const sectionLeft = section.bottom <= top || section.top >= height;
          let leftViewport = false;
          for (const job of wave.jobs) {
            if (job.cancelled || !remaining.has(job.element)) continue;
            const { y, h } = job.box;
            if (y + h + shift <= top) complete(job.element);
            else if (y + shift >= height) resetPart(job.element);
            // Keep already visible work in the new section from restarting.
            else if (sectionLeft && job.element.hasAttribute('data-swarm-visible')) complete(job.element);
            else continue;
            job.cancelled = true;
            leftViewport = true;
          }
          if (sectionLeft || (leftViewport && wave.jobs.every(job => job.cancelled || !remaining.has(job.element)))) endWave();
        }
        const entries = [];
        const groups = new Set();
        const shells = new Set();
        const limit = mobile ? 4 : 7;
        for (const element of remaining) {
          const box = rect(element);
          if (box.y + box.h <= top) {
            complete(element);
            continue;
          }
          // Release passed content even if another part of the active wave is still visible.
          if (wave) continue;
          const owner = cardOwners.get(element);
          const key = owner || element;
          const hasShell = !owner || !remaining.has(owner) || shells.has(owner);
          const exposed = Math.min(height, box.y + box.h) - Math.max(top, box.y);
          if (hasShell && exposed >= Math.min(24, box.h / 2) && (groups.has(key) || groups.size < limit)) {
            groups.add(key);
            if (!owner) shells.add(element);
            entries.push({ element, box });
          }
        }

        if (wave) return;
        if (!entries.length) {
          if (!opening) {
            canvas.remove();
            if (!remaining.size) finish();
          }
          return;
        }

        const { workers, duration } = scrollStoryboard(entries, width, height, top, mobile, element => {
          remaining.delete(element);
        });
        const lead = entries[0].element;
        wave = {
          workers, duration, origin: scroll, start: Math.max(now, performance.now()),
          section: lead.closest('section, article') || lead,
          jobs: workers.flatMap(worker => worker.jobs)
        };
        waveDeadline = setTimeout(finish, Math.max(2100, duration * 1000 + 750));
        if (!canvas.isConnected) document.body.append(canvas);
      }

      function frame(now) {
        frameId = undefined;
        try {
          ctx.clearRect(0, 0, width, height);
          const scroll = window.scrollY;
          if (opening && hero && scroll > opening.origin && scroll !== scannedAt && hero.getBoundingClientRect().bottom <= top) {
            finishOpening();
          }
          if (opening) {
            const shift = opening.origin - scroll;
            const delta = Math.max(0, (now - opening.updated) / 1000);
            const speed = 1 + clamp((Math.abs(shift) - 30) / 230, 0, 1) * 2.4;
            opening.speed = mix(opening.speed, speed, clamp(delta * 9, 0, 1));
            opening.updated = now;
            opening.time += delta * opening.speed * playbackRate / openingPace;
            if (opening.time < opening.duration) {
              for (const worker of opening.workers) {
                drawWorker(ctx, worker, opening.time, width, height, shift, shift ? top : 0);
              }
            } else finishOpening();
          }

          if ((!opening || !hero || scroll !== opening.origin) && scroll !== scannedAt) {
            scannedAt = scroll;
            updateWave(now, scroll);
          }
          if (wave) {
            const seconds = Math.max(0, (now - wave.start) / 1000) * playbackRate;
            for (const worker of wave.workers) {
              drawWorker(ctx, worker, seconds, width, height, wave.origin - scroll, top);
            }
            if (seconds >= wave.duration) endWave();
            requestFrame();
          } else if (opening) requestFrame();
        } catch {
          finish();
        }
      }
      requestFrame();
    } catch {
      finish();
    }
  }

  const supported = CSS.supports('clip-path', 'polygon(0 0, 100% 0, 100% 100%)') &&
    getComputedStyle(root).getPropertyValue('--swarm-ready').trim() === '1';
  if (!supported) {
    document.dispatchEvent(new Event('swarm:ready'));
    return;
  }

  function updateMotion() {
    replay.hidden = reducedMotion.matches;
    if (reducedMotion.matches) activeRun?.finish();
  }
  reducedMotion.addEventListener('change', updateMotion);
  replay.addEventListener('click', () => {
    activeRun?.finish();
    start(true);
  });
  updateMotion();
  if (root.dataset.swarm === 'pending') start(false);
})();
