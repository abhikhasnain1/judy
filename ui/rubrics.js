'use strict';
/* The rubric workspace: a saved library, a builder that separates what the model reads from Judy's own notes,
   and a live view of the exact text each engine receives. The sidebar shows only the rubric in use. */
const rubricStudio = {list: [], draft: null, baseline: '', engine: null, sampleIndex: 0, preview: null, sequence: 0, timer: 0, filter: '', notice: '', focus: ''};
const RUBRIC_KINDS = {
  instructions: 'Your question', label: 'Label', description: 'Label description', example: 'Your labelled example',
  item: 'The item being judged', context: 'Earlier context', image: 'Image', system: 'Judy’s fixed wording', empty: 'Not filled in yet'
};
const KIND_SLOTS = {instructions: 0, label: 1, description: 2, example: 3, item: 4, context: 5, image: 4};

// --- the rubric in use ----------------------------------------------------------------------------
const rubricConfigBase = config;
config = function () {
  const c = rubricConfigBase();
  return state.rubric?.id ? {...c, rubric_id: state.rubric.id} : c;
};
const rubricFillBase = fillConfig;
fillConfig = function (c) {
  rubricFillBase(c);
  state.rubric = c.rubric_id ? {id: c.rubric_id, version: c.rubric_version, name: c.name} : null;
  syncRubricCard();
  guarded(resolveRubric);
};
async function resolveRubric() {
  const found = await api('rubric_resolve', {config: config()});
  state.rubric = found && !found.archived ? found : state.rubric;
  syncRubricCard();
}
function syncRubricCard() {
  const options = optionsFromForm(), ranked = state.mode === 'ordinal', version = state.rubric?.version;
  $('rubricCardName').textContent = $('trackName').value || 'Untitled rubric';
  $('rubricCardMeta').textContent = [state.rubric ? (version ? 'Version ' + version : 'Edited') : 'Not saved yet',
    `${options.length} ${state.mode === 'tags' ? 'tags' : ranked ? 'ranked levels' : 'categories'}`].join(' · ');
  const colors = VIZ.optionColors({mode: state.mode, options}, state.global.palette, state.global.theme);
  $('rubricCardDots').innerHTML = colors.slice(0, 12).map(c => `<i style="background:${c}"></i>`).join('');
}
const rubricRenderOptions = () => { if ($('rubricCardName')) syncRubricCard(); };
const rubricThemeBase = syncTheme;
syncTheme = function () { rubricThemeBase(); rubricRenderOptions(); if ($('rubricStudio').open) paintRubricKinds(); };

// --- drafts ---------------------------------------------------------------------------------------
function rubricPayload(d = rubricStudio.draft) {
  return {id: d.id || undefined, name: d.name, notes: d.notes, tags: d.tags, mode: d.mode, instructions: d.instructions,
          options: d.options.map(o => ({label: o.label, description: o.description, colorIndex: o.colorIndex}))};
}
const rubricFrozen = d => JSON.stringify({...rubricPayload(d), options: d.options.map(o => [o.label, o.description])});
const rubricDirty = () => !rubricStudio.draft.id || rubricFrozen(rubricStudio.draft) !== rubricStudio.baseline;
function assignColors(d) {
  VIZ.categoryIndices(d.options).forEach((n, i) => { d.options[i].colorIndex = n; });
}
function loadDraft(entry, version, notice = '') {
  const source = version || entry.versions.at(-1);
  rubricStudio.draft = {id: entry.id, name: entry.name, notes: entry.notes || '', tags: [...(entry.tags || [])], mode: source.mode,
                        instructions: source.instructions, options: clone(source.options), version: source.version};
  assignColors(rubricStudio.draft);
  rubricStudio.baseline = rubricFrozen(rubricStudio.draft);
  rubricStudio.notice = notice;
  renderRubricStudio();
}
function blankDraft(fromConfig) {
  const c = fromConfig;
  rubricStudio.draft = {id: null, name: c?.name || 'Untitled rubric', notes: '', tags: [], mode: c?.mode || 'ordinal', instructions: c?.instructions || '',
                        options: c ? clone(c.options) : [{label: '', description: ''}, {label: '', description: ''}, {label: '', description: ''}], version: null};
  assignColors(rubricStudio.draft);
  rubricStudio.baseline = '';
  rubricStudio.notice = '';
  renderRubricStudio();
  if (!c) requestAnimationFrame(() => { $('rsName').focus(); $('rsName').select(); });
}
function discardChanges() {
  return !rubricStudio.draft || !rubricDirty() || confirm('Discard the changes to this rubric?');
}

