'use strict';
// First start: when Judy has no model of its own to judge with, offer two ways to get one. Judy can check this
// computer and suggest a model (studio/recommend.py; the check runs locally), or the person can choose from the
// model library. It appears on every start until a local judging model is installed.

const welcomeHasModel = () => (state.status?.models || []).some(m => m.installed && !m.network);
const welcomeDownloading = () => Object.values(state.status?.downloads || {}).some(d => d.status === 'downloading');

function welcomeDialog() {
  let dialog = $('welcomeModels');
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'welcomeModels';
  dialog.className = 'welcome-models';
  dialog.setAttribute('aria-labelledby', 'welcomeTitle');
  const eyes = document.querySelector('.brand .judy-eyes')?.outerHTML || '';
  dialog.innerHTML = `
    <header class="welcome-head">${eyes}<div><h2 id="welcomeTitle">Welcome to Judy</h2>
      <p>Judy judges your material with models that run on this computer. Start by getting one.</p></div></header>
    <div class="welcome-options">
      <section class="welcome-card" id="welcomeAuto">
        <span class="welcome-icon">${icon('settings')}</span>
        <h3>Let Judy choose</h3>
        <p>Judy checks this computer's graphics card, memory and free disk space, and suggests the model that will run best. The check happens on this computer, and nothing is sent anywhere.</p>
        <div class="welcome-result" id="welcomeResult" hidden></div>
        <button class="primary" id="welcomeCheck"><span>Check this computer</span>${icon('arrow')}</button>
      </section>
      <section class="welcome-card">
        <span class="welcome-icon">${icon('model')}</span>
        <h3>Choose a model yourself</h3>
        <p>Browse every model Judy offers, with what each one handles and how large its download is.</p>
        <button class="secondary" id="welcomeLibrary">Open the model library</button>
      </section>
    </div>
    <footer class="welcome-foot"><small>Models download once, from their public pages on Hugging Face. After that, Judy works offline.</small>
      <button class="text-button" id="welcomeLater">Not now</button></footer>`;
  document.body.append(dialog);
  $('welcomeCheck').onclick = () => guarded(welcomeCheck);
  $('welcomeLibrary').onclick = () => { dialog.close(); $('modelBtn').click(); };
  $('welcomeLater').onclick = () => dialog.close();
  return dialog;
}

const welcomeSpecs = p => [
  p.gpu ? `${p.gpu.name} · ${p.gpu.memory_gb} GB graphics memory` : 'No NVIDIA graphics card found',
  p.memory_gb ? `${p.memory_gb} GB memory` : null,
  `${p.free_disk_gb} GB free on ${p.drive.replace(/\\$/, '')}`,
].filter(Boolean).join(' · ');

async function welcomeCheck() {
  const button = $('welcomeCheck'), out = $('welcomeResult');
  button.disabled = true;
  button.querySelector('span').textContent = 'Checking…';
  const r = await api('recommend_model');
  out.hidden = false;
  if (!r.choice) {
    out.innerHTML = `<div class="welcome-specs">${esc(welcomeSpecs(r.profile))}</div><p class="welcome-problem">${esc(r.problem)}</p>`;
    button.hidden = true;
    return;
  }
  const pick = m => `<div class="welcome-pick"><strong>${esc(m.name)}</strong><small>Handles ${esc(m.handles)} · ${esc(m.download)} download</small><p>${esc(m.reason)}</p></div>`;
  out.innerHTML = `<div class="welcome-specs">${esc(welcomeSpecs(r.profile))}</div>${pick(r.choice)}`
    + (r.also ? `<div class="welcome-also"><p>${esc(r.also.reason)}</p><button class="text-button" id="welcomeAlso">Also download ${esc(r.also.name)} (${esc(r.also.download)})</button></div>` : '');
  button.disabled = false;
  button.querySelector('span').textContent = `Download ${r.choice.name}`;
  button.onclick = () => guarded(() => welcomeDownload([r.choice.key, ...(r.also && $('welcomeAlso')?.classList.contains('chosen') ? [r.also.key] : [])]));
  $('welcomeAlso')?.addEventListener('click', e => {
    const chosen = e.currentTarget.classList.toggle('chosen');
    e.currentTarget.textContent = chosen ? `${r.also.name} will download too · undo` : `Also download ${r.also.name} (${r.also.download})`;
  });
}

async function welcomeDownload(keys) {
  for (const key of keys) await api('setup', {key});
  state.model = keys[0];
  $('welcomeModels').close();
  await loadStatus();
  $('modelBtn').click();                  // the model library shows the download's progress
  notify(keys.length > 1 ? 'Downloading your models. You can keep working meanwhile.' : 'Downloading your model. You can keep working meanwhile.');
}

(function welcomeWhenReady() {
  const started = Date.now();
  const timer = setInterval(() => {
    if (!window.__ready) { if (Date.now() - started > 120000) clearInterval(timer); return; }
    clearInterval(timer);
    if (!welcomeHasModel() && !welcomeDownloading()) welcomeDialog().showModal();
  }, 300);
})();
