'use strict';
/* Source-linked workspaces: cards that show the items themselves, stay in step with every chart, and compare runs. */
const HTML_CARDS = ['source', 'gallery', 'reader', 'across', 'board'], COMPARE_CARDS = ['ribbon', 'overlay', 'across'], LINKED_CARDS = [...HTML_CARDS, 'context'];
const GALLERY_STEP = 60, READER_LIMIT = 1500, BOARD_STEP = 40, CLOSE_CALL = .1;
/* Charts for items that stand alone, like the rows of a table or a set of photos, where the order means nothing. */
const LABEL_CARDS = ['labelbars', 'runnerup', 'breakdown', 'board'];
const CARD_INFO = {
  source: ['Source viewer', 'The selected item, with its label probabilities'], board: ['Items by label', 'Every item under the label it won, close calls marked'], gallery: ['Source gallery', 'Every item, filterable by label'], reader: ['Annotated reader', 'The full text, tinted by label'],
  timeline: ['Source timeline', 'Every item in order, colored by label'], ribbon: ['Run ribbons', 'Each run’s label for every item, stacked'], overlay: ['Run overlay', 'Scores from several runs on one chart'], across: ['Item across runs', 'How each run judged the selected item'],
  tagtrack: ['Tag timeline', 'Which tags apply to each item, in order'], tagbars: ['Tag frequency', 'How many items carry each tag'], cooccur: ['Tag pairs', 'How often two tags appear together'], tagcount: ['Tags per item', 'How many tags items usually carry']
};
const WORKSPACE_TEMPLATES = [
  {id: 'reading', name: 'Close reading', kinds: ['text', 'data'], columns: 4, cards: [['reader', 2, 2], ['source', 2, 1], ['area', 2, 1], ['timeline', 4, 1], ['stream', 2, 1], ['distribution', 1, 1], ['treemap', 1, 1]]},
  {id: 'images', name: 'Image review', kinds: ['images'], columns: 4, cards: [['gallery', 3, 2], ['source', 1, 2], ['treemap', 1, 1], ['distribution', 1, 1], ['scatter', 1, 1], ['ranked', 1, 1]]},
  {id: 'frames', name: 'Frame timeline', kinds: ['video'], columns: 4, cards: [['timeline', 4, 1], ['source', 2, 2], ['area', 2, 1], ['stream', 2, 1], ['gallery', 4, 2]]},
  {id: 'listening', name: 'Listening room', kinds: ['audio'], columns: 4, cards: [['timeline', 4, 1], ['source', 2, 2], ['area', 2, 1], ['stream', 2, 1], ['gallery', 4, 2]]},
  {id: 'labels', name: 'Label review', kinds: ['data', 'images'], columns: 4, get cards() { return [['labelbars', 2, 1], ['runnerup', 2, 1], ['board', 3, 2], ['source', 1, 2], ...(hasGroups() ? [['breakdown', 4, 1]] : [])]; }},
  {id: 'tags-reading', name: 'Tag review', tagged: true, kinds: ['text', 'data'], columns: 4, cards: [['tagtrack', 4, 1], ['tagbars', 2, 1], ['cooccur', 2, 1], ['reader', 2, 2], ['source', 2, 2]]},
  {id: 'tags-media', name: 'Tag review', tagged: true, kinds: ['images', 'video', 'audio'], columns: 4, cards: [['tagtrack', 4, 1], ['tagbars', 2, 1], ['cooccur', 2, 1], ['gallery', 3, 2], ['source', 1, 2]]},
  {id: 'models', name: 'Compare models', compare: 'models', columns: 4, cards: [['ribbon', 4, 1], ['overlay', 2, 1], ['across', 1, 2], ['source', 1, 2], ['timeline', 2, 1]]},
  {id: 'rubrics', name: 'Compare rubrics', compare: 'rubrics', columns: 4, cards: [['ribbon', 4, 1], ['overlay', 2, 1], ['across', 1, 2], ['source', 1, 2], ['timeline', 2, 1]]}
];
const hasGroups = () => !!(state.job && VIZ.groupField({}, state.job));
/* A category run over items that stand alone opens on its labels, not on charts that follow the source in order. */
const opensOnLabels = () => !!state.job && state.job.config?.mode === 'categories' && ['data', 'images'].includes(sourceKind());
const sourceKind = () => state.job?.modality === 'text' ? (state.doc?.structured ? 'data' : 'text') : state.job?.modality || 'text';
const cardPalette = c => c.palette === 'global' ? state.global.palette : c.palette;
const cardMode = c => VIZ.theme(c, state.global).light ? 'light' : 'dark';
const cardColors = c => VIZ.optionColors(state.job.config, cardPalette(c), cardMode(c), c.reverse);
const resultAt = index => state.job?.results.find(r => r.index === index);
const focusRow = () => resultAt(state.focusIndex) || state.job?.results[0];

