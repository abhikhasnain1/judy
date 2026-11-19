'use strict';
/* Finding things in text: name what to look for, then read each one marked where it appears. */
Object.assign(ICONS, {mentions: 'M4 21h16M7 14.500 16.500 5l3 3L10 17.500H7v-3Z'});
const MARK_PAGE = 60, MARK_TOP = 100;
const marker = {files: [], groups: [], source: null, text: '', sets: [], set: null, focus: null, shown: MARK_PAGE, task: null, timer: 0, saveTimer: 0};
const markBusy = () => ['queued', 'running', 'stopping'].includes(marker.task?.status);
const markHidden = () => new Set(marker.set?.hidden || []);
const markColors = () => VIZ.optionColors({mode: 'categories', options: marker.set.names.map(label => ({label}))}, state.global.palette, state.global.theme);
const markNames = () => marker.text.split(/[\n,]/).map(n => n.trim()).filter(Boolean);
const markKey = (item, span) => span.n + '|' + item.text.slice(span.start, span.end).toLocaleLowerCase();
/* What to mark: where two findings overlap, the more confident one wins. */
function markSpans(item, hidden = markHidden()) {
  const kept = [];
  for (const s of item.spans.filter(s => s.score >= marker.set.cutoff && !hidden.has(s.n)).sort((a, b) => b.score - a.score || a.start - b.start))
    if (!kept.some(k => k.start < s.end && s.start < k.end)) kept.push(s);
  return kept.sort((a, b) => a.start - b.start);
}
const markList = () => marker.set.items.filter(item => { const spans = markSpans(item); return spans.length && (!marker.focus || spans.some(s => markKey(item, s) === marker.focus)); });

async function openMentions() {
  const [files, sets] = await Promise.all([api('library'), api('mentions_list')]);
  const texts = files.files.filter(f => ['text', 'data'].includes(f.kind)), ids = new Set(texts.map(f => f.id));
  Object.assign(marker, {files: texts, groups: files.groups.filter(g => g.files.length && g.files.every(id => ids.has(id))), sets});
  const known = [...marker.groups.map(g => 'g:' + g.id), ...texts.map(f => 'f:' + f.id)];
  if (!known.includes(marker.source)) marker.source = state.doc && known.includes('f:' + state.doc.id) ? 'f:' + state.doc.id : known[0] || null;
  $('mentionStudio').showModal();
  if (markBusy()) return watchMentions();
  marker.set ? renderMarkSet() : renderMarkSetup();
}
function markSource() {
  const [kind, id] = (marker.source || ':').split(':');
  if (kind === 'g') { const g = marker.groups.find(x => x.id === id); return g && {ids: g.files, name: g.name}; }
  const f = marker.files.find(x => x.id === id);
  return f && {ids: [f.id], name: f.name};
}

// --- choosing what to find ------------------------------------------------------------------------
function renderMarkSetup() {
  const ready = state.status.text_finder_ready, download = state.status.downloads?.['gliner-medium'], going = download?.status === 'downloading';
  const options = [...marker.groups.map(g => `<option value="g:${g.id}" ${marker.source === 'g:' + g.id ? 'selected' : ''}>${esc(g.name)} (group)</option>`), ...marker.files.map(f => `<option value="f:${f.id}" ${marker.source === 'f:' + f.id ? 'selected' : ''}>${esc(f.name)} · ${esc(fileLength(f))}</option>`)].join('');
  const main = !ready ? `<div class="find-note"><h3>Finding things in text needs one download</h3><p>GLiNER Medium is about 745 MB and runs on this computer. Your text is not sent anywhere.</p>${download?.status === 'error' ? `<p>${esc(download.detail)}</p>` : ''}<button class="rs-action main" id="markDownload" ${going ? 'disabled' : ''}>${going ? 'Downloading…' : 'Download GLiNER'}</button></div>`
    : markBusy() ? markProgress() : `<div class="spot-form"><h3>What should Judy look for?</h3><label class="spot-field"><span>Text</span><select id="markSource" class="map-select">${options}</select></label>
      <label class="spot-field"><span>Kinds of things, separated by commas</span><textarea id="markNames" rows="3" placeholder="person, place, date">${esc(marker.text)}</textarea></label><p class="spot-tip">Short, general names work best, such as “person”, “company” or “medicine”.</p><button class="rs-action main" id="markGo" ${options ? '' : 'disabled'}>Find in text</button>${options ? '' : '<p class="spot-tip">Import a text file first.</p>'}</div>`;
  $('mentionBody').innerHTML = `<div class="spot-setup"><section class="spot-start">${main}</section><aside class="spot-earlier"><h3>Earlier searches</h3><div>${marker.sets.map(s => `<button class="spot-old" data-set="${s.id}"><strong title="${esc(s.names.join(', '))}">${esc(s.names.join(', '))}</strong><small>${esc(s.document_name)} · ${s.total.toLocaleString()} passages${s.status === 'complete' ? '' : ' · Stopped early'}</small></button>`).join('') || '<p class="lib-quiet">Searches you run will appear here.</p>'}</div></aside></div>`;
}
function markProgress() {
  const t = marker.task, share = t.total ? Math.min(100, t.done / t.total * 100) : 0;
  return `<div class="find-note"><h3>${esc(t.message || 'Starting')}</h3><div class="find-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div><button class="rs-action" id="markStop" ${t.status === 'stopping' ? 'disabled' : ''}>Stop</button></div>`;
}
async function startMentions() {
  const source = markSource(), names = markNames();
  if (!source) throw Error('Choose a text file first.');
  if (!names.length) throw Error('Name at least one thing to find.');
  marker.task = await api('mentions_start', {source, names});
  renderMarkSetup();
  watchMentions();
}
async function watchMentions() {
  clearTimeout(marker.timer);
  marker.task = await api('task_status');
  const task = marker.task;
  if (markBusy()) {
    if ($('mentionStudio').open && !paintProgress($('mentionBody'), task)) renderMarkSetup();
    marker.timer = setTimeout(() => guarded(watchMentions), 500);
    return;
  }
  marker.sets = await api('mentions_list');
  if (task?.kind === 'mentions' && task.set && ['complete', 'cancelled'].includes(task.status)) return showMarkSet(task.set);
  if (task?.status === 'error') notify(task.message);
  if ($('mentionStudio').open) renderMarkSetup();
}
async function watchMarkDownload() { await loadStatus(); if ($('mentionStudio').open && !marker.set) renderMarkSetup(); if (state.status.downloads?.['gliner-medium']?.status === 'downloading') setTimeout(() => guarded(watchMarkDownload), 1500); }

