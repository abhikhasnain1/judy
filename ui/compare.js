'use strict';
// Engine comparison: score the same sample (plus your labelled items) with several engines and see which agrees
// with your labels. Disagreements are listed for labelling, which updates the leaderboard immediately.
// Uses percent()/trialColor() from trial.js and modelInfo()/fidelitySummary() from engines.js.

ICONS.compare = 'M4 20V11M10 20V5M16 20v-6M22 20H2';
const COMPARE_ACTIVE = ['queued', 'loading', 'running'];
state.compare = null;
let compareTimer = null;
const compareActive = () => COMPARE_ACTIVE.includes(state.compare?.status);

function compareCandidates() {
  const kind = state.input === 'text' || state.input === 'data' ? 'text' : state.input === 'video' ? 'video' : state.input === 'audio' ? 'audio' : 'images';
  return (state.status?.models || []).filter(m => m.installed && m.modalities.includes(kind));
}

function openCompare() {
  if (!state.doc) throw Error('Import text, images, or a video first.');
  const remembered = state.settings.compareEngines || [];
  const models = compareCandidates();
  if (models.length < 2) throw Error('Add or download at least two engines that take this input to compare them.');
  const chosen = new Set(remembered.filter(k => models.some(m => m.key === k)));
  if (!chosen.size) [state.model, ...models.map(m => m.key)].forEach(k => chosen.size < 3 && models.some(m => m.key === k) && chosen.add(k));
  $('comparePicker').innerHTML = models.map(m => `<label class="compare-engine"><input type="checkbox" value="${esc(m.key)}"${chosen.has(m.key) ? ' checked' : ''}>
      <span><strong>${esc(m.name)}</strong><small>${esc(m.description)}</small></span>${m.network ? `<em class="engine-network">${icon('arrow')}${esc(m.network)}</em>` : ''}</label>`).join('');
  if (!compareActive()) state.compare = null;
  renderCompare();
  if (!$('compareDialog').open) $('compareDialog').showModal();
}

function pickedEngines() {
  return [...$('comparePicker').querySelectorAll('input:checked')].map(i => i.value);
}

async function runCompare(sample = 0) {
  const keys = pickedEngines();
  if (keys.length < 2 || keys.length > 6) throw Error('Pick 2 to 6 engines.');
  const hosts = [...new Set(keys.map(k => modelInfo(k)?.network).filter(Boolean))];
  const examples = hosts.length ? await exampleDisclosure(true) : {text: '', key: ''};
  const fresh = hosts.filter(h => !keys.some(k => modelInfo(k)?.network === h && state.networkConsent.has(k) && state.exampleConsent.get(k) === examples.key));
  if (fresh.length && !confirm(`Comparing sends a sample of ${$('compareCount').value} items and up to 30 of your labelled items to ${fresh.join(', ')}.${examples.text}\n\nContinue?`)) return;
  keys.filter(k => modelInfo(k)?.network).forEach(k => { state.networkConsent.add(k); state.exampleConsent.set(k, examples.key); });
  state.settings.compareEngines = keys;
  guarded(() => api('settings', {value: state.settings}));
  const providers = Object.fromEntries(keys.map(k => [k, state.settings.modelParameters?.[k] || null]));
  state.compare = await api('compare', {document_id: state.doc.id, config: config(), engines: keys, providers,
                                        count: +$('compareCount').value, sample});
  renderCompare();
  pollCompare();
}

async function pollCompare() {
  clearTimeout(compareTimer);
  try {
    state.compare = await api('compare_status');
  } catch (e) {
    console.error(e);
  }
  renderCompare();
  renderStatus();
  if (compareActive()) compareTimer = setTimeout(pollCompare, 400);
  else guarded(loadStatus);
}

const sameLabelName = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

// Per engine: agreement with your labels, average certainty on the sample, speed, cost.
function engineStats(c, engine) {
  const cfg = c.config, results = engine.results, stats = {labelled: 0, agree: 0, certainty: null, cost: null};
  const certainties = [];
  results.forEach((r, k) => {
    const row = c.rows[k];
    if (!row || r.error) return;
    if (!row.check) certainties.push(r.certainty);
    if (row.human) {
      stats.labelled++;
      if (sameLabelName(cfg.options[r.label_index].label, row.human)) stats.agree++;
    }
    if (typeof r.cost === 'number') stats.cost = (stats.cost || 0) + r.cost;
  });
  if (certainties.length) stats.certainty = certainties.reduce((a, b) => a + b, 0) / certainties.length;
  return stats;
}