function itemMedia(chunk, full = true) {
  if (chunk.audio) return clipMarkup(chunk);
  if (chunk.image) return `<img ${full ? '' : 'loading="lazy"'} src="${esc(state.status.media_base + chunk.image)}" alt="${esc(chunk.text || 'Source image')}">`;
  return `<p>${esc(full ? chunk.text : String(chunk.text).slice(0, 150))}</p>`;
}
function itemName(chunk, position) {
  return chunk.audio ? chunk.name : chunk.timestamp !== undefined ? `${chunk.timestamp.toFixed(2)} s` : chunk.source ? `${chunk.source} · item ${position + 1}` : `Item ${position + 1}`;
}

// --- selecting an item everywhere at once ------------------------------------------------------------
function focusItem(index, from) {
  state.focusIndex = index;
  VIZ.focus = index;
  for (const c of state.cards) {
    if (c.id === from) continue;
    if (c.type === 'context') { const at = VIZ.rowsFor(c, state.job).findIndex(r => r.index === index); if (at >= 0 && at !== c.contextIndex) { c.contextIndex = at; renderContextCard(c); } }
    else if (c.type === 'source' || c.type === 'across') drawHtmlCard(c);
    else if (c.type === 'gallery' || c.type === 'reader' || c.type === 'board') markFocused(c);
    else charts.get('chart-' + c.id)?.setOption({series: [{id: 'judy-focus', markLine: VIZ.focusMark(c, state.job)}]});
  }
}
function markFocused(c) {
  const host = $('chart-' + c.id);
  host?.querySelectorAll('[data-focus].selected').forEach(el => el.classList.remove('selected'));
  const target = host?.querySelector(`[data-focus="${state.focusIndex}"]`);
  if (!target) return;
  target.classList.add('selected');
  const box = host.querySelector('.card-scroll'), a = target.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - b.height / 3;
}

