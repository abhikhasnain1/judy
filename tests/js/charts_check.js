// Builds every chart card on made-up runs at a small and a wide size, and reports what each one shows.
const fs = require('fs'), vm = require('vm'), path = require('path');
const UI = path.join(__dirname, '..', '..', 'ui');
const ctx = {console, Math, JSON, Date, Map, Set, WeakMap, Number, String, Array, Object, Promise, RegExp, parseInt, isNaN};
ctx.window = ctx; ctx.echarts = {graphic: {LinearGradient: function (...a) { this.a = a; }}};
vm.createContext(ctx);
for (const f of ['palettes.js', 'charts.js']) vm.runInContext(fs.readFileSync(path.join(UI, f), 'utf8'), ctx, {filename: f});
const VIZ = ctx.VIZ;
const LONG = ['Cases and deaths reported', 'Public health advice and orders', 'Treatment and remedies', 'Advertisement', 'Letter or journal entry', 'Matter-of-fact report'];
function job(mode, n, k, dated) {
  const chunks = Array.from({length: n}, (_, i) => ({index: i, position: i / n * 100, text: 'Whereupon the Count turned and said ' + i, ...(dated ? {records: [{row: i + 1, fields: {date: `1918-${String(1 + Math.floor(i / n * 12)).padStart(2, '0')}-10`, newspaper: 'Evening Star ' + i}}]} : {})}));
  const results = chunks.map((c, i) => { const p = Array.from({length: k}, (_, j) => Math.abs(Math.sin(i * .3 + j)) + .01), s = p.reduce((a, b) => a + b, 0), probs = p.map(v => v / s), li = probs.indexOf(Math.max(...probs)); return {index: i, label_index: li, certainty: probs[li], probabilities: probs, score: mode === 'ordinal' ? li / (k - 1) * 100 : null}; });
  return {id: 'j1', document_name: 'Influenza 1918', model_name: 'GLiClass Edge', config: {mode, name: 'Coverage', rubric_version: 2, options: LONG.slice(0, k).map(label => ({label, description: ''}))}, chunks, results};
}
const out = [];
for (const [name, mode, n, k, dated] of [['categories', 'categories', 548, 6, true], ['ordinal', 'ordinal', 300, 5, false], ['small', 'categories', 12, 3, false]]) {
  const j = job(mode, n, k, dated);
  for (const type of Object.keys(VIZ.TYPES)) {
    const card = {...VIZ.defaults(type), labels: true, axes: true, legend: true};
    if (type === 'ribbon' || type === 'overlay') {
      const col = (id, created) => ({id, model_name: 'GLiClass Edge', rubric: 'Coverage', version: 1, created, mode, options: j.config.options, labels: j.config.options.map(o => o.label)});
      VIZ.compareStore.set(card.id, {base: 'j1', items: j.results.map(r => r.index), columns: [col('a', 1700000000), col('b', 1700090000)], series: {a: j.results.map(r => ({index: r.label_index, certainty: r.certainty, score: r.score, probabilities: r.probabilities})), b: j.results.map(r => ({index: r.label_index, certainty: r.certainty, score: r.score, probabilities: r.probabilities}))}});
    }
    for (const [w, h] of [[272, 286], [760, 330]]) {
      const option = VIZ.layout(VIZ.make(card, j, {palette: 'aurora', theme: 'light'}), card, w, h);
      const legends = [].concat(option.legend || []), y = option.yAxis && !Array.isArray(option.yAxis) ? option.yAxis : null;
      out.push({run: name, type, w, legendTypes: legends.map(l => l.type), legendNames: legends.flatMap(l => (l.data || []).map(d => d.name)), seriesNames: option.series.map(s => s.name).filter(Boolean),
        yOverflow: y?.axisLabel?.overflow || null, yWidth: y?.axisLabel?.width || null, xName: option.xAxis?.name || null, yName: y?.name || null, xType: option.xAxis?.type || null,
        grid: option.grid || null, describe: VIZ.describe(card, j), measure: VIZ.measureKey(card, j)});
    }
  }
}
out.push({runNames: VIZ.runNames([{model_name: 'GLiClass Edge', rubric: 'R', version: 1, created: 1700000000}, {model_name: 'GLiClass Edge', rubric: 'R', version: 1, created: 1700090000}, {model_name: 'KnowLine 4B', rubric: 'R'}])});
process.stdout.write(JSON.stringify(out));
