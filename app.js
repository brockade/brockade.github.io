const $ = (id) => document.getElementById(id);
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const escape = (text) => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const texture = ([id]) => `<img class="texture" src="assets/blocks/${id}.png" alt="" draggable="false">`;
const wrap = h => ((h % 360) + 360) % 360;
const arc = (h, center) => wrap(h - center + 180) - 180;
const readState = () => { try { return JSON.parse(localStorage.getItem('blockhue-v1')) || {}; } catch { return {}; } };
const save = () => { try { localStorage.setItem('blockhue-v1', JSON.stringify({anchor: anchor[0], end: end[0], palette, axis, mode, radius: radii.nearby, bridgeRadius: radii.bridge, scale, custom})); } catch {} };
const saved = readState();
const radii = {nearby: Number.isFinite(saved.radius) ? saved.radius : 35, bridge: Number.isFinite(saved.bridgeRadius) ? saved.bridgeRadius : 12};
let blocks, byId, anchor, end, palette, axis = saved.axis === 4 ? 4 : 3, mode = saved.mode === 'bridge' ? 'bridge' : 'nearby', pickerMode, toastTimer;
const inBridge = () => mode === 'bridge';
let scale = ['fit', 'custom'].includes(saved.scale) ? saved.scale : 'default';
let custom = saved.custom && typeof saved.custom === 'object' ? saved.custom : {};
let viewport;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const rounded = n => Math.round(n * 10) / 10;
const fitRange = (values, maxSpan) => {
  const low = Math.min(...values), high = Math.max(...values);
  const width = high - low;
  return [(low + high) / 2, Math.min(maxSpan, Math.max(8, width + Math.max(4, width * 0.22)))];
};
const scaleFields = {'h-center': ['hCenter', 0, 359.9], 'h-span': ['hSpan', 8, 360], 'y-center': ['yCenter', 0, 100], 'y-span': ['ySpan', 8, 100]};
const customKey = key => key.startsWith('y') ? `${key}${axis}` : key;
const isDecoration = id => /(?:_bud$|_cluster$|_pane$|candle|command_block|_torch|_sapling|_tulip|_orchid|allium|_roots|_banner|_button|_pressure_plate|_carpet|_rail|_flower|_petals|_fungus|_sprouts|_coral(?:_fan|_wall_fan)?$|_lantern|_door|_sign|_bed)/.test(id);
const distance = b => Math.hypot(arc(b[2], anchor[2]) / 2, b[3] - anchor[3], b[4] - anchor[4]);
function bridgeGeometry() {
  const hueDelta = arc(end[2], anchor[2]);
  const center = anchor[2] + hueDelta / 2;
  const vector = [hueDelta / 2, end[3] - anchor[3], end[4] - anchor[4]];
  const squared = vector.reduce((sum, n) => sum + n * n, 0);
  function match(b) {
    const along = arc(b[2], center) / 2 + vector[0] / 2;
    const s = b[3] - anchor[3], v = b[4] - anchor[4];
    let best = [b, Infinity, 0];
    // Test adjacent hue wraps so a bridge near 0° stays continuous.
    for (const h of [along, along - 180, along + 180]) {
      const t = squared ? (h * vector[0] + s * vector[1] + v * vector[2]) / squared : 0;
      if (t < 0 || t > 1) continue;
      const d = Math.hypot(h - t * vector[0], s - t * vector[1], v - t * vector[2]);
      if (d < best[1]) best = [b, d, t];
    }
    return best;
  }
  return {center, hueDelta, match, length: Math.sqrt(squared)};
}
function notify(text) { clearTimeout(toastTimer); $('toast').textContent = text; toastTimer = setTimeout(() => $('toast').textContent = '', 2400); }
function add(id) { if (palette.includes(id)) return; palette.push(id); renderPalette(); renderMatches(); save(); notify(`${byId.get(id)[1]} added to palette`); }
function setEndpoint(id, which) {
  if (which === 'end') end = byId.get(id);
  else { if (id === end[0]) end = anchor; anchor = byId.get(id); }
  render(); save();
}
function setMode(next) { mode = next; render(); save(); }
function highlight(id, on) { for (const el of document.querySelectorAll(`[data-block="${id}"]`)) el.classList.toggle('highlight', on); }
function renderAnchor() {
  const bridge = inBridge();
  const stats = b => `<span><b>HUE</b>${Math.round(b[2]) % 360}°</span><span><b>SAT</b>${Math.round(b[3])}%</span><span><b>VAL</b>${Math.round(b[4])}%</span>`;
  const picker = (b, label) => `${texture(b)}<span><strong>${escape(b[1])}</strong><small>${label}</small></span>${icon('chevron')}`;
  $('picker').innerHTML = picker(anchor, bridge ? 'A · Change first block' : 'Change starting block');
  $('stats').innerHTML = stats(anchor);
  $('bridge-end').hidden = !bridge;
  $('anchor-title').textContent = bridge ? 'Bridge Endpoints' : 'Starting Block';
  if (bridge) {
    $('end-picker').innerHTML = picker(end, 'B · Change second block');
    $('end-stats').innerHTML = stats(end);
    $('bridge-distance').textContent = bridgeGeometry().length.toFixed(1);
  }
  for (const key of ['nearby', 'bridge']) {
    $(`${key}-mode`).classList.toggle('active', mode === key);
    $(`${key}-mode`).setAttribute('aria-pressed', mode === key);
  }
  $('chart-description').textContent = bridge ? 'Find blocks that follow a color transition from A to B.' : 'Explore blocks by their position in HSV color space.';
  $('radius-label').textContent = bridge ? 'Bridge tolerance' : 'Match radius';
  $('radius').min = bridge ? 1 : 5;
  $('radius').max = bridge ? 45 : 65;
  $('radius').value = radii[mode];
  $('legend').innerHTML = bridge ? '<span><i class="anchor-dot"></i>Block A</span><span><i class="end-dot"></i>Block B</span><span><i class="near-dot"></i>Bridge matches</span>' : '<span><i class="anchor-dot"></i>Starting block</span><span><i class="near-dot"></i>Nearby blocks</span>'; 
}
let nearby = [];
function renderChart() {
  const limit = +$('radius').value;
  $('radius-value').textContent = limit;
  const bridge = inBridge() ? bridgeGeometry() : null;
  nearby = blocks.filter(b => b !== anchor && (!bridge || b !== end) && !isDecoration(b[0]))
    .map(bridge ? bridge.match : b => [b, distance(b)])
    .filter(([, d]) => d <= limit).sort((a, b) => a[1] - b[1]);
  const base = bridge ? bridge.center : Math.round(anchor[2] / 10) * 10;
  const unwrap = h => base + arc(h, base);
  let hCenter = base, hSpan = Math.min(360, Math.max(bridge ? 60 : 120, Math.ceil(((bridge ? Math.abs(bridge.hueDelta) / 2 : 0) + limit * 2 + 6) / 10) * 20));
  let yCenter = 50, ySpan = 100;
  if (scale === 'fit') {
    const shown = [anchor, ...(bridge ? [end] : []), ...nearby.map(([b]) => b)];
    [hCenter, hSpan] = fitRange(shown.map(b => unwrap(b[2])), 360);
    [yCenter, ySpan] = fitRange(shown.map(b => b[axis]), 100);
  } else if (scale === 'custom') {
    hCenter = custom.hCenter ?? wrap(base);
    hSpan = custom.hSpan ?? hSpan;
    yCenter = custom[`yCenter${axis}`] ?? yCenter;
    ySpan = custom[`ySpan${axis}`] ?? ySpan;
  }
  viewport = {hCenter: wrap(hCenter), hSpan, yCenter, ySpan};
  const plotHue = h => 50 + (h - hCenter) * 100 / hSpan;
  const x = b => plotHue(scale === 'custom' ? hCenter + arc(b[2], hCenter) : unwrap(b[2]));
  const y = b => 50 - (b[axis] - yCenter) * 100 / ySpan;
  const inView = b => x(b) >= 0 && x(b) <= 100 && y(b) >= 0 && y(b) <= 100;
  const hueAt = i => wrap(hCenter - hSpan / 2 + i * hSpan / 8);
  const hueStops = Array.from({length: 9}, (_, i) => `hsl(${hueAt(i)} 74% 66%)`);
  $('plot').style.setProperty('--hue-strip', `linear-gradient(90deg, ${hueStops.join(',')})`);
  $('xticks').innerHTML = Array.from({length:9}, (_, i) => `<span style="left:${i * 12.5}%">${rounded(hueAt(i)) % 360}°</span>`).join('');
  $('yticks').innerHTML = Array.from({length:5}, (_, i) => {
    const value = rounded(yCenter + ySpan / 2 - i * ySpan / 4);
    return value < 0 || value > 100 ? '' : `<span style="top:${i * 25}%">${value}%</span>`;
  }).join('');
  $('ytitle').textContent = axis === 3 ? 'SATURATION' : 'VALUE';
  renderScaleControls();
  for (const [id, v] of [['sat',3],['val',4]]) { $(id).classList.toggle('active', axis === v); $(id).setAttribute('aria-pressed', axis === v); }
  const overlap = bridge && Math.abs(x(anchor) - x(end)) < 6 && Math.abs(y(anchor) - y(end)) < 11;
  const point = (b, endpoint = '') => {
    const label = endpoint === 'end' ? 'Block B' : bridge ? 'Block A' : 'Starting block';
    const left = overlap && endpoint ? `calc(${x(b)}% ${endpoint === 'end' ? '+' : '-'} 19px)` : `${x(b)}%`;
    return `<button class="point${endpoint ? ' anchor' : ''}${endpoint === 'end' ? ' end-point' : ''}" data-block="${b[0]}" ${bridge && endpoint ? `data-endpoint="${endpoint === 'end' ? 'B' : 'A'}"` : ''} style="left:${left};top:${y(b)}%" aria-label="${escape(endpoint ? `Change ${label.toLowerCase()}: ${b[1]}` : `Add ${b[1]} to palette`)}">${texture(b)}<span class="tip">${escape(b[1])}${endpoint ? ` · ${label}` : ''}</span></button>`;
  };
  const lineStart = scale === 'custom' ? hCenter + arc(anchor[2], hCenter) : unwrap(anchor[2]);
  const guides = bridge
    ? `<svg class="bridge-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${(scale === 'custom' ? [-360, 0, 360] : [0]).map(offset => `<line x1="${plotHue(lineStart + offset)}" y1="${y(anchor)}" x2="${plotHue(lineStart + offset + bridge.hueDelta)}" y2="${y(end)}" vector-effect="non-scaling-stroke"/>`).join('')}</svg>`
    : `${y(anchor) >= 0 && y(anchor) <= 100 ? `<div class="guide-x" style="top:${y(anchor)}%"></div>` : ''}${x(anchor) >= 0 && x(anchor) <= 100 ? `<div class="guide-y" style="left:${x(anchor)}%"></div>` : ''}`;
  const markers = nearby.filter(([b]) => inView(b)).reverse().map(([b]) => point(b));
  if (inView(anchor)) markers.push(point(anchor,'anchor'));
  if (bridge && inView(end)) markers.push(point(end,'end'));
  const empty = markers.length ? '' : '<span class="plot-empty">No blocks in this view. Try Fit blocks.</span>';
  $('plot').innerHTML = `<div class="grid"></div>${guides}${markers.join('')}${empty}`;
  for (const el of $('plot').querySelectorAll('button')) { const id = el.dataset.block; el.onclick = () => id === anchor[0] ? openPicker('anchor') : bridge && id === end[0] ? openPicker('end') : add(id); el.onpointerenter = () => highlight(id,true); el.onpointerleave = () => highlight(id,false); }
}
function renderScaleControls() {
  for (const key of ['default', 'fit', 'custom']) {
    $(`scale-${key}`).classList.toggle('active', scale === key);
    $(`scale-${key}`).setAttribute('aria-pressed', scale === key);
  }
  $('scale-fields').hidden = scale !== 'custom';
  if (scale !== 'custom') return;
  const vertical = axis === 3 ? 'Saturation' : 'Value';
  $('y-center-label').textContent = `${vertical} center (%)`;
  $('y-span-label').textContent = `${vertical} span (%)`;
  for (const [id, [key, min, max]] of Object.entries(scaleFields)) $(id).value = clamp(rounded(viewport[key]), min, max);
}
function setScale(next) {
  if (next === 'custom' && scale !== 'custom') {
    // Seed manual adjustments from the current view without losing earlier edits.
    for (const [key, min, max] of Object.values(scaleFields)) custom[customKey(key)] ??= clamp(rounded(viewport[key]), min, max);
  }
  scale = next; renderChart(); save();
}
function renderMatches() {
  const bridge = inBridge();
  $('matches-title').textContent = bridge ? 'Bridge Matches' : 'Nearby Blocks';
  $('matches-description').textContent = bridge ? 'Closest to the A → B path in HSV.' : 'Closest color matches first.';
  $('count').textContent = `${nearby.length} ${nearby.length === 1 ? 'match' : 'matches'}`;
  const scroll = $('matches').scrollTop;
  $('matches').innerHTML = nearby.length ? nearby.map(([b, d, t]) => {
    const added = palette.includes(b[0]);
    return `<div class="row" data-block="${b[0]}">${texture(b)}<span class="row-info"><strong>${escape(b[1])}</strong><small>${bridge ? `${d.toFixed(1)} off path · ${Math.round(t * 100)}% toward B` : `${d.toFixed(1)} distance`}</small></span><button class="icon-button" ${added ? 'disabled' : ''} aria-label="${escape(added ? `${b[1]} already in palette` : `Add ${b[1]} to palette`)}">${icon(added ? 'check' : 'plus')}</button></div>`;
  }).join('') : `<div class="empty-message">No matches. Increase the ${bridge ? 'bridge tolerance' : 'match radius'} to explore more colors.</div>`;
  $('matches').scrollTop = scroll;
  for (const row of $('matches').querySelectorAll('.row')) { const id = row.dataset.block; row.onpointerenter = () => highlight(id,true); row.onpointerleave = () => highlight(id,false); row.querySelector('button').onclick = () => add(id); }
}
function renderPalette() {
  $('palette-count').textContent = `${palette.length} ${palette.length === 1 ? 'block' : 'blocks'}`;
  $('copy-btn').disabled = !palette.length;
  $('palette').innerHTML = palette.map(id => { const b = byId.get(id); return `<div class="swatch">${texture(b)}<div><strong title="${escape(b[1])}">${escape(b[1])}</strong><small>#${b[5].toUpperCase()}</small></div><button class="icon-button" data-remove="${id}" aria-label="${escape(`Remove ${b[1]}`)}">${icon('close')}</button></div>`; }).join('') + Array.from({length:Math.max(1,5-palette.length)}, () => `<button class="swatch empty">${icon('plus')} Add block</button>`).join('');
  for (const el of $('palette').querySelectorAll('[data-remove]')) el.onclick = () => { palette = palette.filter(id => id !== el.dataset.remove); renderPalette(); renderMatches(); save(); };
  for (const el of $('palette').querySelectorAll('.empty')) el.onclick = () => openPicker('palette');
}
function render() { renderAnchor(); renderChart(); renderMatches(); renderPalette(); }
function openPicker(which) { pickerMode = which; $('dialog-title').textContent = which === 'end' ? 'Choose block B' : which === 'anchor' ? (inBridge() ? 'Choose block A' : 'Choose a starting block') : 'Add a block to your palette'; $('query').value = ''; renderResults(); $('dialog').showModal(); $('query').focus(); }
function renderResults() {
  const q = $('query').value.trim().toLowerCase().replaceAll('_',' ');
  const excluded = pickerMode === 'end' ? anchor : inBridge() && pickerMode === 'anchor' ? end : null;
  const selected = pickerMode === 'end' ? end : pickerMode === 'anchor' ? anchor : null;
  const results = blocks.filter(b => b !== excluded && (b[1].toLowerCase().includes(q) || b[0].replaceAll('_',' ').includes(q)));
  $('results').innerHTML = results.length ? results.map(b => `<button class="result row" data-id="${b[0]}">${texture(b)}<span class="row-info"><strong>${escape(b[1])}</strong><small>#${b[5].toUpperCase()}</small></span>${b === selected ? icon('check') : ''}</button>`).join('') : '<div class="empty-message">No blocks found.</div>';
  $('results').scrollTop = 0;
}
async function init() {
  try {
    const response = await fetch('assets/blocks.json');
    if (!response.ok) throw new Error('Could not load block data');
    blocks = (await response.json()).sort((a,b) => a[1].localeCompare(b[1]));
    byId = new Map(blocks.map(b => [b[0], b]));
    anchor = byId.get(saved.anchor) || byId.get('amethyst_block');
    end = [byId.get(saved.end), byId.get('magenta_glazed_terracotta'), byId.get('purpur_block')].find(b => b && b !== anchor);
    palette = [...new Set((Array.isArray(saved.palette) ? saved.palette : ['amethyst_block','purple_concrete_powder','magenta_glazed_terracotta']).filter(id => byId.has(id)))];
    render();
  } catch (error) { $('matches').textContent = 'Could not load the block catalog. Serve this app over HTTP and reload.'; console.error(error); return; }
  $('picker').onclick = () => openPicker('anchor');
  $('end-picker').onclick = () => openPicker('end');
  $('nearby-mode').onclick = () => setMode('nearby');
  $('bridge-mode').onclick = () => setMode('bridge');
  for (const key of ['default', 'fit', 'custom']) $(`scale-${key}`).onclick = () => setScale(key);
  for (const [id, [key, min, max]] of Object.entries(scaleFields)) {
    $(id).onchange = () => {
      const value = parseFloat($(id).value);
      if (Number.isFinite(value)) custom[customKey(key)] = clamp(rounded(value), min, max);
      renderChart(); save();
    };
  }
  $('close-dialog').onclick = () => $('dialog').close();
  $('dialog').onclick = e => { if (e.target === $('dialog')) $('dialog').close(); };
  $('query').oninput = renderResults;
  $('query').onkeydown = e => { if (e.key === 'Enter') $('results').querySelector('button')?.click(); };
  $('results').onclick = e => { const result = e.target.closest('[data-id]'); if (!result) return; $('dialog').close(); pickerMode === 'palette' ? add(result.dataset.id) : setEndpoint(result.dataset.id, pickerMode); };
  $('radius').oninput = () => { radii[mode] = +$('radius').value; renderChart(); renderMatches(); save(); };
  for (const [id, v] of [['sat',3],['val',4]]) $(id).onclick = () => { axis = v; renderChart(); save(); };
  $('copy-btn').onclick = async () => { try { await navigator.clipboard.writeText(palette.map(id => `minecraft:${id}`).join('\n')); notify('Palette copied to clipboard'); } catch { notify('Clipboard unavailable. Use localhost or HTTPS.'); } };
}
init();