// --- the cards made of source material --------------------------------------------------------------
function drawHtmlCard(c) {
  const host = $('chart-' + c.id);
  if (!host || !state.job?.results.length) return;
  host.classList.add('html-card');
  ({source: drawSource, gallery: drawGallery, reader: drawReader, across: drawAcross, board: drawBoard})[c.type](c, host);
}
function distribution(row, cfg, colors, tags = null) {
  const on = tags || (isTagged(cfg) ? VIZ.tagsOf(row, state.job) : [row.label_index]), names = VIZ.labelNames(cfg, state.global);
  return row.probabilities.map((p, i) => `<div class="sc-bar${on.includes(i) ? ' top' : ''}"><span title="${esc(cfg.options[i].label)}">${esc(names[i])}</span><div><i style="width:${p * 100}%;background:${colors[i]}"></i></div><b>${(p * 100).toFixed(1)}%</b></div>`).join('');
}
function drawSource(c, host) {
  const row = focusRow(), job = state.job, chunk = job.chunks[row.index], position = job.results.indexOf(row), colors = cardColors(c), key = [job.id, row.index, cardMode(c), colors.join(), JSON.stringify(job.tag_cutoffs || {})].join(':');
  if (host.dataset.shown === key) return;
  stopIfLeaving(host);
  host.dataset.shown = key;
  host.innerHTML = `<div class="sc-nav"><button class="icon" data-step="-1" aria-label="Previous item" title="Previous item" ${position ? '' : 'disabled'}>${icon('left')}</button><span>${esc(itemName(chunk, row.index))}<small>${position + 1} of ${job.results.length.toLocaleString()}</small></span><button class="icon" data-step="1" aria-label="Next item" title="Next item" ${position < job.results.length - 1 ? '' : 'disabled'}>${icon('arrow')}</button></div>
    <div class="sc-media card-scroll">${itemMedia(chunk)}</div><div class="sc-dist">${distribution(row, job.config, colors)}</div>`;
  host.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { const next = job.results[position + +b.dataset.step]; if (next) focusItem(next.index); });
}
function stopIfLeaving(host) { if (clipPlaying && host.contains(clipPlaying)) stopClip(); }
function drawGallery(c, host) {
  const job = state.job, colors = cardColors(c), labels = job.config.options.map((o, i) => ({...o, label: VIZ.labelNames(job.config, state.global)[i]})), limit = c.galleryLimit || GALLERY_STEP;
  const tagged = isTagged(job.config), has = (r, i) => tagged ? VIZ.tagsOf(r, job).includes(i) : r.label_index === i;
  const counts = labels.map((_, i) => job.results.filter(r => has(r, i)).length);
  let rows = job.results.filter(r => c.galleryLabel === undefined || has(r, c.galleryLabel));
  if (c.gallerySort === 'certainty') rows = [...rows].sort((a, b) => a.certainty - b.certainty);
  const top = host.querySelector('.card-scroll')?.scrollTop || 0;
  host.innerHTML = `<div class="sg-tools"><button class="sg-chip${c.galleryLabel === undefined ? ' on' : ''}" data-label="">All ${job.results.length.toLocaleString()}</button>${labels.map((o, i) => counts[i] ? `<button class="sg-chip${c.galleryLabel === i ? ' on' : ''}" data-label="${i}"><b style="background:${colors[i]}"></b>${esc(o.label)} ${counts[i]}</button>` : '').join('')}<button class="sg-sort" data-sort title="Change the order">${c.gallerySort === 'certainty' ? 'Least certain first' : 'Source order'}</button></div>
    <div class="sg-grid card-scroll ${job.chunks[0]?.image ? 'pictures' : ''}">${rows.slice(0, limit).map(r => { const chunk = job.chunks[r.index]; const on = tagged ? VIZ.tagsOf(r, job) : []; return `<div class="sg-tile${r.index === state.focusIndex ? ' selected' : ''}" role="button" tabindex="0" data-focus="${r.index}" style="--tile:${tagged ? (on.length ? colors[on[0]] : 'transparent') : colors[r.label_index]}" title="${tagged ? esc(on.map(i => labels[i].label).join(', ') || 'No tags') : `${esc(labels[r.label_index].label)} · ${(r.certainty * 100).toFixed(0)}%`}">${itemMedia(chunk, false)}${tagged ? `<div class="tag-list">${tagChips(on, job.config, colors)}</div>` : `<small><b></b>${esc(labels[r.label_index].label)}<span>${(r.certainty * 100).toFixed(0)}%</span></small>`}</div>`; }).join('')}${rows.length > limit ? `<button class="sg-more" data-more>Show ${Math.min(GALLERY_STEP, rows.length - limit)} more of ${(rows.length - limit).toLocaleString()}</button>` : ''}</div>`;
  host.querySelector('.card-scroll').scrollTop = top;
  host.querySelectorAll('[data-label]').forEach(b => b.onclick = () => { c.galleryLabel = b.dataset.label === '' ? undefined : +b.dataset.label; c.galleryLimit = GALLERY_STEP; drawHtmlCard(c); persist(); });
  host.querySelector('[data-sort]').onclick = () => { c.gallerySort = c.gallerySort === 'certainty' ? 'source' : 'certainty'; drawHtmlCard(c); persist(); };
  host.querySelector('[data-more]')?.addEventListener('click', () => { c.galleryLimit = limit + GALLERY_STEP; drawHtmlCard(c); });
  bindFocus(c, host);
}
function drawBoard(c, host) {
  const job = state.job, colors = cardColors(c), names = VIZ.labelNames(job.config, state.global), limit = c.boardLimit || BOARD_STEP, top = host.querySelector('.card-scroll')?.scrollLeft || 0;
  const hidden = new Set(c.hiddenLabels || []), rows = VIZ.rowsFor(c, job), gap = r => { const b = VIZ.secondOf(r); return b < 0 ? 1 : r.probabilities[r.label_index] - r.probabilities[b]; };
  const columns = job.config.options.map((o, i) => ({i, items: rows.filter(r => r.label_index === i)})).filter(col => col.items.length && !hidden.has(job.config.options[col.i].label)).sort((a, b) => b.items.length - a.items.length);
  const close = rows.filter(r => gap(r) < CLOSE_CALL).length, sorter = c.boardSort === 'close' ? (a, b) => gap(a) - gap(b) : c.boardSort === 'source' ? (a, b) => a.index - b.index : (a, b) => b.certainty - a.certainty;
  const item = r => { const chunk = job.chunks[r.index], b = VIZ.secondOf(r), near = gap(r) < CLOSE_CALL; return `<div class="sb-item${near ? ' close' : ''}${r.index === state.focusIndex ? ' selected' : ''}" role="button" tabindex="0" data-focus="${r.index}">${chunk.image ? `<img loading="lazy" src="${esc(state.status.media_base + chunk.image)}" alt="${esc(chunk.text || '')}">` : chunk.audio ? `<p>${esc(chunk.name)}</p>` : `<p>${esc(String(chunk.text).slice(0, 220))}${String(chunk.text).length > 220 ? '…' : ''}</p>`}<small><span>${(r.certainty * 100).toFixed(0)}%</span>${near && b >= 0 ? `<em title="The next choice was within ${Math.round(CLOSE_CALL * 100)} points">or ${esc(names[b])} ${(r.probabilities[b] * 100).toFixed(0)}%</em>` : ''}</small></div>`; };
  host.innerHTML = `<div class="sg-tools"><span class="sb-note">${close ? `${close.toLocaleString()} of ${rows.length.toLocaleString()} are close calls` : 'No close calls'}</span><button class="sg-sort" data-sort title="Change the order">${{close: 'Close calls first', source: 'Source order'}[c.boardSort] || 'Most certain first'}</button></div>
    <div class="sb-columns card-scroll">${columns.map(col => `<section style="--tile:${colors[col.i]}"><h4><b></b><span title="${esc(job.config.options[col.i].label)}">${esc(names[col.i])}</span><small>${col.items.length.toLocaleString()}</small></h4><div class="sb-list">${[...col.items].sort(sorter).slice(0, limit).map(item).join('')}${col.items.length > limit ? `<button class="sg-more" data-more>Show ${Math.min(BOARD_STEP, col.items.length - limit)} more of ${(col.items.length - limit).toLocaleString()}</button>` : ''}</div></section>`).join('')}</div>`;
  host.querySelector('.card-scroll').scrollLeft = top;
  host.querySelector('[data-sort]').onclick = () => { c.boardSort = {certain: 'close', close: 'source', source: 'certain'}[c.boardSort || 'certain']; drawHtmlCard(c); persist(); };
  host.querySelectorAll('[data-more]').forEach(b => b.onclick = event => { event.stopPropagation(); c.boardLimit = limit + BOARD_STEP; drawHtmlCard(c); });
  bindFocus(c, host);
}
function bindFocus(c, host) {
  const box = host.querySelector('.card-scroll');
  box.onclick = event => { if (event.target.closest('.audio-clip')) return; const el = event.target.closest('[data-focus]'); if (el) { focusItem(+el.dataset.focus, c.id); markFocused(c); } };
  box.onkeydown = event => { if ((event.key === 'Enter' || event.key === ' ') && event.target.dataset.focus !== undefined) { event.preventDefault(); event.target.click(); } };
}
function drawReader(c, host) {
  const job = state.job, colors = cardColors(c), names = VIZ.labelNames(job.config, state.global), range = VIZ.rowsFor(c, job), rows = range.slice(0, READER_LIMIT), first = !host.querySelector('.card-scroll'), top = host.querySelector('.card-scroll')?.scrollTop || 0;
  host.innerHTML = `<div class="sr-text card-scroll">${rows.map(r => { const tagged = isTagged(job.config), on = tagged ? VIZ.tagsOf(r, job) : [r.label_index]; return `<mark tabindex="0" role="button" data-focus="${r.index}" class="${r.index === state.focusIndex ? 'selected' : ''}${on.length ? '' : ' untagged'}" style="--mark:${colors[on[0] ?? 0]}" title="${tagged ? esc(on.map(i => job.config.options[i].label).join(', ') || 'No tags') : `${esc(job.config.options[r.label_index].label)} · ${(r.certainty * 100).toFixed(0)}%`}">${esc(job.chunks[r.index].text)}</mark>`; }).join(' ')}${range.length > READER_LIMIT ? `<p class="sr-more">Showing the first ${READER_LIMIT.toLocaleString()} of ${range.length.toLocaleString()} items. Set the first item in the card editor to read further on.</p>` : ''}</div>
    <div class="sr-key">${job.config.options.map((o, i) => `<span title="${esc(o.label)}"><b style="background:${colors[i]}"></b>${esc(names[i])}</span>`).join('')}</div>`;
  host.querySelector('.card-scroll').scrollTop = top;
  bindFocus(c, host);
  if (first && state.focusIndex !== null && state.focusIndex !== undefined) requestAnimationFrame(() => markFocused(c));
}
function drawAcross(c, host) {
  const data = VIZ.compareStore.get(c.id), row = focusRow();
  if (!data) { host.innerHTML = '<p class="card-note">Loading other runs…</p>'; return; }
  if (data.columns.length < 2) { host.innerHTML = `<p class="card-note">${noRunsNote(c)}</p>`; return; }
  const at = data.items.indexOf(row.index), chunk = state.job.chunks[row.index] || {}, names = VIZ.runNames(data.columns);
  const what = chunk.image ? `<img src="${esc(state.status.media_base + chunk.image)}" alt="">` : chunk.audio ? '' : `<p>${esc(String(chunk.text || '').slice(0, 220))}${String(chunk.text || '').length > 220 ? '…' : ''}</p>`;
  host.innerHTML = `<div class="sa-runs card-scroll"><div class="sa-item"><b>${esc(itemName(chunk, row.index))}</b>${what}</div>${data.columns.map((run, i) => {
    const cell = data.series[run.id]?.[at], colors = VIZ.optionColors({mode: run.mode, options: run.options}, cardPalette(c), cardMode(c));
    return `<section><h4><em>R${i + 1}</em>${esc(names[i].replace(/^R\d+ /, ''))}<small>${esc(run.rubric)}${run.version ? ' v' + run.version : ''}</small></h4>${cell?.tags ? `<div class="tag-list">${tagChips(cell.tags, {options: run.options}, colors)}</div>` : cell ? `<div class="sc-dist">${distribution(cell, {options: run.options}, colors, [cell.index])}</div>` : '<p class="card-note">This item is not in this run.</p>'}</section>`;
  }).join('')}</div>`;
}
const noRunsNote = c => `Judge this source with another ${(c.compareKind || 'models') === 'rubrics' ? 'rubric' : 'model'} to compare the results here.`;