// --- opening and closing --------------------------------------------------------------------------
async function openRubricStudio() {
  rubricStudio.list = await api('rubrics');
  rubricStudio.engine = state.model;
  rubricStudio.sampleIndex = 0;
  rubricStudio.preview = null;
  const entry = rubricStudio.list.find(r => r.id === state.rubric?.id);
  $('rubricStudio').showModal();
  paintRubricKinds();
  if (entry) loadDraft(entry, entry.versions.find(v => v.version === state.rubric.version));
  else blankDraft(config());
}
function closeRubricStudio() {
  if (!discardChanges()) return;
  clearTimeout(rubricStudio.timer);
  rubricStudio.sequence++;
  rubricStudio.draft = null;
  $('rubricStudio').close();
}
async function saveRubric() {
  const view = await api('rubric_save', rubricPayload());
  rubricStudio.list = await api('rubrics');
  const added = rubricStudio.draft.id && view.versions.at(-1).version !== rubricStudio.draft.version;
  loadDraft(view, view.versions.at(-1), added ? `Saved as version ${view.versions.at(-1).version}.` : 'Saved.');
  return view;
}
async function useRubric() {
  const view = rubricDirty() ? await saveRubric() : rubricStudio.list.find(r => r.id === rubricStudio.draft.id);
  const d = rubricStudio.draft;
  $('trackName').value = d.name;
  $('instructions').value = d.instructions;
  setMode(d.mode);
  renderOptions(clone(d.options));
  state.rubric = {id: view.id, name: view.name, version: d.version};
  syncRubricCard();
  if (!state.job) $('workspaceTitle').textContent = d.name;
  rubricStudio.draft = null;
  clearTimeout(rubricStudio.timer);
  $('rubricStudio').close();
  notify(`Using ${view.name}, version ${d.version}.`);
}

