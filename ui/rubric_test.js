'use strict';
/* Rubric testing: try a rubric on a small sample and see where its wording may cause trouble. */
Object.assign(ICONS, {probe: 'M9 3h6M10 3v6l-5 9.500A1.700 1.700 0 0 0 6.500 21h11a1.700 1.700 0 0 0 1.500-2.500L14 9V3M7.500 15h9'});
const prober = {rubrics: [], files: [], groups: [], tests: [], rubric: null, version: null, against: 0, source: null, models: new Set(), count: 30, report: null, task: null, timer: 0};
const probeBusy = () => ['queued', 'running', 'stopping'].includes(prober.task?.status);
const probePct = v => v == null ? '–' : Math.round(v * 100) + '%';
const probeRubric = () => prober.rubrics.find(r => r.id === prober.rubric);
const PROBE_SEVERITY = {high: 'Fix', medium: 'Look', low: 'Note'};

async function openRubricTest(rubricId) {
  const [rubrics, files, tests] = await Promise.all([api('rubrics'), api('library'), api('rubric_test_list')]);
  const usable = files.files.filter(f => ['text', 'data', 'images', 'video', 'audio'].includes(f.kind));
  Object.assign(prober, {rubrics, files: usable, groups: files.groups.filter(g => g.files.length), tests});
  if (rubricId) prober.rubric = rubricId;
  if (!probeRubric()) prober.rubric = rubrics.find(r => r.id === state.rubric?.id)?.id || rubrics[0]?.id || null;
  probeVersions();
  const known = [...prober.groups.map(g => 'g:' + g.id), ...usable.map(f => 'f:' + f.id)];
  if (!known.includes(prober.source)) prober.source = state.doc && known.includes('f:' + state.doc.id) ? 'f:' + state.doc.id : known[0] || null;
  prober.task = await api('task_status');
  $('testStudio').showModal();
  if (probeBusy() && prober.task.kind === 'rubric_test') return watchRubricTest();
  prober.report && !rubricId ? renderProbeReport() : (prober.report = null, renderProbeSetup());
}
function probeVersions() {
  const r = probeRubric();
  if (!r) return;
  if (!r.versions.some(v => v.version === prober.version)) prober.version = r.versions.at(-1).version;
  if (!r.versions.some(v => v.version === prober.against && v.version !== prober.version)) prober.against = 0;
}
function probeChosen() {
  const [kind, id] = (prober.source || ':').split(':');
  if (kind === 'g') { const g = prober.groups.find(x => x.id === id); return g && {ids: g.files, name: g.name, kind: prober.files.find(f => f.id === g.files[0])?.kind}; }
  const f = prober.files.find(x => x.id === id);
  return f && {ids: [f.id], name: f.name, kind: f.kind};
}
function probeModels() {
  const kind = probeChosen()?.kind === 'data' ? 'text' : probeChosen()?.kind;
  const list = (state.status.models || []).filter(m => m.installed && !m.network && m.modalities?.includes(kind));
  prober.models = new Set([...prober.models].filter(k => list.some(m => m.key === k)));
  if (!prober.models.size && list[0]) prober.models.add((list.find(m => m.key === state.model) || list[0]).key);
  return list;
}

