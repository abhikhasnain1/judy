'use strict';
/* Help that lives inside Judy: an explanation on every card, a searchable wiki, and a command palette. */
Object.assign(ICONS, {info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 11v6M12 7h.01', book: 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2V5ZM4 21a2 2 0 0 0 2 2h14v-4', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3', command: 'M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6Z'});
const GUIDE = window.JUDY_GUIDE;
const metricWord = () => state.job?.config.mode === 'ordinal' ? 'score' : 'certainty';
const fillMetric = text => text.replaceAll('{metric}', metricWord());
const cardArticle = type => 'card-' + type;

// --- what the current data says on each card ---------------------------------------------------------
function cardInsight(c) {
  const job = state.job, rows = VIZ.rowsFor(c, job);
  if (!rows.length) return 'No results are in this card’s range yet.';
  const labels = job.config.options.map(o => o.label), ordinal = job.config.mode === 'ordinal', word = metricWord(), values = rows.map(r => VIZ.metric(r, job)), n = rows.length;
  const number = r => `item ${r.index + 1}`, one = v => v.toFixed(1), percent = v => `${Math.round(v * 100)}%`;
  const counts = labels.map((_, i) => rows.filter(r => r.label_index === i).length), top = counts.indexOf(Math.max(...counts));
  const high = values.indexOf(Math.max(...values)), low = values.indexOf(Math.min(...values)), mean = values.reduce((a, b) => a + b, 0) / n, sorted = [...values].sort((a, b) => a - b), median = sorted[Math.floor(n / 2)];
  const moves = rows.slice(1).map((r, i) => [rows[i].label_index, r.label_index]).filter(([a, b]) => a !== b), unsure = rows.filter(r => r.certainty < .6).length;
  const compare = VIZ.compareStore.get(c.id);
  const tagged = job.config.mode === 'tags', sets = tagged ? rows.map(r => VIZ.tagsOf(r, job)) : [];
  switch (c.type) {
    case 'tagbars': { const totals = labels.map((_, i) => sets.filter(s => s.includes(i)).length), best = totals.indexOf(Math.max(...totals)); return `${labels[best]} is the most common tag, on ${totals[best].toLocaleString()} of ${n.toLocaleString()} items (${percent(totals[best] / n)}).`; }
    case 'tagtrack': { const none = sets.filter(s => !s.length).length; return `${(n - none).toLocaleString()} of ${n.toLocaleString()} items carry at least one tag.`; }
    case 'tagcount': { const total = sets.reduce((a, s) => a + s.length, 0); return `Items carry ${(total / n).toFixed(1)} tags on average.`; }
    case 'cooccur': { let best = [0, -1, -1]; labels.forEach((_, a) => labels.forEach((__, b) => { if (b > a) { const together = sets.filter(s => s.includes(a) && s.includes(b)).length; if (together > best[0]) best = [together, a, b]; } })); return best[0] ? `${labels[best[1]]} and ${labels[best[2]]} appear together most often, on ${best[0].toLocaleString()} items.` : 'No two tags appear on the same item yet.'; }
    case 'area': return `The ${word} starts at ${one(values[0])} and ends at ${one(values[n - 1])}. It is highest at ${number(rows[high])} (${one(values[high])}) and lowest at ${number(rows[low])} (${one(values[low])}).`;
    case 'radial': return `The average ${word} is ${one(mean)} across ${n.toLocaleString()} items.`;
    case 'stream': { const avg = labels.map((_, j) => rows.reduce((a, r) => a + r.probabilities[j], 0) / n), best = avg.indexOf(Math.max(...avg)); return `${labels[best]} holds the most probability overall, averaging ${percent(avg[best])}.`; }
    case 'heatmap': { const clear = rows.filter(r => r.certainty >= .8).length; return `The model gave one label at least 80% probability on ${clear.toLocaleString()} of ${n.toLocaleString()} items.`; }
    case 'runnerup': { let best = [0, -1, -1]; const table = labels.map(() => labels.map(() => 0)); rows.forEach(r => { const s = VIZ.secondOf(r); if (s >= 0) table[r.label_index][s]++; }); labels.forEach((_, x) => labels.forEach((__, y) => { if (x < y && table[x][y] + table[y][x] > best[0]) best = [table[x][y] + table[y][x], x, y]; })); return best[0] ? `The model most often weighed ${labels[best[1]]} against ${labels[best[2]]}: on ${best[0].toLocaleString()} of ${n.toLocaleString()} items one was its choice and the other came next.` : 'Every item had a clear second choice of its own.'; }
    case 'board': { const close = rows.filter(r => { const s = VIZ.secondOf(r); return s >= 0 && r.probabilities[r.label_index] - r.probabilities[s] < .1; }).length; return `${close.toLocaleString()} of ${n.toLocaleString()} items are close calls, where the next choice was within 10 points.`; }
    case 'breakdown': { const field = VIZ.groupField(c, job); if (!field) return 'This source has no columns to group by.'; const values = new Set(rows.map(r => String(job.chunks[r.index]?.records?.[0]?.fields?.[field] ?? ''))); return `Labels are counted for each of ${values.size.toLocaleString()} values of ${field}.`; }
    case 'labelbars': case 'ridge': case 'treemap': return `${labels[top]} won the most items: ${counts[top].toLocaleString()} of ${n.toLocaleString()} (${percent(counts[top] / n)}).`;
    case 'distribution': return `The middle item has a ${word} of ${one(median)}. Half of your items fall between ${one(sorted[Math.floor(n / 4)])} and ${one(sorted[Math.floor(n * 3 / 4)])}.`;
    case 'scatter': return `${unsure.toLocaleString()} of ${n.toLocaleString()} items have less than 60% certainty.`;
    case 'ranked': return `The highest is ${number(rows[high])}, with a ${word} of ${one(values[high])}.`;
    case 'delta': { const steps = rows.slice(1).map((r, i) => [values[i + 1] - values[i], r]); if (!steps.length) return 'This card needs at least two items.'; const up = steps.reduce((a, b) => b[0] > a[0] ? b : a), down = steps.reduce((a, b) => b[0] < a[0] ? b : a); return `The biggest rise is +${one(Math.max(0, up[0]))} at ${number(up[1])}. The biggest fall is ${one(Math.min(0, down[0]))} at ${number(down[1])}.`; }
    case 'cumulative': return `Half of your items have a ${word} of ${one(median)} or lower.`;
    case 'transitions': { if (!moves.length) return 'The winning label never changes in this range.'; const tally = {}; moves.forEach(([a, b]) => { const k = a + ':' + b; tally[k] = (tally[k] || 0) + 1; }); const [key, times] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0], [a, b] = key.split(':'); return `The winning label changes ${moves.length.toLocaleString()} times. The most common move is ${labels[a]} to ${labels[b]} (${times} times).`; }
    case 'context': case 'source': case 'timeline': if (c.type === 'timeline') return `The winning label changes ${moves.length.toLocaleString()} times across ${n.toLocaleString()} items.`; { const r = resultAt(state.focusIndex) || rows[0]; if (tagged) { const on = VIZ.tagsOf(r, job); return on.length ? `The current item carries ${on.map(i => labels[i]).join(', ')}.` : 'The current item carries no tags.'; } return `The current item is labelled ${labels[r.label_index]} with ${percent(r.certainty)} certainty.`; }
    case 'gallery': { const least = rows.reduce((a, b) => b.certainty < a.certainty ? b : a); return `${unsure.toLocaleString()} items have less than 60% certainty. The least certain is ${number(least)} at ${percent(least.certainty)}.`; }
    case 'reader': { let best = 1, length = 1, label = rows[0].label_index; rows.forEach((r, i) => { length = i && r.label_index === rows[i - 1].label_index ? length + 1 : 1; if (length > best) { best = length; label = r.label_index; } }); if (tagged) { const none = sets.filter(s => !s.length).length; return `${(n - none).toLocaleString()} of ${n.toLocaleString()} passages carry at least one tag.`; } return `The longest unbroken stretch is ${best.toLocaleString()} ${best === 1 ? 'item' : 'items'} labelled ${labels[label]}.`; }
    case 'ribbon': case 'overlay': case 'across': {
      if (!compare || compare.columns.length < 2) return 'Judge this source with another model or rubric to compare it here.';
      const others = compare.columns.slice(1), base = compare.columns[0], same = others.filter(o => o.labels.join('|').toLowerCase() === base.labels.join('|').toLowerCase());
      if (!same.length) return `Comparing ${compare.columns.length} runs that use different labels.`;
      let shared = 0, agree = 0;
      compare.items.forEach((_, i) => { const cells = [base, ...same].map(r => compare.series[r.id]?.[i]); if (cells.every(Boolean)) { shared++; if (cells.every(x => x.index === cells[0].index)) agree++; } });
      return `${[base, ...same].length} runs give the same label on ${agree.toLocaleString()} of ${shared.toLocaleString()} shared items (${percent(agree / Math.max(1, shared))}).`;
    }
    default: return ordinal ? `The average ${word} is ${one(mean)}.` : `${labels[top]} won the most items.`;
  }
}
let infoCardShown = null, infoWasOpen = false;
function showCardInfo(c, button) {
  if (infoWasOpen && infoCardShown === c.id) { infoWasOpen = false; return; }
  const guide = GUIDE.cards[c.type];
  if (!guide) return;
  $('cardInfoBody').innerHTML = `<h3>${esc(guide.name)}</h3><p>${esc(fillMetric(guide.what))}</p><h4>How to read it</h4><ul>${guide.read.map(x => `<li>${esc(fillMetric(x))}</li>`).join('')}</ul><h4>What to look for</h4><ul>${guide.look.map(x => `<li>${esc(fillMetric(x))}</li>`).join('')}</ul><h4>In this run</h4><p class="info-live">${esc(cardInsight(c))}</p><button class="text-button" id="cardInfoMore">Read more in the wiki</button>`;
  $('cardInfoMore').onclick = () => { closeFloatingPanels(); openWiki(cardArticle(c.type)); };
  infoCardShown = c.id;
  anchorPanel($('cardInfo'), button, 330);
}

// --- wiki --------------------------------------------------------------------------------------------
// Two worked examples per card: a research question, the card on real public-domain data, and why it suits the task.
const cardExamples = g => (g.examples || []).length ? `## Examples\n${g.examples.map(e => `### ${e.title}\n**Question:** ${e.question}\n![${e.question}](${e.picture})\n**Why this card:** ${e.why}`).join('\n')}\n\n` : '';
const cardArticles = () => Object.entries(GUIDE.cards).map(([type, g]) => ({id: cardArticle(type), group: 'Charts and cards', title: g.name, body: `${g.what.replaceAll('{metric}', 'score or certainty')}\n\n## How to read it\n${g.read.map(x => '- ' + x.replaceAll('{metric}', 'score or certainty')).join('\n')}\n\n## What to look for\n${g.look.map(x => '- ' + x).join('\n')}\n\n${cardExamples(g)}See also: [[reading-numbers|Understanding the numbers]], [[workspace|Arranging the workspace]]`}));
// Feature articles carry two worked examples: a task, the tool on public-domain data, and why the tool suits it.
const featureExamples = a => `## Examples\n${a.examples.map(e => `### ${e.title}\n**Task:** ${e.task}\n![${e.task}](${e.picture})\n**Why it matters:** ${e.why}`).join('\n')}`;
const withExamples = a => { if (!(a.examples || []).length) return a; const at = a.body.lastIndexOf('\nSee also:'), ex = featureExamples(a); return {...a, body: at < 0 ? `${a.body}\n\n${ex}` : `${a.body.slice(0, at)}\n${ex}\n\n${a.body.slice(at + 1)}`}; };
const allArticles = () => [...GUIDE.articles.map(withExamples), ...cardArticles()];
const wiki = {current: 'welcome', back: [], search: ''};
function inlineMarkup(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[\[([\w-]+)\|(.+?)\]\]/g, '<a href="#" data-article="$1">$2</a>')
    .replace(/\{\{([\w-]+)\|(.+?)\}\}/g, '<button class="wiki-action" data-command="$1">$2</button>');
}
function renderMarkup(body) {
  const lines = body.trim().split('\n'), out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('### ')) out.push(`<h3>${inlineMarkup(line.slice(4))}</h3>`);
    else if (line.startsWith('## ')) out.push(`<h2>${inlineMarkup(line.slice(3))}</h2>`);
    else if (/^!\[[^\]]*\]\([\w-]+\)$/.test(line)) {
      const [, caption, name] = line.match(/^!\[([^\]]*)\]\(([\w-]+)\)$/);
      // Every picture exists in both themes; show the one that matches Judy right now.
      const theme = state.global?.theme === 'light' ? 'light' : 'dark';
      out.push(`<figure class="wiki-figure"><button class="wiki-shot" title="Show full size"><img loading="lazy" src="wiki/${name}-${theme}.webp" alt="${esc(caption.replace(/\*\*/g, ''))}"></button>${caption ? `<figcaption>${inlineMarkup(caption)}</figcaption>` : ''}</figure>`);
    }
    else if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++].trim().slice(1, -1).split('|').map(x => x.trim()));
      i--;
      out.push(`<div class="wiki-table"><table><thead><tr>${rows[0].map(c => `<th>${inlineMarkup(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(2).map(r => `<tr>${r.map(c => `<td>${inlineMarkup(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (/^(- |\d+\. )/.test(line)) {
      const ordered = /^\d/.test(line), items = [];
      while (i < lines.length && /^(- |\d+\. )/.test(lines[i].trim())) items.push(lines[i++].trim().replace(/^(- |\d+\. )/, ''));
      i--;
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map(x => `<li>${inlineMarkup(x)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
    } else out.push(`<p>${inlineMarkup(line)}</p>`);
  }
  return out.join('');
}
function renderWikiNav() {
  const term = wiki.search.trim().toLocaleLowerCase(), articles = allArticles();
  if (term) {
    const found = articles.map(a => ({a, title: a.title.toLocaleLowerCase().includes(term), at: a.body.toLocaleLowerCase().indexOf(term)})).filter(x => x.title || x.at >= 0).sort((x, y) => y.title - x.title);
    $('wikiNav').innerHTML = found.map(({a, at}) => { const plain = a.body.replace(/[#*|[\]{}]/g, ' ').replace(/\s+/g, ' '), hit = plain.toLocaleLowerCase().indexOf(term); return `<button class="wiki-link${a.id === wiki.current ? ' active' : ''}" data-article="${a.id}"><strong>${esc(a.title)}</strong>${at >= 0 && hit >= 0 ? `<small>${esc(plain.slice(Math.max(0, hit - 30), hit + 60))}</small>` : ''}</button>`; }).join('') || '<p class="lib-quiet">Nothing matches that search.</p>';
    return;
  }
  $('wikiNav').innerHTML = GUIDE.groups.map(group => `<h3>${esc(group)}</h3>${articles.filter(a => a.group === group).map(a => `<button class="wiki-link${a.id === wiki.current ? ' active' : ''}" data-article="${a.id}">${esc(a.title)}</button>`).join('')}`).join('');
}
function showArticle(id, remember = true) {
  const article = allArticles().find(a => a.id === id) || GUIDE.articles[0];
  if (remember && wiki.current !== article.id) wiki.back.push(wiki.current);
  wiki.current = article.id;
  $('wikiStudio').querySelector('.wiki-zoom')?.remove();
  $('wikiArticle').innerHTML = `<div class="wiki-eyebrow">${esc(article.group)}</div><h1>${esc(article.title)}</h1>${renderMarkup(article.body)}`;
  $('wikiArticle').scrollTop = 0;
  $('wikiBack').disabled = !wiki.back.length;
  renderWikiNav();
}
function openWiki(id = wiki.current) {
  if (!$('wikiStudio').open) $('wikiStudio').showModal();
  showArticle(id);
}

// --- command palette ---------------------------------------------------------------------------------
function clearStage() {
  if ($('rubricStudio').open && rubricStudio.draft) { closeRubricStudio(); if ($('rubricStudio').open) return false; }
  if (typeof stopClip === 'function') stopClip();
  document.querySelectorAll('dialog[open]').forEach(d => { if (d.id !== 'commandPalette') d.close(); });
  closeFloatingPanels();
  return true;
}
function useLibraryRubric(view) {
  const head = view.versions.at(-1);
  $('trackName').value = view.name;
  $('instructions').value = head.instructions;
  setMode(head.mode);
  renderOptions(clone(head.options));
  state.rubric = {id: view.id, name: view.name, version: head.version};
  syncRubricCard();
  if (!state.job) $('workspaceTitle').textContent = view.name;
  notify(`Using ${view.name}, version ${head.version}.`);
}
const hasJob = () => !!state.job?.results.length && !state.demo;
function setGridColumns(n) { state.global.columns = n; state.cards.forEach(c => { c.w = 1; }); dashboard?.layout(); persist(); }
function setPalette(key) { state.global.palette = key; renderGrid(); renderOptions(optionsFromForm()); persist(); }
function staticCommands() {
  const go = (id, title, group, words, run, when, keys) => ({id, title, group, words, run, when, keys});
  const list = [
    go('files', 'Open files', 'Go to', 'library import source groups documents', openLibrary),
    go('rubrics', 'Open rubrics', 'Go to', 'rubric question labels prompt versions', openRubricStudio),
    go('database', 'Open Database', 'Go to', 'compare runs agreement kappa results', openDatabase),
    go('search', 'Search your files', 'Go to', 'find rank similar meaning query semantic', () => openSearch()),
    go('objects', 'Find objects in pictures', 'Go to', 'detect bounding boxes detection images video frames count', () => openObjects()),
    go('mentions', 'Find things in text', 'Go to', 'extract entities names people places dates highlight ner gliner', () => openMentions()),
    go('claims', 'Check claims against your files', 'Go to', 'fact verify evidence supported contradicted', () => openClaims()),
    go('map', 'Open the similarity map', 'Go to', 'cluster themes groups scatter outliers embedding', () => openMap()),
    go('smart', 'Start smart labelling', 'Go to', 'active learning queue uncertain label review', () => openSmart()),
    go('scorecard', 'Open the model scorecard', 'Go to', 'accuracy agreement precision recall confidence calibration trust evaluate spot check', () => openScorecard()),
    go('rubric-test', 'Test a rubric', 'Go to', 'try wording unclear labels overlap sample version rewrite improve', () => openRubricTest()),
    go('ask', 'Ask several questions', 'Go to', 'multiple rubrics per item one pass answers', () => openAsk()),
    go('batch', 'Open batch runs', 'Go to', 'queue unattended overnight many files rubrics models', () => openBatch()),
    go('items', 'Open Items table', 'Go to', 'results table labels browse', () => openResults(), hasJob),
    go('models', 'Open Models', 'Go to', 'engine download add api', () => $('modelBtn').click()),
    go('find-models', 'Find models for this computer', 'Go to', 'discover recommend download latest best new hardware graphics card hugging face suggest', () => openDiscover()),
    go('history', 'Open recent analyses', 'Go to', 'history runs saved', () => $('historyBtn').click()),
    go('wiki', 'Open the wiki', 'Go to', 'help guide documentation learn', () => openWiki(), null, 'F1'),
    go('judge', 'Judge the current source', 'Run', 'generate start analyze', () => $('generateBtn').click(), () => !!state.doc && !running()),
    go('trial', 'Try on a sample', 'Run', 'trial test sample items', () => $('trialBtn').click(), () => !!state.doc && !running()),
    go('compare', 'Compare engines', 'Run', 'models side by side sample', () => $('compareBtn').click(), () => !!state.doc && !running()),
    go('pause', 'Pause judging', 'Run', 'stop', () => $('pauseBtn').click(), () => running()),
    go('resume', 'Resume judging', 'Run', 'continue', () => $('resumeBtn').click(), () => ['paused', 'error'].includes(state.job?.status)),
    go('export', 'Export cards', 'Workspace', 'save png svg html csv json download', () => openExportStudio(), hasJob),
    go('theme', 'Switch light or dark theme', 'Workspace', 'dark light mode appearance', () => $('themeToggle').click()),
    go('add-card', 'Add a chart', 'Workspace', 'new card visualization', () => openAddCard(), hasJob),
    ...[1, 2, 3, 4, 5, 6].map(n => go('columns-' + n, `Show ${n} ${n === 1 ? 'card' : 'cards'} per row`, 'Workspace', 'grid columns layout', () => setGridColumns(n), () => hasJob() && n <= (dashboard?.maxColumns?.() || 6))),
    ...[['compact', 'Compact'], ['comfortable', 'Medium'], ['tall', 'Tall']].map(([key, name]) => go('rows-' + key, `Use ${name.toLowerCase()} row height`, 'Workspace', 'grid layout size', () => { state.global.rowSize = key; dashboard?.layout(); persist(); }, hasJob)),
    ...WORKSPACE_TEMPLATES.map(t => go('workspace-' + t.id, `Workspace: ${t.name}`, 'Workspaces', 'template layout grid', () => applyTemplate(t), () => hasJob() && templateFits(t))),
    ...Object.entries(VIZ.TYPES).filter(([type]) => isTagged(state.job?.config) ? TAG_CARD_TYPES.includes(type) : !TAG_ONLY.includes(type)).map(([type, t]) => go('chart-' + type, `Add chart: ${t.name}`, 'Charts', 'card visualization ' + (t.description || ''), () => { if (state.cards.length >= 24) return notify('Up to 24 cards per grid.'); state.cards.push(VIZ.defaults(type)); renderGrid(); persist(); }, hasJob)),
    ...Object.entries(VIZ.PALETTES).map(([key, p]) => go('palette-' + key, `Palette: ${p.name}`, 'Palettes', 'color colors ' + p.group, () => setPalette(key))),
    ...(state.status?.models || []).filter(m => m.installed).map(m => go('model-' + m.key, `Use model: ${m.name}`, 'Models', 'engine ' + m.modalities.join(' '), () => { state.model = m.key; modelBadge(); notify(`Using ${m.name}.`); })),
    ...allArticles().map(a => go('article-' + a.id, a.title, 'Wiki', 'help wiki ' + a.group, () => openWiki(a.id)))
  ];
  return list.filter(c => !c.when || c.when());
}
const palette = {commands: [], shown: [], active: 0, recent: []};
function matchScore(command, term) {
  if (!term) return 1;
  const title = command.title.toLocaleLowerCase(), words = command.words.toLocaleLowerCase();
  if (title === term) return 1000;
  if (title.startsWith(term)) return 800;
  const at = title.indexOf(term);
  if (at >= 0) return (title[at - 1] === ' ' ? 650 : 500) - at;
  const pieces = term.split(/\s+/);
  if (pieces.every(p => title.includes(p) || words.includes(p))) return 300 - title.length / 10;
  let from = 0, gaps = 0;
  for (const ch of term.replace(/\s/g, '')) { const i = title.indexOf(ch, from); if (i < 0) return 0; gaps += i - from; from = i + 1; }
  return gaps <= title.length / 2 ? 120 - gaps : 0;
}
function renderPalette() {
  const term = $('commandInput').value.trim().toLocaleLowerCase();
  let shown;
  if (term) shown = palette.commands.map(c => [c, matchScore(c, term)]).filter(([, s]) => s > 0).map(([c, s]) => [c, c.group === 'Wiki' ? s - 260 : s]).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([c]) => c);
  else {
    const recent = palette.recent.map(id => palette.commands.find(c => c.id === id)).filter(Boolean).map(c => ({...c, group: 'Recent'}));
    shown = [...recent, ...palette.commands.filter(c => ['Go to', 'Run', 'Workspace'].includes(c.group) && !/^(columns|rows)-/.test(c.id))];
  }
  palette.shown = shown;
  palette.active = Math.min(palette.active, Math.max(0, shown.length - 1));
  let group = '';
  $('commandList').innerHTML = shown.map((c, i) => { const head = c.group !== group ? `<li class="command-group" role="presentation">${esc(c.group)}</li>` : ''; group = c.group; return `${head}<li id="command-${i}" role="option" class="command${i === palette.active ? ' active' : ''}" aria-selected="${i === palette.active}" data-index="${i}"><span>${esc(c.title)}</span>${c.keys ? `<kbd>${esc(c.keys)}</kbd>` : ''}</li>`; }).join('') || '<li class="command-none">No commands match.</li>';
  $('commandInput').setAttribute('aria-activedescendant', shown.length ? 'command-' + palette.active : '');
  $('command-' + palette.active)?.scrollIntoView({block: 'nearest'});
}
async function openPalette() {
  if ($('commandPalette').open) { $('commandPalette').close(); return; }
  palette.commands = staticCommands();
  palette.active = 0;
  $('commandInput').value = '';
  $('commandPalette').showModal();
  $('commandInput').focus();
  renderPalette();
  const [rubrics, jobs] = await Promise.all([api('rubrics'), api('history')]);
  palette.commands = [...palette.commands,
    ...rubrics.map(r => ({id: 'rubric-' + r.id, title: `Use rubric: ${r.name}`, group: 'Rubrics', words: (r.tags || []).join(' '), run: () => useLibraryRubric(r)})),
    ...jobs.filter(j => j.status === 'complete').map(j => ({id: 'run-' + j.id, title: `Open run: ${j.config.name}`, group: 'Saved runs', words: j.document_name + ' ' + j.config.model, run: () => openRun(j.id)}))];
  if ($('commandPalette').open) renderPalette();
}
function runCommand(command) {
  if (!command) return;
  $('commandPalette').close();
  palette.recent = [command.id, ...palette.recent.filter(id => id !== command.id)].slice(0, 4);
  if (command.id !== 'theme' && !/^(palette|model|columns|rows)-/.test(command.id) && !clearStage()) return;
  guarded(command.run);
}
$('commandInput').oninput = () => { palette.active = 0; renderPalette(); };
$('commandInput').onkeydown = event => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); const n = palette.shown.length; if (n) palette.active = (palette.active + (event.key === 'ArrowDown' ? 1 : n - 1)) % n; renderPalette(); }
  else if (event.key === 'Enter') { event.preventDefault(); runCommand(palette.shown[palette.active]); }
};
$('commandList').onclick = event => { const row = event.target.closest('[data-index]'); if (row) runCommand(palette.shown[+row.dataset.index]); };
$('commandPalette').addEventListener('click', event => { if (event.target === $('commandPalette')) $('commandPalette').close(); });
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopPropagation(); guarded(openPalette); }
  else if (event.key === 'F1') { event.preventDefault(); clearStage(); openWiki(); }
}, true);
$('wikiBack').onclick = () => { const id = wiki.back.pop(); if (id) showArticle(id, false); };
$('wikiClose').onclick = () => $('wikiStudio').close();
$('wikiSearch').oninput = event => { wiki.search = event.target.value; renderWikiNav(); };
$('wikiStudio').addEventListener('click', event => {
  const link = event.target.closest('[data-article]');
  if (link) { event.preventDefault(); showArticle(link.dataset.article); return; }
  const shot = event.target.closest('.wiki-shot, .wiki-zoom');
  if (shot) { if (shot.classList.contains('wiki-zoom')) shot.remove(); else { const big = document.createElement('button'); big.className = 'wiki-zoom'; big.title = 'Close'; big.append(shot.querySelector('img').cloneNode()); $('wikiStudio').append(big); big.focus(); } return; }
  const action = event.target.closest('[data-command]');
  if (action) { const command = staticCommands().find(c => c.id === action.dataset.command); if (command) runCommand(command); else notify('That action is not available right now.'); }
});
// Esc closes an enlarged picture before it closes the wiki.
$('wikiStudio').addEventListener('cancel', event => { const big = $('wikiStudio').querySelector('.wiki-zoom'); if (big) { event.preventDefault(); big.remove(); } });
$('wikiStudio').addEventListener('close', () => $('wikiStudio').querySelector('.wiki-zoom')?.remove());
$('wikiBtn').onclick = () => openWiki();
$('commandsBtn').onclick = () => guarded(openPalette);
icons($('wikiStudio'));
icons($('wikiBtn'));
icons($('commandsBtn'));
function installGuide() {
  const build = cardElement;
  cardElement = function (c) {
    const el = build(c), tools = el.querySelector('.card-tools');
    if (tools && GUIDE.cards[c.type] && !tools.querySelector('[data-action=info]')) {
      tools.insertAdjacentHTML('afterbegin', actionIcon('info', `About ${c.title}`, 'data-action="info"'));
      tools.firstElementChild.onpointerdown = () => { infoWasOpen = $('cardInfo').open; };
      tools.firstElementChild.onclick = event => showCardInfo(c, event.currentTarget);
    }
    return el;
  };
}
const guideBind = bind;
bind = function () { guideBind(); installGuide(); };
