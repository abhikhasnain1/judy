'use strict';
/* Claim checking: what do your files say about each claim, and which passages say it? */
Object.assign(ICONS, {claim: 'M9 12l2 2 4-4M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6Z', cross: 'M6 6l12 12M18 6 6 18', warning: 'M12 4 3 20h18ZM12 10v4M12 17h.01', minus: 'M6 12h12'});
const CLAIM_WORDS = {supported: ['Supported', 'check', 'Your files back this claim.'], contradicted: ['Contradicted', 'cross', 'Your files go against this claim.'], conflicting: ['Conflicting', 'warning', 'Some passages back this claim and others go against it.'], not_found: ['Not found', 'minus', 'No passage clearly backs or goes against this claim.']};
const claimUi = {files: [], groups: [], chosen: new Set(), model: null, text: '', check: null, history: [], task: null, timer: 0, open: new Set()};
const claimBusy = () => ['queued', 'running', 'stopping'].includes(claimUi.task?.status);
const claimLines = () => claimUi.text.split('\n').map(line => line.trim()).filter(Boolean);
Object.assign(ICONS, {check: ICONS.check || 'M5 12l5 5 9-10'});

async function openClaims() {
  const [files, history] = await Promise.all([api('library'), api('claims_list')]);
  const texts = files.files.filter(f => ['text', 'data'].includes(f.kind)), ids = new Set(texts.map(f => f.id));
  Object.assign(claimUi, {files: texts, groups: files.groups.filter(g => g.files.length && g.files.every(id => ids.has(id))), history});
  claimUi.models = state.status.models.filter(m => m.installed && m.modalities.includes('text'));
  if (!claimUi.models.some(m => m.key === claimUi.model)) claimUi.model = (claimUi.models.find(m => m.key === 'knowline') || claimUi.models.find(m => m.key === state.model) || claimUi.models[0])?.key;
  const known = new Set([...texts.map(f => 'f:' + f.id), ...claimUi.groups.map(g => 'g:' + g.id)]);
  claimUi.chosen = new Set([...claimUi.chosen].filter(id => known.has(id)));
  if (!claimUi.chosen.size && state.doc && known.has('f:' + state.doc.id)) claimUi.chosen.add('f:' + state.doc.id);
  $('claimStudio').showModal();
  renderClaims();
}
function claimSources() {
  return [...claimUi.groups.filter(g => claimUi.chosen.has('g:' + g.id)).map(g => ({ids: g.files, name: g.name})), ...claimUi.files.filter(f => claimUi.chosen.has('f:' + f.id)).map(f => ({ids: [f.id], name: f.name}))];
}
function renderClaims() {
  const pick = (id, title, note, glyph) => `<label class="claim-pick${claimUi.chosen.has(id) ? ' on' : ''}"><input type="checkbox" value="${esc(id)}" ${claimUi.chosen.has(id) ? 'checked' : ''}>${icon(glyph)}<span><strong title="${esc(title)}">${esc(title)}</strong><small>${esc(note)}</small></span></label>`;
  const files = [...claimUi.groups.map(g => pick('g:' + g.id, g.name, `Group · ${g.files.length} files`, 'folder')), ...claimUi.files.map(f => pick('f:' + f.id, f.name, fileLength(f), LIB_KINDS[f.kind][1]))].join('');
  $('claimBody').innerHTML = `<div class="claim-layout"><aside class="claim-side">
      <section><label class="claim-label" for="claimInput">Claims, one per line</label><textarea id="claimInput" rows="6" placeholder="The ferry stopped running in 1912.">${esc(claimUi.text)}</textarea></section>
      <section class="claim-files"><span class="claim-label">Check against</span><div class="claim-list">${files || '<p class="lib-quiet">Import a text file first.</p>'}</div></section>
      <section><label class="claim-label" for="claimModel">Model that reads the passages</label><select id="claimModel" class="claim-model">${claimUi.models.map(m => `<option value="${esc(m.key)}" ${m.key === claimUi.model ? 'selected' : ''}>${esc(m.name)}${m.network ? ` (sends passages to ${esc(m.network)})` : ''}</option>`).join('')}</select></section>
      <button class="rs-action main" id="claimGo">Check claims</button>
      ${claimUi.history.length ? `<section class="claim-past"><span class="claim-label">Earlier checks</span><div class="claim-list">${claimUi.history.map(c => `<button class="claim-old" data-check="${c.id}"><strong>${c.claims} ${c.claims === 1 ? 'claim' : 'claims'} · ${esc(c.sources.join(', '))}</strong><small>${new Date(c.created * 1000).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})} · ${esc(c.model_name)}${c.status === 'stopped' ? ' · Stopped early' : ''}</small></button>`).join('')}</div></section>` : ''}
    </aside><section class="claim-main" id="claimResults" aria-live="polite"></section></div>`;
  renderClaimResults();
}
function claimPassage(e) {
  const tone = e.stance === 'Supports' ? 'for' : e.stance === 'Contradicts' ? 'against' : 'none', share = Math.max(e.support, e.contradict, e.unrelated);
  return `<li class="claim-passage ${tone}"><header><strong>${esc(e.stance)}</strong><small>${Math.round(share * 100)}% certain</small><span class="rs-spacer"></span><small title="${esc(e.document_name)}">${esc(e.document_name)}${e.pages.length ? ` · Page ${e.pages[0]}` : ''}</small></header><p>${esc(e.text)}</p></li>`;
}
function claimCard(c, n) {
  const [word, glyph, meaning] = CLAIM_WORDS[c.verdict], useful = c.evidence.filter(e => e.stance !== 'Unrelated'), open = claimUi.open.has(n), shown = open ? c.evidence : useful.slice(0, 2);
  const hidden = c.evidence.length - shown.length;
  return `<article class="claim-card ${c.verdict}"><header><span class="claim-verdict">${icon(glyph)}${word}</span><h3>${esc(c.claim)}</h3></header><p class="claim-meaning">${meaning}</p>${shown.length ? `<ol>${shown.map(claimPassage).join('')}</ol>` : ''}${hidden > 0 || open ? `<button class="lib-small" data-more="${n}">${open ? 'Show less' : `Show all ${c.evidence.length} passages read`}</button>` : ''}</article>`;
}
function renderClaimResults() {
  const host = $('claimResults');
  if (!host) return;
  const task = claimUi.task, need = !state.status.text_search_ready, download = state.status.downloads?.['bge-small'];
  if (need) { const going = download?.status === 'downloading'; host.innerHTML = `<div class="find-note"><h3>Claim checking needs one small download</h3><p>BGE Small finds the passages to read. It is 134 MB and runs on this computer.</p><button class="rs-action main" id="claimDownload" ${going ? 'disabled' : ''}>${going ? 'Downloading…' : 'Download BGE Small'}</button></div>`; return; }
  const partial = claimBusy() ? task.partial : null, check = partial || claimUi.check;
  const bar = claimBusy() ? `<div class="claim-status"><div><strong>${esc(task.message || 'Working')}</strong><div class="find-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${task.total ? Math.round(task.done / task.total * 100) : 0}"><b style="width:${task.total ? Math.min(100, task.done / task.total * 100) : 0}%"></b></div></div><button class="rs-action" id="claimStop" ${task.status === 'stopping' ? 'disabled' : ''}>Stop</button></div>` : '';
  if (task?.status === 'error' && !check) { host.innerHTML = `<div class="find-note"><h3>The check could not finish</h3><p>${esc(task.message)}</p></div>`; return; }
  if (!check) { host.innerHTML = bar || '<div class="find-note quiet"><h3>Check claims against your own files</h3><p>Judy finds the passages closest to each claim, and a model reads them. A verdict tells you what your files say, not whether a claim is true in the world.</p></div>'; return; }
  const tally = Object.keys(CLAIM_WORDS).map(k => [k, check.claims.filter(c => c.verdict === k).length]).filter(([, n]) => n).map(([k, n]) => `${n} ${CLAIM_WORDS[k][0].toLowerCase()}`).join(' · ');
  host.innerHTML = `${bar}<header class="claim-head"><div><strong>${check.claims.length} ${check.claims.length === 1 ? 'claim' : 'claims'} checked</strong><small>${esc(tally)}${check.status === 'stopped' ? ' · Stopped early' : ''} · Read by ${esc(check.model_name)}</small></div><span class="rs-spacer"></span>${claimBusy() ? '' : '<button class="rs-action" id="claimExport">Export CSV</button>'}</header><div class="claim-cards">${check.claims.map(claimCard).join('')}</div>`;
}
async function runClaims() {
  const claims = claimLines(), sources = claimSources(), model = claimUi.models.find(m => m.key === claimUi.model);
  if (!claims.length) throw Error('Enter at least one claim to check.');
  if (!sources.length) throw Error('Choose at least one file to check against.');
  if (model?.network && !confirm(`${model.name} is a network engine.\n\nJudy will send up to 8 passages per claim, and your claims, to ${model.network}.\n\nYour API key is sent only to that service.\n\nContinue?`)) return;
  Object.assign(claimUi, {check: null, open: new Set()});
  claimUi.task = await api('claims_start', {claims, sources, model: claimUi.model, provider: state.settings.modelParameters?.[claimUi.model] || null, allow_hosts: model?.network ? [model.network] : []});
  renderClaimResults();
  watchClaims();
}
async function watchClaims() {
  clearTimeout(claimUi.timer);
  claimUi.task = await api('task_status');
  const task = claimUi.task;
  if (task?.kind === 'claims' && ['complete', 'cancelled'].includes(task.status) && task.partial) {
    claimUi.check = task.partial;
    claimUi.history = await api('claims_list');
    if ($('claimStudio').open) renderClaims();
    return;
  }
  const found = JSON.stringify(task?.partial || null), same = claimBusy() && found === claimUi.drawn;       // new verdicts are drawn, and only the bar moves otherwise
  if ($('claimStudio').open && !(same && paintProgress($('claimResults'), task))) { claimUi.drawn = found; renderClaimResults(); }
  if (claimBusy()) claimUi.timer = setTimeout(() => guarded(watchClaims), 500);
}
async function watchClaimDownload() {
  await loadStatus();
  if ($('claimStudio').open) renderClaimResults();
  if (state.status.downloads?.['bge-small']?.status === 'downloading') setTimeout(() => guarded(watchClaimDownload), 1500);
}
function installClaims() {
  $('claimBtn').onclick = () => guarded(openClaims);
  $('claimBack').onclick = () => $('claimStudio').close();
  const body = $('claimBody');
  body.addEventListener('input', e => { if (e.target.id === 'claimInput') claimUi.text = e.target.value; });
  body.addEventListener('change', e => {
    if (e.target.id === 'claimModel') { claimUi.model = e.target.value; return; }
    if (!e.target.matches('.claim-pick input')) return;
    e.target.checked ? claimUi.chosen.add(e.target.value) : claimUi.chosen.delete(e.target.value);
    e.target.closest('.claim-pick').classList.toggle('on', e.target.checked);
  });
  body.addEventListener('sl-change', e => { if (e.target.id === 'claimModel' || e.target.closest?.('#claimModel')) claimUi.model = e.target.value; });
  body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'claimGo') return guarded(runClaims);
    if (b.id === 'claimStop') return guarded(async () => { await api('task_stop'); await watchClaims(); });
    if (b.id === 'claimDownload') return guarded(async () => { await api('setup', {key: 'bge-small'}); await watchClaimDownload(); });
    if (b.id === 'claimExport') return guarded(async () => notify('Saved to ' + await api('claims_export', {id: claimUi.check.id, name: 'Claim check'})));
    if (b.dataset.check) return guarded(async () => { claimUi.check = await api('claims_get', {id: b.dataset.check}); claimUi.open = new Set(); claimUi.task = null; renderClaimResults(); });
    if (b.dataset.more !== undefined) { const n = +b.dataset.more; claimUi.open.has(n) ? claimUi.open.delete(n) : claimUi.open.add(n); renderClaimResults(); }
  });
  icons($('claimStudio'));
  icons($('claimBtn'));
}
const claimBindBase = bind;
bind = function () { claimBindBase(); installClaims(); };
