'use strict';
/* Search and ranking: describe what you want and see every item ranked by how closely it matches. */
Object.assign(ICONS, {search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4'});
const SEARCH_PAGE = 40, SEARCH_NAMES = {text: 'Text', images: 'Images and frames', audio: 'Audio'};
const finder = {files: [], groups: [], chosen: new Set(), unit: 'paragraphs', query: '', result: null, kind: null, shown: SEARCH_PAGE, task: null, timer: 0};
const SEARCH_MODELS = () => ({text: !!state.status.text_search_ready, images: !!state.status.models.find(m => m.key === 'siglip')?.installed, audio: !!state.status.models.find(m => m.key === 'clap')?.installed});
const finderBusy = () => ['queued', 'running', 'stopping'].includes(finder.task?.status);

function finderSources() {
  return [...finder.groups.filter(g => finder.chosen.has('g:' + g.id)).map(g => ({ids: g.files, name: g.name})), ...finder.files.filter(f => finder.chosen.has('f:' + f.id)).map(f => ({ids: [f.id], name: f.name}))];
}
function finderNeedsText() {
  const isText = f => !['images', 'video', 'audio'].includes(f.kind);
  return finder.files.some(f => isText(f) && (finder.chosen.has('f:' + f.id) || finder.groups.some(g => finder.chosen.has('g:' + g.id) && g.files.includes(f.id))));
}
async function openSearch() {
  const files = await api('library');
  Object.assign(finder, {files: files.files, groups: files.groups.filter(g => g.files.length)});
  const known = new Set([...finder.files.map(f => 'f:' + f.id), ...finder.groups.map(g => 'g:' + g.id)]);
  finder.chosen = new Set([...finder.chosen].filter(id => known.has(id)));
  if (!finder.chosen.size && state.doc) (state.doc.source_ids || [state.doc.id]).forEach(id => known.has('f:' + id) && finder.chosen.add('f:' + id));
  $('searchStudio').showModal();
  renderSearch();
  $('searchQuery').focus();
}
function finderPick(id, title, note, glyph) {
  const on = finder.chosen.has(id);
  return `<label class="find-pick${on ? ' on' : ''}"><input type="checkbox" value="${esc(id)}" ${on ? 'checked' : ''}>${icon(glyph)}<span><strong title="${esc(title)}">${esc(title)}</strong><small>${esc(note)}</small></span></label>`;
}
function renderSearch() {
  const list = [...finder.groups.map(g => finderPick('g:' + g.id, g.name, `Group · ${g.files.length} files`, 'folder')), ...finder.files.map(f => finderPick('f:' + f.id, f.name, fileLength(f), LIB_KINDS[f.kind][1]))].join('');
  $('searchBody').innerHTML = `<div class="find-layout"><aside class="find-files"><header><h3>Search in</h3><small>${finder.chosen.size ? `${finder.chosen.size} chosen` : ''}</small></header><div class="find-list">${list || '<p class="lib-quiet">Import files first.</p>'}</div></aside>
    <section class="find-main"><form id="searchForm" class="find-bar"><span class="find-icon">${icon('search')}</span><input id="searchQuery" type="search" maxlength="500" placeholder="Describe what you are looking for" aria-label="Describe what you are looking for" value="${esc(finder.query)}" autocomplete="off"><button class="rs-action main" id="searchGo" type="submit">Search</button></form>
      <div class="find-units" role="group" aria-label="Divide text into"><small>Divide text into</small>${BATCH_UNITS.map(([key, name]) => `<button type="button" class="lib-chip${finder.unit === key ? ' on' : ''}" aria-pressed="${finder.unit === key}" data-unit="${key}">${name}</button>`).join('')}</div>
      <div id="searchResults" class="find-results" aria-live="polite"></div></section></div>`;
  renderFinderResults();
}
function highlighted(text, query) {
  const words = [...new Set(words_in(query))].filter(w => w.length > 2).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return esc(text);
  const pattern = new RegExp(`\\b(${words.join('|')})\\b`, 'giu');
  return text.split(pattern).map((part, i) => i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)).join('');
}
const words_in = text => String(text).toLocaleLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
function finderItem(r) {
  const media = r.image ? `<img loading="lazy" alt="${esc(r.text)}" src="${esc(state.status.media_base + r.image)}">` : r.audio ? clipMarkup(r) : '';
  const place = [r.document_name, r.pages?.length ? `Page ${r.pages[0]}` : '', r.timestamp != null && !r.audio ? clipClock(r.timestamp) : ''].filter(Boolean).join(' · ');
  return `<li class="find-row${r.image ? ' picture' : ''}"><span class="find-rank">${r.rank}</span><div class="find-text">${media}${r.image || r.audio ? `<p class="find-name">${esc(r.text)}</p>` : `<p>${highlighted(r.text, finder.result.query)}</p>`}<small title="${esc(r.document_name)}">${esc(place)}${r.exact ? ' · Contains your words' : ''}</small></div>
    <span class="find-meter" title="Match compared with the other results" role="img" aria-label="Match ${Math.round(r.strength * 100)} of 100"><b style="width:${Math.max(4, r.strength * 100)}%"></b></span></li>`;
}
function renderFinderResults() {
  const host = $('searchResults');
  if (!host) return;
  const task = finder.task, need = finderNeedsText() && !SEARCH_MODELS().text, download = state.status.downloads?.['bge-small'];
  if (need) {
    const going = download?.status === 'downloading';
    host.innerHTML = `<div class="find-note"><h3>Text search needs one small download</h3><p>BGE Small is 134 MB and runs on this computer. Your files are not sent anywhere.</p>${download?.status === 'error' ? `<p>${esc(download.detail)}</p>` : ''}<button class="rs-action main" id="searchDownload" ${going ? 'disabled' : ''}>${going ? 'Downloading…' : 'Download BGE Small'}</button></div>`;
    return;
  }
  if (finderBusy()) {
    const share = task.total ? Math.min(100, task.done / task.total * 100) : 0;
    host.innerHTML = `<div class="find-note"><h3>${esc(task.message || 'Searching')}</h3><div class="find-progress" role="progressbar" aria-label="Search progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div><p>${task.done.toLocaleString()} of ${task.total.toLocaleString()} items read. Files are only read the first time.</p><button class="rs-action" id="searchStop" ${task.status === 'stopping' ? 'disabled' : ''}>Stop</button></div>`;
    return;
  }
  if (task?.status === 'error') { host.innerHTML = `<div class="find-note"><h3>The search could not finish</h3><p>${esc(task.message)}</p></div>`; return; }
  if (!finder.result) { host.innerHTML = '<div class="find-note quiet"><p>Describe a moment, topic or scene in your own words. Judy looks for the meaning, so the exact words do not need to appear.</p></div>'; return; }
  const groups = finder.result.groups, group = groups.find(g => g.kind === finder.kind) || groups[0];
  if (!group) { host.innerHTML = '<div class="find-note"><p>These files have no items to search.</p></div>'; return; }
  const rows = group.results.slice(0, finder.shown);
  host.innerHTML = `<header class="find-head"><div class="find-kinds">${groups.length > 1 ? groups.map(g => `<button class="lib-chip${g === group ? ' on' : ''}" aria-pressed="${g === group}" data-kind="${g.kind}">${SEARCH_NAMES[g.kind]}</button>`).join('') : `<strong>${group.searched.toLocaleString()} items ranked</strong>`}</div><span class="rs-spacer"></span><button class="rs-action" id="searchSave" title="Keep the top results as a new file you can judge">Keep top ${Math.min(50, group.results.length)} as a file</button><button class="rs-action" id="searchExport">Export CSV</button></header>
    <ol class="find-rows">${rows.map(finderItem).join('')}</ol>${group.results.length > finder.shown ? '<button class="rs-action find-more" id="searchMore">Show more</button>' : ''}${group.results.length < group.searched ? `<p class="find-limit">Showing the best ${group.results.length} of ${group.searched.toLocaleString()} items.</p>` : ''}`;
}
async function runSearch() {
  finder.query = $('searchQuery').value.trim();
  if (!finder.query) throw Error('Describe what you are looking for.');
  const sources = finderSources();
  if (!sources.length) throw Error('Choose at least one file to search.');
  Object.assign(finder, {result: null, kind: null, shown: SEARCH_PAGE});
  finder.task = await api('search_start', {query: finder.query, sources, unit: finder.unit, size: 1});
  renderFinderResults();
  watchFinder();
}
async function watchFinder() {
  clearTimeout(finder.timer);
  finder.task = await api('task_status');
  if (finder.task?.status === 'complete') finder.result = finder.task.result;
  const reading = finderBusy() && `${finder.task.done.toLocaleString()} of ${finder.task.total.toLocaleString()} items read. Files are only read the first time.`;
  if ($('searchStudio').open && !(reading && paintProgress($('searchResults'), finder.task, reading))) renderFinderResults();
  if (finderBusy()) finder.timer = setTimeout(() => guarded(watchFinder), 400);
}
async function watchFinderDownload() {
  await loadStatus();
  if ($('searchStudio').open) renderFinderResults();
  if (state.status.downloads?.['bge-small']?.status === 'downloading') setTimeout(() => guarded(watchFinderDownload), 1500);
}
function installSearch() {
  $('searchBtn').onclick = () => guarded(openSearch);
  $('searchBack').onclick = () => { stopClip(); $('searchStudio').close(); };
  const body = $('searchBody');
  body.addEventListener('submit', e => { e.preventDefault(); guarded(runSearch); });
  body.addEventListener('input', e => { if (e.target.id === 'searchQuery') finder.query = e.target.value; });
  body.addEventListener('change', e => {
    if (!e.target.matches('.find-pick input')) return;
    e.target.checked ? finder.chosen.add(e.target.value) : finder.chosen.delete(e.target.value);
    e.target.closest('.find-pick').classList.toggle('on', e.target.checked);
    body.querySelector('.find-files header small').textContent = finder.chosen.size ? `${finder.chosen.size} chosen` : '';
    renderFinderResults();
  });
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.unit) { finder.unit = b.dataset.unit; return renderSearch(); }
    if (b.dataset.kind) { finder.kind = b.dataset.kind; finder.shown = SEARCH_PAGE; return renderFinderResults(); }
    if (b.id === 'searchMore') { finder.shown += SEARCH_PAGE; return renderFinderResults(); }
    if (b.id === 'searchStop') return guarded(async () => { await api('task_stop'); await watchFinder(); });
    if (b.id === 'searchDownload') return guarded(async () => { await api('setup', {key: 'bge-small'}); await watchFinderDownload(); });
    if (b.id === 'searchExport') return guarded(async () => notify('Saved to ' + await api('search_export', {name: `Search - ${finder.result.query}`.slice(0, 80)})));
    if (b.id === 'searchSave') return guarded(async () => {
      const group = finder.result.groups.find(g => g.kind === finder.kind) || finder.result.groups[0], doc = await api('search_save', {kind: group.kind, count: Math.min(50, group.results.length)});
      $('searchStudio').close();
      showDocument(doc);
      await refreshChunks();
      notify(`Saved as ${doc.name}. It is ready to judge.`);
    });
  });
  icons($('searchStudio'));
  icons($('searchBtn'));
}
const searchBindBase = bind;
bind = function () { searchBindBase(); installSearch(); };