// --- reading the results --------------------------------------------------------------------------
async function showMarkSet(id) {
  marker.set = await api('mentions_get', {id});
  Object.assign(marker, {focus: null, shown: MARK_PAGE});
  renderMarkSet();
}
function renderMarkSet() {
  const s = marker.set;
  $('mentionBody').innerHTML = `<div class="mark-layout"><aside class="spot-side" id="markSide"></aside><section class="mark-view"><header class="spot-head"><div><h3 title="${esc(s.document_name)}">${esc(s.document_name)}</h3><p id="markCaption" role="status"></p></div><span class="rs-spacer"></span><span id="markClearHost"></span></header><div class="mark-list" id="markList"></div></section><aside class="mark-top"><h3>Most mentioned</h3><ul class="mark-names" id="markTop"></ul></aside></div>`;
  renderMarkSide();
  renderMarkResults();
}
function markCounts() {
  const counts = marker.set.names.map(() => ({found: 0, passages: 0})), none = new Set();
  for (const item of marker.set.items) { const seen = new Set(); for (const s of markSpans(item, none)) { counts[s.n].found++; seen.add(s.n); } seen.forEach(n => counts[n].passages++); }
  return counts;
}
const markCountText = c => `${c.found.toLocaleString()} in ${c.passages.toLocaleString()}`;
function renderMarkSide() {
  const s = marker.set, colors = markColors(), hidden = markHidden(), counts = markCounts();
  const rows = s.names.map((name, n) => `<li><button class="spot-key${hidden.has(n) ? ' off' : ''}" aria-pressed="${!hidden.has(n)}" data-kind="${n}" title="Show or hide"><i style="background:${colors[n]}"></i><span title="${esc(name)}">${esc(name)}</span><small>${markCountText(counts[n])}</small></button></li>`).join('');
  $('markSide').innerHTML = `<section><span class="map-label">Looking for</span><ul class="spot-keys">${rows}</ul></section>
    <section><label class="spot-cut" for="markCut"><span class="map-label">Confidence cutoff</span><output id="markCutValue">${Math.round(s.cutoff * 100)}%</output></label><input id="markCut" type="range" min="0.2" max="0.95" step="0.01" value="${s.cutoff}"><small class="spot-note">Lower finds more but makes more mistakes.</small></section>
    ${s.status !== 'complete' ? `<section class="spot-warn"><small>${s.searched.toLocaleString()} of ${s.total.toLocaleString()} passages read. ${esc(s.message || '')}</small><button class="rs-action main" id="markResume">Resume</button></section>` : ''}
    <section class="spot-actions"><span class="map-label">Use these results</span><button class="rs-action" id="markKeep">Keep these passages as a file</button><button class="rs-action" id="markCsv">Export CSV</button><button class="rs-action" id="markJson">Export JSON</button><button class="lib-small" id="markAgain">New search</button></section>`;
}
function markPassage(item, colors) {
  const s = marker.set; let at = 0, html = '';
  for (const span of markSpans(item)) {
    html += esc(item.text.slice(at, span.start)) + `<mark style="--mark:${colors[span.n]}" title="${esc(s.names[span.n])}, ${Math.round(span.score * 100)}% confident">${esc(item.text.slice(span.start, span.end))}<small>${esc(s.names[span.n])}</small></mark>`;
    at = span.end;
  }
  return `<article class="mark-passage"><header>Passage ${(item.index + 1).toLocaleString()}${item.page ? ` · Page ${item.page}` : ''}</header><p>${html}${esc(item.text.slice(at))}</p></article>`;
}
function renderMarkResults() {
  const list = markList(), colors = markColors(), total = list.reduce((sum, item) => sum + markSpans(item).length, 0);
  $('markCaption').textContent = `${total.toLocaleString()} found in ${list.length.toLocaleString()} of ${marker.set.searched.toLocaleString()} passages`;
  $('markClearHost').innerHTML = marker.focus ? '<button class="lib-small mark-clear" id="markClear">Show all passages</button>' : '';
  $('markList').innerHTML = list.length ? list.slice(0, marker.shown).map(item => markPassage(item, colors)).join('') + (list.length > marker.shown ? '<button class="lib-small mark-more" id="markMore">Show more</button>' : '') : '<p class="lib-quiet mark-empty">Nothing was found at this cutoff.</p>';
  renderMarkTop(colors);
}
function renderMarkTop(colors) {
  const tally = new Map();
  for (const item of marker.set.items) for (const span of markSpans(item)) { const key = markKey(item, span), row = tally.get(key) || {key, n: span.n, text: item.text.slice(span.start, span.end), count: 0}; row.count++; tally.set(key, row); }
  const rows = [...tally.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)).slice(0, MARK_TOP);
  $('markTop').innerHTML = rows.map(r => `<li><button class="mark-name${marker.focus === r.key ? ' on' : ''}" aria-pressed="${marker.focus === r.key}" data-focus="${esc(r.key)}" title="${esc(marker.set.names[r.n])}"><i style="background:${colors[r.n]}"></i><span>${esc(r.text)}</span><small>${r.count.toLocaleString()}</small></button></li>`).join('') || '<li class="lib-quiet">Nothing at this cutoff.</li>';
}
function markChanged() {
  clearTimeout(marker.saveTimer);
  marker.saveTimer = setTimeout(() => guarded(() => api('mentions_settings', {id: marker.set.id, cutoff: marker.set.cutoff, hidden: marker.set.hidden})), 300);
}
async function markFlush() { clearTimeout(marker.saveTimer); await api('mentions_settings', {id: marker.set.id, cutoff: marker.set.cutoff, hidden: marker.set.hidden}); }

