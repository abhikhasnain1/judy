'use strict';
/* Multi-tagging in the interface: labelling with several tags, cutoffs you can adjust or learn, and tag-aware views. */
const TAG_CARD_TYPES = ['tagtrack', 'tagbars', 'cooccur', 'tagcount', 'heatmap', 'context', 'source', 'gallery', 'reader', 'across'];
const TAG_ONLY = ['tagtrack', 'tagbars', 'cooccur', 'tagcount'];
const isTagged = cfg => cfg?.mode === 'tags';
const namesOf = (indices, cfg) => indices.map(i => cfg.options[i].label);
const modelTags = (row, cfg) => row.probabilities.flatMap((p, i) => p >= .5 ? [i] : []);
const sameTags = (a, b) => { const x = new Set(a.map(n => n.toLocaleLowerCase())), y = new Set(b.map(n => n.toLocaleLowerCase())); return x.size === y.size && [...x].every(n => y.has(n)); };
const tagColors = cfg => VIZ.optionColors(cfg, state.global.palette, state.global.theme);
const tagChips = (indices, cfg, colors = tagColors(cfg)) => indices.length ? indices.map(i => `<span class="tag-chip" style="--tag:${colors[i]}">${esc(cfg.options[i].label)}</span>`).join('') : '<span class="tag-none">No tags</span>';

function templateFits(template) {
  const tagged = isTagged(state.job?.config);
  return !!template.tagged === tagged && (!template.kinds || template.kinds.includes(sourceKind()));
}
function tagDefaultCards() {
  const template = WORKSPACE_TEMPLATES.find(t => t.tagged && t.kinds.includes(sourceKind())) || WORKSPACE_TEMPLATES.find(t => t.tagged);
  return template.cards.map(([type, w, h]) => ({...VIZ.defaults(type), w, h}));
}
/* A tag run opens with tag charts, and an ordinary run never keeps them. */
function fitCards() {
  const job = state.job;
  if (!job?.results?.length) return;
  if (!['text', 'data'].includes(sourceKind())) state.cards.forEach(c => { if (c.type === 'reader') Object.assign(c, {type: 'gallery', title: VIZ.TYPES.gallery.name}); });
  if (isTagged(job.config)) {
    const fitting = state.cards.filter(c => TAG_CARD_TYPES.includes(c.type));
    state.cards = fitting.some(c => TAG_ONLY.includes(c.type)) ? fitting : tagDefaultCards();
  } else if (state.cards.some(c => TAG_ONLY.includes(c.type))) {
    const kept = state.cards.filter(c => !TAG_ONLY.includes(c.type));
    state.cards = kept.length ? kept : VIZ.defaultCards();
  }
}

