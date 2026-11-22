'use strict';
/* The model scorecard: how far each model can be trusted, measured against your own judgment. */
Object.assign(ICONS, {score: 'M4 20V11M10 20V5M16 20v-6M21 20H3'});
const board = {rubrics: [], searches: [], view: null, report: null, entry: null, check: null, chart: null, observer: null, marks: []};
const scorePct = v => v == null ? '–' : Math.round(v * 100) + '%';
const scoreTrust = {matches: 'Matches results', overconfident: 'Too confident', underconfident: 'Too cautious', unknown: 'Needs more labels'};
const scoreSearchName = s => s.names.join(', ');

async function openScorecard() {
  await loadScoreList();
  const own = state.job && board.rubrics.find(r => r.id === state.job.config?.rubric_id);
  const first = own || board.rubrics[0], search = !first && board.searches[0];
  if (first) await loadScoreRubric(first.id);
  else if (search) await loadScoreCheck(search.kind, search.id);
  $('scoreStudio').showModal();
  $('scoreBody').innerHTML = '<div class="sc-layout"><aside class="sc-side" id="scoreSide"></aside><div class="sc-main" id="scoreMain" tabindex="-1"></div></div>';
  renderScoreSide();
  if (first) return renderScoreReport();
  if (search) return renderScoreCheck();
  $('scoreMain').innerHTML = '<div class="sc-card"><h4>Nothing to score yet</h4><p class="sc-empty">Judge a file with a model, or find objects or text, then come back to see how far the results can be trusted.</p></div>';
}
async function loadScoreList() { Object.assign(board, await api('score_list')); }
function renderScoreSide() {
  const v = board.view || {};
  const rubrics = board.rubrics.map(r => `<button class="sc-pick${v.type === 'rubric' && v.id === r.id ? ' on' : ''}" data-rubric="${esc(r.id)}"><strong title="${esc(r.name)}">${esc(r.name)}</strong><small>${r.labels.toLocaleString()} ${r.labels === 1 ? 'label' : 'labels'} · ${r.models} ${r.models === 1 ? 'model' : 'models'}</small></button>`).join('') || '<p class="lib-quiet">Runs you judge will appear here.</p>';
  const searches = board.searches.map(s => `<button class="sc-pick${v.type === 'check' && v.id === s.id ? ' on' : ''}" data-kind="${s.kind}" data-search="${s.id}"><strong title="${esc(scoreSearchName(s))}">${esc(scoreSearchName(s))}</strong><small>${s.kind === 'objects' ? 'Objects' : 'Text'} · ${s.checked.toLocaleString()} checked</small></button>`).join('') || '<p class="lib-quiet">Object and text searches will appear here.</p>';
  $('scoreSide').innerHTML = `<section><h3>Rubrics</h3>${rubrics}</section><section><h3>Found items</h3>${searches}</section>`;
}
function scoreDispose() { board.chart?.dispose(); board.chart = null; board.observer?.disconnect(); board.observer = null; }
function scoreDraw(host, option) {
  scoreDispose();
  if (!host) return;
  board.chart = echarts.init(host, null, {renderer: 'canvas'});
  board.chart.setOption(option);
  board.observer = new ResizeObserver(() => board.chart?.resize());
  board.observer.observe(host);
}
function scoreTokens() { const s = getComputedStyle($('scoreStudio')), read = n => s.getPropertyValue(n).trim(); return {text: read('--text'), muted: read('--muted'), line: read('--line'), panel: read('--panel'), accent: read('--accent')}; }
function scoreAxis(name, t) { return {type: 'value', min: 0, max: 100, name, nameLocation: 'middle', nameGap: 28, nameTextStyle: {color: t.muted, fontSize: 11}, axisLine: {lineStyle: {color: t.line}}, axisTick: {show: false}, axisLabel: {color: t.muted, fontSize: 10.5, formatter: '{value}%'}, splitLine: {lineStyle: {color: t.line, opacity: .45}}}; }

