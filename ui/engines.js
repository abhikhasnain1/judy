'use strict';
// Model library additions for the engine layer: the generic LLM family, System One API endpoints,
// network/privacy labels on model cards, how the loaded model is batching, and a once-per-session
// consent before items are sent to a network engine. Hooks in after app.js's bind() wires the form.

const FAMILY_HINTS = {
  llm: 'Any language model with a chat template, scored the System One way: one pass, a probability for every option. Quality varies by model, so check it with the trial and your labels.',
};
const API_KINDS = {
  openai: {placeholder: 'http://127.0.0.1:11434/v1', hint: 'Hosted APIs, Ollama, llama.cpp server, LM Studio, vLLM. Judy reads token probabilities where the service gives them, otherwise asks several times and counts the answers.'},
  systemone: {placeholder: 'https://host.example/v1/systemone', hint: 'A service that answers System One requests with a probability for every option.'},
};
const API_FAMILIES = ['systemone', 'openai'];   // added by URL on the API tab, not as a model family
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
  if (endpoint) apiKindFields();
  else $('adapterSupport').innerHTML = badges(state.status.adapters[$('adapterSelect').value].modalities);
  $('customModelName').placeholder = endpoint ? 'My API engine' : 'My local model';
};

function apiKindFields() {
  const kind = $('endpointKind').value, info = API_KINDS[kind];
  $('endpointKindHint').textContent = info.hint;
  $('endpointUrl').placeholder = info.placeholder;
  $('endpointPresets').hidden = kind !== 'openai';
  $('endpointFindModels').hidden = kind !== 'openai';
  $('endpointModel').placeholder = kind === 'openai' ? 'Required · e.g. llama3.2:1b' : 'Optional · if the service hosts several';
  $('adapterSupport').innerHTML = badges(state.status.adapters[kind].modalities);
}

async function findApiModels() {
  const models = await api('list_api_models', {url: $('endpointUrl').value, api_key: $('endpointKey').value});
  $('endpointModelList').innerHTML = models.map(m => `<option value="${esc(m)}"></option>`).join('');
  $('endpointModelHint').textContent = models.length ? `${models.length} models available: ${models.slice(0, 6).join(', ')}${models.length > 6 ? '…' : ''}` : 'The service listed no models.';
  if (models.length && !$('endpointModel').value) $('endpointModel').value = models[0];
}

const engineFieldsBase = adapterFields;
adapterFields = function () {
  for (const kind of API_FAMILIES) $('adapterSelect').querySelector(`option[value="${kind}"]`)?.remove();
  engineFieldsBase();
  const hint = FAMILY_HINTS[$('adapterSelect').value];
  if (hint) $('familyHint').textContent = hint;
};

async function addEndpoint() {
  const url = $('endpointUrl').value.trim(), adapter = $('endpointKind').value, model = $('endpointModel').value.trim();
  if (!url) throw Error('Enter the service URL.');
  if (adapter === 'openai' && !model) throw Error('Name the model to use, or list the service’s models.');
  state.model = await api('register_model', {adapter, source: 'endpoint', url, api_key: $('endpointKey').value,
                                              model, name: $('customModelName').value});
  $('endpointKey').value = '';
  await loadStatus();
  renderModels();
  notify('Added to library. Load it to connect.');
}

const engineBindBase = bind;
bind = function () {
  engineBindBase();
  $('endpointSourceBtn').onclick = () => modelSource('endpoint');
  $('endpointKind').onchange = apiKindFields;
  $('endpointFindModels').onclick = () => guarded(findApiModels);
  for (const preset of $('endpointPresets').querySelectorAll('[data-preset-url]')) {
    preset.onclick = () => { $('endpointUrl').value = preset.dataset.presetUrl; guarded(findApiModels); };
  }
  const addBase = $('addModelBtn').onclick;
  $('addModelBtn').onclick = () => (state.modelSource === 'endpoint' ? guarded(addEndpoint) : addBase());
};

// --- Model cards: where data goes, and how the loaded model runs ---------------------------------
function batchingText(batching) {
  if (!batching) return '';
  if (batching.profile) return batching.profile.summary.charAt(0).toUpperCase() + batching.profile.summary.slice(1);
  if (batching.enabled) return `Batched ×${batching.size}`;
  return 'One item at a time';
}

// How scores were produced, for the trial and the Items table.
const FIDELITY = {exact: 'exact label probabilities', reported: 'probabilities reported by the service',
                  'top-k': 'token probabilities', sampled: 'sampled answers'};
function fidelitySummary(rows) {
  const counts = {}, scored = rows.filter(r => r.fidelity);
  for (const r of scored) counts[r.fidelity] = (counts[r.fidelity] || 0) + 1;
  const kinds = Object.keys(counts);
  if (!kinds.length) return '';
  const coverage = scored.filter(r => r.coverage != null);
  const share = coverage.length ? `, ${percent(coverage.reduce((s, r) => s + r.coverage, 0) / coverage.length)} on the options` : '';
  if (kinds.length === 1) return FIDELITY[kinds[0]] + share;
  return kinds.map(k => `${FIDELITY[k]} ${counts[k]}`).join(', ') + share;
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
  const extras = [], m = modelInfo(t.config.model), how = fidelitySummary(t.results);
  if (how) extras.push(how);
  if (t.batching?.profile && t.batching.profile.method === 'sampled') extras.push(`${t.batching.profile.summary}`);
  else if (t.batching && !t.batching.profile) extras.push(t.batching.enabled ? `batched ×${t.batching.size}` : 'one item at a time');
  if (m?.network) extras.push(`items were sent to ${m.network}`);
  return extras.length ? `${text} (${extras.join('; ')})` : text;
};

// Items table: say how this run's scores were produced.
const engineResultsSummaryBase = resultsSummary;
resultsSummary = function () {
  const how = fidelitySummary(state.job?.results || []);
  return engineResultsSummaryBase() + (how ? `<span class="hint">Scored by ${esc(how)}</span>` : '');
};
