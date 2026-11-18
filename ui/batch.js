'use strict';
/* Batch runs: choose files, rubrics and models once, then let Judy work through every combination. */
Object.assign(ICONS, {stack: 'M12 3 3 8l9 5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5'});
const BATCH_UNITS = [['sentences', 'Sentences'], ['paragraphs', 'Paragraphs'], ['words', 'Words'], ['pages', 'PDF pages']];
const BATCH_STATES = {waiting: 'Waiting', ready: 'Ready', running: 'Running', paused: 'Paused', done: 'Finished', failed: 'Failed', skipped: 'Already judged', blocked: 'Can’t run', stopped: 'Stopped'};
const BATCH_TITLES = {running: 'Running', pausing: 'Pausing…', paused: 'Paused', complete: 'Finished', stopped: 'Stopped'};
const batchUi = {tab: 'new', files: [], groups: [], rubrics: [], models: [], sources: new Set(), rubricIds: new Set(), modelKeys: new Set(), settings: {unit: 'paragraphs', size: 1, context: 0, use_examples: false, rerun: false},
                 name: '', plan: null, planError: '', planning: false, sequence: 0, timer: 0, live: null, shown: null, history: [], lastStatus: null};

function batchTime(seconds) {
  if (seconds < 60) return 'under a minute';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${minutes} min`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return `about ${hours} h${rest ? ` ${rest} min` : ''}`;
}
const batchPlural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
function batchSources() {
  const groups = batchUi.groups.filter(g => batchUi.sources.has('g:' + g.id)).map(g => ({ids: g.files, name: g.name}));
  const files = batchUi.files.filter(f => batchUi.sources.has('f:' + f.id)).map(f => ({ids: [f.id], name: f.name}));
  return [...groups, ...files];
}
function batchRequest() {
  const models = [...batchUi.modelKeys];
  return {sources: batchSources(), rubrics: [...batchUi.rubricIds], models, settings: batchUi.settings, name: batchUi.name,
          providers: Object.fromEntries(models.map(k => [k, state.settings.modelParameters?.[k] || null]))};
}

// --- opening --------------------------------------------------------------------------------------
async function openBatch() {
  const [files, rubrics, status] = await Promise.all([api('library'), api('rubrics'), api('batch_status')]);
  Object.assign(batchUi, {files: files.files, groups: files.groups.filter(g => g.files.length), rubrics, models: state.status.models.filter(m => m.installed), live: status});
  const ids = new Set([...batchUi.files.map(f => 'f:' + f.id), ...batchUi.groups.map(g => 'g:' + g.id)]);
  batchUi.sources = new Set([...batchUi.sources].filter(id => ids.has(id)));
  batchUi.rubricIds = new Set([...batchUi.rubricIds].filter(id => rubrics.some(r => r.id === id)));
  batchUi.modelKeys = new Set([...batchUi.modelKeys].filter(key => batchUi.models.some(m => m.key === key)));
  batchUi.shown = status;
  batchUi.tab = status ? 'progress' : 'new';
  $('batchStudio').showModal();
  renderBatch();
  if (!status) refreshBatchPlan();
}
function renderBatch() {
  $('batchNewTab').setAttribute('aria-selected', batchUi.tab === 'new');
  $('batchHistoryTab').setAttribute('aria-selected', batchUi.tab === 'history');
  if (batchUi.tab === 'new') renderBatchSetup();
  else if (batchUi.tab === 'history') renderBatchHistory();
  else renderBatchProgress();
}

// --- choosing -------------------------------------------------------------------------------------
function batchPick(kind, id, title, note, on, glyph) {
  return `<label class="batch-pick${on ? ' on' : ''}"><input type="checkbox" data-pick="${kind}" value="${esc(id)}" ${on ? 'checked' : ''}>${glyph ? icon(glyph) : ''}<span><strong title="${esc(title)}">${esc(title)}</strong><small>${esc(note)}</small></span></label>`;
}
function batchColumn(title, kind, count, body, empty, total) {
  return `<section class="batch-col"><header><h3>${title}</h3><small>${count ? `${count} chosen` : ''}</small><button class="lib-small" data-all="${kind}" ${total ? '' : 'disabled'}>${total && count === total ? 'Clear' : 'Select all'}</button></header><div class="batch-list">${body || `<p class="lib-quiet">${empty}</p>`}</div></section>`;
}
function renderBatchSetup() {
  const s = batchUi.settings;
  const sources = [...batchUi.groups.map(g => batchPick('source', 'g:' + g.id, g.name, `Group · ${batchPlural(g.files.length, 'file')}`, batchUi.sources.has('g:' + g.id), 'folder')),
                   ...batchUi.files.map(f => batchPick('source', 'f:' + f.id, f.name, fileLength(f), batchUi.sources.has('f:' + f.id), LIB_KINDS[f.kind][1]))].join('');
  const rubrics = batchUi.rubrics.map(r => { const head = r.versions.at(-1); return batchPick('rubric', r.id, r.name, `Version ${head.version} · ${batchPlural(head.options.length, head.mode === 'tags' ? 'tag' : 'label')}`, batchUi.rubricIds.has(r.id)); }).join('');
  const models = batchUi.models.map(m => batchPick('model', m.key, m.name, m.network ? `Sends data to ${m.network}` : m.modalities.join(', '), batchUi.modelKeys.has(m.key))).join('');
  $('batchBody').innerHTML = `<div class="batch-setup">
    ${batchColumn('Files', 'source', batchUi.sources.size, sources, 'Import files first.', batchUi.files.length + batchUi.groups.length)}
    ${batchColumn('Rubrics', 'rubric', batchUi.rubricIds.size, rubrics, 'Create a rubric first.', batchUi.rubrics.length)}
    ${batchColumn('Models', 'model', batchUi.modelKeys.size, models, 'Download a model first.', batchUi.models.length)}
    <section class="batch-col batch-plan"><header><h3>Plan</h3></header>
      <div class="batch-settings">
        <div class="batch-field"><span>Divide text into</span><div class="batch-units">${BATCH_UNITS.map(([key, name]) => `<button class="lib-chip${s.unit === key ? ' on' : ''}" aria-pressed="${s.unit === key}" data-unit="${key}">${name}</button>`).join('')}</div></div>
        <div class="batch-numbers"><label class="batch-field"><span>Units per item</span><input id="batchSize" type="number" min="1" max="10000" value="${s.size}"></label>
        <label class="batch-field"><span>Context words</span><input id="batchContext" type="number" min="0" max="1000" value="${s.context}"></label></div>
        <label class="batch-check"><input type="checkbox" id="batchExamples" ${s.use_examples ? 'checked' : ''}>Teach models with my labels</label>
        <label class="batch-check"><input type="checkbox" id="batchRerun" ${s.rerun ? 'checked' : ''}>Run finished work again</label>
      </div>
      <div id="batchPlan" class="batch-entries" aria-live="polite"></div>
      <footer><input id="batchName" placeholder="Batch name (optional)" maxlength="120" value="${esc(batchUi.name)}" aria-label="Batch name"><button class="rs-action main" id="batchStart" disabled>Start batch</button></footer>
    </section></div>`;
  renderBatchPlan();
}
function renderBatchPlan() {
  const host = $('batchPlan');
  if (!host) return;
  const plan = batchUi.plan, start = $('batchStart');
  start.disabled = !plan?.ready || batchUi.planning;
  if (batchUi.planError) { host.innerHTML = `<p class="batch-note">${esc(batchUi.planError)}</p>`; return; }
  if (!plan) { host.innerHTML = '<p class="batch-note">Choose at least one file, rubric and model.</p>'; return; }
  const time = plan.ready ? (plan.seconds ? batchTime(plan.seconds) : 'Time unknown') + (plan.seconds && plan.unknown ? `, plus ${batchPlural(plan.unknown, 'run')} with no timing yet` : '') : 'Nothing to run';
  const extras = [plan.skipped && `${plan.skipped} already judged`, plan.blocked && `${plan.blocked} can’t run`].filter(Boolean).join(' · ');
  start.textContent = plan.ready ? `Start ${batchPlural(plan.ready, 'run')}` : 'Start batch';
  host.innerHTML = `<div class="batch-summary"><strong>${batchPlural(plan.ready, 'run')}</strong><span>${plan.items.toLocaleString()} items · ${esc(time)}</span>${extras ? `<small>${esc(extras)}</small>` : ''}</div>
    ${plan.network.map(n => `<p class="batch-note">${icon('arrow')}${n.items.toLocaleString()} items would be sent to ${esc(n.host)}.</p>`).join('')}
    <ol>${plan.entries.map(e => batchEntry({...e, state: e.state === 'waiting' ? 'ready' : e.state})).join('')}</ol>`;
}
function batchEntry(e, live) {
  const progress = live && e.state === 'running' && e.items ? `<i class="batch-meter"><b style="width:${Math.min(100, e.done / e.items * 100)}%"></b></i>` : '';
  const count = live && ['running', 'paused'].includes(e.state) ? `${e.done.toLocaleString()} of ${e.items.toLocaleString()}` : `${e.items.toLocaleString()} items`;
  const open = live && e.run_id && (e.done || e.state === 'skipped') ? `<button class="lib-small" data-open-run="${e.run_id}">Open</button>` : '';
  return `<li class="batch-entry ${e.state}"><span class="batch-state"><i></i>${BATCH_STATES[e.state]}</span><span class="batch-what"><strong title="${esc(e.source)}">${esc(e.source)}</strong><small>${esc(e.rubric)} v${e.version} · ${esc(e.model_name)}</small>
    ${e.reason && e.state !== 'skipped' ? `<small class="batch-reason">${esc(e.reason)}</small>` : ''}${progress}</span><span class="batch-count">${e.items ? count : ''}</span>${open}</li>`;
}
function queueBatchPlan() {
  clearTimeout(batchUi.timer);
  batchUi.planning = true;
  if ($('batchStart')) $('batchStart').disabled = true;
  batchUi.timer = setTimeout(refreshBatchPlan, 250);
}
async function refreshBatchPlan() {
  const request = batchRequest(), sequence = ++batchUi.sequence;
  if (!request.sources.length || !request.rubrics.length || !request.models.length) {
    Object.assign(batchUi, {plan: null, planError: '', planning: false});
    return renderBatchPlan();
  }
  try {
    const plan = await api('batch_plan', request);
    if (sequence === batchUi.sequence) Object.assign(batchUi, {plan, planError: '', planning: false});
  } catch (e) {
    if (sequence === batchUi.sequence) Object.assign(batchUi, {plan: null, planError: e.message || String(e), planning: false});
  }
  if (sequence === batchUi.sequence) renderBatchPlan();
}
function batchConsent(places) {
  if (!places.length) return true;
  const lines = places.map(n => `• ${n.host}: ${n.items.toLocaleString()} items` + (n.examples ? `, plus up to ${n.examples} of your labelled items as examples, from ${n.sources.join(', ')}` : ''));
  return confirm(`This batch sends data over the network:\n\n${lines.join('\n')}\n\nYour API key is sent only to that service. The batch will keep sending until it finishes or you pause it.\n\nContinue?`);
}
async function startBatch() {
  const plan = batchUi.plan;
  if (!plan?.ready || !batchConsent(plan.network)) return;
  batchUi.live = batchUi.shown = await api('batch_start', {...batchRequest(), allow_hosts: plan.network.map(n => n.host)});
  batchUi.tab = 'progress';
  renderBatch();
  watchBatch();
}

// --- progress -------------------------------------------------------------------------------------
function batchTotals(b) {
  const work = b.entries.filter(e => !['skipped', 'blocked'].includes(e.state));
  const items = work.reduce((sum, e) => sum + e.items, 0), done = work.reduce((sum, e) => sum + (e.state === 'done' ? e.items : Math.min(e.done || 0, e.items)), 0);
  return {runs: work.length, finished: work.filter(e => ['done', 'failed', 'stopped'].includes(e.state)).length, items, done};
}
function renderBatchProgress() {
  const b = batchUi.shown;
  if (!b) { batchUi.tab = 'new'; return renderBatch(); }
  const t = batchTotals(b), share = t.items ? t.done / t.items * 100 : 100, active = ['running', 'pausing'].includes(b.status);
  const results = b.entries.filter(e => e.run_id && (e.state === 'done' || e.state === 'skipped'));
  const buttons = [active && `<button class="rs-action" id="batchPause" ${b.status === 'pausing' ? 'disabled' : ''}>Pause</button>`,
                   b.status === 'paused' && '<button class="rs-action main" id="batchResume">Resume</button>',
                   (active || b.status === 'paused') && `<button class="rs-action" id="batchStop" ${b.status === 'pausing' ? 'disabled' : ''}>Stop</button>`,
                   !active && results.length > 1 && `<button class="rs-action${b.status === 'paused' ? '' : ' main'}" id="batchCompare">Compare in Database</button>`].filter(Boolean).join('');
  const list = $('batchRuns'), scroll = list ? list.scrollTop : 0;
  $('batchBody').innerHTML = `<div class="batch-progress"><header><div><h3>${esc(b.name)}</h3><p role="status">${esc(BATCH_TITLES[b.status])} · ${t.finished} of ${batchPlural(t.runs, 'run')}${b.message ? ` · ${esc(b.message)}` : ''}</p></div><span class="rs-spacer"></span>${buttons}</header>
    <div class="batch-overall" role="progressbar" aria-label="Batch progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div>
    <p class="batch-items">${t.done.toLocaleString()} of ${batchPlural(t.items, 'item')} judged</p>
    <ol id="batchRuns" class="batch-runs">${b.entries.map(e => batchEntry(e, true)).join('')}</ol></div>`;
  $('batchRuns').scrollTop = scroll;
}
function batchUnfinishedPlaces(b) {
  const places = new Map();
  for (const e of b.entries.filter(e => e.network && ['waiting', 'paused', 'running'].includes(e.state))) {
    const n = places.get(e.network) || {host: e.network, items: 0, examples: 0, sources: []};
    n.items += Math.max(0, e.items - (e.done || 0));
    n.examples = Math.max(n.examples, e.examples || 0);
    n.sources = [...new Set([...n.sources, ...(e.example_sources || [])])];
    places.set(e.network, n);
  }
  return [...places.values()];
}
async function resumeBatch() {
  const places = batchUnfinishedPlaces(batchUi.shown);
  if (!batchConsent(places)) return;
  batchUi.live = batchUi.shown = await api('batch_resume', {id: batchUi.shown.id, allow_hosts: places.map(n => n.host)});
  renderBatch();
  watchBatch();
}
async function compareBatch() {
  const runs = [...new Set(batchUi.shown.entries.filter(e => e.run_id && ['done', 'skipped'].includes(e.state)).map(e => e.run_id))];
  $('batchStudio').close();
  db.chosen = runs.slice(0, 8);
  await openDatabase();
  if (runs.length > 8) notify(`Showing the first 8 of ${runs.length} runs. Choose others in the list.`);
}

// --- history --------------------------------------------------------------------------------------
async function showBatchHistory() {
  batchUi.history = await api('batches');
  batchUi.tab = 'history';
  renderBatch();
}
function renderBatchHistory() {
  $('batchBody').innerHTML = `<div class="batch-history">${batchUi.history.map(b => { const t = batchTotals(b); return `<button class="batch-past" data-batch="${b.id}"><strong>${esc(b.name)}</strong><small>${new Date(b.created * 1000).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'})}</small><span>${esc(BATCH_TITLES[b.status])} · ${t.finished} of ${batchPlural(t.runs, 'run')}${b.counts.failed ? ` · ${b.counts.failed} failed` : ''}</span></button>`; }).join('') || '<p class="lib-quiet">Batches you run will appear here.</p>'}</div>`;
}

// --- staying up to date ---------------------------------------------------------------------------
function batchChip(b) {
  const chip = $('batchChip');
  chip.hidden = !b;
  if (b) { const t = batchTotals(b); chip.textContent = b.status === 'paused' ? 'Paused' : `${t.finished}/${t.runs}`; }
}
async function watchBatch() {
  clearTimeout(batchUi.watch);
  let b = null;
  try { b = await api('batch_status'); } catch (e) { console.error(e); }
  const before = batchUi.live;
  batchUi.live = b;
  batchChip(b);
  if (before && ['running', 'pausing'].includes(before.status) && b?.id !== before.id) {          // the batch just ended
    const past = (await api('batches')).find(x => x.id === before.id);
    if (past) {
      notify(`${past.name}: ${past.message || BATCH_TITLES[past.status]}`);
      if (batchUi.shown?.id === past.id) batchUi.shown = past;
    }
    await loadStatus();
  } else if (b && batchUi.shown?.id === b.id) batchUi.shown = b;
  if ($('batchStudio').open && batchUi.tab === 'progress') renderBatchProgress();
  batchUi.watch = setTimeout(watchBatch, b && b.status !== 'paused' ? 1000 : 4000);
}

function installBatch() {
  $('batchBtn').onclick = () => guarded(openBatch);
  $('batchBack').onclick = () => $('batchStudio').close();
  $('batchNewTab').onclick = () => guarded(async () => { batchUi.tab = 'new'; renderBatch(); await refreshBatchPlan(); });
  $('batchHistoryTab').onclick = () => guarded(showBatchHistory);
  const body = $('batchBody');
  body.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.pick) {
      const set = {source: batchUi.sources, rubric: batchUi.rubricIds, model: batchUi.modelKeys}[t.dataset.pick];
      t.checked ? set.add(t.value) : set.delete(t.value);
      t.closest('.batch-pick').classList.toggle('on', t.checked);
      const column = t.closest('.batch-col'), boxes = column.querySelectorAll('input[data-pick]');
      column.querySelector('header small').textContent = set.size ? `${set.size} chosen` : '';
      column.querySelector('[data-all]').textContent = set.size === boxes.length ? 'Clear' : 'Select all';
      return queueBatchPlan();
    }
    if (t.id === 'batchSize' || t.id === 'batchContext') {
      batchUi.settings[t.id === 'batchSize' ? 'size' : 'context'] = Math.round(+t.value);
      return queueBatchPlan();
    }
    if (t.id === 'batchExamples') { batchUi.settings.use_examples = t.checked; queueBatchPlan(); }
    if (t.id === 'batchRerun') { batchUi.settings.rerun = t.checked; queueBatchPlan(); }
  });
  body.addEventListener('input', e => { if (e.target.id === 'batchName') batchUi.name = e.target.value; });
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.all) {
      const kind = b.dataset.all, set = {source: batchUi.sources, rubric: batchUi.rubricIds, model: batchUi.modelKeys}[kind];
      const boxes = [...b.closest('.batch-col').querySelectorAll('input[data-pick]')], all = boxes.every(x => x.checked);
      boxes.forEach(x => { all ? set.delete(x.value) : set.add(x.value); });
      renderBatchSetup();
      return queueBatchPlan();
    }
    if (b.dataset.unit) { batchUi.settings.unit = b.dataset.unit; renderBatchSetup(); return queueBatchPlan(); }
    if (b.dataset.openRun) { $('batchStudio').close(); return guarded(() => openRun(b.dataset.openRun)); }
    if (b.dataset.batch) { batchUi.shown = batchUi.history.find(x => x.id === b.dataset.batch); batchUi.tab = 'progress'; return renderBatch(); }
    if (b.id === 'batchStart') return guarded(startBatch);
    if (b.id === 'batchPause') return guarded(async () => { await api('batch_pause'); await watchBatch(); });
    if (b.id === 'batchResume') return guarded(resumeBatch);
    if (b.id === 'batchStop') return guarded(async () => { if (confirm('Stop this batch? Finished runs stay saved, and the remaining runs are cancelled.')) { await api('batch_stop', {id: batchUi.shown.id}); await watchBatch(); } });
    if (b.id === 'batchCompare') return guarded(compareBatch);
  });
  icons($('batchStudio'));
  icons($('batchBtn'));
  watchBatch();
}
const batchBindBase = bind;
bind = function () { batchBindBase(); installBatch(); };