// --- rendering ------------------------------------------------------------------------------------
function paintRubricKinds() {
  const colors = VIZ.categorySet(state.global.palette, state.global.theme), host = $('rubricStudio');
  Object.entries(KIND_SLOTS).forEach(([kind, slot]) => host.style.setProperty('--kind-' + kind, colors[slot]));
}
function renderRubricStudio() {
  renderRubricList();
  renderRubricBuilder();
  renderRubricStatus();
  scheduleRubricPreview(0);
}
function renderRubricStatus() {
  const d = rubricStudio.draft, dirty = rubricDirty();
  $('rsStatus').textContent = rubricStudio.notice || (dirty ? (d.id ? 'Unsaved changes' : 'Not saved yet') : `Version ${d.version}`);
  $('rsStatus').classList.toggle('dirty', dirty && !rubricStudio.notice);
  $('rsSave').disabled = !dirty;
}
function touchRubric() {
  rubricStudio.notice = '';
  renderRubricStatus();
  scheduleRubricPreview();
}
function renderRubricList() {
  const term = rubricStudio.filter.toLocaleLowerCase(), d = rubricStudio.draft;
  const rows = rubricStudio.list.filter(r => !term || [r.name, ...(r.tags || [])].join(' ').toLocaleLowerCase().includes(term));
  $('rsList').innerHTML = rows.map(r => {
    const head = r.versions.at(-1), kind = {ordinal: 'levels', categories: 'categories', tags: 'tags'}[head.mode];
    return `<button class="rs-entry${r.id === d?.id ? ' active' : ''}" data-rubric="${r.id}"><strong>${esc(r.name)}</strong>
      <small>${head.options.length} ${kind} · v${head.version}${r.runs ? ` · ${r.runs} ${r.runs === 1 ? 'run' : 'runs'}` : ''}</small>
      ${r.id === state.rubric?.id ? '<em>In use</em>' : ''}</button>`;
  }).join('') || '<p class="rs-empty">No rubrics match.</p>';
}
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b > .22 ? '#17242B' : '#FFFFFF';
}
function rubricOptionRow(o, i, d, colors) {
  return `<div class="rs-option" data-index="${i}" style="--option:${colors[i]};--option-ink:${inkOn(colors[i])}">
    <span class="rs-mark">${d.mode === 'ordinal' ? i + 1 : ''}</span>
    <div class="rs-option-fields">
      <input data-option-field="label" data-preview="label:${i}" aria-label="Label ${i + 1}" maxlength="80" placeholder="Label" value="${esc(o.label)}">
      <textarea data-option-field="description" data-preview="description:${i}" aria-label="Description of label ${i + 1}" maxlength="1000" rows="2" placeholder="What belongs here?">${esc(o.description)}</textarea>
    </div>
    <div class="rs-option-tools">
      <button class="icon" data-move="-1" aria-label="Move up" title="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
      <button class="icon" data-move="1" aria-label="Move down" title="Move down" ${i === d.options.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
      <button class="icon" data-remove aria-label="Remove label" title="Remove" ${d.options.length <= 2 ? 'disabled' : ''}>${icon('trash')}</button>
    </div></div>`;
}
function renderRubricOptions() {
  const d = rubricStudio.draft, colors = VIZ.optionColors({mode: d.mode, options: d.options}, state.global.palette, state.global.theme);
  $('rsOptions').innerHTML = d.options.map((o, i) => rubricOptionRow(o, i, d, colors)).join('');
  $('rsAddOption').disabled = d.options.length >= 20;
  $('rsAddOption').lastElementChild.textContent = {ordinal: 'Add level', categories: 'Add category', tags: 'Add tag'}[d.mode];
  $('rsOrderHint').textContent = {ordinal: 'Order matters. List levels from lowest to highest.', categories: 'Each item gets one category. Each category gets its own color.', tags: 'Each item can get any number of tags. Each tag is judged on its own.'}[d.mode];
  $('rsRanked').classList.toggle('active', d.mode === 'ordinal');
  $('rsCategories').classList.toggle('active', d.mode === 'categories');
  $('rsTagMode').classList.toggle('active', d.mode === 'tags');
}
function renderRubricBuilder() {
  const d = rubricStudio.draft;
  $('rsName').value = d.name;
  $('rsNotes').value = d.notes;
  $('rsTags').value = d.tags.join(', ');
  $('rsQuestion').value = d.instructions;
  renderRubricOptions();
  renderRubricHistory();
  $('rsDuplicate').disabled = $('rsRemove').disabled = !d.id;
}
function renderRubricHistory() {
  const d = rubricStudio.draft, entry = rubricStudio.list.find(r => r.id === d.id);
  $('rsHistorySection').hidden = !entry;
  if (!entry) return;
  $('rsUsage').textContent = entry.runs
    ? `Used in ${entry.runs} ${entry.runs === 1 ? 'run' : 'runs'} with ${entry.models.join(', ')}. ${entry.labels} of your labels belong to it.`
    : `Not used in a run yet. ${entry.labels} of your labels belong to it.`;
  $('rsVersions').innerHTML = [...entry.versions].reverse().map(v => `<div class="rs-version${v.version === d.version ? ' active' : ''}">
    <strong>v${v.version}</strong><span>${new Date(v.created * 1000).toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'})}${v.runs ? ` · ${v.runs} ${v.runs === 1 ? 'run' : 'runs'}` : ''}${v.note ? ' · ' + esc(v.note) : ''}</span>
    ${v.version === d.version ? '<em>Open</em>' : `<button class="text-button" data-version="${v.version}">Open</button>`}</div>`).join('');
}

