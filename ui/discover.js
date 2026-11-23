'use strict';
// Find models: the models in every family Judy runs, grouped by what they do in Judy, with how each one fits this
// computer (studio/discover.py). Looking models up online is off until the person turns it on; Judy then asks
// Hugging Face's public listing and Judy's own model list, and sends nothing about the person's files.

const discover = {data: null, category: 'all', sort: 'recommended', fits: true, busy: false, adding: new Set()};
const discoverOn = () => state.settings?.model_discovery === true;
const FIT_TONE = {gpu: 'good', cpu: 'good', slow: 'warn', unknown: 'quiet', no: 'bad'};
const HANDLES = {text: 'Text', images: 'Images', video: 'Video frames', audio: 'Audio'};

function discoverDialog() {
  let dialog = $('discoverDialog');
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'discoverDialog';
  dialog.className = 'discover-dialog';
  dialog.setAttribute('aria-labelledby', 'discoverTitle');
  dialog.innerHTML = `
    <div class="dialog-head"><div><div class="eyebrow">MODELS</div><h2 id="discoverTitle">Find models for this computer</h2></div>
      <button class="icon" data-discover-close aria-label="Close" title="Close">${icon('close')}</button></div>
    <div class="discover-top"><div class="discover-specs" id="discoverSpecs"></div><div class="discover-online" id="discoverOnline"></div></div>
    <div class="discover-filters">
      <div class="segments" id="discoverCategories" role="tablist" aria-label="Kind of model"></div>
      <label class="check"><input type="checkbox" id="discoverFits" checked>Only models that run well here</label>
      <label class="discover-sort">Order<select id="discoverSort"><option value="recommended">Recommended</option><option value="downloads">Most downloaded</option><option value="trending">Trending</option><option value="newest">Newest</option><option value="smallest">Smallest</option></select></label>
    </div>
    <div class="discover-list" id="discoverList" aria-live="polite"></div>
    <footer class="discover-foot"><small>Recommended order puts models tried with Judy first, then those that fit this computer, then how widely they are used on Hugging Face. It is not a measure of how well a model handles your rubric: try one on your own items with Compare engines before a long run.</small></footer>`;
  document.body.append(dialog);
  dialog.querySelector('[data-discover-close]').onclick = () => dialog.close();
  $('discoverFits').onchange = e => { discover.fits = e.target.checked; renderDiscover(); };
  $('discoverSort').onchange = e => { discover.sort = e.target.value; renderDiscover(); };
  return dialog;
}

async function openDiscover() {
  const dialog = discoverDialog();
  for (const d of document.querySelectorAll('dialog[open]')) if (d !== dialog && d.id !== 'commandPalette') d.close();
  if (!dialog.open) dialog.showModal();
  if (typeof upgradeSelect === 'function') upgradeSelect($('discoverSort'));
  await loadDiscover(false);
}

async function loadDiscover(refresh) {
  discover.busy = refresh;
  renderDiscover();
  try {
    discover.data = await api('discover_models', {refresh});
    if (refresh) {
      const n = discover.data.models.length, failed = discover.data.errors.length;
      notify(failed ? `Found ${n} models. Some listings didn't answer; showing what arrived.` : `Found ${n} models that Judy can run.`);
    }
  } finally {
    discover.busy = false;
    renderDiscover();
  }
}

async function setDiscovery(on) {
  state.settings.model_discovery = on;
  await api('settings', {value: state.settings});
  if (on) await loadDiscover(true);
  else { await loadDiscover(false); notify('Finding models online is off. Judy shows the list it last found.'); }
}

const discoverSpecs = p => [
  p.gpu ? `${p.gpu.name} · ${p.gpu.memory_gb} GB graphics memory` : 'No NVIDIA graphics card found',
  p.memory_gb ? `${p.memory_gb} GB memory` : null,
  `${p.free_disk_gb} GB free on ${String(p.drive || '').replace(/\\$/, '')}`,
].filter(Boolean);

function discoverAge(seconds) {
  if (!seconds) return 'Not looked up yet';
  const minutes = Math.round((Date.now() / 1000 - seconds) / 60);
  return minutes < 2 ? 'Looked up just now' : minutes < 90 ? `Looked up ${minutes} minutes ago` : minutes < 2880 ? `Looked up ${Math.round(minutes / 60)} hours ago` : `Looked up on ${new Date(seconds * 1000).toLocaleDateString()}`;
}
const discoverDate = iso => iso ? new Date(iso).toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'}) : '—';
const discoverCount = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);

