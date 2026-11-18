'use strict';
// Rubric trial: score a small, evenly spread sample before judging everything.
// Shows each sampled item beside its label distribution, flags common rubric problems,
// and estimates how long the full Judge run will take. Nothing is saved as a run.

ICONS.trial = 'M9 3h6M10 3v6l-5.6 9.4A1.7 1.7 0 0 0 5.9 21h12.2a1.7 1.7 0 0 0 1.5-2.6L14 9V3M7.2 15h9.6';

const TRIAL_ACTIVE = ['queued', 'loading', 'running'];
state.trial = null;          // latest trial status from the backend
state.trialSample = 0;       // which spread of items the current trial uses
state.trialEstimate = null;  // {signature, seconds, items} from the last completed trial
let trialTimer = null;

const trialActive = () => TRIAL_ACTIVE.includes(state.trial?.status);

// Timing depends on the source, model, device, chunking and provider settings, not on rubric wording.
function trialSignature(cfg) {
  return JSON.stringify([state.doc?.id, cfg.model, cfg.device, cfg.unit, cfg.size, cfg.context, cfg.provider || null]);
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes} min`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const percent = value => `${Math.round(value * 100)}%`;

function trialColor(cfg, i) {
  const cs = VIZ.swatches(state.global.palette, state.global.theme), option = cfg.options[i];
  return cfg.mode === 'categories' && Number.isFinite(option.colorSlot)
    ? cs[Math.round(option.colorSlot * (cs.length - 1))]
    : VIZ.labelColor(i, cs, cfg.options.length);
}

async function startTrial(sample = 0) {
  if (!state.doc) throw Error('Import text, images, or a video first.');
  if (running()) throw Error('Wait for the current analysis to finish.');
  state.trialSample = sample;
  const count = +$('trialCount').value;
  state.trial = await api('trial', {document_id: state.doc.id, config: config(), count, sample});
  if (!$('trialDialog').open) $('trialDialog').showModal();
  renderTrial();
  pollTrial();
}

async function pollTrial() {
  clearTimeout(trialTimer);
  try {
    state.trial = await api('trial_status');
  } catch (e) {
    console.error(e);
  }
  renderTrial();
  renderStatus();
  if (trialActive()) {
    trialTimer = setTimeout(pollTrial, 350);
  } else if (state.trial?.status === 'complete') {
    state.trialEstimate = {signature: trialSignature(state.trial.config), seconds: state.trial.estimate_seconds,
                           items: state.trial.items_total};
    renderEstimate();
    guarded(loadStatus);  // the trial loaded the model; refresh the model card
  }
}

function trialSummary(t) {
  const scored = t.results.length;
  if (t.status === 'queued' || t.status === 'loading') return `Loading ${t.model_name}…`;
  if (t.status === 'running') return `Scoring ${Math.min(scored + 1, t.total)} of ${t.total} items spread across the source…`;
  if (t.status === 'error') return t.message;
  if (t.status === 'cancelled') return `Stopped after ${scored} of ${t.total} items.`;
  if (t.seconds_per_item == null) return `Checked ${scored} items.`;
  const where = !t.device ? '' : t.device.startsWith('remote') ? ' via ' + t.device.replace(/^remote · /, '') : ' on ' + t.device.toUpperCase();
  const parts = [`${t.model_name} · ${t.sample_size ?? t.total} of ${t.items_total.toLocaleString()} items · ${t.seconds_per_item.toFixed(2)} s per item${where}`];
  parts.push(`Judging all ${t.items_total.toLocaleString()} items takes about ${formatDuration(t.estimate_seconds)}.`);
  return parts.join('. ');
}

// The model's pick matches your label. Labels are compared by name, so reordering levels is safe.
const agrees = (row, cfg) => cfg.options[row.label_index].label.toLocaleLowerCase() === row.human.toLocaleLowerCase();

function agreementPanel(t) {
  const cfg = t.config, labelled = t.results.filter(r => r.human && !r.error);
  const toggle = `<label class="trial-examples${t.examples_supported ? '' : ' unsupported'}" title="${t.examples_supported ? 'Send up to 8 of your labels to the model as examples, for trials and Judge.' : 'This model uses your labels only to measure agreement.'}"><input type="checkbox" id="trialUseExamples"${state.settings.useExamples !== false ? ' checked' : ''}${t.examples_supported ? '' : ' disabled'}>Use my labels as examples</label>`;
  let text;
  if (!labelled.length) {
    text = 'Click <b>✓</b> when the model is right, or the right label when it’s wrong. Your labels measure agreement and can guide the model.';
  } else {
    const matches = labelled.filter(r => agrees(r, cfg)).length;
    text = `Model agrees with <b>${matches} of ${labelled.length}</b> of your labels <b class="trial-agreement">${percent(matches / labelled.length)}</b>`;
    if (t.results.some(r => r.check)) text += '<span class="hint"> · earlier labels are scored without themselves as examples</span>';
  }
  const used = t.examples_used ? `<span class="hint">${t.examples_used} used as examples in this trial</span>` : '';
  return `<div class="trial-agreement-row"><p>${text}</p>${used}${toggle}</div>`;
}

function trialInsights(t) {
  const cfg = t.config, scored = t.results.filter(r => !r.error && !r.check), notes = [];
  if (!t.results.length) return agreementPanel(t);
  const counts = cfg.options.map(() => 0);
  scored.forEach(r => counts[r.label_index]++);
  const chips = cfg.options.map((o, i) =>
    `<span class="trial-chip${counts[i] ? '' : ' empty'}"><i style="background:${trialColor(cfg, i)}"></i>${esc(o.label)}<b>${counts[i]}</b></span>`).join('');
  if (t.over_limit) notes.push(`${t.over_limit} sampled ${t.over_limit === 1 ? 'item exceeds' : 'items exceed'} the model’s input limit, so Judge would stop before scoring. Use smaller chunks or a shorter rubric.`);
  if (t.status === 'complete' && scored.length >= 3) {
    const top = counts.indexOf(Math.max(...counts));
    if (counts[top] === scored.length) notes.push(`Every sampled item got “${cfg.options[top].label}”. If that’s unexpected, make the levels more distinct or describe what separates them.`);
    const certainty = scored.reduce((sum, r) => sum + r.certainty, 0) / scored.length;
    if (certainty < 0.5) notes.push(`The model is unsure on most items (average top-label probability ${percent(certainty)}). Clearer descriptions usually help.`);
  }
  const mean = cfg.mode === 'ordinal' && scored.length ? scored.reduce((sum, r) => sum + r.score, 0) / scored.length : null;
  return `<div class="trial-chips">${chips}${mean === null ? '' : `<span class="trial-mean">Average score <b>${Math.round(mean)}</b></span>`}</div>` +
    notes.map(n => `<p class="trial-note">${esc(n)}</p>`).join('') + agreementPanel(t);
}

function trialItem(row, cfg, k) {
  const chunk = row.chunk;
  const where = chunk.timestamp != null ? `${(+chunk.timestamp).toFixed(1)} s` : chunk.pages?.length ? `p. ${chunk.pages.join(', ')}` : '';
  const title = row.check ? `Labelled earlier${row.document_name ? ' · ' + row.document_name : ''}` : `Item ${row.index + 1}${where ? ' · ' + where : ''}`;
  const source = chunk.image
    ? `<img src="${esc(state.status.media_base + chunk.image)}" alt="${esc(title)}">`
    : `<p>${esc(chunk.text)}${chunk.clipped ? '…' : ''}</p>`;
  let result, verdict = '';
  if (row.error) {
    result = `<p class="trial-error">${esc(row.error)}</p>`;
  } else {
    const option = cfg.options[row.label_index], human = row.human?.toLocaleLowerCase();
    verdict = row.human ? (agrees(row, cfg) ? ' agree' : ' disagree') : '';
    const confirmed = row.human && agrees(row, cfg);
    result = `<div class="trial-top"><i style="background:${trialColor(cfg, row.label_index)}"></i><strong>${esc(option.label)}</strong><span>${percent(row.certainty)}</span>` +
      `<button class="trial-confirm${confirmed ? ' on' : ''}" data-confirm="${k}" title="${confirmed ? 'Remove your label' : 'The model is right'}" aria-label="${confirmed ? 'Remove your label' : 'Mark the model’s label as right'}" aria-pressed="${confirmed}">✓</button></div>` +
      row.probabilities.map((p, i) => {
        const yours = human === cfg.options[i].label.toLocaleLowerCase();
        return `<button class="trial-dist${i === row.label_index ? ' best' : ''}${yours ? ' yours' : ''}" data-pick="${k}" data-label="${i}" title="${yours ? 'Remove your label' : 'This is the right label'}" aria-pressed="${yours}"><span>${esc(cfg.options[i].label)}${yours ? '<em>yours</em>' : ''}</span><div class="dist-track"><i style="width:${p * 100}%;background:${trialColor(cfg, i)}"></i></div><span>${(p * 100).toFixed(0)}%</span></button>`;
      }).join('');
  }
  return `<article class="trial-item${verdict}"><div class="trial-source"><div class="trial-meta">${esc(title)}</div>${source}</div><div class="trial-result">${result}</div></article>`;
}

// Save, change or remove your label for result row k. Clicking your current label removes it.
async function labelRow(k, labelIndex) {
  const t = state.trial, row = t.results[k], label = t.config.options[labelIndex].label;
  if (row.human && row.human.toLocaleLowerCase() === label.toLocaleLowerCase()) {
    await api('unlabel_item', {id: row.label_id});
    row.human = row.label_id = null;
  } else {
    const c = row.chunk;
    const target = row.label_id ? {id: row.label_id} : c.image ? {document_id: t.document_id, image: c.image}
      : {document_id: t.document_id, start: c.start, end: c.end};
    const saved = await api('label_item', {...target, label, config: t.config});
    if (state.trial !== t) return;
    row.human = saved.label;
    row.label_id = saved.id;
  }
  renderTrial();
}

function renderTrial() {
  const t = state.trial;
  if (!t) return;
  const active = trialActive();
  $('trialSummary').textContent = trialSummary(t);
  $('trialSummary').classList.toggle('error', t.status === 'error');
  $('trialMeter').hidden = !active;
  $('trialMeter').firstElementChild.style.width = `${(t.results.length / Math.max(1, t.total)) * 100}%`;
  $('trialInsights').innerHTML = trialInsights(t);
  const placeholders = active ? Array.from({length: t.total - t.results.length}, () => '<article class="trial-item pending"><div class="trial-source"></div><div class="trial-result"></div></article>').join('') : '';
  const firstCheck = t.results.findIndex(r => r.check);
  $('trialList').innerHTML = t.results.map((r, k) =>
    (k === firstCheck ? '<h3 class="trial-section">Your earlier labels, re-scored to measure agreement</h3>' : '') + trialItem(r, t.config, k)).join('') + placeholders;
  $('trialStop').hidden = !active;
  $('trialAgain').hidden = active;
  $('trialCount').disabled = active;
  $('trialJudge').disabled = active;
}

function renderEstimate() {
  const e = state.trialEstimate, el = $('judgeEstimate');
  let show = false;
  if (e && state.doc && !running()) {
    try {
      show = e.signature === trialSignature(config());
    } catch {
      show = false;
    }
  }
  el.hidden = !show;
  if (show) el.textContent = `≈ ${formatDuration(e.seconds)} · ${e.items.toLocaleString()} items`;
}

const trialStatusBase = renderStatus;
renderStatus = function () {
  trialStatusBase();
  $('trialBtn').disabled = running() || trialActive() || !!state.status?.model_loading;
  $('trialBtn').lastChild.textContent = `Try on ${$('trialCount').value} items`;
  renderEstimate();
};
const trialChunksBase = refreshChunks;
refreshChunks = async function () {
  await trialChunksBase();
  renderEstimate();
};

// Labels are a per-viewer preference stored with the app settings; Judge and trials read them through config().
const trialConfigBase = config;
config = function () {
  return {...trialConfigBase(), use_examples: state.settings.useExamples !== false};
};

$('trialList').addEventListener('click', event => {
  const pick = event.target.closest('[data-pick]'), confirm = event.target.closest('[data-confirm]');
  if (pick) guarded(() => labelRow(+pick.dataset.pick, +pick.dataset.label));
  else if (confirm) guarded(() => labelRow(+confirm.dataset.confirm, state.trial.results[+confirm.dataset.confirm].label_index));
});
$('trialInsights').addEventListener('change', event => {
  if (event.target.id !== 'trialUseExamples') return;
  state.settings.useExamples = event.target.checked;
  guarded(() => api('settings', {value: state.settings}));
  notify(event.target.checked ? 'Your labels will guide the next sample and Judge.' : 'The next sample and Judge will ignore your labels.');
});

$('trialBtn').onclick = () => guarded(() => startTrial(0));
$('trialAgain').onclick = () => guarded(() => startTrial(state.trialSample + 1));
$('trialCount').onchange = () => guarded(() => startTrial(state.trialSample));
$('trialStop').onclick = () => guarded(() => api('cancel_trial'));
$('trialJudge').onclick = () => { $('trialDialog').close(); $('generateBtn').click(); };
$('trialDialog').addEventListener('close', () => { if (trialActive()) guarded(() => api('cancel_trial')); });