// --- comparing runs inside the grid -----------------------------------------------------------------
let runCatalog = {at: 0, runs: []};
async function catalogRuns() {
  if (performance.now() - runCatalog.at > 3000) runCatalog = {at: performance.now(), runs: (await api('db_runs')).runs};
  return runCatalog.runs;
}
function relatedTo(base, runs, kind) {
  const same = runs.filter(r => r.id !== base.id && r.document_id === base.document_id);
  return kind === 'rubrics' ? same.filter(r => r.model === base.model && r.fingerprint !== base.fingerprint) : same.filter(r => r.fingerprint === base.fingerprint && r.model !== base.model);
}
async function loadCompare(c, force = false) {
  const job = state.job;
  if (!job?.results.length || c.compareLoading) return;
  const held = VIZ.compareStore.get(c.id);
  if (!force && held?.base === job.id && held.count === job.results.length) return;
  c.compareLoading = true;
  try {
    const runs = await catalogRuns(), base = runs.find(r => r.id === job.id);
    let others = (c.compareRuns || []).filter(id => id !== job.id && runs.some(r => r.id === id));
    if (!c.compareRuns && base) others = relatedTo(base, runs, c.compareKind || 'models').slice(0, 5).map(r => r.id);
    const data = await api('db_series', {base: job.id, runs: others});
    if (state.job !== job) return;
    VIZ.compareStore.set(c.id, {...data, base: job.id, count: job.results.length});
    updateCard(c);
  } finally { delete c.compareLoading; }
}