function discoverOrder(list) {
  const by = {
    downloads: (a, b) => b.downloads - a.downloads,
    trending: (a, b) => b.trending - a.trending || b.downloads - a.downloads,
    newest: (a, b) => String(b.created || b.updated || '').localeCompare(String(a.created || a.updated || '')),
    smallest: (a, b) => (a.params || Infinity) - (b.params || Infinity),
  }[discover.sort];
  return by ? [...list].sort(by) : list;     // the backend already returns the recommended order
}

function discoverCard(m, recommended) {
  const adding = discover.adding.has(m.id), download = state.status?.downloads?.[Object.keys(state.status.downloads || {}).find(k => modelInfo(k)?.id === m.id)];
  const libraryModel = (state.status?.models || []).find(x => x.id === m.id && x.installed);
  const action = libraryModel ? `<button class="secondary" data-discover-use="${esc(libraryModel.key)}">Use</button>`
    : download?.status === 'downloading' || adding ? `<button class="secondary" disabled>Downloading…</button>`
    : m.fit.level === 'no' ? `<button class="secondary" disabled title="${esc(m.fit.detail)}">Doesn't fit</button>`
    : `<button class="primary" data-discover-add="${esc(m.id)}">Download · ${esc(m.size_label)}</button>`;
  return `<article class="discover-card${recommended ? ' recommended' : ''}" data-model="${esc(m.id)}">
    ${recommended ? '<div class="discover-flag">Recommended for this computer</div>' : ''}
    <header><div><h4 title="${esc(m.id)}">${esc(m.name)}</h4><small>${esc(m.author)} · ${esc(m.family_name)}</small></div>
      ${m.tried ? '<span class="discover-badge tried" title="Judy\'s makers have run this model in Judy">Tried with Judy</span>' : '<span class="discover-badge" title="In a family Judy runs, but not yet tried with Judy. Check it with a trial before a long run.">Not yet tried</span>'}</header>
    <div class="discover-fit ${FIT_TONE[m.fit.level]}"><b>${esc(m.fit.label)}</b><span>${esc(m.fit.detail)}</span></div>
    ${m.note ? `<p class="discover-note">${esc(m.note)}</p>` : ''}
    <dl><div><dt>Size</dt><dd>${esc(m.params_label)} · ${esc(m.size_label)}</dd></div>
      <div><dt>Handles</dt><dd>${m.handles.map(h => HANDLES[h] || h).join(', ')}</dd></div>
      <div><dt>Licence</dt><dd>${esc(m.licence || 'Not stated')}</dd></div>
      ${m.updated || m.downloads ? `<div><dt>Hugging Face</dt><dd>${m.downloads ? `${discoverCount(m.downloads)} downloads · ` : ''}updated ${esc(discoverDate(m.updated))}</dd></div>` : ''}</dl>
    <div class="discover-actions">${action}<button class="text-button" data-discover-page="${esc(m.url)}">Model page ↗</button></div>
  </article>`;
}