function installMentions() {
  $('mentionBtn').onclick = () => guarded(openMentions);
  $('mentionBack').onclick = () => $('mentionStudio').close();
  const body = $('mentionBody');
  const change = e => { if (e.target.id === 'markSource') marker.source = e.target.value; };
  body.addEventListener('change', change);
  body.addEventListener('sl-change', change);
  body.addEventListener('input', e => {
    if (e.target.id === 'markNames') marker.text = e.target.value;
    if (e.target.id === 'markCut') {
      marker.set.cutoff = +e.target.value;
      $('markCutValue').textContent = Math.round(marker.set.cutoff * 100) + '%';
      const counts = markCounts();
      document.querySelectorAll('#markSide .spot-key small').forEach((small, n) => { small.textContent = markCountText(counts[n]); });
      renderMarkResults();
      markChanged();
    }
  });
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'markGo') return guarded(startMentions);
    if (b.id === 'markStop') return guarded(async () => { await api('task_stop'); await watchMentions(); });
    if (b.id === 'markDownload') return guarded(async () => { await api('setup', {key: 'gliner-medium'}); await watchMarkDownload(); });
    if (b.dataset.set) return guarded(() => showMarkSet(b.dataset.set));
    if (b.dataset.kind !== undefined) { const n = +b.dataset.kind, hidden = markHidden(); hidden.has(n) ? hidden.delete(n) : hidden.add(n); marker.set.hidden = [...hidden]; marker.focus = null; marker.shown = MARK_PAGE; renderMarkSide(); renderMarkResults(); return markChanged(); }
    if (b.dataset.focus !== undefined) { marker.focus = marker.focus === b.dataset.focus ? null : b.dataset.focus; marker.shown = MARK_PAGE; $('markList').scrollTop = 0; return renderMarkResults(); }
    if (b.id === 'markClear') { marker.focus = null; marker.shown = MARK_PAGE; return renderMarkResults(); }
    if (b.id === 'markMore') { marker.shown += MARK_PAGE; return renderMarkResults(); }
    if (b.id === 'markResume') return guarded(async () => { marker.task = await api('mentions_resume', {id: marker.set.id}); marker.set = null; renderMarkSetup(); watchMentions(); });
    if (b.id === 'markAgain') return guarded(async () => { marker.set = null; marker.sets = await api('mentions_list'); renderMarkSetup(); });
    if (b.id === 'markKeep') return guarded(async () => { await markFlush(); const doc = await api('mentions_keep', {id: marker.set.id}); notify(`Saved the passages as ${doc.name}.`); });
    if (b.id === 'markCsv' || b.id === 'markJson') return guarded(async () => { await markFlush(); notify('Saved to ' + await api('mentions_export', {id: marker.set.id, format: b.id === 'markJson' ? 'json' : 'csv', name: `Found in ${marker.set.document_name}`.slice(0, 80)})); });
  });
  icons($('mentionStudio'));
  icons($('mentionBtn'));
}
const mentionBindBase = bind;
bind = function () { mentionBindBase(); installMentions(); };
