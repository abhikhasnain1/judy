'use strict';
// Items table: every item of the current run with search, filters, sorting and paging, plus in-place
// labelling that shares data/labels.json with the rubric trial. Agreement for the run leaves out
// labels that guided this run as examples. Uses percent() and trialColor() from trial.js.

ICONS.table = 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14';

const RESULTS_PAGE = 50;
const results = {rows: [], view: [], page: 0, count: 0, jobId: null, labels: new Map(), otherLabels: 0, focus: null};

const resultsAvailable = () => !!state.job?.results.length && !state.demo;
const sameLabel = (cfg, i, label) => cfg.options[i].label.toLocaleLowerCase() === label.toLocaleLowerCase();

async function openResults(focusIndex = null) {
  if (!resultsAvailable()) throw Error('Judge your source first.');
  const fresh = results.jobId !== state.job.id;
  await loadRunLabels();
  fillResultsControls(fresh);
  buildResultRows();
  applyResults(focusIndex);
  if (!$('resultsDialog').open) $('resultsDialog').showModal();
  if (focusIndex !== null) document.querySelector(`#resultsBody tr[data-index="${focusIndex}"]`)?.scrollIntoView({block: 'center'});
}

async function loadRunLabels() {
  const found = await api('run_labels', {id: state.job.id});
  results.jobId = state.job.id;
  results.labels = new Map(found.items.map(item => [item.index, item]));
  results.otherLabels = found.total - found.items.length;
}

function fillResultsControls(fresh) {
  const job = state.job, cfg = job.config, ordinal = cfg.mode === 'ordinal';
  const keep = (id, html, fallback) => {
    const previous = $(id).value;
    $(id).innerHTML = html;
    $(id).value = !fresh && [...$(id).options].some(o => o.value === previous) ? previous : fallback;
  };
  keep('resultsLabel', '<option value="">All model labels</option>' + cfg.options.map((o, i) => `<option value="${i}">${esc(o.label)}</option>`).join(''), '');
  const sorts = [['position', 'In source order'], ['certainty-asc', 'Least certain first'], ['certainty-desc', 'Most certain first'],
                 ...(ordinal ? [['score-desc', 'Highest score first'], ['score-asc', 'Lowest score first']] : [])];
  keep('resultsSort', sorts.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''), 'position');
  if (fresh) {
    $('resultsSearch').value = '';
    $('resultsShow').value = 'all';
  }
  $('resultsDialog').classList.toggle('no-score', !ordinal);
  $('resultsEyebrow').textContent = `ITEMS · ${job.document_name} · ${cfg.name}`.toUpperCase();
}

function buildResultRows() {
  const job = state.job;
  results.rows = job.results.map(r => ({r, c: job.chunks[r.index]}));
  results.count = job.results.length;
}

function applyResults(focusIndex = null) {
  const cfg = state.job.config, query = $('resultsSearch').value.trim().toLocaleLowerCase();
  const show = $('resultsShow').value, model = $('resultsLabel').value;
  const view = results.rows.filter(({r, c}) => {
    const yours = results.labels.get(r.index);
    if (model !== '' && r.label_index !== +model) return false;
    if (show === 'uncertain' && r.certainty >= 0.5) return false;
    if (show === 'labelled' && !yours) return false;
    if (show === 'unlabelled' && yours) return false;
    if (show === 'disagree' && !(yours && !sameLabel(cfg, r.label_index, yours.label))) return false;
    return !query || (c.text || '').toLocaleLowerCase().includes(query);
  });
  const order = {
    position: (a, b) => a.r.index - b.r.index,
    'certainty-asc': (a, b) => a.r.certainty - b.r.certainty || a.r.index - b.r.index,
    'certainty-desc': (a, b) => b.r.certainty - a.r.certainty || a.r.index - b.r.index,
    'score-desc': (a, b) => b.r.score - a.r.score || a.r.index - b.r.index,
    'score-asc': (a, b) => a.r.score - b.r.score || a.r.index - b.r.index,
  };
  view.sort(order[$('resultsSort').value] || order.position);
  results.view = view;
  results.focus = focusIndex;
  if (focusIndex !== null) {
    const at = view.findIndex(row => row.r.index === focusIndex);
    if (at < 0 && (query || show !== 'all' || model !== '')) {
      // The item is hidden by filters: clear them so "show in table" always lands on it.
      $('resultsSearch').value = '';
      $('resultsShow').value = 'all';
      $('resultsLabel').value = '';
      return applyResults(focusIndex);
    }
    results.page = Math.max(0, Math.floor(at / RESULTS_PAGE));
  }
  results.page = Math.min(results.page, Math.max(0, Math.ceil(view.length / RESULTS_PAGE) - 1));
  renderResults();
}

