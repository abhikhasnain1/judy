'use strict';
/* The similarity map: every item placed near the items most like it. */
Object.assign(ICONS, {map: 'M5 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'});
const atlas = {files: [], groups: [], source: null, unit: 'paragraphs', task: null, result: null, color: 'groups', hidden: new Set(), picked: null, chart: null, timer: 0, observer: null};
const atlasBusy = () => ['queued', 'running', 'stopping'].includes(atlas.task?.status);

async function openMap() {
  const files = await api('library');
  Object.assign(atlas, {files: files.files, groups: files.groups.filter(g => g.files.length)});
  const known = [...atlas.groups.map(g => 'g:' + g.id), ...atlas.files.map(f => 'f:' + f.id)];
  if (!known.includes(atlas.source)) atlas.source = state.doc && known.includes('f:' + state.doc.id) ? 'f:' + state.doc.id : known[0] || null;
  $('mapStudio').showModal();
  renderMap();
}
function atlasSource() {
  const [kind, id] = (atlas.source || ':').split(':');
  if (kind === 'g') { const g = atlas.groups.find(x => x.id === id); return g && {ids: g.files, name: g.name}; }
  const f = atlas.files.find(x => x.id === id);
  return f && {ids: [f.id], name: f.name};
}
function renderMap() {
  const options = [...atlas.groups.map(g => `<option value="g:${g.id}" ${atlas.source === 'g:' + g.id ? 'selected' : ''}>${esc(g.name)} (group)</option>`), ...atlas.files.map(f => `<option value="f:${f.id}" ${atlas.source === 'f:' + f.id ? 'selected' : ''}>${esc(f.name)}</option>`)].join('');
  $('mapBody').innerHTML = `<div class="map-layout"><header class="map-bar"><label class="map-field"><span>File</span><select id="mapSource" class="map-select">${options}</select></label><div class="map-field"><span>Divide text into</span><div class="map-units">${BATCH_UNITS.map(([key, name]) => `<button class="lib-chip${atlas.unit === key ? ' on' : ''}" aria-pressed="${atlas.unit === key}" data-unit="${key}">${name}</button>`).join('')}</div></div><span class="rs-spacer"></span><button class="rs-action main" id="mapBuild" ${atlas.source ? '' : 'disabled'}>Build map</button></header>
    <section class="map-stage"><div id="mapCanvas" class="map-canvas" role="img" aria-label="Map of items arranged by similarity"></div><div id="mapNote" class="map-note"></div></section><aside id="mapSide" class="map-side"></aside></div>`;
  renderAtlas();
}
function atlasScheme() {
  const r = atlas.result, run = r.runs.find(x => x.id === atlas.color);
  if (run) {
    const colors = VIZ.optionColors({mode: run.mode, options: run.options}, state.global.palette, state.global.theme);
    const entries = run.options.map((o, i) => ({id: i, name: o.label, color: colors[i], count: run.values.filter(v => v === i).length}));
    if (run.values.includes(-1)) entries.push({id: -1, name: 'No tags', color: 'var(--muted)', count: run.values.filter(v => v === -1).length});
    return {entries, of: (p, k) => run.values[k]};
  }
  const colors = VIZ.optionColors({mode: 'categories', options: r.groups.map(g => ({label: g.name}))}, state.global.palette, state.global.theme);
  return {entries: r.groups.map((g, i) => ({id: g.id, name: g.name, color: colors[i], count: g.count, group: g})), of: p => p.g};
}
function atlasResolved(color) { return color.startsWith('var(') ? getComputedStyle($('mapStudio')).getPropertyValue(color.slice(4, -1)).trim() : color; }
function drawAtlas() {
  const host = $('mapCanvas'), r = atlas.result;
  if (!host || !r) return;
  atlas.chart?.dispose();
  atlas.chart = echarts.init(host, null, {renderer: 'canvas'});
  const style = getComputedStyle($('mapStudio')), surface = style.getPropertyValue('--panel').trim(), text = style.getPropertyValue('--text').trim(), line = style.getPropertyValue('--line').trim();
  const scheme = atlasScheme(), size = r.points.length > 1500 ? 6 : r.points.length > 400 ? 8 : 11;
  const series = scheme.entries.filter(e => !atlas.hidden.has(e.id)).map(e => ({name: e.name, type: 'scatter', symbolSize: size, itemStyle: {color: atlasResolved(e.color), opacity: .86, borderColor: surface, borderWidth: 1}, emphasis: {scale: 1.7, itemStyle: {opacity: 1, borderColor: text, borderWidth: 1.5}},
    data: r.points.flatMap((p, k) => scheme.of(p, k) === e.id ? [{value: [p.x, p.y], point: p, group: e.name}] : [])}));
  atlas.chart.setOption({animation: false, grid: {left: 12, right: 12, top: 12, bottom: 12}, xAxis: {type: 'value', show: false, min: -.03, max: 1.03}, yAxis: {type: 'value', show: false, min: -.03, max: 1.03},
    dataZoom: [{type: 'inside', xAxisIndex: 0, filterMode: 'none'}, {type: 'inside', yAxisIndex: 0, filterMode: 'none'}],
    tooltip: {trigger: 'item', confine: true, backgroundColor: surface, borderColor: line, textStyle: {color: text, fontSize: 12}, extraCssText: 'max-width:320px;white-space:normal;border-radius:8px', formatter: q => `<b>${esc(q.data.group)}</b><br>${esc(q.data.point.t || '')}`}, series});
  atlas.chart.on('click', q => { atlas.picked = q.data.point; renderAtlasSide(); });
  atlas.observer?.disconnect();
  atlas.observer = new ResizeObserver(() => atlas.chart?.resize());
  atlas.observer.observe(host);
}
function renderAtlasSide() {
  const side = $('mapSide'), r = atlas.result;
  if (!side || !r) { if (side) side.innerHTML = ''; return; }
  const scheme = atlasScheme(), p = atlas.picked;
  const colors = `<label class="map-field"><span>Color by</span><select id="mapColor" class="map-select"><option value="groups">Groups found by Judy</option>${r.runs.map(run => `<option value="${run.id}" ${atlas.color === run.id ? 'selected' : ''}>${esc(run.name)} · ${esc(run.model)}</option>`).join('')}</select></label>`;
  const legend = scheme.entries.map(e => `<li><button class="map-key${atlas.hidden.has(e.id) ? ' off' : ''}" aria-pressed="${!atlas.hidden.has(e.id)}" data-key="${e.id}" title="Show or hide"><i style="background:${e.color}"></i><span title="${esc(e.name)}">${esc(e.name)}</span><small>${e.count.toLocaleString()}</small></button>${e.group ? `<button class="lib-small" data-keep="${e.group.id}" title="Keep this group as a new file">Keep</button>` : ''}</li>`).join('');
  const detail = p ? `<section class="map-item"><span class="map-label">Item ${p.i + 1}</span>${p.image ? `<img alt="" src="${esc(state.status.media_base + p.image)}">` : ''}${p.audio ? clipMarkup(p) : ''}<p>${esc(p.t)}${p.t.length >= 180 ? '…' : ''}</p></section>` : '<p class="map-hint">Choose a point to read that item. Scroll to zoom and drag to move around.</p>';
  side.innerHTML = `${colors}<ul class="map-keys">${legend}</ul>${detail}`;
}
function renderAtlas() {
  const note = $('mapNote'), task = atlas.task, need = atlasNeedsText() && !state.status.text_search_ready, canvas = $('mapCanvas');
  if (!note) return;
  canvas.hidden = true;
  note.hidden = false;
  $('mapSide').hidden = !atlas.result || atlasBusy();
  if (need) { const going = state.status.downloads?.['bge-small']?.status === 'downloading'; note.innerHTML = `<div class="find-note"><h3>Text maps need one small download</h3><p>BGE Small is 134 MB and runs on this computer.</p><button class="rs-action main" id="mapDownload" ${going ? 'disabled' : ''}>${going ? 'Downloading…' : 'Download BGE Small'}</button></div>`; return; }
  if (atlasBusy()) { const share = task.total ? Math.min(100, task.done / task.total * 100) : 0; note.innerHTML = `<div class="find-note"><h3>${esc(task.message || 'Working')}</h3><div class="find-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div><button class="rs-action" id="mapStop" ${task.status === 'stopping' ? 'disabled' : ''}>Stop</button></div>`; return; }
  if (task?.status === 'error') { note.innerHTML = `<div class="find-note"><h3>The map could not be built</h3><p>${esc(task.message)}</p></div>`; return; }
  if (!atlas.result) { note.innerHTML = '<div class="find-note quiet"><h3>See the shape of a file</h3><p>Items with similar meaning are placed close together, so themes, outliers and repeated material stand out.</p></div>'; return; }
  note.hidden = true;
  canvas.hidden = false;
  const r = atlas.result;
  drawAtlas();
  renderAtlasSide();
  $('mapCaption').textContent = `${r.name} · ${r.shown.toLocaleString()}${r.shown < r.total ? ` of ${r.total.toLocaleString()}` : ''} items. Closer points are more alike. The directions have no meaning.`;
}
function atlasNeedsText() { const [kind, id] = (atlas.source || ':').split(':'), ids = kind === 'g' ? atlas.groups.find(g => g.id === id)?.files || [] : [id]; return ids.some(x => ['text', 'data'].includes(atlas.files.find(f => f.id === x)?.kind)); }
async function buildMap() {
  const source = atlasSource();
  if (!source) throw Error('Choose a file first.');
  Object.assign(atlas, {result: null, picked: null, hidden: new Set(), color: 'groups'});
  atlas.task = await api('map_start', {source, unit: atlas.unit, size: 1});
  renderAtlas();
  watchMap();
}
async function watchMap() {
  clearTimeout(atlas.timer);
  atlas.task = await api('task_status');
  if (atlas.task?.status === 'complete' && atlas.task.kind === 'map') atlas.result = atlas.task.result;
  if ($('mapStudio').open && !(atlasBusy() && paintProgress($('mapNote'), atlas.task))) renderAtlas();
  if (atlasBusy()) atlas.timer = setTimeout(() => guarded(watchMap), 500);
}
async function watchMapDownload() { await loadStatus(); if ($('mapStudio').open) renderAtlas(); if (state.status.downloads?.['bge-small']?.status === 'downloading') setTimeout(() => guarded(watchMapDownload), 1500); }
function installMap() {
  $('mapBtn').onclick = () => guarded(openMap);
  $('mapBack').onclick = () => { stopClip(); $('mapStudio').close(); };
  const body = $('mapBody');
  const change = e => {
    if (e.target.id === 'mapSource') { atlas.source = e.target.value; atlas.result = null; atlas.task = null; renderAtlas(); }
    if (e.target.id === 'mapColor') { atlas.color = e.target.value; atlas.hidden = new Set(); drawAtlas(); renderAtlasSide(); }
  };
  body.addEventListener('change', change);
  body.addEventListener('sl-change', change);
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.unit) { atlas.unit = b.dataset.unit; atlas.result = null; return renderMap(); }
    if (b.id === 'mapBuild') return guarded(buildMap);
    if (b.id === 'mapStop') return guarded(async () => { await api('task_stop'); await watchMap(); });
    if (b.id === 'mapDownload') return guarded(async () => { await api('setup', {key: 'bge-small'}); await watchMapDownload(); });
    if (b.dataset.key !== undefined) { const id = +b.dataset.key; atlas.hidden.has(id) ? atlas.hidden.delete(id) : atlas.hidden.add(id); drawAtlas(); return renderAtlasSide(); }
    if (b.dataset.keep !== undefined) return guarded(async () => {
      const g = atlas.result.groups.find(x => x.id === +b.dataset.keep), indices = atlas.result.points.filter(p => p.g === g.id).map(p => p.i);
      const doc = await api('map_keep', {document_id: atlas.result.document_id, indices, name: `${atlas.result.name}: ${g.name}`});
      notify(`Saved ${indices.length.toLocaleString()} items as ${doc.name}.`);
    });
  });
  icons($('mapStudio'));
  icons($('mapBtn'));
}
const mapBindBase = bind;
bind = function () { mapBindBase(); installMap(); };