// --- rubric models --------------------------------------------------------------------------------
async function loadScoreRubric(id) {
  const report = await api('score_report', {rubric: id});
  Object.assign(board, {view: {type: 'rubric', id}, check: null, report, entry: report.verdict.model || report.entries[0]?.id || null});
}
async function showScoreRubric(id) {
  await loadScoreRubric(id);
  renderScoreSide();
  renderScoreReport();
}
function renderScoreReport() {
  scoreDispose();
  const r = board.report, e = r.entries.find(x => x.id === board.entry) || r.entries[0];
  const heading = {none: 'Not enough to go on', few: 'Not enough to go on', one: 'So far', best: 'Clear leader', tie: 'Too close to call'}[r.verdict.kind];
  const rows = r.entries.map(x => { const m = x.metrics; return `<tr data-entry="${esc(x.id)}" class="${x.id === e?.id ? 'on' : ''}"><td><button class="sc-model" data-entry="${esc(x.id)}" aria-pressed="${x.id === e?.id}">${esc(x.name)}</button></td><td>${m.items.toLocaleString()}</td><td>${scorePct(m.accuracy)}<small>${scorePct(m.low)} to ${scorePct(m.high)}</small></td><td>${scorePct(m.baseline)}</td><td>${scorePct(m.balance)}</td><td>${scoreTrust[m.calibration.trust]}</td></tr>`; }).join('');
  const table = r.entries.length ? `<section class="sc-card"><h4>Models</h4><p>Select a model to see where it goes wrong.</p><div class="sc-wrap"><table class="sc-table"><thead><tr><th scope="col">Model</th><th scope="col">Labels used</th><th scope="col">Agrees with you</th><th scope="col" title="The score from giving the most common answer to everything">Same answer every time</th><th scope="col" title="Average score across labels, so rare labels count as much as common ones">Balance across labels</th><th scope="col">Confidence</th></tr></thead><tbody>${rows}</tbody></table></div></section>` : '';
  $('scoreMain').innerHTML = `<header class="sc-head"><div><h3 title="${esc(r.name)}">${esc(r.name)}</h3><p>${r.scored.toLocaleString()} of your ${r.labelled.toLocaleString()} ${r.labelled === 1 ? 'label' : 'labels'} scored by a saved run${r.unscored ? `. ${r.unscored.toLocaleString()} not yet judged` : ''}</p></div><button class="rs-action" id="scoreLabel">Label more items</button><button class="rs-action" id="scoreCsv" ${r.entries.length ? '' : 'disabled'}>Export CSV</button></header>
    <section class="sc-card sc-verdict" role="status"><strong>${heading}</strong><p>${esc(r.verdict.text)}</p></section>${table}${e ? scoreDetails(e) : ''}`;
  if (e) drawScoreConfidence(e);
}
function scoreDetails(e) {
  const m = e.metrics, r = board.report;
  const labels = m.labels.map(l => `<tr><td>${esc(l.label)}</td><td>${l.labelled.toLocaleString()}</td><td>${l.chosen.toLocaleString()}</td><td>${scorePct(l.precision)}</td><td>${scorePct(l.recall)}</td></tr>`).join('');
  const extra = r.mode === 'ordinal' ? `Within one level of your answer ${scorePct(m.within_one)} of the time.` : r.mode === 'tags' ? `Tags overlap with yours by ${scorePct(m.overlap)} on average.` : '';
  const grid = m.confusion ? `<section class="sc-card"><h4>Where answers differ</h4><p>Outlined squares are agreements.</p><p class="sc-axis">Rows are your answer. Columns are the model's.</p><div class="sc-wrap"><table class="sc-grid"><thead><tr><td style="background:none"></td>${r.names.map(n => `<th scope="col" title="${esc(n)}">${esc(n)}</th>`).join('')}</tr></thead><tbody>${m.confusion.map((line, i) => { const sum = line.reduce((a, b) => a + b, 0) || 1; return `<tr><th scope="row" title="${esc(r.names[i])}">${esc(r.names[i])}</th>${line.map((n, k) => `<td class="${i === k ? 'hit' : ''}" style="--share:${n / sum}">${n}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></section>` : '';
  const c = m.calibration, gap = c.gap == null ? '' : `Its stated confidence is ${Math.round(Math.abs(c.gap) * 100)} points ${c.gap >= 0 ? 'higher' : 'lower'} than its results earn.`;
  const trust = c.trust === 'unknown' ? `Judy needs ${r.solid_items} labels before judging this. So far it has ${c.points.toLocaleString()}.` : c.trust === 'matches' ? 'Its stated confidence matches how often it is right.' : gap;
  const bins = c.bins.map(b => `<tr><td>${scorePct(b.low)} to ${scorePct(b.high)}</td><td>${b.items.toLocaleString()}</td><td>${scorePct(b.stated)}</td><td>${scorePct(b.actual)}</td></tr>`).join('');
  const misses = m.mistakes.map(x => `<li class="sc-miss">${x.image ? `<img alt="${esc(x.source || 'Picture')}" src="${esc(state.status.media_base + x.image)}">` : `<p>${esc(x.text || x.source)}</p>`}<dl><dt>You</dt><dd title="${esc(x.yours)}">${esc(x.yours)}</dd><dt>Model</dt><dd title="${esc(x.model)}">${esc(x.model)}</dd><dt>Confidence</dt><dd>${scorePct(x.certainty)}</dd></dl></li>`).join('');
  return `<div class="sc-panels">${grid}<section class="sc-card${m.confusion ? '' : ' sc-wide'}"><h4>By label</h4><p>${extra || 'How each label holds up.'}</p><div class="sc-wrap"><table class="sc-table"><thead><tr><th scope="col">Label</th><th scope="col">You chose</th><th scope="col">Model chose</th><th scope="col" title="When the model chose this label, how often you agreed">Right when chosen</th><th scope="col" title="Of the items you gave this label, how many the model found">Found</th></tr></thead><tbody>${labels}</tbody></table></div></section>
    <section class="sc-card"><h4>Can its confidence be believed?</h4><p>${esc(trust)}</p><div class="sc-chart" id="scoreConfidence" role="img" aria-label="Stated confidence compared with how often the model was right"></div><details class="sc-numbers"><summary>Show the numbers</summary><div class="sc-wrap"><table class="sc-table"><thead><tr><th scope="col">Stated confidence</th><th scope="col">Items</th><th scope="col">Average stated</th><th scope="col">Actually right</th></tr></thead><tbody>${bins}</tbody></table></div></details></section>
    <section class="sc-card"><h4>Biggest misses</h4><p>The answers it was surest of when it disagreed with you.</p>${misses ? `<ul class="sc-misses">${misses}</ul>` : '<p class="sc-empty">No disagreements in these labels.</p>'}</section></div>`;
}
function drawScoreConfidence(e) {
  const t = scoreTokens(), bins = e.metrics.calibration.bins;
  scoreDraw($('scoreConfidence'), {animation: false, grid: {left: 46, right: 14, top: 30, bottom: 40}, legend: {top: 0, right: 0, itemWidth: 14, itemHeight: 8, textStyle: {color: t.muted, fontSize: 11}},
    tooltip: {trigger: 'item', confine: true, backgroundColor: t.panel, borderColor: t.line, textStyle: {color: t.text, fontSize: 12}, formatter: p => `Stated ${Math.round(p.value[0])}%<br>Actually right ${Math.round(p.value[1])}%<br>${p.value[2].toLocaleString()} items`},
    xAxis: scoreAxis('Stated confidence', t), yAxis: {...scoreAxis('Actually right', t), nameGap: 36},
    series: [{name: 'Perfect match', type: 'line', silent: true, symbol: 'none', data: [[0, 0], [100, 100]], lineStyle: {color: t.muted, width: 1.5, type: 'dashed'}, itemStyle: {color: t.muted}, tooltip: {show: false}},
      {name: e.name, type: 'line', data: bins.map(b => [b.stated * 100, b.actual * 100, b.items]), symbol: 'circle', symbolSize: 9, lineStyle: {color: t.accent, width: 2}, itemStyle: {color: t.accent, borderColor: t.panel, borderWidth: 2}}]});
}

// --- spot checks ----------------------------------------------------------------------------------
async function loadScoreCheck(kind, id) {
  const check = await api('score_check', {kind, id});
  Object.assign(board, {view: {type: 'check', kind, id}, marks: [], check});
}
async function showScoreCheck(kind, id) {
  await loadScoreCheck(kind, id);
  renderScoreSide();
  renderScoreCheck();
}
function renderScoreCheck() {
  scoreDispose();
  const s = board.check;
  $('scoreMain').innerHTML = `<header class="sc-head"><div><h3 title="${esc(s.names.join(', '))}">${esc(s.names.join(', '))}</h3><p>${esc(s.source)} · ${s.findings.toLocaleString()} found items</p></div></header><div class="sc-check"><section class="sc-card sc-ask">${scoreAsk(s)}</section><aside class="sc-card sc-est">${scoreEstimate(s)}</aside></div>`;
  drawScoreCurve(s);
  const listed = board.searches.find(x => x.id === s.id);
  if (listed && listed.checked !== s.checked) { listed.checked = s.checked; renderScoreSide(); }
  $('scoreMain').focus({preventScroll: true});     // the clicked button is gone, and the keyboard shortcuts need focus to stay in this window
}
function scoreAsk(s) {
  const item = s.item;
  if (!s.findings) return '<h4>Nothing to check</h4><p class="sc-empty">This search did not find anything.</p>';
  const undo = `<button class="rs-action" id="scoreUndo" ${board.marks.length ? '' : 'disabled'}>Undo<kbd>Z</kbd></button>`;
  if (!item) return `<h4>Sample finished</h4><p class="sc-empty">You checked found items at every confidence level. The estimate on this page uses all of them.</p><div class="sc-buttons">${undo}</div>`;
  let media;
  if (item.image) {
    const [x, y, right, bottom] = item.box;
    media = `<div class="spot-frame" id="scoreFrame"><img alt="${esc(item.picture || 'Picture')}" src="${esc(state.status.media_base + item.image)}"><div class="spot-box${y < .07 ? ' low' : ''}" style="left:${x * 100}%;top:${y * 100}%;width:${(right - x) * 100}%;height:${(bottom - y) * 100}%;--spot:var(--accent)"><span><i></i>${esc(item.name)}</span></div></div>`;
  } else media = `<article class="mark-passage"><p>${item.before ? '…' : ''}${esc(item.before)}<mark style="--mark:var(--accent)">${esc(item.match)}<small>${esc(item.name)}</small></mark>${esc(item.after)}${item.after ? '…' : ''}</p></article>`;
  return `<h4>Is this “${esc(item.name)}”?</h4><small>The model was ${scorePct(item.score)} confident.</small><div class="sc-stage">${media}</div><div class="sc-buttons"><button class="rs-action main" data-right="yes">Right<kbd>Y</kbd></button><button class="rs-action" data-right="no">Wrong<kbd>N</kbd></button><button class="rs-action" data-right="skip">Can't tell<kbd>S</kbd></button>${undo}</div>`;
}
function scoreEstimate(s) {
  const share = s.goal ? Math.min(100, s.checked / s.goal * 100) : 0, now = s.current;
  const stat = now?.right != null ? `<div class="sc-stat"><b>About ${scorePct(now.right)}</b><span>of found items are right at your ${scorePct(s.cutoff)} cutoff, give or take ${Math.max(1, Math.round(now.margin * 100))} points.</span></div>` : `<div class="sc-stat"><b>Not known yet</b><span>Keep checking. Judy needs a few answers at every confidence level.</span></div>`;
  const best = s.suggested, same = best && Math.abs(best.cutoff - s.cutoff) < .005;
  const advice = s.need ? `<p class="sc-note">Check ${s.need} more to get a suggested cutoff.</p>` : best ? `<div class="sc-suggest"><p>${same ? `Your cutoff already reaches ${scorePct(s.target)} right.` : `A ${scorePct(best.cutoff)} cutoff should make about ${scorePct(best.right)} of found items right and keep about ${scorePct(best.kept)} of the correct ones.`}</p>${same ? '' : `<button class="rs-action main" id="scoreApply" data-cutoff="${best.cutoff}">Use ${scorePct(best.cutoff)} cutoff</button>`}</div>` : s.curve.some(p => p.right == null) ? '<p class="sc-note">Keep checking to fill in every confidence level.</p>' : `<p class="sc-note">No cutoff reaches ${scorePct(s.target)} right in this sample.</p>`;
  const kinds = s.kinds.filter(k => k.checked).map(k => `<tr><td>${esc(k.name)}</td><td>${k.right.toLocaleString()} of ${k.checked.toLocaleString()}</td></tr>`).join('');
  return `<div class="sc-progress"><span>${s.checked.toLocaleString()} of ${s.goal.toLocaleString()} checked</span><div class="find-progress" role="progressbar" aria-label="Checked" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div></div>${stat}${advice}${s.curve.some(p => p.right != null) ? '<div class="sc-chart" id="scoreCurve" role="img" aria-label="How the share of right found items changes with the cutoff"></div>' : ''}${kinds ? `<div class="sc-wrap"><table class="sc-table"><thead><tr><th scope="col">Kind</th><th scope="col">Right in your checks</th></tr></thead><tbody>${kinds}</tbody></table></div>` : ''}<p class="sc-note">This shows how many found items are right. It can't show what the model missed.</p>`;
}
function drawScoreCurve(s) {
  const host = $('scoreCurve');
  if (!host) return;
  const t = scoreTokens(), points = s.curve.filter(p => p.right != null), colors = VIZ.optionColors({mode: 'categories', options: [{label: 'right'}, {label: 'kept'}]}, state.global.palette, state.global.theme);
  const line = (name, field, color) => ({name, type: 'line', data: points.filter(p => p[field] != null).map(p => [p.cutoff * 100, p[field] * 100]), symbol: 'circle', symbolSize: 8, lineStyle: {color, width: 2}, itemStyle: {color, borderColor: t.panel, borderWidth: 2}});
  const series = [line('Found items that are right', 'right', colors[0]), line('Correct items kept', 'kept', colors[1])];
  series[0].markLine = {silent: true, symbol: 'none', label: {show: false}, lineStyle: {color: t.muted, type: 'dashed', width: 1}, data: [{xAxis: s.cutoff * 100}]};
  scoreDraw(host, {animation: false, grid: {left: 46, right: 12, top: 50, bottom: 40}, legend: {top: 0, left: 0, itemWidth: 14, itemHeight: 8, textStyle: {color: t.muted, fontSize: 11}},
    tooltip: {trigger: 'axis', confine: true, backgroundColor: t.panel, borderColor: t.line, textStyle: {color: t.text, fontSize: 12}, valueFormatter: v => Math.round(v) + '%', axisPointer: {lineStyle: {color: t.line}}},
    xAxis: scoreAxis('Cutoff', t), yAxis: {...scoreAxis('Share', t), nameGap: 36}, series});
}
async function scoreMark(answer) {
  const s = board.check, key = s?.item?.key;
  if (!key) return;
  board.check = await api('score_mark', {kind: s.kind, id: s.id, key, right: {yes: true, no: false, skip: null}[answer]});
  board.marks.push(key);
  renderScoreCheck();
}
async function scoreUndo() {
  const s = board.check, key = board.marks.pop();
  if (!key) return;
  board.check = await api('score_mark', {kind: s.kind, id: s.id, key, undo: true});
  renderScoreCheck();
}
async function scoreApply(cutoff) {
  const s = board.check;
  await api(s.kind === 'objects' ? 'objects_settings' : 'mentions_settings', {id: s.id, cutoff});
  if (spotter.set?.id === s.id) spotter.set.cutoff = cutoff;
  if (marker.set?.id === s.id) marker.set.cutoff = cutoff;
  board.check = await api('score_check', {kind: s.kind, id: s.id});
  renderScoreCheck();
  notify(`Cutoff set to ${scorePct(cutoff)}.`);
}

function installScorecard() {
  $('scoreBtn').onclick = () => guarded(openScorecard);
  $('scoreBack').onclick = () => { scoreDispose(); $('scoreStudio').close(); };
  $('scoreBody').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.dataset.rubric) return guarded(() => showScoreRubric(b.dataset.rubric));
    if (b?.dataset.search) return guarded(() => showScoreCheck(b.dataset.kind, b.dataset.search));
    if (b?.dataset.right) return guarded(() => scoreMark(b.dataset.right));
    if (b?.id === 'scoreUndo') return guarded(scoreUndo);
    if (b?.id === 'scoreApply') return guarded(() => scoreApply(+b.dataset.cutoff));
    if (b?.id === 'scoreLabel') { scoreDispose(); $('scoreStudio').close(); return guarded(openSmart); }
    if (b?.id === 'scoreCsv') return guarded(async () => notify('Saved to ' + await api('score_export', {rubric: board.report.rubric, name: `Scorecard - ${board.report.name}`.slice(0, 80)})));
    const row = e.target.closest('[data-entry]');
    if (row) { board.entry = row.dataset.entry; renderScoreReport(); }
  });
  $('scoreStudio').addEventListener('keydown', e => {
    if (board.view?.type !== 'check' || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,textarea,select')) return;
    const key = e.key.toLowerCase(), answer = {y: 'yes', n: 'no', s: 'skip'}[key];
    if (answer && board.check?.item) { e.preventDefault(); guarded(() => scoreMark(answer)); }
    if (key === 'z') { e.preventDefault(); guarded(scoreUndo); }
  });
  icons($('scoreStudio'));
  icons($('scoreBtn'));
}
const scoreBindBase = bind;
bind = function () { scoreBindBase(); installScorecard(); };