function engineState(engine, c) {
  if (engine.status === 'error') return `<span class="compare-error" title="${esc(engine.error)}">${esc(engine.error)}</span>`;
  if (engine.status === 'waiting') return '<span class="hint">Waiting</span>';
  if (engine.status === 'loading') return '<span class="hint">Loading…</span>';
  if (engine.status === 'running') return `<span class="hint">${engine.done} / ${c.total}</span>`;
  return '';
}

function renderBoard(c) {
  const stats = c.engines.map(e => engineStats(c, e));
  const rates = stats.map((s, i) => (s.labelled && c.engines[i].status === 'complete' ? s.agree / s.labelled : -1));
  const best = Math.max(...rates);
  // Highlight a leader only when one engine actually agrees more than another (no "best" among ties or zeros).
  const leads = i => best > 0 && rates[i] === best && rates.some(r => r >= 0 && r < best);
  const labelled = c.rows.filter(r => r.human).length;
  const head = '<tr><th>Engine</th><th>Agrees with your labels</th><th>Avg certainty</th><th>Per item</th><th>Full run</th><th>How scored</th><th></th></tr>';
  const body = c.engines.map((e, i) => {
    const s = stats[i], done = e.status === 'complete';
    const agreement = !done ? engineState(e, c) : s.labelled ? `<b>${s.agree} of ${s.labelled}</b> <span class="trial-agreement${leads(i) ? '' : ' muted'}">${percent(s.agree / s.labelled)}</span>` : '<span class="hint">No labels yet</span>';
    const cost = s.cost != null ? `<small>$${s.cost.toFixed(4)} for the sample</small>` : '';
    return `<tr class="${done && leads(i) ? 'best' : ''}">
      <td><strong>${esc(e.name)}</strong>${e.network ? `<small class="engine-host">${esc(e.network)}</small>` : ''}</td>
      <td>${agreement}</td>
      <td>${done && s.certainty != null ? percent(s.certainty) : ''}</td>
      <td>${e.seconds_per_item != null ? e.seconds_per_item.toFixed(2) + ' s' : ''}</td>
      <td>${done && e.estimate_seconds != null ? '≈ ' + formatDuration(e.estimate_seconds) : ''}${cost}</td>
      <td>${done ? esc(fidelitySummary(e.results)) : ''}</td>
      <td>${done ? `<button class="secondary compare-use" data-use="${esc(e.key)}">Use</button>` : ''}</td></tr>`;
  }).join('');
  const note = labelled ? `<p class="hint compare-note">Agreement uses ${labelled} labelled ${labelled === 1 ? 'item' : 'items'}; your earlier labels are scored without themselves as examples.</p>`
    : '<p class="hint compare-note">Label some disagreements below to see which engine agrees with you.</p>';
  return `<table class="compare-board">${head}${body}</table>${note}`;
}

// Items where the finished engines disagree most: share of engines that do not pick the most common label,
// then the spread of ordinal scores.
function disagreements(c) {
  const done = c.engines.filter(e => e.status === 'complete');
  if (done.length < 2) return [];
  return c.rows.map((row, k) => {
    const picks = done.map(e => e.results[k]).filter(r => r && !r.error);
    if (picks.length < 2) return null;
    const counts = {};
    picks.forEach(r => (counts[r.label_index] = (counts[r.label_index] || 0) + 1));
    const split = 1 - Math.max(...Object.values(counts)) / picks.length;
    const scores = picks.map(r => r.score).filter(v => v != null);
    const spread = scores.length ? Math.max(...scores) - Math.min(...scores) : 0;
    return {k, row, split, spread};
  }).filter(d => d && (d.split > 0 || d.spread >= 25)).sort((a, b) => b.split - a.split || b.spread - a.spread).slice(0, 12);
}