function renderDiscover() {
  const dialog = $('discoverDialog');
  if (!dialog) return;
  const d = discover.data, online = $('discoverOnline');
  $('discoverSpecs').innerHTML = d ? `<span class="discover-label">This computer</span>${discoverSpecs(d.profile).map(s => `<span>${esc(s)}</span>`).join('')}` : '<span>Checking this computer…</span>';
  online.className = 'discover-online' + (discoverOn() ? ' on' : '');
  online.innerHTML = discoverOn()
    ? `<div><strong>${discover.busy ? 'Looking for models…' : esc(discoverAge(d?.checked))}</strong><small>From Hugging Face's public listing and Judy's model list. Only model searches are sent.</small></div>
       <button class="secondary" id="discoverRefresh" ${discover.busy ? 'disabled' : ''}>${icon('reset')}${discover.busy ? 'Looking…' : 'Look for new models'}</button><button class="text-button" id="discoverOff">Turn off</button>`
    : `<div><strong>Finding models online is off</strong><small>Judy shows the models it shipped with${d?.checked ? ' and those it found last time' : ''}. Turn this on to look up the newest models in the families Judy runs. Judy asks Hugging Face's public model listing and reads Judy's own model list; it sends only model searches, never your files, rubrics or results.</small></div>
       <button class="primary" id="discoverOn">Turn on and look</button>`;
  $('discoverRefresh')?.addEventListener('click', () => guarded(() => loadDiscover(true)));
  $('discoverOn')?.addEventListener('click', () => guarded(() => setDiscovery(true)));
  $('discoverOff')?.addEventListener('click', () => guarded(() => setDiscovery(false)));
  const cats = d?.categories || [];
  $('discoverCategories').innerHTML = [{key: 'all', name: 'All'}, ...cats].map(c => `<button role="tab" aria-selected="${discover.category === c.key}" class="${discover.category === c.key ? 'active' : ''}" data-discover-category="${c.key}">${esc(c.name)}</button>`).join('');
  $('discoverCategories').querySelectorAll('[data-discover-category]').forEach(b => b.onclick = () => { discover.category = b.dataset.discoverCategory; renderDiscover(); });
  const list = $('discoverList');
  if (!d) { list.innerHTML = '<p class="discover-empty">Checking this computer…</p>'; return; }
  const sections = cats.filter(c => discover.category === 'all' || discover.category === c.key).map(c => {
    let models = d.models.filter(m => m.category === c.key && (!discover.fits || ['gpu', 'cpu'].includes(m.fit.level) || m.installed));
    const pick = d.recommended[c.key], first = models.find(m => m.id === pick);
    models = discoverOrder(models.filter(m => m !== first));
    const limit = discover.category === 'all' ? 5 : 60, rest = models.length - limit;
    const families = d.families.filter(f => f.category === c.key);
    return `<section class="discover-section"><header><h3>${esc(c.name)}</h3><p>${esc(c.what)}</p>
        <div class="discover-families">${families.map(f => `<span title="${esc(f.what)}">${esc(f.name)}</span>`).join('')}</div></header>
      <div class="discover-grid">${first ? discoverCard(first, true) : ''}${models.slice(0, limit).map(m => discoverCard(m, false)).join('')}</div>
      ${!first && !models.length ? `<p class="discover-empty">${discover.fits ? 'Nothing in this group runs well on this computer. Untick “Only models that run well here” to see every size.' : 'No models found in this group yet.'}</p>` : ''}
      ${rest > 0 ? `<button class="text-button discover-more" data-discover-category-more="${c.key}">Show all ${models.length + (first ? 1 : 0)} ${esc(c.name.toLowerCase())}</button>` : ''}</section>`;
  });
  list.innerHTML = sections.join('') + (d.errors.length ? `<p class="discover-error">Some listings didn't answer: ${esc(d.errors.slice(0, 3).join('; '))}. The rest is shown.</p>` : '');
  list.querySelectorAll('[data-discover-category-more]').forEach(b => b.onclick = () => { discover.category = b.dataset.discoverCategoryMore; renderDiscover(); list.scrollTop = 0; });
  list.querySelectorAll('[data-discover-page]').forEach(b => b.onclick = () => guarded(() => api('open_url', {url: b.dataset.discoverPage})));
  list.querySelectorAll('[data-discover-add]').forEach(b => b.onclick = () => guarded(() => addDiscovered(b.dataset.discoverAdd)));
  list.querySelectorAll('[data-discover-use]').forEach(b => b.onclick = () => { state.model = b.dataset.discoverUse; modelBadge(); notify(`Using ${modelInfo(state.model)?.name || 'that model'}. Try it on a sample, or compare it with your other models.`); $('discoverDialog').close(); });
}

async function addDiscovered(id) {
  discover.adding.add(id);
  renderDiscover();
  try {
    const r = await api('add_discovered', {id});
    await loadStatus();
    notify(r.downloading ? `Downloading ${r.name}. It appears in the model library when it's ready; then try it on your items with Compare engines.` : `${r.name} is in your model library.`);
    discoverWatch();
  } finally {
    discover.adding.delete(id);
    if (discover.data) await loadDiscover(false);
  }
}

// While a download from this window runs, refresh its button when it finishes.
let discoverTimer = null;
function discoverWatch() {
  clearInterval(discoverTimer);
  discoverTimer = setInterval(async () => {
    if (!$('discoverDialog')?.open) { clearInterval(discoverTimer); return; }
    await loadStatus();
    const busy = Object.values(state.status?.downloads || {}).some(x => x.status === 'downloading');
    if (!busy) { clearInterval(discoverTimer); await loadDiscover(false); }
    else renderDiscover();
  }, 3000);
}

(function installDiscover() {
  if ($('findModelsBtn')) $('findModelsBtn').onclick = () => guarded(openDiscover);
  // The first-start panel can open the full list too.
  const welcome = window.welcomeDialog;
  if (typeof welcome === 'function') {
    window.welcomeDialog = function () {
      const dialog = welcome();
      if (!$('welcomeDiscover')) {
        const link = document.createElement('button');
        link.id = 'welcomeDiscover';
        link.className = 'text-button';
        link.textContent = 'See every model that fits this computer';
        link.onclick = () => { dialog.close(); guarded(openDiscover); };
        dialog.querySelector('#welcomeLibrary')?.after(link);
      }
      return dialog;
    };
  }
})();