// --- the live prompt ------------------------------------------------------------------------------
function rubricPreviewConfig() {
  const d = rubricStudio.draft, current = config();
  return {rubric_id: d.id || undefined, mode: d.mode, instructions: d.instructions, options: d.options, name: d.name, model: rubricStudio.engine,
          provider: state.settings.modelParameters?.[rubricStudio.engine] || null, unit: current.unit, size: current.size, context: current.context,
          use_examples: state.settings.useExamples !== false};
}
function scheduleRubricPreview(delay = 140) {
  clearTimeout(rubricStudio.timer);
  rubricStudio.timer = setTimeout(() => guarded(refreshRubricPreview), delay);
}
async function refreshRubricPreview() {
  if (!rubricStudio.draft) return;
  const sequence = ++rubricStudio.sequence, adapter = modelInfo(rubricStudio.engine)?.adapter, template = ['knowline', 'llm'].includes(adapter);
  const request = {config: rubricPreviewConfig(), document_id: state.doc?.id, index: rubricStudio.sampleIndex};
  if (template && !rubricStudio.preview?.tokens) {
    const quick = await api('rubric_preview', request);
    if (sequence !== rubricStudio.sequence) return;
    drawRubricPreview(quick, true);
  }
  $('rsPrompt').classList.add('updating');
  const out = await api('rubric_preview', {...request, render: template});
  if (sequence !== rubricStudio.sequence) return;
  $('rsPrompt').classList.remove('updating');
  drawRubricPreview(out, false);
}
function drawRubricPreview(out, pending) {
  rubricStudio.preview = out;
  const body = $('rsPromptBody'), top = body.scrollTop, seen = new Set();
  body.innerHTML = out.blocks.map(block => `<section><h4>${esc(block.title)}</h4><pre>${block.segments.map(s => {
    seen.add(s.kind);
    return `<span class="k-${s.kind}"${s.field ? ` data-field="${esc(s.field)}"` : ''}>${esc(s.text)}</span>`;
  }).join('')}</pre></section>`).join('');
  body.scrollTop = top;
  $('rsLegend').innerHTML = Object.entries(RUBRIC_KINDS).filter(([kind]) => seen.has(kind)).map(([kind, name]) => `<span class="k-${kind}">${name}</span>`).join('');
  const exact = out.exact && out.faithful, chars = out.blocks.reduce((n, b) => n + b.segments.reduce((m, s) => m + s.text.length, 0), 0);
  $('rsExact').textContent = exact ? 'Exact text' : pending ? 'Preparing final prompt…' : 'Before the model’s template';
  $('rsExact').classList.toggle('exact', exact);
  $('rsSize').textContent = out.tokens ? `${out.tokens.toLocaleString()} tokens` : `${chars.toLocaleString()} characters`;
  $('rsDestination').textContent = out.engine.network ? `Sent to ${out.engine.network}` : 'Stays on this computer';
  $('rsDestination').classList.toggle('network', !!out.engine.network);
  $('rsPromptNote').textContent = [out.template_error ? 'The final prompt could not be prepared: ' + out.template_error : '', out.note].filter(Boolean).join(' ');
  $('rsSample').hidden = !out.sample;
  if (out.sample) {
    rubricStudio.sampleIndex = out.sample.index;
    $('rsSampleName').textContent = `Item ${out.sample.index + 1} of ${out.sample.total.toLocaleString()}`;
    $('rsSamplePrev').disabled = out.sample.index === 0;
    $('rsSampleNext').disabled = out.sample.index >= out.sample.total - 1;
  }
  drawRubricExamples(out);
  highlightRubricField();
}
function drawRubricExamples(out) {
  const on = out.use_examples, unusable = out.labels_without_text;
  $('rsUseExamples').checked = on;
  $('rsUseExamples').disabled = !out.examples_supported;
  let summary;
  if (!out.examples_supported) summary = `${out.engine.name} does not read examples for this kind of item. Your labels still measure agreement.`;
  else if (!on) summary = 'Your labels are not being added to the prompt.';
  else if (!out.labels_total) summary = 'Label items in a trial or the Items table and they will appear here.';
  else summary = `Adding ${out.examples.length} of your ${out.labels_total} ${out.labels_total === 1 ? 'label' : 'labels'}, newest first and balanced across labels.`;
  if (on && out.examples_supported && unusable) summary += ` ${unusable} image ${unusable === 1 ? 'label stays' : 'labels stay'} out because examples are text only.`;
  if (on && out.examples.length && out.engine.network) summary += ` This text is sent to ${out.engine.network}.`;
  $('rsExampleSummary').textContent = summary;
  $('rsExamples').innerHTML = out.examples.map((e, i) => `<li data-preview="example:${i}"><b>${esc(e.label)}</b><span>${esc(e.text)}</span><small>${esc(e.document_name || '')}</small></li>`).join('');
}
function highlightRubricField() {
  const body = $('rsPromptBody');
  body.querySelectorAll('.lit').forEach(el => el.classList.remove('lit'));
  if (!rubricStudio.focus) return;
  const matches = [...body.querySelectorAll('[data-field]')].filter(el => el.dataset.field === rubricStudio.focus || el.dataset.field === 'empty:' + rubricStudio.focus);
  matches.forEach(el => el.classList.add('lit'));
  matches[0]?.scrollIntoView({block: 'nearest'});
}

