'use strict';
// Model library additions for the engine layer: the generic LLM family, System One API endpoints,
// network/privacy labels on model cards, how the loaded model is batching, and a once-per-session
// consent before items are sent to a network engine. Hooks in after app.js's bind() wires the form.

const FAMILY_HINTS = {
  llm: 'Any language model with a chat template, scored the System One way: one pass, a probability for every option. Quality varies by model, so check it with the trial and your labels.',
};
state.networkConsent = new Set();   // network engines the user has agreed to send items to, this session

const modelInfo = key => state.status?.models.find(m => m.key === key);

// --- Add a model: a third source, "System One API" ---------------------------------------------
const engineSourceBase = modelSource;
modelSource = function (source) {
  engineSourceBase(source === 'endpoint' ? 'local' : source);
  const endpoint = source === 'endpoint';
  state.modelSource = source;
  $('endpointSourceBtn').classList.toggle('active', endpoint);
  $('localSourceBtn').classList.toggle('active', source === 'local');
  $('endpointModelField').hidden = !endpoint;
  $('localModelField').hidden = source !== 'local';
  $('adapterField').hidden = endpoint;
  $('adapterSupport').innerHTML = badges(state.status.adapters[endpoint ? 'systemone' : $('adapterSelect').value].modalities);
  $('customModelName').placeholder = endpoint ? 'My System One service' : 'My local model';
};

const engineFieldsBase = adapterFields;
adapterFields = function () {
  $('adapterSelect').querySelector('option[value="systemone"]')?.remove();   // added by URL, not as a family
  engineFieldsBase();
  const hint = FAMILY_HINTS[$('adapterSelect').value];
  if (hint) $('familyHint').textContent = hint;
};

async function addEndpoint() {
  const url = $('endpointUrl').value.trim();
  if (!url) throw Error('Enter the service URL.');
  state.model = await api('register_model', {adapter: 'systemone', source: 'endpoint', url, api_key: $('endpointKey').value,
                                              model: $('endpointModel').value, name: $('customModelName').value});
  $('endpointKey').value = '';
  await loadStatus();
  renderModels();
  notify('Added to library. Load it to connect.');
}

const engineBindBase = bind;
bind = function () {
  engineBindBase();
  $('endpointSourceBtn').onclick = () => modelSource('endpoint');
  const addBase = $('addModelBtn').onclick;
  $('addModelBtn').onclick = () => (state.modelSource === 'endpoint' ? guarded(addEndpoint) : addBase());
};

// --- Model cards: where data goes, and how the loaded model runs ---------------------------------
function batchingText(batching) {
  if (!batching) return '';
  if (batching.enabled) return `Batched ×${batching.size}`;
  return 'One item at a time';
}

const engineCardsBase = renderModels;
renderModels = function () {
  engineCardsBase();
  const engine = state.status?.engine || {};
  for (const button of $('modelCards').querySelectorAll('[data-load]')) {
    const m = modelInfo(button.dataset.load), card = button.closest('.model-card');
    if (!m || !card) continue;
    const info = card.querySelector('.model-info'), note = card.querySelector('.model-actions small');
    if (m.network) {
      info.insertAdjacentHTML('beforeend', `<span class="engine-network" title="Items you judge with this engine are sent to ${esc(m.network)}">${icon('arrow')}Sends data to ${esc(m.network)}</span>`);
      if (note) note.textContent = m.loaded ? 'Connected' : 'Remote';
    }
    if (m.loaded && engine.loaded === m.key && engine.batching) {
      const reason = engine.batching.enabled ? `Scores ${engine.batching.size} items per call (checked against one-at-a-time results).` : (engine.batching.reason || '');
      info.insertAdjacentHTML('beforeend', `<span class="engine-batching" title="${esc(reason)}">${esc(batchingText(engine.batching))}</span>`);
    }
  }
};

// --- Consent before sending items to a network engine ---------------------------------------------
function networkConsent(count) {
  const m = modelInfo(state.model);
  if (!m?.network || state.networkConsent.has(m.key)) return true;
  const ok = confirm(`${m.name} is a network engine.\n\nJudy will send ${count} to ${m.network} to be scored. ` +
                     'Your API key is sent only to that service.\n\nContinue?');
  if (ok) state.networkConsent.add(m.key);
  return ok;
}

const engineGenerateBase = generate;
generate = async function () {
  if (!networkConsent('the text of every item (and images, if any)')) return;
  return engineGenerateBase();
};
const engineTrialBase = startTrial;
startTrial = async function (sample = 0) {
  if (!networkConsent(`a sample of ${$('trialCount').value} items and up to 30 of your labelled items`)) return;
  return engineTrialBase(sample);
};

// --- Trial summary: batching and network, next to the time estimate --------------------------------
const engineSummaryBase = trialSummary;
trialSummary = function (t) {
  const text = engineSummaryBase(t);
  if (t.status !== 'complete') return text;
  const extras = [], m = modelInfo(t.config.model);
  if (t.batching) extras.push(t.batching.enabled ? `batched ×${t.batching.size}` : 'one item at a time');
  if (m?.network) extras.push(`items were sent to ${m.network}`);
  return extras.length ? `${text} (${extras.join('; ')})` : text;
};
