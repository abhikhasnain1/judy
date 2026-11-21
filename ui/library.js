'use strict';
/* The file library: every imported source in one place, named groups, and a clear choice of what to judge. */
const library = {files: [], groups: [], view: 'all', selected: new Set(), search: '', sort: 'newest'};
const LIB_KINDS = {text: ['Documents', 'file'], data: ['Data', 'grid'], images: ['Images', 'image'], video: ['Video frames', 'video'], audio: ['Audio', 'audio']};
const LIB_IMPORTS = [['text', 'Documents', 'PDF, EPUB, DOCX, TXT'], ['data', 'Structured data', 'CSV, TSV, Excel, JSON'], ['images', 'Images', 'PNG, JPG, WebP, TIFF'],
                     ['video', 'Video frames', 'MP4, MOV, MKV, WebM'], ['audio', 'Audio', 'WAV, MP3, M4A, FLAC, OGG']];
Object.assign(ICONS, {play: 'M7 4v16l13-8Z', pause: 'M8 5v14M16 5v14', audio: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4', image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15 9h.01', video: 'M3 5h13v14H3zM16 10l5-3v10l-5-3'});

const fileById = id => library.files.find(f => f.id === id);
const selectedFiles = () => [...library.selected].map(fileById).filter(Boolean);
function fileLength(f) {
  if (f.kind === 'audio' || f.kind === 'video') return `${f.count.toLocaleString()} ${f.unit} · ${clipClock(f.duration)}`;
  return `${f.count.toLocaleString()} ${f.unit}`;
}
function fileThumb(f) {
  if (f.thumbs?.length) return `<span class="lib-thumbs n${Math.min(4, f.thumbs.length)}">${f.thumbs.slice(0, 4).map(t => `<img loading="lazy" decoding="sync" alt="" src="${esc(state.status.media_base + t)}">`).join('')}</span>`;
  if (f.kind === 'audio') return `<span class="lib-wave"><svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">${waveBars(f.peaks)}</svg></span>`;
  return `<span class="lib-glyph">${icon(LIB_KINDS[f.kind][1])}</span>`;
}

// --- the source in use ----------------------------------------------------------------------------
function syncSourceCard() {
  const doc = state.doc;
  $('sourceCardName').textContent = doc ? doc.name : 'Choose what to judge';
  if (!doc) { $('sourceCardMeta').textContent = 'Open your files or import new ones'; return; }
  const parts = doc.source_ids?.length, kind = doc.structured ? 'data' : doc.modality || 'text';
  const size = {text: `${(doc.words || 0).toLocaleString()} words`, data: `${(doc.record_count || 0).toLocaleString()} records`, images: `${doc.items?.length} images`,
                video: `${doc.items?.length} frames`, audio: `${doc.items?.length} clips · ${clipClock(doc.duration)}`}[kind];
  $('sourceCardMeta').textContent = (parts ? `${parts} files · ` : '') + size;
}
const libraryShowBase = showDocument;
showDocument = function (doc) {
  libraryShowBase(doc);
  syncSourceCard();
  if ($('libraryStudio').open) guarded(async () => { await loadLibrary(); library.selected = new Set(doc.source_ids || [doc.id]); renderLibrary(); });
};

// --- loading and opening --------------------------------------------------------------------------
async function loadLibrary() {
  const data = await api('library');
  library.files = data.files;
  library.groups = data.groups;
  library.selected = new Set([...library.selected].filter(fileById));
}
async function openLibrary() {
  library.view = 'all';
  library.selected = new Set(state.doc ? (state.doc.source_ids || [state.doc.id]) : []);
  await loadLibrary();
  await libraryPicturesReady();
  $('libraryStudio').showModal();
  renderLibrary();
}
/* The first screen of thumbnails is decoded before it is shown, waiting no longer than a moment. */
async function libraryPicturesReady() {
  library.ready = visibleFiles().slice(0, 30).flatMap(f => (f.thumbs || []).slice(0, 4)).map(t => { const image = new Image(); image.src = state.status.media_base + t; return image; });
  await Promise.race([Promise.all(library.ready.map(image => image.decode().catch(() => {}))), new Promise(done => setTimeout(done, 400))]);
}
function visibleFiles() {
  const group = library.groups.find(g => g.id === library.view), term = library.search.toLocaleLowerCase();
  const list = library.files.filter(f => (library.view === 'all' || f.kind === library.view || group?.files.includes(f.id)) && (!term || f.name.toLocaleLowerCase().includes(term)));
  return library.sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true})) : list;
}