// --- adding cards, templates and editing ------------------------------------------------------------
function openAddCard() {
  if (!state.job?.results.length) return;
  const kind = sourceKind(), tagged = isTagged(state.job.config), allowed = k => !tagged || TAG_CARD_TYPES.includes(k), groups = [...(tagged ? [['Tags', TAG_ONLY.map(k => [k, VIZ.TYPES[k]])]] : [['Labels', LABEL_CARDS.map(k => [k, VIZ.TYPES[k]])]]), ['Charts', Object.entries(VIZ.TYPES).filter(([k]) => !CARD_INFO[k] && !LABEL_CARDS.includes(k) && k !== 'context' && allowed(k))], ['Source', ['context', 'source', 'gallery', 'reader', 'timeline'].filter(k => allowed(k) && (k !== 'reader' || ['text', 'data'].includes(kind))).map(k => [k, VIZ.TYPES[k]])], ['Compare runs', ['ribbon', 'overlay', 'across'].filter(allowed).map(k => [k, VIZ.TYPES[k]])]];
  $('cardTypes').innerHTML = groups.map(([name, list]) => `<h3>${name}</h3><div>${list.map(([k, v]) => `<button data-type="${k}"><strong>${esc(v.name)}</strong><small>${esc(v.description || 'Source beside a chart')}</small></button>`).join('')}</div>`).join('');
  $('cardTypes').querySelectorAll('[data-type]').forEach(b => b.onclick = () => {
    if (state.cards.length >= 24) return notify('Up to 24 cards per grid.');
    state.cards.push(VIZ.defaults(b.dataset.type));
    $('addCardDialog').close();
    renderGrid();
    persist();
  });
  $('addCardDialog').showModal();
}
function applyTemplate(template) {
  closeEditor();
  state.presetId = '';
  state.global.columns = template.columns;
  state.cards = template.cards.map(([type, w, h]) => ({...VIZ.defaults(type), w, h, ...(template.compare ? {compareKind: template.compare} : {})}));
  renderGrid();
  persist();
  closeFloatingPanels();
  document.querySelector('main').scrollTop = 0;
}
const templateBase = renderLayoutDropdown;
renderLayoutDropdown = function () {
  templateBase();
  const list = WORKSPACE_TEMPLATES.filter(templateFits);
  $('layoutTemplates').innerHTML = `<span>Workspaces</span><div>${list.map(t => `<button data-template="${t.id}">${esc(t.name)}</button>`).join('')}</div>`;
  $('layoutTemplates').querySelectorAll('[data-template]').forEach(b => b.onclick = () => applyTemplate(WORKSPACE_TEMPLATES.find(t => t.id === b.dataset.template)));
};
async function compareEditor(c) {
  const editor = $('editorFields'), runs = await catalogRuns(), base = runs.find(r => r.id === state.job.id);
  if (!base || state.edit !== c.id) return;
  editor.querySelector('.compare-editor')?.remove();
  const held = VIZ.compareStore.get(c.id)?.columns.map(r => r.id) || [], others = runs.filter(r => r.id !== base.id && r.document_id === base.document_id);
  const box = document.createElement('div');
  box.className = 'compare-editor';
  box.innerHTML = `<div class="section-label">RUNS TO COMPARE</div>${others.map(r => `<label class="check"><input type="checkbox" value="${r.id}" ${held.includes(r.id) ? 'checked' : ''}><span>${esc(r.model_name)}<small>${esc(r.rubric)}${r.version ? ' v' + r.version : ''}</small></span></label>`).join('') || '<p class="hint">No other runs of this source yet.</p>'}`;
  box.onchange = () => { c.compareRuns = [...box.querySelectorAll('input:checked')].map(i => i.value).slice(0, 7); persist(); guarded(() => loadCompare(c, true)); };
  editor.append(box);
}

