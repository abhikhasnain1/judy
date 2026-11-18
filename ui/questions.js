'use strict';
/* Several questions per item: ask 2 to 8 rubrics about the current source and read every answer side by side. */
Object.assign(ICONS, {questions: 'M4 5h16v11H9l-5 4ZM9 9h6M9 12h4'});
const ASK_MAX = 8, ASK_PAGE = 100;
const askUi = {rubrics: [], chosen: new Set(), sets: [], open: null, data: null, rows: [], search: '', filter: null, sort: 'order', watch: 0, searchTimer: 0};
const ASK_WORDS = {queued: 'Waiting', loading: 'Loading the model', preflight: 'Checking items', running: 'Asking', pausing: 'Pausing', paused: 'Paused', complete: 'Finished', error: 'Stopped by an error'};
const askBusy = s => ['queued', 'loading', 'preflight', 'running', 'pausing'].includes(s?.status);

async function openAsk() {
  const c = config();
  const [rubrics, sets, items] = await Promise.all([api('rubrics'), api('ask_sets'), state.doc ? api('preview', {document_id: state.doc.id, unit: c.unit, size: c.size}) : []]);
  Object.assign(askUi, {rubrics, sets, open: null, data: null, items: items.length});
  askUi.chosen = new Set([...askUi.chosen].filter(id => rubrics.some(r => r.id === id)));
  $('askStudio').showModal();
  const live = sets.find(askBusy);
  if (live) return showAskSet(live.id);
  renderAskSetup();
}
function renderAskSetup() {
  const doc = state.doc, model = state.status.models.find(m => m.key === state.model), n = askUi.chosen.size;
  $('askBody').innerHTML = `<div class="ask-setup"><section class="ask-panel"><header><h3>Questions</h3><small>${n} of ${ASK_MAX} chosen</small></header>
    <div class="ask-list">${askUi.rubrics.map(r => { const head = r.versions.at(-1), on = askUi.chosen.has(r.id), full = !on && n >= ASK_MAX;
      return `<label class="ask-pick${on ? ' on' : ''}${full ? ' full' : ''}"><input type="checkbox" value="${r.id}" ${on ? 'checked' : ''} ${full ? 'disabled' : ''}><span><strong title="${esc(r.name)}">${esc(r.name)}</strong><small>${esc(head.instructions)}</small></span></label>`; }).join('') || '<p class="lib-quiet">Create a rubric first.</p>'}</div></section>
    <aside class="ask-side"><section class="ask-panel ask-go"><dl><dt>Source</dt><dd title="${esc(doc?.name || '')}">${esc(doc?.name || 'None chosen')}</dd><dt>Items</dt><dd>${doc ? askUi.items.toLocaleString() : '–'}</dd><dt>Model</dt><dd>${esc(model?.name || 'None chosen')}</dd></dl>
      <p>Each item gets an answer to every question. Every question is saved as its own run.</p>
      <button class="rs-action main" id="askStart" ${doc && model && n >= 2 ? '' : 'disabled'}>${n >= 2 ? `Ask ${n} questions` : 'Choose at least 2 questions'}</button></section>
    <section class="ask-panel ask-past"><header><h3>Earlier question sets</h3></header><div class="ask-list">${askUi.sets.map(s => `<button class="ask-set" data-set="${s.id}"><strong title="${esc(s.document_name)}">${esc(s.document_name)}</strong><small>${s.questions.length} questions · ${esc(s.model_name)} · ${esc(ASK_WORDS[s.status])}</small></button>`).join('') || '<p class="lib-quiet">Sets you ask will appear here.</p>'}</div></section></aside></div>`;
}
async function startAsk() {
  if (!await networkConsent('the text of every item (and images, if any), once for all questions')) return;
  const c = config();
  const set = await api('ask_start', {document_id: state.doc.id, rubrics: [...askUi.chosen], config: {model: c.model, device: c.device, unit: c.unit, size: c.size, context: c.context, use_examples: c.use_examples, provider: c.provider}});
  await showAskSet(set.id);
}