// --- trial --------------------------------------------------------------------------------------------
const tagTrialItem = trialItem;
trialItem = function (row, cfg, k) {
  if (!isTagged(cfg) || row.error) return tagTrialItem(row, cfg, k);
  const chunk = row.chunk, picks = modelTags(row, cfg), yours = row.human_tags, chosen = namesOf(picks, cfg), same = yours && sameTags(chosen, yours), colors = tagColors(cfg);
  const title = row.check ? `Labelled earlier${row.document_name ? ' · ' + row.document_name : ''}` : `Item ${row.index + 1}`;
  const source = chunk.audio ? clipMarkup(chunk) : chunk.image ? `<img src="${esc(state.status.media_base + chunk.image)}" alt="${esc(title)}">` : `<p>${esc(chunk.text)}${chunk.clipped ? '…' : ''}</p>`;
  const rows = row.probabilities.map((p, i) => {
    const mine = yours?.some(n => n.toLocaleLowerCase() === cfg.options[i].label.toLocaleLowerCase());
    return `<button class="trial-dist${picks.includes(i) ? ' best' : ''}${mine ? ' yours' : ''}" data-tag-pick="${k}" data-tag="${i}" aria-pressed="${!!mine}" title="${mine ? 'Remove this tag from your answer' : 'Add this tag to your answer'}"><span>${esc(cfg.options[i].label)}${mine ? '<em>yours</em>' : ''}</span><div class="dist-track"><i style="width:${p * 100}%;background:${colors[i]}"></i></div><span>${(p * 100).toFixed(0)}%</span></button>`;
  }).join('');
  return `<article class="trial-item${yours ? (same ? ' agree' : ' disagree') : ''}"><div class="trial-source"><div class="trial-meta">${esc(title)}</div>${source}</div><div class="trial-result"><div class="trial-top tag-top"><div class="tag-list">${tagChips(picks, cfg, colors)}</div><button class="trial-confirm${same ? ' on' : ''}" data-tag-confirm="${k}" title="${same ? 'Remove your answer' : 'The model’s tags are right'}" aria-label="${same ? 'Remove your answer' : 'Mark the model’s tags as right'}" aria-pressed="${!!same}">✓</button></div>${rows}</div></article>`;
};
const tagAgreement = agreementPanel;
agreementPanel = function (t) {
  const html = tagAgreement(t);
  if (!isTagged(t.config)) return html;
  const done = t.results.filter(r => r.human_tags && !r.error), match = done.filter(r => sameTags(namesOf(modelTags(r, t.config), t.config), r.human_tags)).length;
  const text = done.length ? `The model’s full set of tags matches yours on <b>${match} of ${done.length}</b> items <b class="trial-agreement">${percent(match / done.length)}</b>` : 'Select every tag that belongs on an item, or use <b>✓</b> when the model’s tags are right.';
  return html.replace(/<p>.*?<\/p>/s, `<p>${text}</p>`);
};
const tagInsights = trialInsights;
trialInsights = function (t) {
  if (!isTagged(t.config)) return tagInsights(t);
  const cfg = t.config, scored = t.results.filter(r => !r.error && !r.check), colors = tagColors(cfg);
  const chips = cfg.options.map((o, i) => { const n = scored.filter(r => r.probabilities[i] >= .5).length; return `<span class="trial-chip${n ? '' : ' empty'}"><i style="background:${colors[i]}"></i>${esc(o.label)}<b>${n}</b></span>`; }).join('');
  return `<div class="trial-chips">${chips}</div>${agreementPanel(t)}`;
};
async function saveTrialTags(k, names) {
  const t = state.trial, row = t.results[k], c = row.chunk;
  const target = row.label_id ? {id: row.label_id} : c.image ? {document_id: t.document_id, image: c.image} : {document_id: t.document_id, start: c.start, end: c.end};
  const saved = await api('label_item', {...target, tags: names, config: t.config});
  if (state.trial !== t) return;
  Object.assign(row, {human: saved.label, human_tags: saved.tags, label_id: saved.id});
  renderTrial();
}
$('trialList').addEventListener('click', event => {
  const pick = event.target.closest('[data-tag-pick]'), confirm = event.target.closest('[data-tag-confirm]');
  if (!pick && !confirm) return;
  const t = state.trial, k = +(pick?.dataset.tagPick ?? confirm.dataset.tagConfirm), row = t.results[k], model = namesOf(modelTags(row, t.config), t.config);
  if (confirm) {
    if (row.human_tags && sameTags(model, row.human_tags)) guarded(async () => { await api('unlabel_item', {id: row.label_id}); Object.assign(row, {human: null, human_tags: null, label_id: null}); renderTrial(); });
    else guarded(() => saveTrialTags(k, model));
    return;
  }
  const name = t.config.options[+pick.dataset.tag].label, base = row.human_tags ?? model, has = base.some(n => n.toLocaleLowerCase() === name.toLocaleLowerCase());
  guarded(() => saveTrialTags(k, has ? base.filter(n => n.toLocaleLowerCase() !== name.toLocaleLowerCase()) : [...base, name]));
});

