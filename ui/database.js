'use strict';
/* The results database: choose saved runs, line their items up side by side, measure agreement and export the record. */
const DB_PANELS = {table: 'Results', agreement: 'Agreement', crosstab: 'Cross-tab', mix: 'Label mix'};
const DB_LAYOUT = [{id: 'table', w: 6, h: 3}, {id: 'agreement', w: 2, h: 2}, {id: 'crosstab', w: 2, h: 2}, {id: 'mix', w: 2, h: 2}];
const DB_PAGE = 100, DB_ROW = 190;
const DB_FORMATS = [['bundle', 'Research bundle', 'ZIP with results, rubrics, prompts, model details, checksums and a README'], ['xlsx', 'Excel workbook', 'Results, long format, runs and agreement on separate sheets'],
                    ['csv-long', 'CSV, long format', 'One row per item and run. Best for R, Python and statistics tools'], ['csv-wide', 'CSV, side by side', 'One row per item, with each run in its own columns'],
                    ['json', 'JSON', 'Everything, including every label probability'], ['parquet', 'Parquet', 'Compact long format for data tools']];
const db = {runs: [], chosen: [], data: null, offset: 0, search: '', filter: '', show: 'all', sort: 'order', pair: null, widths: {}, layout: null, hidden: new Set(), parquet: false, max: 8, sequence: 0, timer: 0};

const dbRun = id => db.runs.find(r => r.id === id);
const dbName = id => 'R' + (db.chosen.indexOf(id) + 1);
const dbVersion = r => r.version ? ` v${r.version}` : '';
const dbPercent = value => value === undefined || value === null ? '–' : Math.round(value * 100) + '%';
const dbNumber = value => value === undefined || value === null ? '–' : value.toFixed(2);
const dbColors = r => VIZ.optionColors({mode: r.mode, options: r.options}, state.global.palette, state.global.theme);

// --- opening --------------------------------------------------------------------------------------
async function openDatabase() {
  const data = await api('db_runs');
  Object.assign(db, {runs: data.runs, parquet: data.parquet, max: data.max, offset: 0});
  db.layout ??= clone(state.settings.dbLayout || DB_LAYOUT);
  db.hidden = new Set(state.settings.dbHidden || []);
  const current = dbRun(state.job?.id);
  db.chosen = db.chosen.filter(dbRun);
  if (!db.chosen.length && current) db.chosen = [current.id, ...relatedRuns(current, 'models').slice(0, db.max - 1).map(r => r.id)];
  if (!db.chosen.length && db.runs[0]) db.chosen = [db.runs[0].id];
  const sequence = ++db.sequence;
  const first = db.chosen.length ? await api('db_compare', dbRequest()).catch(e => { notify(e.message); return null; }) : null;
  if (sequence === db.sequence) dbAdopt(first);
  $('databaseStudio').showModal();
  renderDbRuns();
  renderDbPanels();
  drawDatabase();
}
function dbRequest() { return {runs: db.chosen, offset: db.offset, limit: DB_PAGE, show: db.show, search: db.search, sort: db.sort}; }
function dbAdopt(data) {
  db.data = data;
  if (data && db.chosen.length > 1 && !(db.pair && db.chosen.includes(db.pair[0]) && db.chosen.includes(db.pair[1]))) db.pair = db.chosen.slice(0, 2);
}
function relatedRuns(run, kind) {
  return db.runs.filter(r => r.id !== run.id && r.document_id === run.document_id &&
    (kind === 'models' ? r.fingerprint === run.fingerprint && r.model !== run.model : r.model === run.model && r.fingerprint !== run.fingerprint));
}
function saveDbLayout() {
  state.settings.dbLayout = db.layout;
  state.settings.dbHidden = [...db.hidden];
  guarded(() => api('settings', {value: state.settings}));
}