// --- wiring ---------------------------------------------------------------------------------------
function withDraft(fn) { return (...args) => { if (rubricStudio.draft) fn(...args); }; }
$('rubricCard').onclick = () => guarded(openRubricStudio);
$('rubricStudio').addEventListener('cancel', event => { event.preventDefault(); closeRubricStudio(); });
$('rsBack').onclick = closeRubricStudio;
$('rsSave').onclick = () => guarded(saveRubric);
$('rsUse').onclick = () => guarded(useRubric);
$('rsNew').onclick = () => { if (discardChanges()) blankDraft(null); };
$('rsSearch').oninput = event => { rubricStudio.filter = event.target.value; renderRubricList(); };
$('rsList').onclick = event => {
  const button = event.target.closest('[data-rubric]');
  if (button && button.dataset.rubric !== rubricStudio.draft.id && discardChanges()) loadDraft(rubricStudio.list.find(r => r.id === button.dataset.rubric));
};
$('rsDuplicate').onclick = () => guarded(async () => {
  if (!discardChanges()) return;
  const copy = await api('rubric_duplicate', {id: rubricStudio.draft.id});
  rubricStudio.list = await api('rubrics');
  loadDraft(copy, null, 'Copy created. Labels stay with the original.');
});
$('rsRemove').onclick = () => guarded(async () => {
  const d = rubricStudio.draft;
  if (!confirm(`Remove “${d.name}” from the library?\n\nRuns that used it keep their results and wording.`)) return;
  await api('rubric_remove', {id: d.id});
  rubricStudio.list = await api('rubrics');
  if (state.rubric?.id === d.id) { state.rubric = null; syncRubricCard(); }
  if (rubricStudio.list[0]) loadDraft(rubricStudio.list[0]); else blankDraft(null);
});
$('rsName').oninput = withDraft(event => { rubricStudio.draft.name = event.target.value; touchRubric(); });
$('rsNotes').oninput = withDraft(event => { rubricStudio.draft.notes = event.target.value; touchRubric(); });
$('rsTags').oninput = withDraft(event => { rubricStudio.draft.tags = event.target.value.split(',').map(t => t.trim()).filter(Boolean); touchRubric(); });
$('rsQuestion').oninput = withDraft(event => { rubricStudio.draft.instructions = event.target.value; touchRubric(); });
const setRubricMode = mode => withDraft(() => { rubricStudio.draft.mode = mode; renderRubricOptions(); touchRubric(); });
$('rsRanked').onclick = setRubricMode('ordinal');
$('rsCategories').onclick = setRubricMode('categories');
$('rsTagMode').onclick = setRubricMode('tags');
$('rsAddOption').onclick = withDraft(() => {
  const d = rubricStudio.draft;
  d.options.push({label: '', description: ''});
  assignColors(d);
  renderRubricOptions();
  touchRubric();
  $('rsOptions').lastElementChild.querySelector('input').focus();
});
$('rsOptions').addEventListener('input', withDraft(event => {
  const field = event.target.dataset.optionField;
  if (!field) return;
  rubricStudio.draft.options[+event.target.closest('.rs-option').dataset.index][field] = event.target.value;
  touchRubric();
}));
$('rsOptions').addEventListener('click', withDraft(event => {
  const button = event.target.closest('button'), row = event.target.closest('.rs-option');
  if (!button || !row) return;
  const d = rubricStudio.draft, i = +row.dataset.index;
  if (button.dataset.move) {
    const to = i + +button.dataset.move;
    [d.options[i], d.options[to]] = [d.options[to], d.options[i]];
  } else if ('remove' in button.dataset) d.options.splice(i, 1);
  renderRubricOptions();
  touchRubric();
}));
$('rsVersions').onclick = withDraft(event => {
  const number = +event.target.closest('[data-version]')?.dataset.version;
  if (!number || !discardChanges()) return;
  const entry = rubricStudio.list.find(r => r.id === rubricStudio.draft.id);
  loadDraft(entry, entry.versions.find(v => v.version === number), `Showing version ${number}.`);
});
$('rubricStudio').addEventListener('focusin', event => {
  rubricStudio.focus = event.target.dataset?.preview || '';
  highlightRubricField();
});
$('rsEngine').onchange = event => { rubricStudio.engine = event.target.value; rubricStudio.preview = null; scheduleRubricPreview(0); };
$('rsSamplePrev').onclick = () => { rubricStudio.sampleIndex--; scheduleRubricPreview(0); };
$('rsSampleNext').onclick = () => { rubricStudio.sampleIndex++; scheduleRubricPreview(0); };
$('rsUseExamples').onchange = event => {
  state.settings.useExamples = event.target.checked;
  guarded(() => api('settings', {value: state.settings}));
  scheduleRubricPreview(0);
};
$('rsCopy').onclick = () => guarded(async () => {
  const text = rubricStudio.preview.blocks.map(b => b.segments.map(s => s.text).join('')).join('\n\n');
  await api('copy_text', {text});
  notify('Prompt copied.');
});
const rubricOpenBase = openRubricStudio;
openRubricStudio = async function () {
  $('rsEngine').innerHTML = state.status.models.map(m => `<option value="${esc(m.key)}">${esc(m.name)}${m.installed ? '' : ' (not installed)'}</option>`).join('');
  $('rsEngine').value = state.model;
  await rubricOpenBase();
  syncSelects();
};
icons($('rubricStudio'));