function resultsSummary() {
  const cfg = state.job.config, labelled = [...results.labels.values()];
  const counted = labelled.filter(l => !l.example);
  const rowsByIndex = new Map(results.rows.map(row => [row.r.index, row.r]));
  const matches = counted.filter(l => rowsByIndex.has(l.index) && sameLabel(cfg, rowsByIndex.get(l.index).label_index, l.label)).length;
  const filtered = results.view.length !== results.count ? ` · ${results.view.length.toLocaleString()} match` : '';
  let text = `<span>${results.count.toLocaleString()} items${filtered}</span>`;
  if (counted.length) {
    text += `<span>Model agrees with <b>${matches} of ${counted.length}</b> of your labels on this run <b class="trial-agreement">${percent(matches / counted.length)}</b></span>`;
  } else {
    text += '<span class="hint">Tip: sort by <b>Least certain first</b> and label those. They make the most useful examples.</span>';
  }
  const guided = labelled.length - counted.length;
  if (guided) text += `<span class="hint">${guided} ${guided === 1 ? 'label' : 'labels'} guided this run as examples and ${guided === 1 ? 'isn’t' : 'aren’t'} counted</span>`;
  if (results.otherLabels) text += `<span class="hint">${results.otherLabels} more ${results.otherLabels === 1 ? 'label' : 'labels'} for this rubric ${results.otherLabels === 1 ? 'is' : 'are'} on items outside this run</span>`;
  return text;
}