// --- choosing runs --------------------------------------------------------------------------------
function renderDbRuns() {
  const term = db.filter.toLocaleLowerCase(), groups = new Map();
  for (const r of db.runs) {
    if (term && ![r.rubric, r.model_name, r.source].join(' ').toLocaleLowerCase().includes(term)) continue;
    const key = r.rubric_id || r.rubric;
    groups.has(key) || groups.set(key, {name: r.rubric, runs: []});
    groups.get(key).runs.push(r);
  }
  $('dbRunList').innerHTML = [...groups.values()].map(g => `<section><h3>${esc(g.name)}</h3>${g.runs.map(r => {
    const on = db.chosen.includes(r.id), full = !on && db.chosen.length >= db.max;
    return `<label class="db-run${on ? ' on' : ''}${full ? ' full' : ''}"><input type="checkbox" data-run="${r.id}" ${on ? 'checked' : ''} ${full ? 'disabled' : ''}>
      <span><strong>${esc(r.model_name)}<em>${on ? dbName(r.id) : ''}</em></strong><small>${esc(r.source)}</small>
      <small>Version ${r.version || '–'} · ${r.done.toLocaleString()} items · ${new Date(r.created * 1000).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</small></span></label>`;
  }).join('')}</section>`).join('') || '<p class="lib-quiet">No saved runs match.</p>';
  const anchor = dbRun(db.chosen[0]), room = db.chosen.length < db.max;
  const missing = kind => anchor ? relatedRuns(anchor, kind).filter(r => !db.chosen.includes(r.id)) : [];
  $('dbOtherModels').disabled = !room || !missing('models').length;
  $('dbOtherRubrics').disabled = !room || !missing('rubrics').length;
  $('dbChosenCount').textContent = `${db.chosen.length} of ${db.max} runs`;
}
function addRelated(kind) {
  const anchor = dbRun(db.chosen[0]);
  for (const r of relatedRuns(anchor, kind)) if (db.chosen.length < db.max && !db.chosen.includes(r.id)) db.chosen.push(r.id);
  changedRuns();
}
function changedRuns() {
  db.offset = 0;
  db.pair = null;
  renderDbRuns();
  guarded(refreshDatabase);
}

// --- loading --------------------------------------------------------------------------------------
async function refreshDatabase() {
  const sequence = ++db.sequence;
  if (!db.chosen.length) { db.data = null; drawDatabase(); return; }
  const data = await api('db_compare', dbRequest());
  if (sequence !== db.sequence) return;
  dbAdopt(data);
  drawDatabase();
}
function drawDatabase() {
  const empty = !db.data;
  $('dbEmpty').hidden = !empty;
  $('dbPanels').hidden = empty;
  if (empty) return;
  fillDbSort();
  drawDbTable();
  drawDbAgreement();
  drawDbMix();
  guarded(drawDbCrosstab);
}
function fillDbSort() {
  const options = [['order', 'Source order'], ['difference', 'Biggest differences first'], ...db.chosen.map(id => [`certainty:${id}`, `${dbName(id)} least certain first`])];
  if (!options.some(([value]) => value === db.sort)) db.sort = 'order';
  $('dbSort').innerHTML = options.map(([value, name]) => `<option value="${esc(value)}">${esc(name)}</option>`).join('');
  $('dbSort').value = db.sort;
}

// --- results table --------------------------------------------------------------------------------
function dbItem(row) {
  if (row.audio) return clipMarkup(row);
  if (row.image) return `<img loading="lazy" src="${esc(state.status.media_base + row.image)}" alt="Item ${row.number}">`;
  return `<p>${esc(row.text)}</p>`;
}
function dbCell(row, id) {
  const cell = row.cells[id], run = dbRun(id);
  if (!cell) return '<td class="db-none">Not in this run</td>';
  const color = dbColors(run)[cell.index], mark = cell.human ? `<i class="db-human${cell.human.toLocaleLowerCase() === cell.label.toLocaleLowerCase() ? ' same' : ''}" title="Your label: ${esc(cell.human)}">${esc(cell.human)}</i>` : '';
  return `<td><span class="db-label"><b style="background:${color}"></b>${esc(cell.label)}</span><span class="db-meter"><i style="width:${cell.certainty * 100}%;background:${color}"></i></span>
    <small>${dbPercent(cell.certainty)} certain${cell.score === null || cell.score === undefined ? '' : ` · score ${cell.score.toFixed(0)}`}</small>${mark}</td>`;
}
function drawDbTable() {
  const data = db.data, runs = db.chosen.map(dbRun);
  $('dbTableHead').innerHTML = `<tr><th class="db-item-head" style="width:${db.widths.item || 300}px">Item</th>${runs.map(r => `<th data-column="${r.id}" style="width:${db.widths[r.id] || 200}px" title="Drag to rearrange">
    <strong>${dbName(r.id)} · ${esc(r.model_name)}</strong><small>${esc(r.rubric)}${dbVersion(r)}</small><small>${esc(r.source)}</small>
    <button class="db-open" data-open-run="${r.id}">Open</button><span class="db-column-size" data-size="${r.id}" title="Drag to resize"></span></th>`).join('')}</tr>`;
  $('dbTableBody').innerHTML = data.rows.map(row => `<tr class="${row.agree === false ? 'differs' : ''}"><th scope="row"><span class="db-number">${row.number}</span>${dbItem(row)}<small>${esc(row.source || '')}</small></th>${db.chosen.map(id => dbCell(row, id)).join('')}</tr>`).join('')
    || `<tr><td class="db-nothing" colspan="${db.chosen.length + 1}">No items match this filter.</td></tr>`;
  const last = Math.min(data.total, db.offset + DB_PAGE);
  $('dbPageLabel').textContent = data.total ? `${(db.offset + 1).toLocaleString()}–${last.toLocaleString()} of ${data.total.toLocaleString()}` : '0 items';
  $('dbPrev').disabled = !db.offset;
  $('dbNext').disabled = last >= data.total;
  $('dbTableWidth').style.width = (db.widths.item || 300) + db.chosen.reduce((n, id) => n + (db.widths[id] || 200), 0) + 'px';
  wireDbColumns();
}
function wireDbColumns() {
  dbColumnSorter?.destroy();
  dbColumnSorter = Sortable.create($('dbTableHead').firstElementChild, {draggable: 'th[data-column]', filter: 'button,.db-column-size', preventOnFilter: false, animation: 140, direction: 'horizontal', forceFallback: true, fallbackTolerance: 5, onEnd: () => {
    db.chosen = [...$('dbTableHead').querySelectorAll('th[data-column]')].map(th => th.dataset.column);
    renderDbRuns();
    guarded(refreshDatabase);
  }});
}
let dbColumnSorter = null;
function startColumnResize(event, id) {
  event.preventDefault(); event.stopPropagation();
  const start = event.clientX, width = db.widths[id] || 200, handle = event.target, head = handle.closest('th');
  handle.setPointerCapture(event.pointerId);
  const move = e => { db.widths[id] = clamp(width + e.clientX - start, 130, 560); head.style.width = db.widths[id] + 'px'; $('dbTableWidth').style.width = (db.widths.item || 300) + db.chosen.reduce((n, c) => n + (db.widths[c] || 200), 0) + 'px'; };
  const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
}

// --- agreement ------------------------------------------------------------------------------------
function pairOf(a, b) { return db.data.statistics.pairs.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a)); }
function drawDbAgreement() {
  const ids = db.chosen, stats = db.data.statistics;
  if (ids.length < 2) { $('dbAgreement').innerHTML = '<p class="db-hint">Choose two or more runs to measure how closely they agree.</p>'; return; }
  const cell = (a, b) => {
    if (a === b) return '<td class="db-self"></td>';
    const p = pairOf(a, b), value = p.comparable ? p.agreement : p.correlation, shown = p.comparable ? dbPercent(p.agreement) : p.correlation === undefined ? '–' : 'r ' + p.correlation.toFixed(2);
    const detail = p.overlap !== undefined ? 'Share of items with the same tag set, and how much the tag sets overlap' : p.comparable ? `Cohen's kappa ${dbNumber(p.kappa)}${p.weighted_kappa === null || p.weighted_kappa === undefined ? '' : `, weighted ${dbNumber(p.weighted_kappa)}`}` : p.correlation === undefined ? 'These runs use different labels' : 'Score correlation, because the labels differ';
    const active = db.pair && db.pair.includes(a) && db.pair.includes(b);
    return `<td><button class="${active ? 'active' : ''}" data-pair="${a}|${b}" style="--share:${Math.max(0, value ?? 0) * 55}%" title="${esc(detail)} · ${p.shared} items in common"><strong>${shown}</strong><small>${p.overlap !== undefined ? 'overlap ' + dbPercent(p.overlap) : p.comparable ? 'κ ' + dbNumber(p.kappa) : p.shared + ' items'}</small></button></td>`;
  };
  $('dbAgreement').innerHTML = `<table class="db-matrix"><thead><tr><th></th>${ids.map(id => `<th title="${esc(dbRun(id).model_name)}">${dbName(id)}</th>`).join('')}</tr></thead><tbody>${ids.map(a => `<tr><th title="${esc(dbRun(a).model_name)}">${dbName(a)}</th>${ids.map(b => cell(a, b)).join('')}</tr>`).join('')}</tbody></table>
    <p class="db-hint">${stats.agree + stats.disagree ? `${stats.disagree.toLocaleString()} of ${(stats.agree + stats.disagree).toLocaleString()} shared items differ. κ is agreement beyond chance.` : 'These runs use different labels, so ordered rubrics are compared by score correlation (r).'} Select a cell to see its cross-tab.</p>`;
}
async function drawDbCrosstab() {
  if (!db.pair || db.chosen.length < 2) { $('dbCrosstab').innerHTML = '<p class="db-hint">Choose two runs to see where their labels meet.</p>'; return; }
  const [a, b] = db.pair, sequence = db.sequence, table = await api('db_crosstab', {runs: db.chosen, a, b});
  if (sequence !== db.sequence) return;
  const top = Math.max(1, ...table.table.flat());
  $('dbCrosstab').innerHTML = `<p class="db-axis"><b>${dbName(a)}</b> ${esc(dbRun(a).model_name)} down · <b>${dbName(b)}</b> ${esc(dbRun(b).model_name)} across</p><table class="db-matrix db-cross"><thead><tr><th></th>${table.columns.map(c => `<th title="${esc(c)}">${esc(c)}</th>`).join('')}</tr></thead><tbody>
    ${table.table.map((row, i) => `<tr><th title="${esc(table.rows[i])}">${esc(table.rows[i])}</th>${row.map(n => `<td style="--share:${n / top * 62}%"><span>${n || ''}</span></td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function drawDbMix() {
  const stats = db.data.statistics.runs;
  $('dbMix').innerHTML = db.chosen.map(id => {
    const run = dbRun(id), s = stats[id], colors = dbColors(run), total = Math.max(1, s.items);
    return `<div class="db-mix-row"><strong>${dbName(id)} <span>${esc(run.model_name)}</span></strong><div class="db-stack">${s.counts.map((n, i) => n ? `<i style="flex:${n};background:${colors[i]}" title="${esc(run.labels[i])}: ${n} (${Math.round(n / total * 100)}%)"></i>` : '').join('')}</div>
      <p>${s.counts.map((n, i) => n ? `<span><b style="background:${colors[i]}"></b>${esc(run.labels[i])} ${Math.round(n / total * 100)}%</span>` : '').join('')}</p>
      <small>${dbPercent(s.certainty)} average certainty${s.labelled ? ` · matches ${s.matches} of your ${s.labelled} labels` : ''}</small></div>`;
  }).join('');
}

// --- arranging panels -----------------------------------------------------------------------------
function renderDbPanels() {
  $('dbPanelToggles').innerHTML = Object.entries(DB_PANELS).map(([id, name]) => `<button class="lib-chip${db.hidden.has(id) ? '' : ' on'}" data-toggle-panel="${id}" aria-pressed="${!db.hidden.has(id)}">${name}</button>`).join('');
  layoutDbPanels();
}
function layoutDbPanels() {
  const visible = db.layout.filter(p => !db.hidden.has(p.id)), placed = packCards(visible, 6);
  document.querySelectorAll('.db-panel').forEach(el => { el.hidden = db.hidden.has(el.dataset.panel); });
  for (const p of placed) { const el = document.querySelector(`.db-panel[data-panel="${p.id}"]`); el.style.gridColumn = `${p.x + 1} / span ${p.w}`; el.style.gridRow = `${p.y + 1} / span ${p.h}`; }
  db.placed = placed;
}
function startPanelResize(event, panel) {
  event.preventDefault();
  const host = $('dbPanels'), item = db.layout.find(p => p.id === panel.dataset.panel), box = host.getBoundingClientRect(), node = db.placed.find(p => p.id === item.id), cell = (box.width - 12 * 5) / 6, handle = event.target;
  handle.setPointerCapture(event.pointerId);
  const move = e => {
    const area = host.getBoundingClientRect();
    item.w = clamp(Math.round((e.clientX - area.left - node.x * (cell + 12) + 12) / (cell + 12)), 2, 6 - node.x);
    item.h = clamp(Math.round((e.clientY - area.top - node.y * (DB_ROW + 12) + 12) / (DB_ROW + 12)), 1, 4);
    layoutDbPanels();
  };
  const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); saveDbLayout(); };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
}

// --- saved views and export -----------------------------------------------------------------------
function renderDbViews() {
  const views = state.settings.dbViews || [];
  $('dbViewList').innerHTML = views.map((v, i) => `<div class="db-view"><span>${esc(v.name)}<small>${v.runs.length} runs</small></span><button data-view-open="${i}">Open</button><button data-view-merge="${i}" title="Add these runs to the current view">Merge</button><button class="icon" data-view-delete="${i}" aria-label="Delete ${esc(v.name)}" title="Delete">${icon('trash')}</button></div>`).join('') || '<p class="db-hint">Save the runs you are comparing to come back to them.</p>';
}
function renderDbExport() {
  $('dbFormats').innerHTML = DB_FORMATS.map(([id, name, hint]) => { const off = id === 'parquet' && !db.parquet; return `<button data-format="${id}" ${off ? 'disabled' : ''}><strong>${name}</strong><small>${off ? 'Needs an extra component' : hint}</small></button>`; }).join('');
}
async function exportDatabase(format) {
  if (!db.chosen.length) throw Error('Choose at least one run.');
  $('dbExportStatus').textContent = 'Preparing…';
  const filtered = $('dbExportFiltered').checked, name = db.chosen.length === 1 ? dbRun(db.chosen[0]).rubric : `Judy comparison of ${db.chosen.length} runs`;
  const path = await api('db_export', {runs: db.chosen, format, name, show: filtered ? db.show : 'all', search: filtered ? db.search : '', sort: db.sort});
  $('dbExportStatus').innerHTML = `Saved ${esc(path.split(/[\\/]/).pop())} <button class="text-button" id="dbOpenExports">Open folder</button>`;
  $('dbOpenExports').onclick = () => guarded(() => api('open_exports'));
}

// --- wiring ---------------------------------------------------------------------------------------
const toggleDbMenu = id => { const open = $(id).hidden; document.querySelectorAll('.db-menu').forEach(m => { m.hidden = true; }); $(id).hidden = !open; };
$('databaseBtn').onclick = () => guarded(openDatabase);
$('dbBack').onclick = () => { stopClip(); $('databaseStudio').close(); };
$('dbRunSearch').oninput = event => { db.filter = event.target.value; renderDbRuns(); };
$('dbRunList').onchange = event => {
  const id = event.target.dataset.run;
  if (!id) return;
  db.chosen = event.target.checked ? [...db.chosen, id] : db.chosen.filter(r => r !== id);
  changedRuns();
};
$('dbOtherModels').onclick = () => addRelated('models');
$('dbOtherRubrics').onclick = () => addRelated('rubrics');
$('dbClear').onclick = () => { db.chosen = []; changedRuns(); };
$('dbPanelToggles').onclick = event => {
  const id = event.target.closest('[data-toggle-panel]')?.dataset.togglePanel;
  if (!id) return;
  db.hidden.has(id) ? db.hidden.delete(id) : db.hidden.add(id);
  renderDbPanels(); saveDbLayout();
};
$('dbShow').onchange = event => { db.show = event.target.value; db.offset = 0; guarded(refreshDatabase); };
$('dbSort').onchange = event => { db.sort = event.target.value; db.offset = 0; guarded(refreshDatabase); };
$('dbSearch').oninput = event => { db.search = event.target.value; db.offset = 0; clearTimeout(db.timer); db.timer = setTimeout(() => guarded(refreshDatabase), 220); };
$('dbPrev').onclick = () => { db.offset = Math.max(0, db.offset - DB_PAGE); guarded(refreshDatabase); };
$('dbNext').onclick = () => { db.offset += DB_PAGE; guarded(refreshDatabase); };
$('dbTableHead').addEventListener('pointerdown', event => { const id = event.target.dataset?.size; if (id) startColumnResize(event, id); });
$('dbTableHead').addEventListener('click', event => {
  const id = event.target.closest('[data-open-run]')?.dataset.openRun;
  if (id) guarded(async () => { stopClip(); $('databaseStudio').close(); await openRun(id); });
});
$('dbAgreement').onclick = event => { const pair = event.target.closest('[data-pair]')?.dataset.pair; if (pair) { db.pair = pair.split('|'); drawDbAgreement(); guarded(drawDbCrosstab); } };
$('dbPanels').addEventListener('pointerdown', event => { if (event.target.classList.contains('db-panel-size')) startPanelResize(event, event.target.closest('.db-panel')); });
Sortable.create($('dbPanels'), {draggable: '.db-panel', handle: '.db-panel-head', filter: 'input,select,sl-select,button', preventOnFilter: false, animation: 150, forceFallback: true, fallbackTolerance: 5, onEnd: () => {
  const order = [...$('dbPanels').querySelectorAll('.db-panel')].map(el => el.dataset.panel);
  db.layout.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  layoutDbPanels(); saveDbLayout();
}});
$('dbViewsToggle').onclick = event => { event.stopPropagation(); renderDbViews(); toggleDbMenu('dbViewsMenu'); };
$('dbExportToggle').onclick = event => { event.stopPropagation(); renderDbExport(); $('dbExportStatus').textContent = ''; toggleDbMenu('dbExportMenu'); };
$('databaseStudio').addEventListener('click', event => { if (!event.target.closest('.db-menu')) document.querySelectorAll('.db-menu').forEach(m => { m.hidden = true; }); });
$('dbFormats').onclick = event => { const format = event.target.closest('[data-format]')?.dataset.format; if (format) guarded(async () => { try { await exportDatabase(format); } catch (error) { $('dbExportStatus').textContent = error.message; throw error; } }); };
$('dbSaveView').onsubmit = event => {
  event.preventDefault();
  const name = $('dbViewName').value.trim();
  if (!name || !db.chosen.length) return;
  state.settings.dbViews = [...(state.settings.dbViews || []).filter(v => v.name !== name), {name, runs: [...db.chosen]}];
  $('dbViewName').value = '';
  guarded(() => api('settings', {value: state.settings}));
  renderDbViews();
};
$('dbViewList').onclick = event => {
  const views = state.settings.dbViews || [], target = event.target.closest('button');
  if (!target) return;
  if (target.dataset.viewDelete !== undefined) { views.splice(+target.dataset.viewDelete, 1); guarded(() => api('settings', {value: state.settings})); renderDbViews(); return; }
  const view = views[+(target.dataset.viewOpen ?? target.dataset.viewMerge)], runs = view.runs.filter(dbRun);
  db.chosen = (target.dataset.viewMerge !== undefined ? [...new Set([...db.chosen, ...runs])] : runs).slice(0, db.max);
  $('dbViewsMenu').hidden = true;
  changedRuns();
};
icons($('databaseStudio'));
icons($('databaseBtn'));
