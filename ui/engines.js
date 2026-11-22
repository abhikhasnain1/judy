'use strict';
// Model library additions for the engine layer: the generic LLM family, System One API endpoints,
// network/privacy labels on model cards, how the loaded model is batching, and a once-per-session
// consent before items are sent to a network engine. Hooks in after app.js's bind() wires the form.

const FAMILY_HINTS = {
  llm: 'Any language model with a chat template, scored the System One way: one pass, a probability for every option. Quality varies by model, so check it with the trial and your labels.',
};
// The API tab's kinds. Presets fill the URL (and the System One dialect); the backend also recognises known hosts.
const API_KINDS = {
  openai: {adapter: 'openai', placeholder: 'http://127.0.0.1:11434/v1', model: 'Required · e.g. llama3.2:1b', listModels: true,
           hint: 'Hosted APIs, Ollama, llama.cpp server, LM Studio, vLLM. Judy reads token probabilities where the service gives them, otherwise asks several times and counts the answers.',
           presets: [{label: 'Ollama on this computer', url: 'http://127.0.0.1:11434/v1'},
                     {label: 'llama.cpp server on this computer', url: 'http://127.0.0.1:8080/v1'}]},
  systemone: {adapter: 'systemone', placeholder: 'https://host.example/v1/systemone', model: 'e.g. typesafe/jev-1.14',
              hint: 'Decision models that answer System One requests (state + typed questions) with a probability for every option, such as TypeSafe Jev.',
              presets: [{label: 'OpenRouter (Jev)', url: 'https://openrouter.ai/api/v1/systemone', dialect: 'openrouter', model: 'typesafe/jev-1.14'},
                        {label: 'Zenmux (text only)', url: 'https://zenmux.ai/api/v1/systemone', dialect: 'zenmux', model: 'typesafe/jev-latest'},
                        {label: 'Self-hosted', url: '', dialect: 'systemone', model: ''}]},
  gemini: {adapter: 'systemone', dialect: 'gemini', fixedUrl: 'https://generativelanguage.googleapis.com/v1beta/decisions', model: 'gemini-decision-1',
           hint: 'Google’s Gemini Decision 1: calibrated probabilities for every option, text and images. Needs an API key from Google AI Studio (aistudio.google.com/api-keys).',
           presets: []},
};
const API_FAMILIES = ['systemone', 'openai'];   // added by URL on the API tab, not as a model family
state.networkConsent = new Set();   // network engines the user has agreed to send items to, this session
state.exampleConsent = new Map();   // for each of those engines, the labelled examples the user was told about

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
  state.apiDialect = info.dialect || null;
  $('endpointKindHint').textContent = info.hint;
  $('endpointUrlField').hidden = !!info.fixedUrl;
  $('endpointUrl').value = info.fixedUrl || '';
  $('endpointUrl').placeholder = info.placeholder || '';
  $('endpointModel').value = info.fixedUrl ? info.model : '';
  $('endpointModel').placeholder = info.model;
  $('endpointFindModels').hidden = !info.listModels;
  $('endpointModelHint').textContent = '';
  $('endpointPresets').hidden = !info.presets.length;
  $('endpointPresets').innerHTML = info.presets.map((p, i) => `<button class="example-input" data-preset="${i}">${esc(p.label)}</button>`).join('');
  for (const button of $('endpointPresets').querySelectorAll('[data-preset]')) {
    button.onclick = () => {
      const preset = info.presets[+button.dataset.preset];
      $('endpointUrl').value = preset.url;
      if (preset.dialect) state.apiDialect = preset.dialect;
      if (preset.model !== undefined) $('endpointModel').value = preset.model;
      if (info.listModels) guarded(findApiModels);
      else (preset.url ? $('endpointKey') : $('endpointUrl')).focus();
    };
  }
  $('adapterSupport').innerHTML = badges(state.status.adapters[info.adapter].modalities);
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
  const kind = $('endpointKind').value, info = API_KINDS[kind];
  const url = $('endpointUrl').value.trim(), model = $('endpointModel').value.trim();
  if (!url) throw Error('Enter the service URL.');
  if (info.adapter === 'openai' && !model) throw Error('Name the model to use, or list the service’s models.');
  if (kind === 'gemini' && !$('endpointKey').value.trim()) throw Error('Paste your Gemini API key from Google AI Studio.');
  // A preset's dialect applies only while its URL is unchanged; otherwise the backend recognises the host.
  const preset = info.presets.find(p => p.dialect === state.apiDialect);
  const dialect = info.dialect || (preset && preset.url === url ? preset.dialect : undefined);
  state.model = await api('register_model', {adapter: info.adapter, dialect, source: 'endpoint', url, api_key: $('endpointKey').value,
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
// Labelled examples travel with every request, and can come from other sources than the one being judged.
async function exampleDisclosure(anyEngine = false) {
  const c = config();
  if (!c.use_examples) return {text: '', key: ''};
  const s = await api('labels_summary', {config: c});
  if (!s.examples || !(anyEngine || s.supported)) return {text: '', key: ''};
  return {key: s.example_ids.join(','),
          text: `\n\nEach request also includes the text of ${s.examples === 1 ? 'one of your labelled items as an example' : s.examples + ' of your labelled items as examples'}, from: ${s.example_sources.join(', ')}.`};
}
async function networkConsent(count) {
  const m = modelInfo(state.model);
  if (!m?.network) return true;
  const examples = await exampleDisclosure();
  if (state.networkConsent.has(m.key) && state.exampleConsent.get(m.key) === examples.key) return true;
  const ok = confirm(`${m.name} is a network engine.\n\nJudy will send ${count} to ${m.network} to be scored.${examples.text}\n\n` +
                     'Your API key is sent only to that service.\n\nContinue?');
  if (ok) { state.networkConsent.add(m.key); state.exampleConsent.set(m.key, examples.key); }
  return ok;
}

const engineGenerateBase = generate;
generate = async function () {
  if (!await networkConsent('the text of every item (and images, if any)')) return;
  return engineGenerateBase();
};
const engineTrialBase = startTrial;
startTrial = async function (sample = 0) {
  if (!await networkConsent(`a sample of ${$('trialCount').value} items and up to 30 of your labelled items`)) return;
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

// --- API engines are off until the person turns them on ---------------------------------------------
// The backend refuses to list, add or start an API engine while the setting is off (studio/network.py); this explains
// why in the API tab, and shows existing API engines as off.
const apiEnginesOn = () => state.settings?.api_engines === true;
async function setApiEngines(on) {
  state.settings.api_engines = on;
  await api('settings', {value: state.settings});
  modelSource('endpoint');
  renderModels();
  notify(on ? 'API engines are on.' : 'API engines are off. Everything stays on this computer.');
}
function apiEnginesPanel() {
  let panel = $('apiEnginesGate');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'apiEnginesGate';
    $('endpointModelField').before(panel);
  }
  panel.className = apiEnginesOn() ? 'api-gate on' : 'api-gate';
  panel.innerHTML = apiEnginesOn()
    ? `<p>API engines are on. A hosted service receives the items you judge with it.</p><button class="text-button" id="apiEnginesOff">Turn off</button>`
    : `<strong>API engines are off</strong>
       <p>Judy keeps everything on this computer. API engines let it use models that run as a service instead: a hosted API, such as OpenRouter or Google, or a program on this computer, such as Ollama.</p>
       <p>A hosted service receives the items you judge, and any labelled examples sent with them. Before each engine's first use, Judy still shows what it will send and asks.</p>
       <button class="secondary" id="apiEnginesOn">Turn on API engines</button>`;
  $('apiEnginesOn')?.addEventListener('click', () => guarded(() => setApiEngines(true)));
  $('apiEnginesOff')?.addEventListener('click', () => guarded(() => setApiEngines(false)));
  return panel;
}
const gateSourceBase = modelSource;
modelSource = function (source) {
  gateSourceBase(source);
  const endpoint = source === 'endpoint', panel = apiEnginesPanel();
  panel.hidden = !endpoint;
  const off = endpoint && !apiEnginesOn(), nameField = $('customModelName').closest('label');
  if (off) {
    $('endpointModelField').hidden = true;
    $('adapterSupport').innerHTML = '';
  }
  $('addModelBtn').hidden = off;
  if (nameField) nameField.hidden = off;
};
const gateCardsBase = renderModels;
renderModels = function () {
  gateCardsBase();
  if (apiEnginesOn()) return;
  for (const button of $('modelCards').querySelectorAll('[data-load]')) {
    const m = modelInfo(button.dataset.load);
    if (!m?.network) continue;
    button.disabled = true;
    button.title = 'API engines are off. Turn them on in Add a model → API.';
    const note = button.closest('.model-card')?.querySelector('.model-actions small');
    if (note) note.textContent = 'Off';
  }
};