// --- answers --------------------------------------------------------------------------------------
async function showAskSet(id) {
  Object.assign(askUi, {open: id, rows: [], search: '', filter: null, sort: 'order', data: null});
  await loadAskPage(true);
}
const askRequest = (offset, limit) => ({id: askUi.open, search: askUi.search, filter: askUi.filter, sort: askUi.sort, offset, limit});
async function loadAskPage(reset) {
  const id = askUi.open, data = await api('ask_view', askRequest(reset ? 0 : askUi.rows.length, ASK_PAGE));
  if (id !== askUi.open) return;
  askUi.data = data;
  askUi.rows = reset ? data.rows : [...askUi.rows, ...data.rows];
  renderAskSet();
  clearTimeout(askUi.watch);
  if (askBusy(data.set)) askUi.watch = setTimeout(() => guarded(refreshAsk), 1000);
}
async function refreshAsk() {
  if (!$('askStudio').open || !askUi.open) return;
  const id = askUi.open, data = await api('ask_view', askRequest(0, Math.max(ASK_PAGE, askUi.rows.length)));
  if (id !== askUi.open) return;
  const ended = askBusy(askUi.data?.set) && !askBusy(data.set);
  Object.assign(askUi, {data, rows: data.rows});
  renderAskSet();
  if (ended) notify(data.set.status === 'complete' ? 'All questions answered.' : data.set.message);
  if (askBusy(data.set)) askUi.watch = setTimeout(() => guarded(refreshAsk), 1000);
}
function askColors(q) { return VIZ.optionColors({mode: q.mode, options: q.options}, state.global.palette, state.global.theme); }
function askThumb(item) {
  if (item.image) return `<img loading="lazy" alt="" src="${esc(state.status.media_base + item.image)}">`;
  if (item.audio) return `<span class="ask-clip">${icon('audio')}${clipClock(item.clip_start)} to ${clipClock(item.clip_end)}</span>`;
  return '';
}
function renderAskSet() {
  const {set, questions, matching} = askUi.data, active = askBusy(set), share = set.total ? set.done / set.total * 100 : 0, colors = questions.map(askColors);
  const scroll = $('askTable')?.scrollTop || 0, left = $('askTable')?.scrollLeft || 0, typing = document.activeElement?.id === 'askSearch';
  const head = questions.map((q, n) => `<th scope="col"><button class="ask-open" data-run="${q.run}" title="Open this question as a run">${esc(q.name)}</button><div class="ask-chips">${q.options.map((o, i) => { const on = askUi.filter?.question === n && askUi.filter.option === i;
    return `<button class="ask-chip${on ? ' on' : ''}" aria-pressed="${on}" data-question="${n}" data-option="${i}" title="Show only ${esc(o.label)}"><i style="background:${colors[n][i]}"></i>${esc(o.label)}<small>${q.counts[i]}</small></button>`; }).join('')}</div></th>`).join('');
  const body = askUi.rows.map(r => `<tr><th scope="row"><span class="ask-number">${r.index + 1}</span><div class="ask-item">${askThumb(r.item)}${r.item.text ? `<p>${esc(r.item.text)}</p>` : ''}</div></th>${r.answers.map((a, n) => `<td><div class="ask-answer">${a.indices.length ? a.indices.map(i => `<span><i style="background:${colors[n][i]}"></i>${esc(questions[n].options[i].label)}</span>`).join('') : `<span class="none">${esc(a.label)}</span>`}</div><small>${Math.round(a.certainty * 100)}% certain</small></td>`).join('')}</tr>`).join('');
  $('askBody').innerHTML = `<div class="ask-result"><header><div><h3 title="${esc(set.document_name)}">${esc(set.document_name)}</h3><p role="status">${esc(ASK_WORDS[set.status])} · ${set.done.toLocaleString()} of ${set.total.toLocaleString()} items · ${esc(set.model_name)}${set.status === 'error' ? ` · ${esc(set.message)}` : ''}</p></div><span class="rs-spacer"></span>
      <button class="rs-action" id="askBackToList">All questions</button>${active ? `<button class="rs-action" id="askPause" ${set.status === 'pausing' ? 'disabled' : ''}>Pause</button>` : ''}${['paused', 'error'].includes(set.status) ? '<button class="rs-action main" id="askResume">Resume</button>' : ''}${set.done ? `<button class="rs-action${active ? '' : ' main'}" id="askDatabase">Compare in Database</button>` : ''}</header>
    ${set.status === 'complete' ? '' : `<div class="ask-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div>`}
    <div class="ask-tools"><input id="askSearch" type="search" placeholder="Search items" value="${esc(askUi.search)}" aria-label="Search items"><button class="lib-chip${askUi.sort === 'unsure' ? ' on' : ''}" aria-pressed="${askUi.sort === 'unsure'}" id="askUnsure">Least certain first</button>${askUi.filter ? '<button class="lib-chip" id="askClear">Clear filter</button>' : ''}<span class="rs-spacer"></span><small>${matching.toLocaleString()} ${matching === 1 ? 'item' : 'items'}</small></div>
    <div class="ask-table" id="askTable"><table style="--ask-columns:${questions.length}"><thead><tr><th scope="col">Item</th>${head}</tr></thead><tbody>${body}</tbody></table>${body ? '' : `<p class="lib-quiet ask-empty">${set.done ? 'No items match.' : 'Answers will appear here as items finish.'}</p>`}${askUi.rows.length < matching ? '<button class="rs-action ask-more" id="askMore">Show more</button>' : ''}</div></div>`;
  $('askTable').scrollTop = scroll;
  $('askTable').scrollLeft = left;
  if (typing) { const box = $('askSearch'); box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
}

function installAsk() {
  $('askBtn').onclick = () => guarded(openAsk);
  $('askBack').onclick = () => { clearTimeout(askUi.watch); $('askStudio').close(); };
  const body = $('askBody');
  body.addEventListener('change', e => {
    if (!e.target.matches('.ask-pick input')) return;
    e.target.checked ? askUi.chosen.add(e.target.value) : askUi.chosen.delete(e.target.value);
    const top = body.querySelector('.ask-list').scrollTop;
    renderAskSetup();
    body.querySelector('.ask-list').scrollTop = top;
  });
  body.addEventListener('input', e => {
    if (e.target.id !== 'askSearch') return;
    askUi.search = e.target.value;
    clearTimeout(askUi.searchTimer);
    askUi.searchTimer = setTimeout(() => guarded(() => loadAskPage(true)), 250);
  });
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'askStart') return guarded(startAsk);
    if (b.dataset.set) return guarded(() => showAskSet(b.dataset.set));
    if (b.dataset.run) { $('askStudio').close(); return guarded(() => openRun(b.dataset.run)); }
    if (b.dataset.option !== undefined) {
      const pick = {question: +b.dataset.question, option: +b.dataset.option}, same = askUi.filter?.question === pick.question && askUi.filter.option === pick.option;
      askUi.filter = same ? null : pick;
      return guarded(() => loadAskPage(true));
    }
    if (b.id === 'askClear') { askUi.filter = null; return guarded(() => loadAskPage(true)); }
    if (b.id === 'askUnsure') { askUi.sort = askUi.sort === 'unsure' ? 'order' : 'unsure'; return guarded(() => loadAskPage(true)); }
    if (b.id === 'askMore') return guarded(() => loadAskPage(false));
    if (b.id === 'askPause') return guarded(async () => { await api('pause', {id: askUi.data.set.runs[0]}); await refreshAsk(); });
    if (b.id === 'askResume') return guarded(async () => { if (!await networkConsent('the text of the remaining items (and images, if any)')) return; await api('ask_resume', {id: askUi.open}); await loadAskPage(true); });
    if (b.id === 'askDatabase') return guarded(async () => { db.chosen = [...askUi.data.set.runs]; $('askStudio').close(); await openDatabase(); });
    if (b.id === 'askBackToList') return guarded(async () => { clearTimeout(askUi.watch); askUi.open = null; askUi.sets = await api('ask_sets'); renderAskSetup(); });
  });
  icons($('askStudio'));
  icons($('askBtn'));
}
const askBindBase = bind;
bind = function () { askBindBase(); installAsk(); };
