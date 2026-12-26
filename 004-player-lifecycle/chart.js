// 年齢を横軸にした折れ線グラフ。series は { name, color, rows: [{ age, ... }], mark: ピークの年齢, label }
const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attributes, text) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  if (text !== undefined) el.textContent = text;
  return el;
}

function drawChart(container, series, metric) {
  const width = container.clientWidth || 340;
  const height = 230;
  const pad = { left: 36, right: 12, top: 18, bottom: 24 };
  const ages = series.flatMap((s) => s.rows.map((r) => r.age));
  const [minAge, maxAge] = [Math.min(18, ...ages), Math.max(36, ...ages)];
  const values = series.flatMap((s) => s.rows.map((r) => r[metric.key]));
  const low = Math.max(0, Math.floor((Math.min(...values) - metric.step / 2) / metric.step) * metric.step);
  const bottom = metric.fromZero ? 0 : low;
  const top = Math.ceil((Math.max(...values) + metric.step / 4) / metric.step) * metric.step || metric.step;
  const x = (age) => pad.left + ((age - minAge) / (maxAge - minAge)) * (width - pad.left - pad.right);
  const y = (value) => height - pad.bottom - ((value - bottom) / (top - bottom)) * (height - pad.top - pad.bottom);

  const chart = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `年齢ごとの${metric.label}` });
  const ticks = Math.round((top - bottom) / metric.step);
  const every = Math.ceil(ticks / 5);
  for (let i = 0; i <= ticks; i += every) {
    const value = bottom + i * metric.step;
    chart.append(
      svg('line', { x1: pad.left, x2: width - pad.right, y1: y(value), y2: y(value), class: 'grid' }),
      svg('text', { x: pad.left - 5, y: y(value) + 4, class: 'axis', 'text-anchor': 'end' }, metric.format(value)),
    );
  }
  for (let age = Math.ceil(minAge / 4) * 4; age <= maxAge; age += 4) {
    chart.append(svg('text', { x: x(age), y: height - 6, class: 'axis', 'text-anchor': 'middle' }, `${age}歳`));
  }
  const placed = []; // ピークの文字が重ならないようにする
  for (const s of series) {
    const points = s.rows.map((r) => `${x(r.age)},${y(r[metric.key])}`).join(' ');
    chart.append(svg('polyline', { points, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    const peak = s.rows.find((r) => r.age === s.mark(metric.key));
    if (!peak) continue;
    const text = s.label(peak);
    const half = text.length * 4.8 + 2;
    const [cx, cy] = [x(peak.age), y(peak[metric.key])];
    // 点の上、左、右、下の順に、ほかの文字と重ならない場所を探す
    const spots = [[cx, cy - 9], [cx - half - 8, cy + 4], [cx + half + 8, cy + 4], [cx, cy + 18], [cx, cy - 22]]
      .map(([sx, sy]) => ({ x: Math.min(width - pad.right - half, Math.max(pad.left + half, sx)), y: Math.max(10, sy), half }));
    const spot = spots.find((c) => !placed.some((q) => Math.abs(q.x - c.x) < q.half + half && Math.abs(q.y - c.y) < 12)) || spots[0];
    placed.push(spot);
    chart.append(
      svg('circle', { cx, cy, r: 4.5, fill: s.color, class: 'mark' }),
      svg('text', { x: spot.x, y: spot.y, class: 'peak-label', 'text-anchor': 'middle' }, text),
    );
  }

  // 指で触れた年齢の値を、下の欄に出す
  const cursor = svg('line', { y1: pad.top, y2: height - pad.bottom, class: 'cursor', visibility: 'hidden' });
  chart.append(cursor);
  const readout = document.createElement('div');
  readout.className = 'readout';
  readout.textContent = 'グラフに触れると、その年齢の値が出ます';
  const point = (event) => {
    const offset = event.clientX - chart.getBoundingClientRect().left;
    const age = Math.round(clamp(minAge + ((offset - pad.left) / (width - pad.left - pad.right)) * (maxAge - minAge), { min: minAge, max: maxAge }));
    cursor.setAttribute('x1', x(age));
    cursor.setAttribute('x2', x(age));
    cursor.setAttribute('visibility', 'visible');
    const parts = series.map((s) => {
      const row = s.rows.find((r) => r.age === age);
      const part = document.createElement('span');
      const dot = document.createElement('i');
      dot.style.background = s.color;
      part.append(dot, `${s.name} ${row ? metric.format(row[metric.key]) : '—'}`);
      return part;
    });
    readout.replaceChildren(`${age}歳`, ...parts);
  };
  chart.addEventListener('pointerdown', point);
  chart.addEventListener('pointermove', point);
  container.replaceChildren(chart, readout);
}