// --- items table --------------------------------------------------------------------------------------
const jobTags = r => VIZ.tagsOf(r, state.job);
const tagResultRow = resultRow;
resultRow = function ({r, c}, cfg) {
  if (!isTagged(cfg)) return tagResultRow({r, c}, cfg);
  const yours = results.labels.get(r.index), picks = jobTags(r), mine = yours?.tags, same = mine && sameTags(namesOf(picks, cfg), mine), colors = tagColors(cfg);
  const item = c.audio ? clipMarkup(c) : c.image ? `<img src="${esc(state.status.media_base + c.image)}" alt="Item ${r.index + 1}" loading="lazy">` : `<p>${esc((c.text || '').slice(0, 400))}</p>`;
  const toggles = cfg.options.map((o, i) => { const on = mine?.some(n => n.toLocaleLowerCase() === o.label.toLocaleLowerCase()); return `<button class="tag-toggle${on ? ' on' : ''}" style="--tag:${colors[i]}" data-tag-item="${r.index}" data-tag="${i}" aria-pressed="${!!on}">${esc(o.label)}</button>`; }).join('');
  return `<tr data-index="${r.index}" class="${mine ? (same ? ' agree' : ' disagree') : ''}${results.focus === r.index ? ' focus' : ''}"><td class="results-num">${r.index + 1}</td><td class="results-item"><button class="results-open" data-open="${r.index}" title="Open source">${item}</button></td><td class="results-model"><div class="tag-list">${tagChips(picks, cfg, colors)}</div></td><td class="results-score-col"></td><td class="results-yours"><div class="tag-yours"><button class="trial-confirm${same ? ' on' : ''}" data-tag-accept="${r.index}" title="${same ? 'Remove your answer' : 'The model’s tags are right'}" aria-label="${same ? 'Remove your answer' : 'Mark the model’s tags as right'}" aria-pressed="${!!same}">✓</button><div class="tag-list">${toggles}</div></div>${yours?.example ? '<small>guided this run</small>' : ''}</td></tr>`;
};
const tagApply = applyResults;
applyResults = function (focusIndex = null) {
  const cfg = state.job?.config;
  if (!isTagged(cfg)) return tagApply(focusIndex);
  const query = $('resultsSearch').value.trim().toLocaleLowerCase(), show = $('resultsShow').value, wanted = $('resultsLabel').value, cutoffs = state.job.tag_cutoffs || {};
  const near = r => r.probabilities.some((p, i) => Math.abs(p - (cutoffs[cfg.options[i].label] ?? .5)) <= .15);
  const view = results.rows.filter(({r, c}) => {
    const yours = results.labels.get(r.index);
    if (wanted !== '' && !jobTags(r).includes(+wanted)) return false;
    if (show === 'uncertain' && !near(r)) return false;
    if (show === 'labelled' && !yours) return false;
    if (show === 'unlabelled' && yours) return false;
    if (show === 'disagree' && !(yours && !sameTags(namesOf(jobTags(r), cfg), yours.tags || []))) return false;
    return !query || (c.text || '').toLocaleLowerCase().includes(query);
  });
  const order = {position: (a, b) => a.r.index - b.r.index, 'certainty-asc': (a, b) => a.r.certainty - b.r.certainty, 'certainty-desc': (a, b) => b.r.certainty - a.r.certainty};
  results.view = view.sort(order[$('resultsSort').value] || order.position);
  results.focus = focusIndex;
  if (focusIndex !== null) results.page = Math.max(0, Math.floor(view.findIndex(row => row.r.index === focusIndex) / RESULTS_PAGE));
  results.page = Math.min(results.page, Math.max(0, Math.ceil(view.length / RESULTS_PAGE) - 1));
  renderResults();
};
const tagSummary = resultsSummary;
resultsSummary = function () {
  const cfg = state.job.config;
  if (!isTagged(cfg)) return tagSummary();
  const counted = [...results.labels.values()].filter(l => !l.example), rows = new Map(results.rows.map(x => [x.r.index, x.r])), checked = counted.filter(l => rows.has(l.index));
  const match = checked.filter(l => sameTags(namesOf(jobTags(rows.get(l.index)), cfg), l.tags || [])).length;
  return `<span>${results.count.toLocaleString()} items${results.view.length !== results.count ? ` · ${results.view.length.toLocaleString()} match` : ''}</span>` + (checked.length ? `<span>The full tag set matches yours on <b>${match} of ${checked.length}</b> items <b class="trial-agreement">${percent(match / checked.length)}</b></span>` : '<span class="hint">Label a few items, then learn cutoffs from your answers.</span>');
};
async function setRunTags(index, names) {
  const job = state.job, chunk = job.chunks[index], current = results.labels.get(index);
  if (names === null) { if (current) await api('unlabel_item', {id: current.id}); results.labels.delete(index); }
  else {
    const target = current ? {id: current.id} : chunk.image ? {document_id: job.document_id, image: chunk.image} : {document_id: job.document_id, start: chunk.start, end: chunk.end};
    const saved = await api('label_item', {...target, tags: names, config: job.config});
    results.labels.set(index, {index, id: saved.id, label: saved.label, tags: saved.tags, example: current?.example || false});
  }
  renderResults();
  renderCutoffs();
}
$('resultsBody').addEventListener('click', event => {
  const accept = event.target.closest('[data-tag-accept]'), toggle = event.target.closest('[data-tag-item]');
  if (!accept && !toggle) return;
  event.stopPropagation();
  const cfg = state.job.config, index = +(accept?.dataset.tagAccept ?? toggle.dataset.tagItem), model = namesOf(jobTags(state.job.results.find(r => r.index === index)), cfg), mine = results.labels.get(index)?.tags;
  if (accept) return void guarded(() => setRunTags(index, mine && sameTags(model, mine) ? null : model));
  const name = cfg.options[+toggle.dataset.tag].label, base = mine ?? model, has = base.some(n => n.toLocaleLowerCase() === name.toLocaleLowerCase());
  guarded(() => setRunTags(index, has ? base.filter(n => n.toLocaleLowerCase() !== name.toLocaleLowerCase()) : [...base, name]));
}, true);