// --- rendering ------------------------------------------------------------------------------------
function renderLibrary() {
  renderLibraryNav();
  renderLibraryFiles();
  renderLibrarySelection();
}
function renderLibraryNav() {
  const row = (view, label, count, glyph) => `<button class="lib-nav${library.view === view ? ' active' : ''}" data-view="${esc(view)}">${icon(glyph)}<span>${esc(label)}</span><small>${count}</small></button>`;
  $('libKinds').innerHTML = row('all', 'All files', library.files.length, 'grid') + Object.entries(LIB_KINDS)
    .map(([kind, [name, glyph]]) => [kind, name, glyph, library.files.filter(f => f.kind === kind).length]).filter(k => k[3])
    .map(([kind, name, glyph, count]) => row(kind, name, count, glyph)).join('');
  $('libGroups').innerHTML = library.groups.map(g => row(g.id, g.name, g.files.length, 'folder')).join('') || '<p class="lib-quiet">Groups keep related files together.</p>';
}
function renderLibraryFiles() {
  const group = library.groups.find(g => g.id === library.view), files = visibleFiles();
  $('libHeading').textContent = group ? group.name : library.view === 'all' ? 'All files' : LIB_KINDS[library.view]?.[0] || 'All files';
  $('libGroupTools').hidden = !group;
  document.querySelectorAll('[data-sort]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sort === library.sort));
  const chosen = files.filter(f => library.selected.has(f.id)).length;
  $('libSelectAll').textContent = files.length && chosen === files.length ? 'Clear' : 'Select all';
  $('libSelectAll').disabled = !files.length;
  $('libFiles').innerHTML = files.map(f => `<button class="lib-file${library.selected.has(f.id) ? ' selected' : ''}" data-file="${f.id}" aria-pressed="${library.selected.has(f.id)}">
    <span class="lib-art">${fileThumb(f)}<i class="lib-tick">${icon('check')}</i></span><strong title="${esc(f.name)}">${esc(f.name)}</strong>
    <small>${esc(fileLength(f))}</small><small>${new Date(f.created * 1000).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'})}${f.runs ? ` · ${f.runs} ${f.runs === 1 ? 'run' : 'runs'}` : ''}</small></button>`).join('')
    || `<div class="lib-empty"><h3>${library.files.length ? 'No files here' : 'Your files will appear here'}</h3><p>${group ? 'Select files in All files, then add them to this group.' : library.files.length ? 'Try another search.' : 'Import documents, data, images, video or audio to begin.'}</p></div>`;
}
function renderLibrarySelection() {
  const files = selectedFiles(), kinds = [...new Set(files.map(f => f.kind))], mixed = kinds.length > 1;
  $('libChosenCount').textContent = files.length ? `${files.length} ${files.length === 1 ? 'file' : 'files'} selected` : 'Nothing selected';
  const totals = !mixed && files.length ? `${files.reduce((n, f) => n + f.count, 0).toLocaleString()} ${files[0].unit}` : '';
  $('libChosenSummary').textContent = mixed ? 'Judge one kind at a time. Keep one kind below.' : totals;
  $('libKeep').hidden = !mixed;
  $('libKeep').innerHTML = kinds.map(kind => `<button class="lib-chip" data-keep="${kind}">Keep ${esc(LIB_KINDS[kind][0].toLowerCase())} (${files.filter(f => f.kind === kind).length})</button>`).join('');
  $('libChosen').innerHTML = files.map(f => `<li><span>${esc(f.name)}</span><button class="icon" data-unselect="${f.id}" aria-label="Remove ${esc(f.name)} from the selection" title="Remove from selection">${icon('close')}</button></li>`).join('');
  $('libUse').disabled = !files.length || mixed;
  $('libUse').textContent = files.length > 1 ? `Judge these ${files.length} files` : 'Judge this file';
  $('libOrganize').hidden = !files.length;
  $('libAddTo').innerHTML = library.groups.map(g => {
    const inside = files.every(f => g.files.includes(f.id));
    return `<button class="lib-chip${inside ? ' on' : ''}" data-group-toggle="${g.id}" aria-pressed="${inside}">${esc(g.name)}</button>`;
  }).join('');
  const one = files.length === 1 ? files[0] : null;
  $('libOneFile').hidden = !one;
  if (one) $('libRename').value = one.name;
}

// --- actions --------------------------------------------------------------------------------------
async function useSelection() {
  const files = selectedFiles(), group = library.groups.find(g => g.files.length === files.length && files.every(f => g.files.includes(f.id)));
  stopClip();
  const doc = await api('use_files', {ids: files.map(f => f.id), name: group?.name});
  $('libraryStudio').close();
  showDocument(doc);
  await refreshChunks();
  notify(`Ready to judge ${doc.name}.`);
}
async function saveGroup(payload) {
  await api('group_save', payload);
  await loadLibrary();
  renderLibrary();
}
function toggleFile(id) {
  library.selected.has(id) ? library.selected.delete(id) : library.selected.add(id);
  renderLibraryFiles();
  renderLibrarySelection();
}
$('sourceCard').onclick = () => guarded(openLibrary);
$('libBack').onclick = () => { stopClip(); $('libraryStudio').close(); };
$('libSearch').oninput = event => { library.search = event.target.value; renderLibraryFiles(); };
document.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { library.sort = b.dataset.sort; renderLibraryFiles(); });
$('libNavigation').onclick = event => {
  const view = event.target.closest('[data-view]')?.dataset.view;
  if (!view) return;
  library.view = view;
  const group = library.groups.find(g => g.id === view);
  if (group) library.selected = new Set(group.files);
  renderLibrary();
};
$('libFiles').onclick = event => { const id = event.target.closest('[data-file]')?.dataset.file; if (id) toggleFile(id); };
$('libFiles').ondblclick = event => {
  const id = event.target.closest('[data-file]')?.dataset.file;
  if (id) { library.selected = new Set([id]); guarded(useSelection); }
};
$('libSelectAll').onclick = () => {
  const files = visibleFiles(), all = files.every(f => library.selected.has(f.id));
  files.forEach(f => all ? library.selected.delete(f.id) : library.selected.add(f.id));
  renderLibraryFiles();
  renderLibrarySelection();
};
$('libChosen').onclick = event => { const id = event.target.closest('[data-unselect]')?.dataset.unselect; if (id) toggleFile(id); };
$('libKeep').onclick = event => {
  const kind = event.target.closest('[data-keep]')?.dataset.keep;
  if (!kind) return;
  library.selected = new Set(selectedFiles().filter(f => f.kind === kind).map(f => f.id));
  renderLibrary();
};
$('libUse').onclick = () => guarded(useSelection);
$('libAddTo').onclick = event => guarded(async () => {
  const group = library.groups.find(g => g.id === event.target.closest('[data-group-toggle]')?.dataset.groupToggle);
  if (!group) return;
  const ids = selectedFiles().map(f => f.id), inside = ids.every(id => group.files.includes(id));
  await saveGroup({id: group.id, name: group.name, files: inside ? group.files.filter(id => !ids.includes(id)) : [...group.files, ...ids]});
});
$('libNewGroup').onsubmit = event => guarded(async () => {
  event.preventDefault();
  await saveGroup({name: $('libNewGroupName').value, files: selectedFiles().map(f => f.id)});
  $('libNewGroupName').value = '';
});
$('libRenameGroup').onclick = () => guarded(async () => {
  const group = library.groups.find(g => g.id === library.view), name = prompt('Group name', group.name);
  if (name) await saveGroup({id: group.id, name, files: group.files});
});
$('libDeleteGroup').onclick = () => guarded(async () => {
  const group = library.groups.find(g => g.id === library.view);
  if (!confirm(`Delete the group “${group.name}”?\n\nThe files stay in your library.`)) return;
  await api('group_delete', {id: group.id});
  library.view = 'all';
  await loadLibrary();
  renderLibrary();
});
$('libRename').onchange = event => guarded(async () => {
  await api('library_rename', {id: selectedFiles()[0].id, name: event.target.value});
  await loadLibrary();
  renderLibrary();
});
$('libRemove').onclick = () => guarded(async () => {
  const file = selectedFiles()[0];
  if (!confirm(`Remove “${file.name}” from the library?\n\nRuns that used it keep their results.`)) return;
  await api('library_remove', {id: file.id});
  library.selected.delete(file.id);
  await loadLibrary();
  renderLibrary();
});
$('libImportToggle').onclick = event => { event.stopPropagation(); $('libImportMenu').hidden = !$('libImportMenu').hidden; };
$('libraryStudio').addEventListener('click', event => { if (!event.target.closest('#libImportMenu')) $('libImportMenu').hidden = true; });
$('libImportMenu').innerHTML = LIB_IMPORTS.map(([kind, name, hint]) => `<button data-import="${kind}"><strong>${name}</strong><small>${hint}</small></button>`).join('') +
  '<button data-import="paste"><strong>Paste text</strong><small>Type or paste directly</small></button><button data-import="sample"><strong>Sample story</strong><small>The Tell-Tale Heart · Edgar Allan Poe, 1843</small></button>';
$('libImportMenu').onclick = event => {
  const kind = event.target.closest('[data-import]')?.dataset.import;
  if (!kind) return;
  $('libImportMenu').hidden = true;
  if (kind === 'paste') $('pasteBtn').click();
  else if (kind === 'sample') $('sampleBtn').click();
  else openImport(kind);
};
icons($('libraryStudio'));
icons($('sourceCard'));
syncSourceCard();
