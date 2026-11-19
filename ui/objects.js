'use strict';
/* Object finding: name what to look for, then read the boxes on every image or video frame. */
Object.assign(ICONS, {objects: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9Z'});
const SPOT_PAGE = 200;
const spotter = {files: [], groups: [], source: null, text: '', sets: [], set: null, at: 0, withObjects: false, shown: SPOT_PAGE, task: null, timer: 0, saveTimer: 0, chart: null, observer: null};
const spotBusy = () => ['queued', 'running', 'stopping'].includes(spotter.task?.status);
const spotHidden = () => new Set(spotter.set?.hidden || []);
const spotBoxes = item => { const hidden = spotHidden(); return (item.boxes || []).filter(b => b.score >= spotter.set.cutoff && !hidden.has(b.n)); };
const spotColors = () => VIZ.optionColors({mode: 'categories', options: spotter.set.names.map(label => ({label}))}, state.global.palette, state.global.theme);
const spotList = () => spotter.withObjects ? spotter.set.items.filter(i => spotBoxes(i).length) : spotter.set.items;
const spotNames = () => spotter.text.split(/[\n,]/).map(n => n.trim()).filter(Boolean);

async function openObjects() {
  const [files, sets] = await Promise.all([api('library'), api('objects_list')]);
  const pictures = files.files.filter(f => ['images', 'video'].includes(f.kind)), ids = new Set(pictures.map(f => f.id));
  Object.assign(spotter, {files: pictures, groups: files.groups.filter(g => g.files.length && g.files.every(id => ids.has(id))), sets});
  const known = [...spotter.groups.map(g => 'g:' + g.id), ...pictures.map(f => 'f:' + f.id)];
  if (!known.includes(spotter.source)) spotter.source = state.doc && known.includes('f:' + state.doc.id) ? 'f:' + state.doc.id : known[0] || null;
  $('objectStudio').showModal();
  if (spotBusy()) return watchObjects();
  spotter.set ? renderSpotSet() : renderSpotSetup();
}
function spotSource() {
  const [kind, id] = (spotter.source || ':').split(':');
  if (kind === 'g') { const g = spotter.groups.find(x => x.id === id); return g && {ids: g.files, name: g.name}; }
  const f = spotter.files.find(x => x.id === id);
  return f && {ids: [f.id], name: f.name};
}

// --- choosing what to find ------------------------------------------------------------------------
function renderSpotSetup() {
  spotDispose();
  const ready = state.status.object_finder_ready, download = state.status.downloads?.['grounding-dino'], going = download?.status === 'downloading';
  const options = [...spotter.groups.map(g => `<option value="g:${g.id}" ${spotter.source === 'g:' + g.id ? 'selected' : ''}>${esc(g.name)} (group)</option>`), ...spotter.files.map(f => `<option value="f:${f.id}" ${spotter.source === 'f:' + f.id ? 'selected' : ''}>${esc(f.name)} · ${esc(fileLength(f))}</option>`)].join('');
  const main = !ready ? `<div class="find-note"><h3>Object finding needs one download</h3><p>Grounding DINO Tiny is about 690 MB and runs on this computer. Your pictures are not sent anywhere.</p>${download?.status === 'error' ? `<p>${esc(download.detail)}</p>` : ''}<button class="rs-action main" id="spotDownload" ${going ? 'disabled' : ''}>${going ? 'Downloading…' : 'Download Grounding DINO'}</button></div>`
    : spotBusy() ? spotProgress() : `<div class="spot-form"><h3>What should Judy look for?</h3><label class="spot-field"><span>Images or video frames</span><select id="spotSource" class="map-select">${options}</select></label>
      <label class="spot-field"><span>Objects, separated by commas</span><textarea id="spotNames" rows="3" placeholder="person, red car, dog">${esc(spotter.text)}</textarea></label><p class="spot-tip">Simple, concrete names work best, such as “bicycle” or “white truck”.</p><button class="rs-action main" id="spotGo" ${options ? '' : 'disabled'}>Find objects</button>${options ? '' : '<p class="spot-tip">Import images or video frames first.</p>'}</div>`;
  $('objectBody').innerHTML = `<div class="spot-setup"><section class="spot-start">${main}</section><aside class="spot-earlier"><h3>Earlier searches</h3><div>${spotter.sets.map(s => `<button class="spot-old" data-set="${s.id}"><strong title="${esc(s.names.join(', '))}">${esc(s.names.join(', '))}</strong><small>${esc(s.document_name)} · ${s.total.toLocaleString()} pictures${s.status === 'complete' ? '' : ' · Stopped early'}</small></button>`).join('') || '<p class="lib-quiet">Searches you run will appear here.</p>'}</div></aside></div>`;
}
/* Updates a progress display in place. Returns false if there is none on screen yet. */
function paintProgress(body, task, detail) {
  const bar = body?.querySelector('.find-progress');
  if (!bar || !task) return false;
  const box = bar.closest('.find-note, .claim-status'), share = task.total ? Math.min(100, task.done / task.total * 100) : 0, title = box.querySelector('h3, strong'), stop = box.querySelector('button'), note = box.querySelector('p');
  if (title && task.message) title.textContent = task.message;
  bar.setAttribute('aria-valuenow', Math.round(share));
  bar.querySelector('b').style.width = share + '%';
  if (stop) stop.disabled = task.status === 'stopping';
  if (note && detail) note.textContent = detail;
  return true;
}
function spotProgress() {
  const t = spotter.task, share = t.total ? Math.min(100, t.done / t.total * 100) : 0;
  return `<div class="find-note"><h3>${esc(t.message || 'Starting')}</h3><div class="find-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div><button class="rs-action" id="spotStop" ${t.status === 'stopping' ? 'disabled' : ''}>Stop</button></div>`;
}
async function startObjects() {
  const source = spotSource(), names = spotNames();
  if (!source) throw Error('Choose images or video frames first.');
  if (!names.length) throw Error('Name at least one object to find.');
  spotter.task = await api('objects_start', {source, names});
  renderSpotSetup();
  watchObjects();
}
async function watchObjects() {
  clearTimeout(spotter.timer);
  spotter.task = await api('task_status');
  const task = spotter.task;
  if (spotBusy()) {
    if ($('objectStudio').open && !paintProgress($('objectBody'), task)) renderSpotSetup();
    spotter.timer = setTimeout(() => guarded(watchObjects), 500);
    return;
  }
  spotter.sets = await api('objects_list');
  if (task?.kind === 'objects' && task.set && ['complete', 'cancelled'].includes(task.status)) return showSpotSet(task.set);
  if (task?.status === 'error') notify(task.message);
  if ($('objectStudio').open) renderSpotSetup();
}
async function watchSpotDownload() { await loadStatus(); if ($('objectStudio').open && !spotter.set) renderSpotSetup(); if (state.status.downloads?.['grounding-dino']?.status === 'downloading') setTimeout(() => guarded(watchSpotDownload), 1500); }

// --- reading the results --------------------------------------------------------------------------
async function showSpotSet(id) {
  spotter.set = await api('objects_get', {id});
  Object.assign(spotter, {at: 0, withObjects: false, shown: SPOT_PAGE});
  renderSpotSet();
}
function renderSpotSet() {
  const s = spotter.set, video = s.modality === 'video';
  $('objectBody').innerHTML = `<div class="spot-layout"><aside class="spot-side" id="spotSide"></aside><section class="spot-view"><header class="spot-head"><div><h3 title="${esc(s.document_name)}">${esc(s.document_name)}</h3><p id="spotCaption" role="status"></p></div><span class="rs-spacer"></span><button class="rs-action" id="spotPrev" aria-label="Previous picture" title="Previous (left arrow)">Previous</button><button class="rs-action" id="spotNext" aria-label="Next picture" title="Next (right arrow)">Next</button></header>
      <div class="spot-stage" id="spotStage"><div class="spot-frame" id="spotFrame"></div></div>${video ? '<div class="spot-timeline" id="spotTimeline" role="img" aria-label="When each object appears"></div>' : ''}<div class="spot-strip" id="spotStrip"></div></section></div>`;
  spotter.observer?.disconnect();
  spotter.observer = new ResizeObserver(() => { spotFit(); spotter.chart?.resize(); });
  spotter.observer.observe($('spotStage'));
  renderSpotAll();
}
function renderSpotAll() { renderSpotSide(); renderSpotPicture(); renderSpotStrip(); renderSpotTimeline(); }
function renderSpotSide() {
  const s = spotter.set, colors = spotColors(), hidden = spotHidden();
  const rows = s.names.map((name, n) => { let boxes = 0, pictures = 0; for (const item of s.items) { const k = (item.boxes || []).filter(b => b.n === n && b.score >= s.cutoff).length; boxes += k; pictures += k ? 1 : 0; }
    return `<li><button class="spot-key${hidden.has(n) ? ' off' : ''}" aria-pressed="${!hidden.has(n)}" data-object="${n}" title="Show or hide"><i style="background:${colors[n]}"></i><span title="${esc(name)}">${esc(name)}</span><small>${boxes.toLocaleString()} in ${pictures.toLocaleString()}</small></button></li>`; }).join('');
  const failed = s.items.filter(i => i.error).length, unfinished = s.status !== 'complete';
  $('spotSide').innerHTML = `<section><span class="map-label">Objects</span><ul class="spot-keys">${rows}</ul></section>
    <section><label class="spot-cut" for="spotCut"><span class="map-label">Confidence cutoff</span><output id="spotCutValue">${Math.round(s.cutoff * 100)}%</output></label><input id="spotCut" type="range" min="0.15" max="0.9" step="0.01" value="${s.cutoff}"><small class="spot-note">Lower finds more but makes more mistakes.</small></section>
    <label class="spot-only"><input type="checkbox" id="spotOnly" ${spotter.withObjects ? 'checked' : ''}>Only pictures with these objects</label>
    ${unfinished ? `<section class="spot-warn"><small>${s.items.length.toLocaleString()} of ${s.total.toLocaleString()} pictures searched. ${esc(s.message || '')}</small><button class="rs-action main" id="spotResume">Resume</button></section>` : ''}${failed ? `<small class="spot-note">${failed} ${failed === 1 ? 'picture' : 'pictures'} could not be read.</small>` : ''}
    <section class="spot-actions"><span class="map-label">Use these results</span><button class="rs-action" id="spotKeep">Keep these pictures as a file</button><button class="rs-action" id="spotCsv">Export CSV</button><button class="rs-action" id="spotCoco">Export COCO JSON</button><button class="lib-small" id="spotAgain">New search</button></section>`;
}
function renderSpotPicture() {
  const s = spotter.set, list = spotList(), frame = $('spotFrame');
  if (!frame) return;
  if (!list.length) { frame.innerHTML = '<p class="lib-quiet spot-none">No pictures show these objects at this cutoff.</p>'; frame.style.cssText = ''; $('spotCaption').textContent = ''; $('spotPrev').disabled = $('spotNext').disabled = true; return; }
  spotter.at = Math.max(0, Math.min(spotter.at, list.length - 1));
  const item = list[spotter.at], colors = spotColors(), boxes = spotBoxes(item);
  $('spotPrev').disabled = spotter.at === 0;
  $('spotNext').disabled = spotter.at === list.length - 1;
  $('spotCaption').textContent = `Picture ${(spotter.at + 1).toLocaleString()} of ${list.length.toLocaleString()} · ${s.modality === 'video' && item.timestamp != null ? clipClock(item.timestamp) : item.name} · ${boxes.length} ${boxes.length === 1 ? 'object' : 'objects'}`;
  const marks = boxes.map(b => { const [x, y, right, bottom] = b.box, low = y < .07; return `<div class="spot-box${low ? ' low' : ''}" style="left:${x * 100}%;top:${y * 100}%;width:${(right - x) * 100}%;height:${(bottom - y) * 100}%;--spot:${colors[b.n]}"><span><i></i>${esc(s.names[b.n])} ${Math.round(b.score * 100)}%</span></div>`; }).join('');
  const url = esc(state.status.media_base + item.image);
  frame.innerHTML = item.error ? `<p class="lib-quiet spot-none">${esc(item.error)}</p>` : `<img alt="${esc(item.name || 'Picture')}" src="${url}">${marks}`;
  frame.dataset.ratio = item.size ? item.size[0] / item.size[1] : '';
  spotFit();
  $('spotStrip')?.querySelectorAll('.spot-thumb').forEach(t => { const on = +t.dataset.at === spotter.at; t.classList.toggle('on', on); if (on) t.scrollIntoView({block: 'nearest', inline: 'nearest'}); });
}
function spotFit() {
  const frame = $('spotFrame'), stage = $('spotStage'), ratio = +frame?.dataset.ratio;
  if (!frame || !ratio) return;
  const room = stage.getBoundingClientRect(), width = Math.min(room.width, room.height * ratio);
  frame.style.width = Math.floor(width) + 'px';
  frame.style.height = Math.floor(width / ratio) + 'px';
}
function renderSpotStrip() {
  const list = spotList(), host = $('spotStrip');
  if (!host) return;
  host.innerHTML = list.slice(0, spotter.shown).map((item, k) => { const n = spotBoxes(item).length; return `<button class="spot-thumb${k === spotter.at ? ' on' : ''}" data-at="${k}" aria-label="Picture ${k + 1}, ${n} objects"><img loading="lazy" alt="" src="${esc(state.status.media_base + item.image)}">${n ? `<small>${n}</small>` : ''}</button>`; }).join('') + (list.length > spotter.shown ? '<button class="lib-small spot-more" id="spotMore">Show more</button>' : '');
}
function renderSpotTimeline() {
  const host = $('spotTimeline'), s = spotter.set;
  if (!host) return;
  spotter.chart?.dispose();
  const hidden = spotHidden(), names = s.names.map((name, n) => ({name, n})).filter(o => !hidden.has(o.n));
  host.style.height = Math.min(170, 34 + names.length * 24) + 'px';
  spotter.chart = echarts.init(host, null, {renderer: 'canvas'});
  const style = getComputedStyle($('objectStudio')), text = style.getPropertyValue('--text').trim(), muted = style.getPropertyValue('--muted').trim(), surface = style.getPropertyValue('--panel').trim(), line = style.getPropertyValue('--line').trim(), colors = spotColors();
  const most = Math.max(1, ...s.items.map(i => Math.max(0, ...names.map(o => spotBoxes(i).filter(b => b.n === o.n).length))));
  const cells = s.items.flatMap((item, x) => names.flatMap((o, y) => { const count = spotBoxes(item).filter(b => b.n === o.n).length; return count ? [{value: [x, y, count], itemStyle: {color: colors[o.n], opacity: .45 + .55 * count / most, borderColor: surface, borderWidth: 1, borderRadius: 2}}] : []; }));
  spotter.chart.setOption({animation: false, grid: {left: 112, right: 12, top: 6, bottom: 22}, tooltip: {confine: true, backgroundColor: surface, borderColor: line, textStyle: {color: text, fontSize: 12}, formatter: q => `<b>${esc(names[q.value[1]].name)}</b><br>${clipClock(s.items[q.value[0]].timestamp)} · ${q.value[2]} found`},
    xAxis: {type: 'category', data: s.items.map(i => clipClock(i.timestamp)), axisLine: {lineStyle: {color: line}}, axisTick: {show: false}, axisLabel: {color: muted, fontSize: 10, hideOverlap: true}, splitArea: {show: false}},
    yAxis: {type: 'category', inverse: true, data: names.map(o => o.name), axisLine: {show: false}, axisTick: {show: false}, axisLabel: {color: text, fontSize: 11, width: 100, overflow: 'truncate'}, splitLine: {show: true, lineStyle: {color: line, opacity: .45}}},
    series: [{type: 'heatmap', data: cells, progressive: 0, emphasis: {itemStyle: {borderColor: text, borderWidth: 1.5}}}]});
  spotter.chart.on('click', q => { const item = s.items[q.value[0]], k = spotList().indexOf(item); if (k >= 0) { spotter.at = k; renderSpotPicture(); } });
}
function spotChanged() {
  clearTimeout(spotter.saveTimer);
  spotter.saveTimer = setTimeout(() => guarded(() => api('objects_settings', {id: spotter.set.id, cutoff: spotter.set.cutoff, hidden: spotter.set.hidden})), 300);
}
function spotDispose() { spotter.chart?.dispose(); spotter.chart = null; spotter.observer?.disconnect(); }
async function spotFlush() { clearTimeout(spotter.saveTimer); await api('objects_settings', {id: spotter.set.id, cutoff: spotter.set.cutoff, hidden: spotter.set.hidden}); }
function spotMove(step) { const list = spotList(), next = spotter.at + step; if (next >= 0 && next < list.length) { spotter.at = next; if (next >= spotter.shown) { spotter.shown += SPOT_PAGE; renderSpotStrip(); } renderSpotPicture(); } }

function installObjects() {
  $('objectBtn').onclick = () => guarded(openObjects);
  $('objectBack').onclick = () => { spotDispose(); $('objectStudio').close(); };
  const body = $('objectBody');
  const change = e => {
    if (e.target.id === 'spotSource') spotter.source = e.target.value;
    if (e.target.id === 'spotOnly') { spotter.withObjects = e.target.checked; Object.assign(spotter, {at: 0, shown: SPOT_PAGE}); renderSpotPicture(); renderSpotStrip(); }
  };
  body.addEventListener('change', change);
  body.addEventListener('sl-change', change);
  body.addEventListener('input', e => {
    if (e.target.id === 'spotNames') spotter.text = e.target.value;
    if (e.target.id === 'spotCut') { spotter.set.cutoff = +e.target.value; $('spotCutValue').textContent = Math.round(spotter.set.cutoff * 100) + '%'; const scroll = $('spotSide').scrollTop; renderSpotPicture(); renderSpotStrip(); renderSpotTimeline(); document.querySelectorAll('.spot-key').forEach((k, n) => { let boxes = 0, pictures = 0; for (const item of spotter.set.items) { const c = (item.boxes || []).filter(b => b.n === n && b.score >= spotter.set.cutoff).length; boxes += c; pictures += c ? 1 : 0; } k.querySelector('small').textContent = `${boxes.toLocaleString()} in ${pictures.toLocaleString()}`; }); $('spotSide').scrollTop = scroll; spotChanged(); }
  });
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'spotGo') return guarded(startObjects);
    if (b.id === 'spotStop') return guarded(async () => { await api('task_stop'); await watchObjects(); });
    if (b.id === 'spotDownload') return guarded(async () => { await api('setup', {key: 'grounding-dino'}); await watchSpotDownload(); });
    if (b.dataset.set) return guarded(() => showSpotSet(b.dataset.set));
    if (b.dataset.object !== undefined) { const n = +b.dataset.object, hidden = spotHidden(); hidden.has(n) ? hidden.delete(n) : hidden.add(n); spotter.set.hidden = [...hidden]; renderSpotAll(); return spotChanged(); }
    if (b.dataset.at !== undefined) { spotter.at = +b.dataset.at; return renderSpotPicture(); }
    if (b.id === 'spotPrev') return spotMove(-1);
    if (b.id === 'spotNext') return spotMove(1);
    if (b.id === 'spotMore') { spotter.shown += SPOT_PAGE; return renderSpotStrip(); }
    if (b.id === 'spotResume') return guarded(async () => { spotter.task = await api('objects_resume', {id: spotter.set.id}); spotter.set = null; renderSpotSetup(); watchObjects(); });
    if (b.id === 'spotAgain') return guarded(async () => { spotter.set = null; spotter.sets = await api('objects_list'); renderSpotSetup(); });
    if (b.id === 'spotKeep') return guarded(async () => { await spotFlush(); const doc = await api('objects_keep', {id: spotter.set.id}); notify(`Saved ${doc.items.length.toLocaleString()} pictures as ${doc.name}.`); });
    if (b.id === 'spotCsv' || b.id === 'spotCoco') return guarded(async () => { await spotFlush(); notify('Saved to ' + await api('objects_export', {id: spotter.set.id, format: b.id === 'spotCoco' ? 'coco' : 'csv', name: `Objects - ${spotter.set.document_name}`.slice(0, 80)})); });
  });
  $('objectStudio').addEventListener('keydown', e => {
    if (!spotter.set || e.target.matches('input,textarea,select')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); spotMove(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); spotMove(1); }
  });
  icons($('objectStudio'));
  icons($('objectBtn'));
}
const objectBindBase = bind;
bind = function () { objectBindBase(); installObjects(); };