// --- cutoffs ------------------------------------------------------------------------------------------
let cutoffTimer = 0;
function renderCutoffs(note = '') {
  const job = state.job, host = $('resultsCutoffs'), cfg = job?.config;
  host.hidden = !isTagged(cfg);
  if (host.hidden) return;
  const colors = tagColors(cfg), cutoffs = job.tag_cutoffs || {}, labelled = [...results.labels.values()].filter(l => !l.example).length;
  const open = host.querySelector('details')?.open ?? true;
  host.innerHTML = `<details ${open ? 'open' : ''}><summary>Tag cutoffs<small>A tag applies when its probability reaches its cutoff</small></summary><div class="cutoff-grid">${cfg.options.map((o, i) => { const value = cutoffs[o.label] ?? .5, count = job.results.filter(r => r.probabilities[i] >= value).length; return `<label class="cutoff" style="--tag:${colors[i]}"><span title="${esc(o.label)}">${esc(o.label)}</span><input type="range" min="0" max="1" step="0.01" value="${value}" data-cutoff="${esc(o.label)}" aria-label="Cutoff for ${esc(o.label)}"><b>${Math.round(value * 100)}%</b><small>${count.toLocaleString()} items</small></label>`; }).join('')}</div><div class="cutoff-actions"><button class="secondary" id="cutoffLearn" ${labelled < 3 ? 'disabled title="Label at least 3 items first"' : ''}>Learn from my ${labelled} ${labelled === 1 ? 'label' : 'labels'}</button><button class="text-button" id="cutoffReset">Reset to 50%</button><span id="cutoffNote" role="status">${esc(note)}</span></div></details>`;
}
function cutoffsChanged() {
  clearTimeout(cutoffTimer);
  cutoffTimer = setTimeout(() => guarded(async () => {
    await api('tag_cutoffs', {id: state.job.id, cutoffs: state.job.tag_cutoffs || {}});
    applyResults();
    renderGrid();
  }), 220);
}
$('resultsCutoffs').addEventListener('input', event => {
  const label = event.target.dataset.cutoff;
  if (!label) return;
  const job = state.job, value = +event.target.value, row = event.target.closest('.cutoff'), index = job.config.options.findIndex(o => o.label === label);
  job.tag_cutoffs = {...(job.tag_cutoffs || {}), [label]: value};
  row.querySelector('b').textContent = Math.round(value * 100) + '%';
  row.querySelector('small').textContent = job.results.filter(r => r.probabilities[index] >= value).length.toLocaleString() + ' items';
  cutoffsChanged();
});
$('resultsCutoffs').addEventListener('click', event => {
  if (event.target.id === 'cutoffReset') { state.job.tag_cutoffs = {}; renderCutoffs(); cutoffsChanged(); }
  if (event.target.id === 'cutoffLearn') guarded(async () => {
    const out = await api('learn_tag_cutoffs', {id: state.job.id}), learned = out.report.filter(r => r.learned).length, skipped = out.report.length - learned;
    state.job.tag_cutoffs = out.cutoffs;
    renderCutoffs(`Learned ${learned} of ${out.report.length} cutoffs from ${out.labelled} labelled items.${skipped ? ` ${skipped} ${skipped === 1 ? 'tag needs' : 'tags need'} both yes and no examples.` : ''}`);
    applyResults();
    renderGrid();
  });
});
const tagControls = fillResultsControls;
fillResultsControls = function (fresh) {
  tagControls(fresh);
  const tagged = isTagged(state.job.config), low = $('resultsShow').querySelector('[value=uncertain]');
  low.textContent = tagged ? 'Close to a cutoff' : 'Low certainty (under 50%)';
  $('resultsLabel').options[0].textContent = tagged ? 'All tags' : 'All model labels';
  renderCutoffs();
};