// --- exporting the source cards ----------------------------------------------------------------------
function wrapText(ctx, text, width) {
  const lines = []; let line = '';
  for (const word of String(text).split(/\s+/)) { if (line && ctx.measureText(line + ' ' + word).width > width) { lines.push(line); line = word; } else line = line ? line + ' ' + word : word; }
  return line ? [...lines, line] : lines;
}
async function htmlCardExport(c, format, dimensions) {
  const width = Math.round(dimensions.width), height = Math.round(dimensions.height), scale = state.settings.scale, t = VIZ.theme(c, state.global), job = state.job, colors = cardColors(c), row = focusRow();
  const canvas = document.createElement('canvas'); canvas.width = width * scale; canvas.height = height * scale;
  const ctx = canvas.getContext('2d'); ctx.scale(scale, scale);
  if (!state.settings.transparent) { ctx.fillStyle = t.bg; ctx.fillRect(0, 0, width, height); }
  ctx.fillStyle = t.text; ctx.font = '600 19px Manrope'; ctx.fillText(c.title, 24, 36, width - 48);
  const picture = async (name, x, y, w, h) => { const image = await loadExportImage(await api('media_data', {image: name})), k = Math.min(w / image.width, h / image.height); ctx.drawImage(image, x + (w - image.width * k) / 2, y + (h - image.height * k) / 2, image.width * k, image.height * k); };
  const paragraph = (text, x, y, w, bottom, size = 13) => { ctx.font = `${size}px Manrope`; ctx.fillStyle = t.text; for (const line of wrapText(ctx, text, w)) { if (y > bottom) break; ctx.fillText(line, x, y); y += size * 1.65; } return y; };
  const bars = (result, labels, palette, y) => { ctx.font = '12px Manrope'; for (const [i, p] of result.probabilities.entries()) { ctx.fillStyle = t.muted; ctx.fillText(labels[i], 24, y + 10, width * .3); ctx.fillStyle = VIZ.alpha(t.muted, .18); ctx.fillRect(width * .34, y, width * .54, 10); ctx.fillStyle = palette[i]; ctx.fillRect(width * .34, y, width * .54 * p, 10); ctx.fillStyle = t.text; ctx.fillText((p * 100).toFixed(1) + '%', width * .9, y + 10); y += 22; } return y; };
  if (c.type === 'source') {
    const chunk = job.chunks[row.index], space = height - 80 - row.probabilities.length * 22;
    if (chunk.image) await picture(chunk.image, 24, 56, width - 48, space - 12); else paragraph(chunk.audio ? chunk.name : chunk.text, 24, 74, width - 48, 56 + space - 20);
    bars(row, job.config.options.map(o => o.label), colors, height - 24 - row.probabilities.length * 22);
  } else if (c.type === 'gallery') {
    const across = Math.max(2, Math.floor(width / 180)), size = (width - 48 - (across - 1) * 10) / across, tall = job.chunks[0]?.image ? size * .72 : 86, down = Math.max(1, Math.floor((height - 60) / (tall + 10)));
    for (const [i, r] of job.results.slice(0, across * down).entries()) {
      const x = 24 + (i % across) * (size + 10), y = 56 + Math.floor(i / across) * (tall + 10), chunk = job.chunks[r.index];
      ctx.fillStyle = VIZ.alpha(t.muted, .12); ctx.fillRect(x, y, size, tall);
      if (chunk.image) await picture(chunk.image, x, y, size, tall); else paragraph(chunk.audio ? chunk.name : chunk.text, x + 8, y + 20, size - 16, y + tall - 16, 11);
      ctx.fillStyle = colors[r.label_index]; ctx.fillRect(x, y + tall - 4, size, 4);
    }
  } else if (c.type === 'reader') {
    let y = 70;
    for (const r of job.results) { if (y > height - 30) break; ctx.font = '13px Manrope'; const count = wrapText(ctx, job.chunks[r.index].text, width - 66).length; ctx.fillStyle = colors[r.label_index]; ctx.fillRect(24, y - 13, 4, Math.max(14, Math.min(count, Math.ceil((height - y) / 21.5)) * 21.45 - 6)); y = paragraph(job.chunks[r.index].text, 40, y, width - 66, height - 24) + 8; }
  } else if (c.type === 'board') {
    const names = VIZ.labelNames(job.config, state.global), hidden = new Set(c.hiddenLabels || []), rows = VIZ.rowsFor(c, job);
    const columns = job.config.options.map((o, i) => ({i, items: rows.filter(r => r.label_index === i).sort((a, b) => b.certainty - a.certainty)})).filter(col => col.items.length && !hidden.has(job.config.options[col.i].label)).sort((a, b) => b.items.length - a.items.length);
    const across = Math.max(1, Math.min(columns.length, Math.floor((width - 48) / 190))), w = (width - 48 - (across - 1) * 12) / across;
    for (const [k, col] of columns.slice(0, across).entries()) {
      const x = 24 + k * (w + 12); let y = 66;
      ctx.fillStyle = colors[col.i]; ctx.beginPath(); ctx.arc(x + 4, y - 4, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.text; ctx.font = '600 13px Manrope'; ctx.fillText(`${names[col.i]} · ${col.items.length}`, x + 14, y, w - 14); y += 14;
      for (const r of col.items) {
        const chunk = job.chunks[r.index]; ctx.font = '11px Manrope'; const lines = wrapText(ctx, chunk.audio ? chunk.name : chunk.text || '', w - 18).slice(0, 3), tall = lines.length * 16 + 12;
        if (y + tall > height - 20) break;
        ctx.fillStyle = VIZ.alpha(t.muted, .1); ctx.fillRect(x, y, w, tall); ctx.fillStyle = colors[col.i]; ctx.fillRect(x, y, 3, tall);
        paragraph(lines.join(' '), x + 10, y + 16, w - 18, y + tall - 8, 11); y += tall + 6;
      }
    }
  } else {
    const data = VIZ.compareStore.get(c.id), at = data?.items.indexOf(row.index); let y = 66;
    for (const [i, run] of (data?.columns || []).entries()) { const cell = data.series[run.id]?.[at]; if (!cell || y + 40 + run.labels.length * 22 > height) continue; ctx.fillStyle = t.text; ctx.font = '600 13px Manrope'; ctx.fillText(`${VIZ.runNames(data.columns)[i]} · ${run.rubric}`, 24, y, width - 48); y = bars(cell, run.labels, VIZ.optionColors({mode: run.mode, options: run.options}, cardPalette(c), cardMode(c)), y + 10) + 12; }
  }
  const png = canvas.toDataURL('image/png');
  return format === 'png' ? png : 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" href="${png}"/></svg>`);
}

// --- installation, after the workspace has set up its own card handling --------------------------------
function installSourceCards() {
  VIZ.focus = null;
  Object.assign(VIZ.TYPES, Object.fromEntries(HTML_CARDS.map(k => [k, {name: CARD_INFO[k][0], description: CARD_INFO[k][1], span: 6, height: 340, extra: true}])));
  Object.entries(CARD_INFO).forEach(([k, [name, description]]) => { VIZ.TYPES[k] = {...VIZ.TYPES[k], name, description, extra: true}; });
  const makeDefault = VIZ.defaults;
  VIZ.defaults = (type, ...rest) => CARD_INFO[type] ? {...makeDefault(type, ...rest), w: ['ribbon', 'timeline'].includes(type) ? 4 : 2, h: ['reader', 'gallery', 'source', 'across'].includes(type) ? 2 : 1} : makeDefault(type, ...rest);
  const defaultCards = VIZ.defaultCards;
  VIZ.defaultCards = () => opensOnLabels() ? WORKSPACE_TEMPLATES.find(t => t.id === 'labels').cards.map(([type, w, h]) => ({...VIZ.defaults(type), w, h})) : defaultCards();
  const mount = mountChart, update = updateCard;
  mountChart = function (c) {
    const host = $('chart-' + c.id);
    host?.classList.toggle('html-card', HTML_CARDS.includes(c.type));
    if (HTML_CARDS.includes(c.type)) drawHtmlCard(c); else mount(c);
    if (COMPARE_CARDS.includes(c.type)) guarded(() => loadCompare(c));
  };
  updateCard = function (c) {
    if (HTML_CARDS.includes(c.type)) { paintCard(c); drawHtmlCard(c); } else update(c);
    if (COMPARE_CARDS.includes(c.type) && !running()) guarded(() => loadCompare(c));
  };
  const editor = renderEditor;
  renderEditor = function () { editor(); const c = state.cards.find(x => x.id === state.edit); if (c && COMPARE_CARDS.includes(c.type)) guarded(() => compareEditor(c)); };
  const inspectBase = inspect;
  inspect = function (index) {
    if (!state.forceInspect && state.cards.some(c => LINKED_CARDS.includes(c.type))) { focusItem(index); return; }
    state.forceInspect = false;
    inspectBase(index);
  };
  const context = renderContextCard;
  renderContextCard = function (c) { context(c); const button = $('chart-' + c.id)?.querySelector('[data-context-inspect]'); if (button) { const handler = button.onclick; button.onclick = () => { state.forceInspect = true; handler(); }; } };
  $('addCardBtn').onclick = openAddCard;
  const opened = openRun;
  openRun = async function (id) { state.focusIndex = null; VIZ.focus = null; VIZ.compareStore.clear(); runCatalog.at = 0; await opened(id); };
}
const sourceBind = bind;
bind = function () { sourceBind(); installSourceCards(); };