function resultRow({r, c}, cfg) {
  const yours = results.labels.get(r.index);
  const verdict = yours ? (sameLabel(cfg, r.label_index, yours.label) ? ' agree' : ' disagree') : '';
  const where = c.timestamp != null ? `${(+c.timestamp).toFixed(1)} s` : c.pages?.length ? `p. ${c.pages.join(', ')}` : '';
  const item = c.audio ? clipMarkup(c) : c.image
    ? `<img src="${esc(state.status.media_base + c.image)}" alt="Item ${r.index + 1}" loading="lazy">`
    : `<p>${esc((c.text || '').slice(0, 400))}</p>`;
  const confirmed = yours && sameLabel(cfg, r.label_index, yours.label);
  const options = '<option value="">—</option>' + cfg.options.map((o, i) =>
    `<option value="${i}"${yours && sameLabel(cfg, i, yours.label) ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  return `<tr data-index="${r.index}" class="${verdict}${results.focus === r.index ? ' focus' : ''}">` +
    `<td class="results-num">${r.index + 1}${where ? `<small>${esc(where)}</small>` : ''}</td>` +
    `<td class="results-item"><button class="results-open" data-open="${r.index}" title="Open source">${item}</button></td>` +
    `<td class="results-model"><i style="background:${trialColor(cfg, r.label_index)}"></i><span>${esc(cfg.options[r.label_index].label)}</span><small>${percent(r.certainty)}</small></td>` +
    `<td class="results-score-col">${r.score == null ? '' : Math.round(r.score)}</td>` +
    `<td class="results-yours"><div><button class="trial-confirm${confirmed ? ' on' : ''}" data-confirm="${r.index}" title="${confirmed ? 'Remove your label' : 'The model is right'}" aria-label="${confirmed ? 'Remove your label' : 'Mark the model’s label as right'}" aria-pressed="${!!confirmed}">✓</button>` +
    `<select data-label-for="${r.index}" aria-label="Your label for item ${r.index + 1}">${options}</select></div>${yours?.example ? '<small>guided this run</small>' : ''}</td></tr>`;
}

function renderResults() {
  const cfg = state.job.config, start = results.page * RESULTS_PAGE, page = results.view.slice(start, start + RESULTS_PAGE);
  $('resultsSummary').innerHTML = resultsSummary();
  $('resultsBody').innerHTML = page.length ? page.map(row => resultRow(row, cfg)).join('')
    : '<tr class="results-empty"><td colspan="5">No items match these filters.</td></tr>';
  $('resultsPage').textContent = results.view.length ? `${(start + 1).toLocaleString()}–${(start + page.length).toLocaleString()} of ${results.view.length.toLocaleString()}` : '';
  $('resultsPrev').disabled = results.page === 0;
  $('resultsNext').disabled = start + RESULTS_PAGE >= results.view.length;
}

// Set (or clear, with null) your label for an item of this run.
async function setRunLabel(index, optionIndex) {
  const job = state.job, cfg = job.config, chunk = job.chunks[index], current = results.labels.get(index);
  if (optionIndex === null) {
    if (current) await api('unlabel_item', {id: current.id});
    results.labels.delete(index);
  } else {
    const target = current ? {id: current.id} : chunk.image ? {document_id: job.document_id, image: chunk.image}
      : {document_id: job.document_id, start: chunk.start, end: chunk.end};
    const saved = await api('label_item', {...target, label: cfg.options[optionIndex].label, config: cfg});
    results.labels.set(index, {index, id: saved.id, label: saved.label, example: current?.example || false});
  }
  renderResults();  // keep the current filter view so the row doesn't jump away mid-labelling
}

$('resultsBody').addEventListener('click', event => {
  const confirm = event.target.closest('[data-confirm]'), open = event.target.closest('[data-open]');
  if (confirm) {
    const index = +confirm.dataset.confirm, row = state.job.results.find(r => r.index === index), current = results.labels.get(index);
    const on = current && sameLabel(state.job.config, row.label_index, current.label);
    guarded(() => setRunLabel(index, on ? null : row.label_index));
  } else if (open) {
    inspect(+open.dataset.open);
  }
});
$('resultsBody').addEventListener('change', event => {
  const select = event.target.closest('[data-label-for]');
  if (select) guarded(() => setRunLabel(+select.dataset.labelFor, select.value === '' ? null : +select.value));
});
let resultsSearchTimer = null;
$('resultsSearch').addEventListener('input', () => {
  clearTimeout(resultsSearchTimer);
  resultsSearchTimer = setTimeout(() => { results.page = 0; applyResults(); }, 150);
});
for (const id of ['resultsShow', 'resultsLabel', 'resultsSort']) $(id).onchange = () => { results.page = 0; applyResults(); };
$('resultsPrev').onclick = () => { results.page--; renderResults(); $('resultsBody').closest('.results-scroll').scrollTop = 0; };
$('resultsNext').onclick = () => { results.page++; renderResults(); $('resultsBody').closest('.results-scroll').scrollTop = 0; };
$('itemsBtn').onclick = () => guarded(() => openResults());
$('inspectInTable').onclick = () => { const index = state.selected; $('sourceDialog').close(); guarded(() => openResults(index)); };

// Keep the toolbar button in step with the run, and refresh an open table as new results arrive.
const resultsStatusBase = renderStatus;
renderStatus = function () {
  resultsStatusBase();
  $('itemsBtn').disabled = !resultsAvailable();
  $('inspectInTable').hidden = !resultsAvailable();
  if ($('resultsDialog').open && state.job?.id === results.jobId && state.job.results.length !== results.count) {
    buildResultRows();
    applyResults();
  }
};