// --- comparing engines --------------------------------------------------------------------------------
const tagEngineStats = engineStats;
engineStats = function (c, engine) {
  const stats = tagEngineStats(c, engine);
  if (!isTagged(c.config)) return stats;
  stats.agree = engine.results.filter((r, k) => !r.error && c.rows[k]?.human_tags && sameTags(namesOf(modelTags(r, c.config), c.config), c.rows[k].human_tags)).length;
  return stats;
};
const tagDisagreements = disagreements;
disagreements = function (c) {
  if (!isTagged(c.config)) return tagDisagreements(c);
  const done = c.engines.filter(e => e.status === 'complete');
  if (done.length < 2) return [];
  return c.rows.map((row, k) => {
    const picks = done.map(e => e.results[k]).filter(r => r && !r.error).map(r => modelTags(r, c.config).join());
    return picks.length > 1 && new Set(picks).size > 1 ? {k, row, split: new Set(picks).size / picks.length, spread: 0} : null;
  }).filter(Boolean).sort((a, b) => b.split - a.split).slice(0, 12);
};
const tagDisagreement = renderDisagreement;
renderDisagreement = function (c, d) {
  if (!isTagged(c.config)) return tagDisagreement(c, d);
  const cfg = c.config, row = d.row, chunk = row.chunk, title = row.check ? 'Labelled earlier' : `Item ${row.index + 1}`;
  const source = chunk.audio ? clipMarkup(chunk) : chunk.image ? `<img src="${esc(state.status.media_base + chunk.image)}" alt="${esc(title)}">` : `<p>${esc(chunk.text)}${chunk.clipped ? '…' : ''}</p>`;
  const answers = c.engines.filter(e => e.status === 'complete').map(e => { const r = e.results[d.k]; if (!r || r.error) return `<span class="compare-answer muted">${esc(e.name)}: —</span>`; const picks = modelTags(r, cfg), match = row.human_tags && sameTags(namesOf(picks, cfg), row.human_tags); return `<span class="compare-answer${row.human_tags ? (match ? ' agree' : ' disagree') : ''}">${esc(e.name)}: <b>${esc(namesOf(picks, cfg).join(', ') || 'No tags')}</b></span>`; }).join('');
  const buttons = cfg.options.map((o, i) => `<button class="compare-label${row.human_tags?.some(n => sameLabelName(n, o.label)) ? ' yours' : ''}" data-row="${d.k}" data-label="${i}">${esc(o.label)}</button>`).join('');
  return `<article class="compare-item"><div class="trial-meta">${esc(title)}</div>${source}<div class="compare-answers">${answers}</div><div class="compare-labels"><span class="hint">Your tags:</span>${buttons}</div></article>`;
};
const tagCompareLabel = compareLabel;
compareLabel = async function (k, optionIndex) {
  const c = state.compare;
  if (!isTagged(c.config)) return tagCompareLabel(k, optionIndex);
  const row = c.rows[k], ch = row.chunk, name = c.config.options[optionIndex].label, base = row.human_tags || [], has = base.some(n => sameLabelName(n, name));
  const target = row.label_id ? {id: row.label_id} : ch.image ? {document_id: c.document_id, image: ch.image} : {document_id: c.document_id, start: ch.start, end: ch.end};
  const saved = await api('label_item', {...target, tags: has ? base.filter(n => !sameLabelName(n, name)) : [...base, name], config: c.config});
  Object.assign(row, {human: saved.label, human_tags: saved.tags, label_id: saved.id});
  renderCompare();
};

// --- database ------------------------------------------------------------------------------------------
const tagDbCell = dbCell;
dbCell = function (row, id) {
  const cell = row.cells[id], run = dbRun(id);
  if (!cell?.tags) return tagDbCell(row, id);
  const colors = dbColors(run), same = cell.human && cell.human.toLocaleLowerCase() === cell.label.toLocaleLowerCase();
  return `<td><div class="tag-list">${tagChips(cell.tags, {options: run.options}, colors)}</div>${cell.human ? `<i class="db-human${same ? ' same' : ''}" title="Your tags">${esc(cell.human)}</i>` : ''}</td>`;
};
function installTags() {
  const grid = renderGrid;
  renderGrid = function () { fitCards(); grid(); };
}
const tagBind = bind;
bind = function () { tagBind(); installTags(); };