function renderDisagreement(c, d) {
  const cfg = c.config, row = d.row, chunk = row.chunk;
  const answers = c.engines.filter(e => e.status === 'complete').map(e => {
    const r = e.results[d.k];
    if (!r || r.error) return `<span class="compare-answer muted">${esc(e.name)}: —</span>`;
    const label = cfg.options[r.label_index].label, agrees = row.human && sameLabelName(label, row.human);
    return `<span class="compare-answer${row.human ? (agrees ? ' agree' : ' disagree') : ''}"><i style="background:${trialColor(cfg, r.label_index)}"></i>${esc(e.name)}: <b>${esc(label)}</b> ${percent(r.certainty)}</span>`;
  }).join('');
  const buttons = cfg.options.map((o, i) => `<button class="compare-label${row.human && sameLabelName(o.label, row.human) ? ' yours' : ''}" data-row="${d.k}" data-label="${i}">${esc(o.label)}</button>`).join('');
  const title = row.check ? `Labelled earlier${row.document_name ? ' · ' + row.document_name : ''}` : `Item ${row.index + 1}`;
  const source = chunk.audio ? clipMarkup(chunk) : chunk.image ? `<img src="${esc(state.status.media_base + chunk.image)}" alt="${esc(title)}">` : `<p>${esc(chunk.text)}${chunk.clipped ? '…' : ''}</p>`;
  return `<article class="compare-item"><div class="trial-meta">${esc(title)}</div>${source}<div class="compare-answers">${answers}</div>
    <div class="compare-labels"><span class="hint">Your label:</span>${buttons}</div></article>`;
}

function renderCompare() {
  const c = state.compare, active = compareActive();
  $('compareRun').hidden = active;
  $('compareAgain').hidden = active || !c;
  $('compareStop').hidden = !active;
  $('comparePicker').querySelectorAll('input').forEach(i => (i.disabled = active));
  $('compareCount').disabled = active;
  if (!c) {
    $('compareStatus').textContent = 'Pick two or more engines. Each scores the same sample of this source, plus up to 30 of your labelled items. Nothing is saved.';
    $('compareBoard').innerHTML = '';
    $('compareDisagreements').innerHTML = '';
    $('compareDisagreeTitle').hidden = true;
    return;
  }
  $('compareStatus').textContent = c.status === 'complete'
    ? `Compared ${c.engines.length} engines on ${c.sample_size} sampled items${c.total > c.sample_size ? ` and ${c.total - c.sample_size} labelled ${c.total - c.sample_size === 1 ? 'item' : 'items'}` : ''}. Nothing was saved.`
    : c.message;
  $('compareBoard').innerHTML = c.engines.length ? renderBoard(c) : '';
  const list = c.status === 'complete' || c.status === 'cancelled' ? disagreements(c) : [];
  $('compareDisagreeTitle').hidden = !(c.status === 'complete' || c.status === 'cancelled');
  $('compareDisagreements').innerHTML = list.length ? list.map(d => renderDisagreement(c, d)).join('')
    : (c.status === 'complete' ? '<p class="hint">The engines agree on every item in this sample. Try another sample.</p>' : '');
}

async function compareLabel(k, optionIndex) {
  const c = state.compare, row = c.rows[k], label = c.config.options[optionIndex].label;
  if (row.human && sameLabelName(row.human, label)) {
    await api('unlabel_item', {id: row.label_id});
    row.human = row.label_id = null;
  } else {
    const ch = row.chunk;
    const target = row.label_id ? {id: row.label_id} : ch.image ? {document_id: c.document_id, image: ch.image}
      : {document_id: c.document_id, start: ch.start, end: ch.end};
    const saved = await api('label_item', {...target, label, config: c.config});
    row.human = saved.label;
    row.label_id = saved.id;
  }
  renderCompare();
}

function useEngine(key) {
  state.model = key;
  $('compareDialog').close();
  renderStatus();
  guarded(loadStatus);
  notify(`${modelInfo(key)?.name || 'Engine'} is now the engine for Judge.`);
}

$('compareRun').onclick = () => guarded(() => runCompare(0));
$('compareAgain').onclick = () => guarded(() => runCompare((state.compare?.sample || 0) + 1));
$('compareStop').onclick = () => guarded(() => api('cancel_compare'));
$('compareBtn').onclick = () => guarded(openCompare);
$('trialCompare').onclick = () => { $('trialDialog').close(); guarded(openCompare); };
$('compareDialog').addEventListener('close', () => { if (compareActive()) guarded(() => api('cancel_compare')); });
$('compareDialog').addEventListener('click', event => {
  const use = event.target.closest('[data-use]'), pick = event.target.closest('.compare-label');
  if (use) useEngine(use.dataset.use);
  else if (pick) guarded(() => compareLabel(+pick.dataset.row, +pick.dataset.label));
});

const compareStatusBase = renderStatus;
renderStatus = function () {
  compareStatusBase();
  $('compareBtn').disabled = running() || trialActive() || compareActive() || !!state.status?.model_loading || !state.doc;
};