// --- setting up a test ----------------------------------------------------------------------------
function renderProbeSetup() {
  const r = probeRubric(), models = probeModels();
  const earlier = prober.tests.map(t => `<button class="spot-old" data-test="${t.id}"><strong title="${esc(t.name)}">${esc(t.name)}</strong><small>${esc(t.source)} · ${t.versions.map(v => 'v' + v).join(' and ')}${t.status === 'complete' ? '' : ' · Stopped early'}</small></button>`).join('') || '<p class="lib-quiet">Tests you run will appear here.</p>';
  const rubrics = prober.rubrics.map(x => `<option value="${x.id}" ${x.id === prober.rubric ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const versions = r ? [...r.versions].reverse().map(v => `<option value="${v.version}" ${v.version === prober.version ? 'selected' : ''}>Version ${v.version}</option>`).join('') : '';
  const others = r ? [`<option value="0" ${prober.against ? '' : 'selected'}>Don't compare</option>`, ...[...r.versions].reverse().filter(v => v.version !== prober.version).map(v => `<option value="${v.version}" ${v.version === prober.against ? 'selected' : ''}>Version ${v.version}</option>`)].join('') : '';
  const sources = [...prober.groups.map(g => `<option value="g:${g.id}" ${prober.source === 'g:' + g.id ? 'selected' : ''}>${esc(g.name)} (group)</option>`), ...prober.files.map(f => `<option value="f:${f.id}" ${prober.source === 'f:' + f.id ? 'selected' : ''}>${esc(f.name)} · ${esc(fileLength(f))}</option>`)].join('');
  const boxes = models.map(m => `<label class="pt-model"><input type="checkbox" data-model="${esc(m.key)}" ${prober.models.has(m.key) ? 'checked' : ''}><span>${esc(m.name)}</span></label>`).join('') || '<p class="spot-tip">No installed model on this computer can judge this file.</p>';
  const ready = r && prober.source && prober.models.size;
  const main = probeBusy() ? probeProgress() : `<div class="spot-form"><h3>Test a rubric before a long run</h3><p class="spot-tip pt-lead">Judy tries it on a small sample and points out wording that may cause trouble. Nothing is saved as a run.</p>
    <label class="spot-field"><span>Rubric</span><select id="probeRubric" class="map-select">${rubrics}</select></label>
    <div class="pt-pair"><label class="spot-field"><span>Version to test</span><select id="probeVersion" class="map-select">${versions}</select></label><label class="spot-field"><span>Compare it with</span><select id="probeAgainst" class="map-select" ${r?.versions.length > 1 ? '' : 'disabled'}>${others}</select></label></div>
    <label class="spot-field"><span>File to sample</span><select id="probeSource" class="map-select">${sources}</select></label>
    <label class="spot-field"><span>Sample size</span><select id="probeCount" class="map-select">${[10, 30, 50].map(n => `<option value="${n}" ${n === prober.count ? 'selected' : ''}>${n} items</option>`).join('')}</select></label>
    <fieldset class="pt-models"><legend>Models, up to 3</legend>${boxes}</fieldset><p class="spot-tip">Two models show whether the question can be read more than one way.</p>
    <button class="rs-action main" id="probeGo" ${ready ? '' : 'disabled'}>Test rubric</button></div>`;
  $('testBody').innerHTML = `<div class="spot-setup"><section class="spot-start">${main}</section><aside class="spot-earlier"><h3>Earlier tests</h3><div>${earlier}</div></aside></div>`;
}
function probeProgress() {
  const t = prober.task, share = t.total ? Math.min(100, t.done / t.total * 100) : 0;
  return `<div class="find-note"><h3>${esc(t.message || 'Starting')}</h3><div class="find-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><b style="width:${share}%"></b></div><button class="rs-action" id="probeStop" ${t.status === 'stopping' ? 'disabled' : ''}>Stop</button></div>`;
}
async function startRubricTest() {
  const source = probeChosen();
  prober.task = await api('rubric_test_start', {rubric: prober.rubric, versions: [prober.version, ...(prober.against ? [prober.against] : [])], source: {ids: source.ids, name: source.name}, models: [...prober.models], count: prober.count});
  renderProbeSetup();
  watchRubricTest();
}
async function watchRubricTest() {
  clearTimeout(prober.timer);
  prober.task = await api('task_status');
  const task = prober.task;
  if (probeBusy()) {
    if ($('testStudio').open && !paintProgress($('testBody'), task)) renderProbeSetup();
    prober.timer = setTimeout(() => guarded(watchRubricTest), 500);
    return;
  }
  prober.tests = await api('rubric_test_list');
  if (task?.kind === 'rubric_test' && task.test && ['complete', 'cancelled'].includes(task.status)) return showRubricTest(task.test);
  if (task?.status === 'error') notify(task.message);
  if ($('testStudio').open) renderProbeSetup();
}
async function showRubricTest(id) { prober.report = await api('rubric_test_get', {id}); renderProbeReport(); }

// --- reading the results --------------------------------------------------------------------------
function probeExamples(list) {
  return list?.length ? `<ul class="pt-examples">${list.map(x => `<li>${x.image ? `<img alt="Sample item" src="${esc(state.status.media_base + x.image)}">` : `<p>${esc(x.text)}</p>`}${x.answers ? `<dl>${x.answers.map(a => `<dt title="${esc(a.model)}">${esc(a.model)}</dt><dd title="${esc(a.answer)}">${esc(a.answer)}</dd>`).join('')}</dl>` : ''}</li>`).join('')}</ul>` : '';
}
function renderProbeReport() {
  const r = prober.report, heading = {fix: 'Needs work', review: 'Worth a look', clear: 'No problems found', small: 'Sample too small', stopped: 'Incomplete'}[r.verdict.kind];
  const tested = new Set(r.summaries.filter(s => s.version === r.tested && !s.error).map(s => s.model)).size;
  const findings = r.findings.map(f => `<article class="sc-card pt-finding ${f.severity}"><header><span class="pt-tag">${PROBE_SEVERITY[f.severity]}</span><h4>${esc(f.title)}</h4></header><p>${esc(f.detail)}</p>${tested > 1 && f.models?.length ? `<small>${f.models.length < tested ? 'Only seen' : 'Seen'} with ${esc(f.models.join(' and '))}</small>` : ''}${f.examples.length ? `<details><summary>Show examples</summary>${probeExamples(f.examples)}</details>` : ''}</article>`).join('');
  const many = r.versions.length > 1;
  const rows = r.summaries.map(s => `<tr><td>${esc(s.name)}${many ? `<small>v${s.version}</small>` : ''}</td>${s.error ? `<td colspan="3" class="pt-failed" title="${esc(s.error)}">Could not finish: ${esc(s.error.slice(0, 90))}</td>` : `<td>${s.items.toLocaleString()}</td><td>${probePct(s.decided)}</td><td>${s.labelled ? `${s.right} of ${s.labelled}` : 'None yet'}</td>`}</tr>`).join('');
  const spread = r.summaries.filter(s => s.version === r.tested && !s.error).map(s => `<section class="sc-card"><h4>${esc(s.name)}</h4><p>How often each answer was given.</p><ul class="pt-bars">${s.usage.map(u => `<li><span title="${esc(u.label)}">${esc(u.label)}</span><i><b style="width:${u.share * 100}%"></b></i><small>${u.count}</small></li>`).join('')}</ul></section>`).join('');
  const split = r.split ? `<section class="sc-card"><h4>Do the models agree?</h4><p>They gave the same answer on ${probePct(r.split.agreement)} of ${r.split.items} items.</p>${r.split.examples.length ? `<details><summary>Show where they differ</summary>${probeExamples(r.split.examples)}</details>` : ''}</section>` : '';
  const compare = r.comparisons.map(c => `<section class="sc-card sc-verdict"><strong>${esc(c.model)}: version ${c.old} compared with version ${c.new}</strong><p>${esc(c.text)}</p><p class="pt-sub">${c.changed} of ${c.items} answers changed.</p>${c.examples.length ? `<details><summary>Show changed answers</summary>${probeExamples(c.examples)}</details>` : ''}</section>`).join('');
  $('testBody').innerHTML = `<div class="pt-report"><header class="sc-head"><div><h3 title="${esc(r.name)}">${esc(r.name)}</h3><p>Version ${r.tested} · ${esc(r.source)}</p></div><button class="rs-action" id="probeEdit">Edit rubric</button><button class="rs-action" id="probeAgain">New test</button></header>
    <section class="sc-card sc-verdict" role="status"><strong>${heading}</strong><p>${esc(r.verdict.text)}</p></section>${compare}${findings ? `<div class="pt-findings">${findings}</div>` : ''}
    <section class="sc-card"><h4>Models</h4><p>“Decided” is how often the model clearly preferred one answer. It doesn't show whether that answer was right.</p><div class="sc-wrap"><table class="sc-table"><thead><tr><th scope="col">Model</th><th scope="col">Items</th><th scope="col">Decided</th><th scope="col">Matched your labels</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <div class="sc-panels">${spread}${split}</div></div>`;
}

function installRubricTest() {
  $('testBtn').onclick = () => guarded(() => openRubricTest());
  $('testBack').onclick = () => { clearTimeout(prober.timer); $('testStudio').close(); };
  const body = $('testBody');
  const change = e => {
    const id = e.target.id;
    if (id === 'probeRubric') { prober.rubric = e.target.value; prober.against = 0; probeVersions(); renderProbeSetup(); }
    if (id === 'probeVersion') { prober.version = +e.target.value; probeVersions(); renderProbeSetup(); }
    if (id === 'probeAgainst') prober.against = +e.target.value;
    if (id === 'probeSource') { prober.source = e.target.value; renderProbeSetup(); }
    if (id === 'probeCount') prober.count = +e.target.value;
    if (e.target.dataset?.model) {
      if (e.target.checked && prober.models.size >= 3) { e.target.checked = false; return notify('Choose up to 3 models.'); }
      e.target.checked ? prober.models.add(e.target.dataset.model) : prober.models.delete(e.target.dataset.model);
      $('probeGo').disabled = !prober.models.size;
    }
  };
  body.addEventListener('change', change);
  body.addEventListener('sl-change', change);
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'probeGo') return guarded(startRubricTest);
    if (b.id === 'probeStop') return guarded(async () => { await api('task_stop'); await watchRubricTest(); });
    if (b.dataset.test) return guarded(() => showRubricTest(b.dataset.test));
    if (b.id === 'probeAgain') { prober.report = null; return renderProbeSetup(); }
    if (b.id === 'probeEdit') return guarded(async () => { const id = prober.report.rubric; $('testStudio').close(); await openRubricStudio(); const entry = rubricStudio.list.find(r => r.id === id); if (entry) loadDraft(entry); });
  });
  icons($('testStudio'));
  icons($('testBtn'));
}
const testBindBase = bind;
bind = function () { testBindBase(); installRubricTest(); };
