type Hole = { p: number; r: number };

export function drawPaper(el: HTMLElement) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const kind = el.dataset.kind;
  const corner = 5;
  const r = kind === 'row' ? 2.8 : 3.25;
  const mobile = window.matchMedia('(max-width:639px)').matches;
  const edges: Hole[][] = [[], [], [], []];

  function holes(length: number, edge: number, spacing = 18) {
    const margin = kind === 'row' ? 14 : 20;
    if (length < margin * 2 + spacing) return;
    const count = Math.max(2, Math.round((length - 2 * margin) / spacing));
    for (let i = 0; i <= count; i++) {
      edges[edge].push({ p: margin + ((length - 2 * margin) * i) / count, r });
    }
  }

  function sideLarge(length: number, edge: number, center: number, radius: number) {
    edges[edge] = edges[edge].filter((o) => Math.abs(o.p - center) > radius + o.r + 8);
    edges[edge].push({ p: center, r: radius });
    edges[edge].sort((a, b) => a.p - b.p);
  }

  if (kind === 'hero') {
    for (let e = 0; e < 4; e++) holes(e % 2 === 0 ? w : h, e, mobile ? 16 : 18);
    const tear = el.querySelector('.tear') as HTMLElement | null;
    const cy = tear ? tear.offsetTop : h - (mobile ? 132 : 148);
    const radius = mobile ? 12 : 15;
    sideLarge(h, 1, cy, radius);
    sideLarge(h, 3, h - cy, radius);
  } else if (kind === 'step') {
    for (let e = 0; e < 4; e++) holes(e % 2 === 0 ? w : h, e, mobile ? 16 : 18);
    sideLarge(w, 0, w / 2, 12);
    sideLarge(w, 2, w / 2, 12);
  } else if (kind === 'row') {
    holes(h, 1, 16);
    holes(h, 3, 16);
    const rowTear = el.querySelector('.job-tear') as HTMLElement | null;
    const rowCenter =
      mobile && rowTear && getComputedStyle(rowTear).display !== 'none'
        ? rowTear.offsetTop + rowTear.offsetHeight / 2
        : h / 2;
    sideLarge(h, 1, rowCenter, 10);
    sideLarge(h, 3, h - rowCenter, 10);
  } else if (kind === 'panel') {
    holes(w, 0, 20);
    holes(w, 2, 20);
    const tear = el.querySelector('.side-tear') as HTMLElement | null;
    const cy = tear ? tear.offsetTop + 28 : h - 76;
    sideLarge(h, 1, cy, 11);
    sideLarge(h, 3, h - cy, 11);
  }

  const c = corner;
  let d = `M ${c} 0`;
  const ends = [
    [w - c, 0],
    [w, h - c],
    [c, h],
    [0, c],
  ];
  const corners = [
    `Q ${w} 0 ${w} ${c}`,
    `Q ${w} ${h} ${w - c} ${h}`,
    `Q 0 ${h} 0 ${h - c}`,
    `Q 0 0 ${c} 0`,
  ];
  const point = (e: number, p: number) =>
    e === 0 ? [p, 0] : e === 1 ? [w, p] : e === 2 ? [w - p, h] : [0, h - p];
  for (let e = 0; e < 4; e++) {
    for (const o of edges[e]) {
      const a = point(e, o.p - o.r);
      const b = point(e, o.p + o.r);
      d += ` L ${a[0].toFixed(2)} ${a[1].toFixed(2)}`;
      d += ` A ${o.r} ${o.r} 0 0 0 ${b[0].toFixed(2)} ${b[1].toFixed(2)}`;
    }
    d += ` L ${ends[e][0]} ${ends[e][1]} ${corners[e]}`;
  }
  d += ' Z';
  const svg = el.querySelector('.paper');
  const path = svg?.querySelector('path');
  if (!svg || !path) return;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  path.setAttribute('d', d);
}

export function drawAllPapers(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-kind]').forEach(drawPaper);
}
