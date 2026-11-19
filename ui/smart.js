'use strict';
/* Smart labelling: the items most worth your judgment come first, and one key records each answer. */
Object.assign(ICONS, {spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z'});
const coach = {runs: [], run: null, data: null, at: 0, skipped: [], picks: new Set(), last: [], similar: [], chosenSimilar: new Set(), busy: false};
const coachTags = () => coach.data?.run.mode === 'tags';
const coachItem = () => coach.data?.items[coach.at];

async function openSmart() {
  coach.runs = await api('smart_runs');
  const current = coach.runs.find(r => r.id === state.job?.id);
  if (current) {
    Object.assign(coach, {run: current.id, skipped: [], last: [], similar: [], chosenSimilar: new Set()});
    coach.data = await api('smart_queue', {run: coach.run, skip: coach.skipped});
    coach.at = 0;
    coachPrefill();
  } else coach.run = null;
  $('smartStudio').showModal();
  if (!current) return renderCoachRuns();
  renderCoach();
  if (await api('smart_prepare', {run: current.id}).catch(() => null)) watchCoachPrepare();
}
function renderCoachRuns() {
  $('smartBody').innerHTML = `<div class="coach-runs"><h3>Choose a finished run to improve</h3><p>Judy puts the items where your judgment helps most at the front of the line.</p><div class="coach-run-list">${coach.runs.map(r => `<button class="coach-run" data-run="${r.id}"><strong>${esc(r.name)}</strong><small>${esc(r.source)} · ${esc(r.model)} · ${r.items.toLocaleString()} items</small></button>`).join('') || '<p class="lib-quiet">Finish a run first, then come back to label it.</p>'}</div></div>`;
}
async function startCoach(id) {
  Object.assign(coach, {run: id, skipped: [], last: [], similar: [], chosenSimilar: new Set()});
  await loadCoach();
  const task = await api('smart_prepare', {run: id}).catch(() => null);
  if (task) watchCoachPrepare();
}
async function watchCoachPrepare() {
  const task = await api('task_status');
  if (['queued', 'running'].includes(task?.status)) return setTimeout(() => guarded(watchCoachPrepare), 800);
  if (task?.status === 'complete' && $('smartStudio').open && coach.run) await loadCoach();
}
async function loadCoach() {
  coach.data = await api('smart_queue', {run: coach.run, skip: coach.skipped});
  coach.at = 0;
  coachPrefill();
  renderCoach();
}
function coachPrefill() { coach.picks = new Set(coachTags() ? coachItem()?.suggested || [] : []); }
function coachMedia(item) {
  if (item.image) return `<img class="coach-image" alt="${esc(item.text)}" src="${esc(state.status.media_base + item.image)}">`;
  if (item.audio) return clipMarkup(item);
  return `<p class="coach-text">${esc(item.text)}</p>`;
}
function renderCoach() {
  const {run, progress, remaining} = coach.data, item = coachItem(), colors = VIZ.optionColors({mode: run.mode, options: run.options}, state.global.palette, state.global.theme);
  const stats = `<aside class="coach-side"><section><span class="coach-label">Your progress</span><strong class="coach-big">${progress.labelled.toLocaleString()}</strong><small>of ${progress.total.toLocaleString()} items labelled</small></section>
    ${progress.labelled ? `<section><span class="coach-label">Agreement with ${esc(run.model)}</span><strong class="coach-big">${Math.round(progress.agreed / progress.labelled * 100)}%</strong><small>${progress.agreed} of ${progress.labelled}. These are the hardest items, so expect this to be lower than the whole run.</small></section>` : ''}
    <section><span class="coach-label">Labels so far</span><ul class="coach-counts">${run.options.map((o, i) => `<li><i style="background:${colors[i]}"></i><span title="${esc(o.label)}">${esc(o.label)}</span><small>${progress.counts[o.label] || 0}</small></li>`).join('')}</ul></section>
    <button class="rs-action${progress.labelled >= 3 ? ' main' : ''}" id="coachRerun" ${progress.labelled ? '' : 'disabled'}>Run again with my labels</button><button class="lib-small" id="coachOther">Choose another run</button></aside>`;
  if (!item) { $('smartBody').innerHTML = `<div class="coach-layout"><section class="coach-card"><div class="find-note"><h3>${remaining ? 'You have reached the end of this batch' : 'Every item is labelled'}</h3><p>${remaining ? `${remaining.toLocaleString()} items are left.` : 'Run the rubric again to teach the model from your labels.'}</p>${remaining ? '<button class="rs-action main" id="coachNext">Show more items</button>' : ''}</div></section>${stats}</div>`; return; }
  const similar = coach.similar.length ? `<section class="coach-similar"><header><strong>Same answer for these similar items?</strong><small>${esc(coach.last[0]?.labels.join(', ') || '')}</small></header>${coach.similar.map(s => `<label class="coach-like"><input type="checkbox" value="${s.index}" ${coach.chosenSimilar.has(s.index) ? 'checked' : ''}>${s.image ? `<img alt="" src="${esc(state.status.media_base + s.image)}">` : ''}<span>${esc(s.text)}</span></label>`).join('')}<div class="coach-similar-actions"><button class="rs-action" id="coachLikeApply" ${coach.chosenSimilar.size ? '' : 'disabled'}>Label ${coach.chosenSimilar.size || ''} selected</button><button class="lib-small" id="coachLikeSkip">Not now</button></div></section>` : '';
  $('smartBody').innerHTML = `<div class="coach-layout"><section class="coach-card"><header class="coach-top"><div><h3>${esc(run.name)}</h3><small>${esc(run.source)}${item.pages?.length ? ` · Page ${item.pages[0]}` : ''} · Item ${item.index + 1}</small></div><span class="rs-spacer"></span><small>${(coach.at + 1).toLocaleString()} of ${coach.data.items.length}</small></header>
      <p class="coach-why">${icon('spark')}${esc(item.reason)}</p><div class="coach-body">${coachMedia(item)}</div>${similar}
      <p class="coach-model">${esc(run.model)} suggests <strong>${esc(item.suggested.join(', ') || 'No tags')}</strong> ${item.top.length ? `<small>(${item.top.map(t => `${esc(t.label)} ${Math.round(t.share * 100)}%`).join(', ')})</small>` : ''}</p>
      <div class="coach-choices" role="group" aria-label="Your label">${run.options.map((o, i) => { const on = coach.picks.has(o.label), hint = item.suggested.includes(o.label); return `<button class="coach-choice${on ? ' on' : ''}${hint ? ' hint' : ''}" ${coachTags() ? `aria-pressed="${on}"` : ''} data-choice="${i}" title="${esc(o.description)}"><kbd>${i < 9 ? i + 1 : ''}</kbd><i style="background:${colors[i]}"></i>${esc(o.label)}</button>`; }).join('')}</div>
      <footer class="coach-foot">${coachTags() ? '<button class="rs-action main" id="coachSave">Save tags <kbd>Enter</kbd></button>' : `<button class="rs-action" id="coachAccept" ${item.suggested.length === 1 ? '' : 'disabled'}>Accept suggestion <kbd>Enter</kbd></button>`}<button class="rs-action" id="coachSkip">Skip <kbd>S</kbd></button><button class="rs-action" id="coachUndo" ${coach.last.length ? '' : 'disabled'}>Undo <kbd>Z</kbd></button></footer></section>${stats}</div>`;
  icons($('smartBody'));
}
function coachSubmit(item, labels) {
  const run = coach.data.run;
  const body = {run: run.id, index: item.index, start: item.start, end: item.end, image: item.image || undefined};
  return run.mode === 'tags' ? {...body, tags: labels} : {...body, label: labels[0]};
}
async function coachRecord(labels) {
  if (coach.busy) return;
  const item = coachItem();
  if (!item) return;
  coach.busy = true;
  try {
    const saved = await api('smart_label', coachSubmit(item, labels));
    coach.last.unshift({id: saved.id, labels, index: item.index});
    coach.data.progress = saved.progress;
    coach.similar = await api('smart_similar', {run: coach.run, index: item.index, labels});
    coach.chosenSimilar = new Set();
    coach.at += 1;
    coachPrefill();
    renderCoach();
  } finally { coach.busy = false; }
}
async function coachApplySimilar() {
  const labels = coach.last[0].labels;
  for (const s of coach.similar.filter(x => coach.chosenSimilar.has(x.index))) {
    const saved = await api('smart_label', coachSubmit({index: s.index, start: s.start, end: s.end, image: s.image}, labels));
    coach.last.unshift({id: saved.id, labels, index: s.index});
    coach.data.progress = saved.progress;
    coach.skipped.push(s.index);
  }
  coach.data.items = coach.data.items.filter((it, k) => k < coach.at || !coach.chosenSimilar.has(it.index));
  coach.similar = [];
  coachPrefill();
  renderCoach();
}
async function coachUndo() {
  const last = coach.last.shift();
  if (!last) return;
  const saved = await api('smart_unlabel', {run: coach.run, id: last.id});
  coach.data.progress = saved.progress;
  coach.similar = [];
  const back = coach.data.items.findIndex(i => i.index === last.index);
  if (back >= 0) coach.at = back;
  coachPrefill();
  renderCoach();
}
function coachSkip() { const item = coachItem(); if (!item) return; coach.skipped.push(item.index); coach.similar = []; coach.at += 1; coachPrefill(); renderCoach(); }
function coachChoose(i) {
  const label = coach.data.run.options[i]?.label;
  if (!label) return;
  if (coachTags()) { coach.picks.has(label) ? coach.picks.delete(label) : coach.picks.add(label); return renderCoach(); }
  guarded(() => coachRecord([label]));
}
function coachConfirm() {
  const item = coachItem();
  if (!item) return;
  if (coachTags()) return guarded(() => coachRecord(coach.data.run.options.map(o => o.label).filter(l => coach.picks.has(l))));
  if (item.suggested.length === 1) guarded(() => coachRecord(item.suggested));
}
async function coachRerun() {
  const job = await api('job', {id: coach.run}), info = state.status.models.find(m => m.key === job.config.model);
  if (info?.network && !confirm(`${info.name} is a network engine.\n\nJudy will send every item, and your labelled examples, to ${info.network}.\n\nContinue?`)) return;
  const fresh = await api('start', {document_id: job.document_id, config: {...job.config, use_examples: true}});
  $('smartStudio').close();
  await openRun(fresh.id);
  notify('Judging again with your labels as examples.');
}
function installSmart() {
  $('smartBtn').onclick = () => guarded(openSmart);
  $('smartBack').onclick = () => { stopClip(); $('smartStudio').close(); };
  const body = $('smartBody');
  body.addEventListener('change', e => { if (e.target.matches('.coach-like input')) { const n = +e.target.value; e.target.checked ? coach.chosenSimilar.add(n) : coach.chosenSimilar.delete(n); const b = $('coachLikeApply'); b.disabled = !coach.chosenSimilar.size; b.textContent = `Label ${coach.chosenSimilar.size || ''} selected`; } });
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.run) return guarded(() => startCoach(b.dataset.run));
    if (b.dataset.choice !== undefined) return coachChoose(+b.dataset.choice);
    if (b.id === 'coachAccept' || b.id === 'coachSave') return coachConfirm();
    if (b.id === 'coachSkip') return coachSkip();
    if (b.id === 'coachUndo') return guarded(coachUndo);
    if (b.id === 'coachNext') return guarded(loadCoach);
    if (b.id === 'coachOther') { coach.run = null; return guarded(async () => { coach.runs = await api('smart_runs'); renderCoachRuns(); }); }
    if (b.id === 'coachRerun') return guarded(coachRerun);
    if (b.id === 'coachLikeApply') return guarded(coachApplySimilar);
    if (b.id === 'coachLikeSkip') { coach.similar = []; renderCoach(); }
  });
  $('smartStudio').addEventListener('keydown', e => {
    if (!coach.run || !coach.data || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,textarea,select')) return;
    if (/^[1-9]$/.test(e.key)) { e.preventDefault(); coachChoose(+e.key - 1); }
    else if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); coachConfirm(); }
    else if (e.key.toLowerCase() === 's') { e.preventDefault(); coachSkip(); }
    else if (e.key.toLowerCase() === 'z') { e.preventDefault(); guarded(coachUndo); }
  });
  icons($('smartStudio'));
  icons($('smartBtn'));
}
const smartBindBase = bind;
bind = function () { smartBindBase(); installSmart(); };
