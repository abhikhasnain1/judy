'use strict';
// ECharts 6.1: a canvas chart that can't finish painting in one frame queues the rest for the next frame, and that
// queued paint doesn't check whether the chart was disposed meanwhile. Judy disposes every chart when you switch runs
// or change the layout, so the late paint found an empty painter and threw "Cannot read properties of null (reading
// 'layerStack')". The first chart made patches the shared painter so a disposed one skips the late paint.
(()=>{
  const echarts=window.echarts;
  if(!echarts||echarts.__judyDisposedPaintGuard)return;
  const init=echarts.init;
  echarts.init=function(...args){
    const chart=init.apply(this,args);
    const painter=chart.getZr?.().painter,proto=painter&&Object.getPrototypeOf(painter);
    if(proto&&!Object.prototype.hasOwnProperty.call(proto,'__judyGuarded')&&typeof proto._paintList==='function'){
      const paint=proto._paintList;
      proto._paintList=function(...a){if(!this._i)return;return paint.apply(this,a);};
      proto.__judyGuarded=true;
    }
    return chart;
  };
  echarts.__judyDisposedPaintGuard=true;
})();
window.VIZ=(()=>{
const PALETTES=window.JUDY_PALETTES;
const TYPES={area:{name:'Trajectory',description:'Score through the sequence',span:8,height:300},radial:{name:'Orbit',description:'Sequence clockwise · radius = score',span:4,height:300},stream:{name:'Probability river',description:'All label probabilities · stacked to 100%',span:6,height:260},heatmap:{name:'Probability matrix',description:'Each item × each label',span:6,height:260},ridge:{name:'Ridges',description:'Score distribution within each winning label',span:4,height:260},distribution:{name:'Distribution',description:'Items per score interval',span:4,height:260},scatter:{name:'Certainty map',description:'Score × top-label probability',span:4,height:260},ranked:{name:'Ranked lollipops',description:'Highest scores',span:6,height:300},delta:{name:'Changes',description:'Difference from the previous item',span:6,height:300},cumulative:{name:'Percentile curve',description:'Cumulative share at or below each score',span:4,height:260},transitions:{name:'Label transitions',description:'Directed changes between consecutive items',span:4,height:260},treemap:{name:'Label landscape',description:'Area = share of winning labels',span:4,height:260},timeline:{name:'Source timeline',description:'Every item in order, colored by label',span:12,height:220,extra:true},ribbon:{name:'Run ribbons',description:'Each run’s label for every item, stacked',span:12,height:220,extra:true},overlay:{name:'Run overlay',description:'Scores from several runs on one chart',span:6,height:260,extra:true},tagtrack:{name:'Tag timeline',description:'Which tags apply to each item, in order',span:12,height:240,extra:true},tagbars:{name:'Tag frequency',description:'How many items carry each tag',span:6,height:260,extra:true},cooccur:{name:'Tag pairs',description:'How often two tags appear together',span:6,height:260,extra:true},tagcount:{name:'Tags per item',description:'How many tags items usually carry',span:4,height:260,extra:true},labelbars:{name:'Label counts',description:'How many items each label won',span:6,height:260,extra:true},runnerup:{name:'Second choices',description:'Each label against the model’s next choice',span:6,height:300,extra:true},breakdown:{name:'Labels by column',description:'Label counts for each value of a column',span:12,height:300,extra:true}};
const compareStore=new Map();
const uid=()=>Math.random().toString(36).slice(2,10);
function defaults(type,index=0){return {id:uid(),type,title:TYPES[type].name,span:TYPES[type].span,height:TYPES[type].height,palette:'global',theme:'global',axes:true,grid:false,labels:false,legend:true,smooth:0,lineWidth:2.5,fill:.3,pointSize:5,opacity:.9,rotation:-90,innerRadius:52,bins:12,maxItems:16,gap:3,sort:'descending',start:1,end:0,window:1,threshold:50,showThreshold:false,reverse:false,showSubtitle:false,fontSize:12,background:'auto',customBackground:'#191c24',legendPos:'bottom',labelFit:'wrap',measure:'auto',xMode:'auto',itemNames:'auto',smoothing:'auto',yRange:'full',order:'auto',hiddenLabels:[],highlight:'',caption:'',xTitle:'',yTitle:'',sourceLine:'export',marks:[]};}
const defaultCards=()=>Object.keys(TYPES).filter(type=>!TYPES[type].extra).map(type=>({...defaults(type),span:['area','stream','heatmap','ranked'].includes(type)?8:4,height:288}));
const alpha=(c,a)=>{const h=c.replace('#','');return `rgba(${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)},${a})`;};
function swatches(key,mode='dark'){const p=PALETTES[key]||PALETTES.aurora;return [...(mode==='light'?p.lightColors:p.colors)];}
function colors(card,global){const list=swatches(card.palette==='global'?global.palette:card.palette,card.theme==='global'?global.theme:card.theme);return card.reverse?list.reverse():list;}
function theme(card,global){const light=(card.theme==='global'?global.theme:card.theme)==='light';const palette=PALETTES[card.palette==='global'?global.palette:card.palette]||PALETTES.aurora;return {light,bg:card.background==='custom'?card.customBackground:light?palette.lightBackground:palette.background,text:light?'#29352F':'#ECF0F7',muted:light?'#64736C':'#9BA6BA',grid:light?'#293D3714':'#DBE6FA12'};}
function luminanceOf(hex){const rgb=String(hex).replace('#','').slice(0,6).match(/../g)?.map(v=>{const n=parseInt(v,16)/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});return rgb?rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722:0;}
function contrastOf(a,b){const x=luminanceOf(a),y=luminanceOf(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
/* The ramp's last step leads single-color charts, unless it nearly vanishes on the card; then the step that stands out most does. */
function strongStep(ramp,bg){const last=ramp.at(-1);if(!/^#[0-9a-f]{6}/i.test(bg||'')||contrastOf(last,bg)>=2.2)return last;return ramp.reduce((best,c)=>contrastOf(c,bg)>contrastOf(best,bg)?c:best,last);}
function contrastInk(hex){const rgb=hex.replace('#','').match(/../g).map(v=>{const n=parseInt(v,16)/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.3?'#17242B':'#FFFFFF';}
function rowsFor(card,job){return job.results.filter(r=>r.index>=Math.max(0,card.start-1)&&(!card.end||r.index<card.end));}
// Sequence charts draw slice averages once a run has more items than the chart has room for: thousands of marks
// cost seconds to draw and can't be told apart anyway. Counts, shares and means elsewhere still use every item.
const BIN_LIMIT={area:2000,stream:1500,heatmap:240,radial:720,timeline:1500};
const binCache=new WeakMap();
function binRows(rows,limit,job){const size=Math.ceil(rows.length/limit),k=job.config.options.length,out=[];
 for(let s=0;s<rows.length;s+=size){const slice=rows.slice(s,s+size),m=slice.length,probs=Array(k).fill(0),votes=Array(k).fill(0);let score=0,scored=0,certainty=0;
  for(const r of slice){for(let j=0;j<k;j++)probs[j]+=(r.probabilities?.[j]||0)/m;votes[r.label_index]++;certainty+=r.certainty/m;if(r.score!==null&&r.score!==undefined){score+=r.score;scored++;}}
  const mid=slice[Math.floor(m/2)];out.push({...mid,probabilities:probs,label_index:votes.indexOf(Math.max(...votes)),certainty,score:scored?score/scored:null,_bin:{from:slice[0].index,to:slice[m-1].index,count:m}});}
 return out;}
// The certainty map shows each item's own position, so large runs draw an even sample of real items instead of averages.
const SAMPLE_LIMIT={scatter:4000};
function plotRows(card,job){const rows=rowsFor(card,job),limit=BIN_LIMIT[card.type],sample=SAMPLE_LIMIT[card.type];
 if(sample&&rows.length>sample){const step=rows.length/sample;return Array.from({length:sample},(_,i)=>rows[Math.floor(i*step)]);}
 if(!limit||rows.length<=limit)return rows;
 let cache=binCache.get(job.results);if(!cache){cache=new Map();binCache.set(job.results,cache);}
 const key=[card.type,card.start,card.end,job.results.length].join('|');if(!cache.has(key))cache.set(key,binRows(rows,limit,job));return cache.get(key);}
function metric(row,job){return job.config.mode==='ordinal'?row.score:row.certainty*100;}
function labelColor(index,list,total){return list[Math.round(index*(list.length-1)/Math.max(1,total-1))];}
const paletteOf=key=>PALETTES[key]||PALETTES.aurora;
function categorySet(key,mode='dark'){const p=paletteOf(key);return [...(mode==='light'?p.lightCategories:p.categories)];}
function rampSet(key,mode='dark'){const p=paletteOf(key);return [...(mode==='light'?p.lightRamp:p.ramp)];}
const hexToLab=hex=>{const [r,g,b]=[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}),l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];};
const labToHex=([L,a,b])=>{const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;return '#'+[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(v=>{const c=Math.max(0,Math.min(1,v));return Math.round((c<=.0031308?c*12.92:1.055*c**(1/2.4)-.055)*255).toString(16).padStart(2,'0');}).join('').toUpperCase();};
/* A color from an ordered ramp: t runs from the weakest level (0) to the strongest (1). */
function rampAt(list,t){const p=Math.max(0,Math.min(1,t))*(list.length-1),i=Math.min(list.length-2,Math.floor(p)),f=p-i,a=hexToLab(list[i]),b=hexToLab(list[i+1]);return labToHex(a.map((v,k)=>v+(b[k]-v)*f));}
/* One palette position per category. A category keeps its color when others are reordered or removed. */
function categoryIndices(options){const used=new Set(),kept=options.map(o=>{const n=o.colorIndex;if(Number.isInteger(n)&&n>=0&&n<20&&!used.has(n)){used.add(n);return n;}return null;});let next=0;return kept.map(n=>{if(n!==null)return n;while(used.has(next))next++;used.add(next);return next;});}
/* Categories get distinct colors; ordered levels step along the palette's ramp. */
function tagsOf(row,job){const cut=job.tag_cutoffs||{};return row.probabilities.flatMap((p,i)=>p>=(cut[job.config.options[i].label]??.5)?[i]:[]);}
function optionColors(cfg,key,mode='dark',reverse=false){const k=cfg.options.length;if(cfg.mode!=='ordinal'){const set=categorySet(key,mode);return categoryIndices(cfg.options).map(i=>set[i]);}const ramp=rampSet(key,mode);if(reverse)ramp.reverse();return cfg.options.map((_,i)=>rampAt(ramp,k>1?i/(k-1):1));}
function previewColors(key,mode,kind){if(paletteOf(key).group==='judy')return swatches(key,mode);return kind!=='ordinal'?categorySet(key,mode).slice(0,7):rampSet(key,mode);}
/* --- What a card plots, along what, and what its items are called ------------------------------------------- */
const MEASURED=['area','radial','ridge','distribution','scatter','ranked','delta','cumulative'];
const SEQUENCE=['area','stream','delta','overlay'];
const CATEGORY_X=['timeline','ribbon','tagtrack','heatmap'];
const NOTE_TYPES=['area','stream','delta','overlay','timeline','ribbon','tagtrack'];
const LABEL_MEASURE=['area','delta','ranked'];
const META=new WeakMap(),commonCache=new WeakMap(),fieldCache=new WeakMap();
const fmtNum=v=>Math.abs(v)>=1000?Math.round(v).toLocaleString('en-US'):String(Math.round(v*10)/10);
const fmtDate=sec=>new Date(sec*1000).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function mix(a,b,k){const p=h=>[1,3,5].map(i=>parseInt(String(h).slice(i,i+2),16));const x=p(a),y=p(b);if(x.some(Number.isNaN)||y.some(Number.isNaN))return a;return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*k).toString(16).padStart(2,'0')).join('').toUpperCase();}
/* Short chart names for labels, set once for the whole workspace. The rubric keeps the full names. */
function labelNames(cfg,global){const own=global?.labelNames||{};return cfg.options.map(o=>String(own[o.label]||o.label));}
function commonLabel(job){let hit=commonCache.get(job.results);if(hit===undefined){const counts=Array(job.config.options.length).fill(0);for(const r of job.results)counts[r.label_index]=(counts[r.label_index]||0)+1;hit=Math.max(0,counts.indexOf(Math.max(...counts)));commonCache.set(job.results,hit);}return hit;}
/* Ranked rubrics plot the score. Category rubrics plot how sure the model was, or, on charts that follow one quantity
   through the items, the probability of the label that wins most often, since certainty jumps whenever the label changes. */
function measureKey(card,job){const cfg=job.config,ordinal=cfg.mode==='ordinal';let m=card.measure||'auto';const hit=/^label:(\d+)$/.exec(m);if(hit&&+hit[1]>=cfg.options.length)m='auto';if(m==='score'&&!ordinal)m='auto';if(m==='auto')m=ordinal?'score':LABEL_MEASURE.includes(card.type)?'label:'+commonLabel(job):'certainty';return m;}
function measure(card,job){const key=measureKey(card,job),names=labelNames(job.config,api.global),hit=/^label:(\d+)$/.exec(key);
 if(key==='score')return {key,name:'Score',lower:'score',short:'score',axis:'Score (0–100)',unit:'',of:r=>r.score??r.certainty*100};
 if(hit){const j=+hit[1];return {key,label:j,name:names[j]+' probability',lower:names[j]+' probability',short:'probability',axis:names[j]+' probability %',unit:'%',of:r=>(r.probabilities?.[j]||0)*100};}
 return {key,name:'Certainty',lower:'certainty',short:'certainty',axis:'Certainty %',unit:'%',of:r=>r.certainty*100};}
const recordOf=chunk=>chunk?.records?.[0]?.fields||null;
function parseField(v){if(v===null||v===undefined||v==='')return null;if(typeof v==='number')return Number.isFinite(v)?{num:v}:null;const s=String(v).trim();if(/^-?\d+(\.\d+)?$/.test(s))return {num:+s};if(/\d{4}/.test(s)||/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(s)){const ms=Date.parse(s);if(!Number.isNaN(ms))return {time:ms};}return {text:s};}
/* The fields of a data source, and which of them hold dates, numbers or names. */
function fieldsOf(job){let hit=fieldCache.get(job.chunks);if(!hit){const first=job.chunks.find(c=>recordOf(c)),names=first?Object.keys(recordOf(first)):[],step=Math.max(1,Math.floor(job.chunks.length/40)),sample=job.chunks.filter((_,i)=>i%step===0).slice(0,40),kinds={};
  for(const name of names){const parsed=sample.map(c=>parseField(recordOf(c)?.[name])).filter(Boolean),share=k=>parsed.length?parsed.filter(p=>p[k]!==undefined).length/parsed.length:0;kinds[name]=share('time')>=.8?'time':share('num')>=.8?'num':'text';}
  const dateName=names.find(n=>kinds[n]==='time'&&/date|time|day|issued|published|when/i.test(n))||names.find(n=>kinds[n]==='time')||names.find(n=>kinds[n]==='num'&&/^\s*(year|date)\s*$/i.test(n))||null;
  const nameField=names.find(n=>kinds[n]==='text'&&/title|headline|newspaper|paper|publication|name/i.test(n))||null;
  hit={names,kinds,dateName,nameField};fieldCache.set(job.chunks,hit);}return hit;}
function xKey(card,job){let m=card.xMode||'auto';const first=job.chunks[0]||{},f=fieldsOf(job);if(m.startsWith('field:')&&!['time','num'].includes(f.kinds[m.slice(6)]))m='auto';if(m==='time'&&first.timestamp===undefined)m='auto';
 if(m==='auto')m=first.timestamp!==undefined?'time':f.dateName?'field:'+f.dateName:first.image?'item':'position';return m;}
/* The horizontal axis of charts that follow the items in order: place in the source, item number, time, or a field. */
function xAxisOf(card,job){const key=xKey(card,job),chunks=job.chunks;
 if(key==='time'){const last=chunks.at(-1)?.timestamp||0;return {key,type:'value',name:'Time (s)',at:i=>chunks[i]?.timestamp??null,min:0,max:Math.max(1,Math.ceil(last)),format:v=>fmtNum(v)};}
 if(key==='item')return {key,type:'value',name:'Item',at:i=>i+1,min:1,max:Math.max(2,chunks.length),format:v=>fmtNum(v)};
 if(key.startsWith('field:')){const name=key.slice(6),kind=fieldsOf(job).kinds[name],at=i=>{const p=parseField(recordOf(chunks[i])?.[name]);return p?(kind==='time'?p.time:p.num)??null:null;};
  if(kind==='time')return {key,type:'time',name,at,min:'dataMin',max:'dataMax',sorted:true};
  return {key,type:'value',name,at,min:'dataMin',max:'dataMax',sorted:true,format:v=>String(Math.round(v*100)/100)};}
 return {key:'position',type:'value',name:'Position in source %',at:i=>chunks[i]?.position??0,min:0,max:100,format:v=>fmtNum(v)};}
const xAt=(card,job,index)=>xAxisOf(card,job).at(index);
function firstWords(text,count=6){const w=String(text||'').replace(/\s+/g,' ').trim().split(' ').filter(Boolean);return w.slice(0,count).join(' ')+(w.length>count?'…':'');}
function itemNameKey(card,job){let m=card.itemNames||'auto';const f=fieldsOf(job),first=job.chunks[0]||{};if(m.startsWith('field:')&&!f.names.includes(m.slice(6)))m='auto';if(m==='words'&&first.text===undefined)m='auto';
 if(m==='auto')m=first.timestamp!==undefined||first.image||first.audio?'number':f.nameField?'field:'+f.nameField:f.dateName?'field:'+f.dateName:first.text!==undefined?'words':'number';return m;}
/* What an item is called on a chart: its number, plus a date, a name or its first words when there are any. */
function itemName(card,job,index){const key=itemNameKey(card,job),chunk=job.chunks[index]||{},num='#'+(index+1);
 if(chunk.timestamp!==undefined)return num+' · '+chunk.timestamp.toFixed(1)+' s';
 if(key==='words'&&chunk.text)return num+' · '+firstWords(chunk.text);
 if(key.startsWith('field:')){const v=recordOf(chunk)?.[key.slice(6)];if(v!==undefined&&v!==null&&v!=='')return num+' · '+String(v).slice(0,60);}
 return num;}
/* Run names that tell runs apart: the model, then the rubric, its version and when it ran when models repeat. */
function runNames(columns){const plain=columns.map(r=>{let s=r.model_name||r.model||'Run';const same=columns.filter(c=>(c.model_name||c.model)===(r.model_name||r.model));if(same.length>1){if(new Set(same.map(c=>c.rubric)).size>1)s+=' · '+r.rubric;if(new Set(same.map(c=>c.version)).size>1&&r.version)s+=' v'+r.version;}return s;});
 return plain.map((s,i)=>{const twin=plain.filter(x=>x===s).length>1;return `R${i+1} ${s}${twin&&columns[i].created?' · '+fmtDate(columns[i].created):''}`;});}
/* Rolling means turn on by themselves once a sequence has more items than can be told apart. */
function windowOf(card,n){const own=card.smoothing;if(own!==undefined&&own!=='auto'&&+own>0)return Math.round(+own);if(card.window>1)return card.window;return n>160?(Math.max(3,Math.round(n/60))|1):1;}
function rolling(values,win){if(win<=1)return values;const h=Math.floor(win/2),sum=[0],count=[0];for(const v of values){const ok=v!==null&&v!==undefined&&!Number.isNaN(v);sum.push(sum.at(-1)+(ok?v:0));count.push(count.at(-1)+(ok?1:0));}
 return values.map((v,i)=>{if(v===null||v===undefined)return null;const a=Math.max(0,i-h),b=Math.min(values.length,i+h+1),c=count[b]-count[a];return c?(sum[b]-sum[a])/c:null;});}
function niceCeil(v){const steps=[1,2,2.5,5,10];const p=10**Math.floor(Math.log10(Math.max(1e-9,v)));for(const s of steps)if(s*p>=v)return s*p;return 10*p;}
function sourceNote(card,job){const cfg=job.config,n=rowsFor(card,job).length;return [job.model_name||cfg.model,(cfg.name||'')+(cfg.rubric_version?' v'+cfg.rubric_version:''),n.toLocaleString('en-US')+' items',job.document_name].filter(Boolean).join(' · ');}
function describe(card,job){if(card.caption)return card.caption;const base=TYPES[card.type]?.description||'';if(!job?.config||!MEASURED.includes(card.type))return base;const M=measure(card,job),w=windowOf(card,rowsFor(card,job).length);
 const text={area:`${M.name} through the source`,radial:`Items clockwise · distance from the centre = ${M.lower}`,ridge:`${M.name} within each winning label`,distribution:`Items per ${M.lower} interval`,scatter:job.config.mode==='ordinal'?`${M.name} against certainty`:`${M.name} for each winning label`,ranked:`Items with the ${card.sort==='ascending'?'lowest':'highest'} ${M.lower}`,delta:`Change in ${M.lower} from one item to the next`,cumulative:`Share of items at or below each ${M.lower}`}[card.type]||base;
 return w>1&&['area','delta'].includes(card.type)?text+` · rolling mean of ${w} items`:text;}
/* A dashed line at the selected item, on charts that run through the items in order. */
function focusMark(card,job){const index=api.focus;if(index===null||index===undefined)return {data:[]};let x;
 if(CATEGORY_X.includes(card.type)){const at=plotRows(card,job).findIndex(r=>r._bin?index>=r._bin.from&&index<=r._bin.to:r.index===index);if(at<0)return {data:[]};x=at;}else{x=xAt(card,job,index);if(x===null||x===undefined)return {data:[]};}
 return {silent:true,symbol:'none',animation:false,label:{show:false},lineStyle:{color:theme(card,api.global).text,width:1.5,type:'dashed',opacity:.75},data:[{xAxis:x}]};}
/* Notes on the chart: a line at one item or a shaded span between two, with a short text. */
function notesFor(card,job,t){const marks=(card.marks||[]).filter(m=>+m.from>=1);if(!marks.length||!NOTE_TYPES.includes(card.type))return null;const category=CATEGORY_X.includes(card.type),rows=category?plotRows(card,job):null,X=category?null:xAxisOf(card,job);
 const pos=i=>{if(category){const at=rows.findIndex(r=>r._bin?i>=r._bin.from&&i<=r._bin.to:r.index===i);return at<0?null:at;}const v=X.at(i);return v===undefined?null:v;};
 const lines=[],areas=[];for(const m of marks){const a=pos(+m.from-1),b=+m.to>+m.from?pos(+m.to-1):null,text=String(m.text||'').slice(0,60),label={show:!!text,formatter:()=>text,color:t.text,fontFamily:'Manrope',fontSize:11,fontWeight:600};if(a===null)continue;
  if(b!==null)areas.push([{xAxis:a,label:{...label,position:'insideTopLeft',overflow:'none',offset:[2,2]}},{xAxis:b}]);else lines.push({xAxis:a,label:{...label,position:'insideEndTop'}});}
 if(!lines.length&&!areas.length)return null;
 return {id:'judy-notes',type:'line',data:[],silent:true,showSymbol:false,tooltip:{show:false},markLine:lines.length?{symbol:'none',silent:true,animation:false,lineStyle:{color:t.text,type:'dotted',width:1.3,opacity:.85},data:lines}:undefined,markArea:areas.length?{silent:true,animation:false,itemStyle:{color:alpha(t.muted,.16)},data:areas}:undefined};}
function secondOf(r){let b=-1;r.probabilities.forEach((p,i)=>{if(i!==r.label_index&&(b<0||p>r.probabilities[b]))b=i;});return b;}
/* The column Labels by column groups on: the one chosen, else the first text column with a handful of repeating values. */
function groupField(card,job){const f=fieldsOf(job);if(card.groupBy&&f.names.includes(card.groupBy))return card.groupBy;const distinct=n=>new Set(job.chunks.map(c=>recordOf(c)?.[n]).filter(v=>v!==undefined&&v!==null&&String(v).trim()!=='')).size;return f.names.find(n=>f.kinds[n]==='text'&&distinct(n)>=2&&distinct(n)<=Math.max(2,Math.min(40,job.chunks.length/2)))||f.names.find(n=>distinct(n)>=2&&distinct(n)<job.chunks.length)||null;}
function orderOf(list,counts,names,mode,fallback='rubric'){const m=mode&&mode!=='auto'?mode:fallback,out=[...list];if(m==='count')out.sort((a,b)=>counts[b]-counts[a]);else if(m==='name')out.sort((a,b)=>names[a].localeCompare(names[b]));return out;}
const plotted=new Map();
function make(card,job,global,exporting=false){api.global=global;
 const cfg=job.config,k=cfg.options.length,ordinal=cfg.mode==='ordinal',t=theme(card,global),cs=colors(card,global);
 const paletteKey=card.palette==='global'?global.palette:card.palette,themeMode=t.light?'light':'dark',optionCols=optionColors(cfg,paletteKey,themeMode,card.reverse);
 const ramp=rampSet(paletteKey,themeMode),strong=strongStep(ramp,t.bg);if(card.reverse)ramp.reverse();
 const rows=plotRows(card,job),n=rows.length,names=labelNames(cfg,global),every=rows.some(r=>r._bin)?rowsFor(card,job):rows;
 const hidden=new Set(card.hiddenLabels||[]),visible=names.map((_,j)=>j).filter(j=>!hidden.has(cfg.options[j]?.label));
 const focus=card.highlight?cfg.options.findIndex(o=>o.label===card.highlight):-1,dim=mix(t.muted,t.bg,.5),col=j=>focus>=0&&j!==focus?dim:optionCols[j];
 const wins=Array(k).fill(0);for(const r of every)wins[r.label_index]++;
 const M=measure(card,job),vals=rows.map(M.of),font=Math.max(11,card.fontSize||12),X=SEQUENCE.includes(card.type)?xAxisOf(card,job):null,win=windowOf(card,n),axesOn=card.axes!==false;
 const meta={t,font,legend:null,yCat:null,xCat:null,ranked:false,polar:false,note:sourceNote(card,job),type:card.type,valueRight:0,valueTop:false};
 const gradient=(color,opacity=card.fill)=>new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:alpha(color,opacity)},{offset:1,color:alpha(color,0)}]);
 const axis=(type,name='')=>({type,name:axesOn?name:'',nameLocation:'middle',nameTextStyle:{fontFamily:'Manrope',fontSize:font-1,color:t.muted},axisLabel:{show:axesOn,color:t.muted,fontFamily:'Manrope',fontSize:font-1,hideOverlap:true,margin:10},axisLine:{show:false},axisTick:{show:false},splitLine:{show:!!card.grid,lineStyle:{color:t.grid,type:'dashed'}}});
 const option={backgroundColor:t.bg,animation:!exporting&&!(typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion:reduce)').matches),animationDuration:0,animationDurationUpdate:0,textStyle:{fontFamily:'Manrope',color:t.text,fontSize:font},color:cs,grid:{left:20,right:20,top:16,bottom:20},tooltip:{show:true,showContent:false,trigger:'item'},series:[]};
 const yValue=(name,values=[])=>{const a={...axis('value',card.yTitle||name)};const clean=values.filter(v=>v!==null&&v!==undefined);if(card.yRange==='fit'&&clean.length){const lo=Math.min(...clean),hi=Math.max(...clean),pad=Math.max(2,(hi-lo)*.12);a.min=Math.max(0,Math.floor((lo-pad)/5)*5);a.max=Math.min(100,Math.ceil((hi+pad)/5)*5);}else{a.min=0;a.max=100;a.interval=25;}return a;};
 const xSeq=()=>{const a={...axis(X.type,card.xTitle||X.name),min:X.min,max:X.max};if(X.type==='value'&&X.min===0&&X.max===100)a.interval=25;if(X.format)a.axisLabel.formatter=X.format;return a;};
 const ordered=values=>{const p=rows.map((r,i)=>({value:[X.at(r.index),values[i]],_row:r})).filter(d=>d.value[0]!==null&&d.value[0]!==undefined);if(X.sorted)p.sort((a,b)=>a.value[0]-b.value[0]);return p;};
 const itemAxis=(name='Item')=>{const stamps=job.chunks[0]?.timestamp!==undefined;return {type:'category',name:axesOn?(card.xTitle||(stamps?'Time (s)':name)):'',nameLocation:'middle',nameTextStyle:{fontFamily:'Manrope',fontSize:font-1,color:t.muted},data:rows.map(r=>stamps?job.chunks[r.index].timestamp.toFixed(1):r._bin?`${r._bin.from+1}–${r._bin.to+1}`:String(r.index+1)),show:axesOn,axisLine:{show:false},axisTick:{show:false},axisLabel:{show:axesOn,color:t.muted,fontFamily:'Manrope',fontSize:font-1,interval:Math.max(0,Math.ceil(n/6)-1),hideOverlap:true,margin:10},splitArea:{show:false},splitLine:{show:false}};};
 const legendOf=list=>list.map(j=>({name:names[j],color:col(j)}));
 const store=new Map();
 if(card.type==='area'){
  const pts=ordered(vals),ys=rolling(pts.map(p=>p.value[1]),win),lineColor=M.label!==undefined?optionCols[M.label]:strong;pts.forEach((p,i)=>store.set(p._row.index,ys[i]));
  option.xAxis=xSeq();option.yAxis=yValue(M.axis+(win>1?` · mean of ${win}`:''),card.yRange==='fit'?ys:[]);
  option.series=[{name:M.name,type:'line',data:pts.map((p,i)=>({...p,value:[p.value[0],ys[i]]})),smooth:card.smooth,showSymbol:!!card.valueLabels&&n<=60,symbolSize:card.pointSize,lineStyle:{width:card.lineWidth,color:lineColor},itemStyle:{color:lineColor},areaStyle:{color:gradient(lineColor)},z:3,label:{show:!!card.valueLabels&&n<=60,formatter:p=>p.value[1].toFixed(0),fontSize:font-1,color:t.text},markLine:card.showThreshold?{symbol:'none',silent:true,label:{formatter:String(card.threshold),fontSize:font-1,color:t.muted},lineStyle:{color:t.muted,type:'dashed'},data:[{yAxis:card.threshold}]}:undefined}];
  const dot=n>400?Math.max(2,card.pointSize*.6):card.pointSize;
  option.series.push(...visible.map(j=>({name:names[j],type:'scatter',data:pts.filter(p=>p._row.label_index===j),symbolSize:dot,itemStyle:{color:col(j),opacity:card.opacity*(win>1?.55:1)},z:2})));
  meta.legend=legendOf(visible);
 }else if(card.type==='radial'){
  meta.polar=true;const data=rows.map((r,i)=>({name:names[r.label_index],value:vals[i],_row:r,itemStyle:{color:col(r.label_index),opacity:card.opacity}}));
  option.polar={radius:['52%','80%'],center:['50%','50%']};option.angleAxis={type:'category',data:rows.map(r=>r._bin?String(r._bin.from+1):String(r.index+1)),startAngle:-card.rotation,clockwise:true,axisLine:{show:false},axisTick:{show:false},axisLabel:{show:axesOn,color:t.muted,fontFamily:'Manrope',fontSize:Math.max(10,font-2),interval:Math.max(0,Math.ceil(n/8)-1),margin:6}};option.radiusAxis={min:0,max:100,axisLine:{show:false},axisTick:{show:false},axisLabel:{show:false},splitLine:{show:!!card.grid,lineStyle:{color:t.grid}}};
  option.series=visible.map(j=>({name:names[j],type:'bar',coordinateSystem:'polar',data:data.map((d,i)=>({...d,value:rows[i].label_index===j?d.value:null})),barGap:'-100%',barCategoryGap:card.gap+'%',roundCap:true,itemStyle:{color:col(j)}}));
  const mean=every.length?every.reduce((a,r)=>a+M.of(r),0)/every.length:0;meta.center=[mean.toFixed(1),'Mean '+M.short];meta.legend=legendOf(visible);
 }else if(card.type==='stream'){
  const base=ordered(vals);option.xAxis=xSeq();option.yAxis=yValue('Probability %');
  option.series=visible.map(j=>{const ys=rolling(base.map(p=>p._row.probabilities[j]*100),win);return {name:names[j],type:'line',stack:'probability',symbol:'none',smooth:card.smooth,lineStyle:{width:.5,color:col(j)},itemStyle:{color:col(j)},areaStyle:{color:col(j),opacity:card.opacity},data:base.map((p,i)=>({value:[p.value[0],ys[i]],_row:p._row}))};});
  if(win>1)option.yAxis.name=axesOn?(card.yTitle||`Probability % · mean of ${win}`):'';meta.legend=legendOf(visible);
 }else if(card.type==='heatmap'){
  const order=orderOf(visible,wins,names,card.order),thin=n>60;option.xAxis=itemAxis();option.yAxis={...axis('category',''),data:order.map(j=>names[j]),inverse:true};meta.yCat=order.map(j=>names[j]);
  option.series=[{type:'heatmap',progressive:0,data:rows.flatMap((r,i)=>order.map((j,y)=>({value:[i,y,r.probabilities[j]],_row:r,_label:j,itemStyle:{color:alpha(strong,.06+r.probabilities[j]*.94),borderWidth:thin?0:card.gap/3,borderColor:t.bg,borderRadius:thin?0:card.gap}}))),label:{show:!!card.valueLabels&&n<=40,formatter:p=>Math.round(p.value[2]*100),fontSize:font-2,color:t.text}}];
  if(card.legend!==false)option.visualMap={show:true,type:'continuous',min:0,max:1,dimension:2,orient:'horizontal',left:'center',bottom:5,itemWidth:8,itemHeight:110,calculable:false,text:['100%','0%  probability'],textGap:8,textStyle:{fontFamily:'Manrope',fontSize:Math.max(10,font-2),color:t.muted},inRange:{color:[alpha(strong,.12),strong]},showLabel:false};meta.scale=card.legend!==false;
 }else if(card.type==='ridge'){
  const order=orderOf(visible,wins,names,card.order),bins=card.bins,hist=Array.from({length:k},()=>Array(bins).fill(0));rows.forEach((r,i)=>hist[r.label_index][Math.min(bins-1,Math.floor(vals[i]/100*bins))]++);const max=Math.max(1,...hist.flat());
  option.xAxis={...axis('value',card.xTitle||M.axis),min:0,max:100,interval:25};option.yAxis={...axis('category',card.yTitle||''),data:order.map(j=>names[j]),inverse:true,boundaryGap:true};meta.yCat=order.map(j=>names[j]);
  option.series=order.map((j,y)=>({name:names[j],type:'custom',data:[{value:[y,j],_label:j}],renderItem:(params,api2)=>{const lane=api2.value(0),label=api2.value(1),baseline=api2.coord([0,lane])[1]+api2.size([0,1])[1]*.38,amplitude=api2.size([0,1])[1]*.85;const points=[[api2.coord([0,lane])[0],baseline]];hist[label].forEach((count,b)=>points.push([api2.coord([(b+.5)*100/bins,lane])[0],baseline-count/max*amplitude]));points.push([api2.coord([100,lane])[0],baseline]);return {type:'polygon',shape:{points},style:{fill:gradient(col(label),.65),stroke:col(label),lineWidth:Math.max(1,card.lineWidth/2),opacity:card.opacity}};},tooltip:{show:false}}));
 }else if(card.type==='distribution'){
  const bins=card.bins,single=M.label!==undefined?optionCols[M.label]:strong,hist=Array.from({length:bins},(_,i)=>({name:`${Math.round(i*100/bins)}–${Math.round((i+1)*100/bins)}`,value:0,itemStyle:{color:M.key==='score'?rampAt(ramp,bins>1?i/(bins-1):1):single,borderRadius:[4,4,0,0]}}));vals.forEach(v=>hist[Math.min(bins-1,Math.max(0,Math.floor(v/100*bins)))].value++);
  option.xAxis={...axis('category',card.xTitle||M.axis),data:hist.map(h=>h.name)};option.xAxis.axisLabel.interval=Math.max(0,Math.ceil(bins/5)-1);option.yAxis={...axis('value',card.yTitle||'Items'),minInterval:1};option.series=[{type:'bar',data:hist,barCategoryGap:card.gap*2+'%',itemStyle:{opacity:card.opacity},label:{show:!!card.valueLabels,position:'top',color:t.text,fontSize:font-1}}];meta.valueTop=!!card.valueLabels;
 }else if(card.type==='scatter'){
  const ring={borderColor:t.bg,borderWidth:1};
  if(ordinal){option.xAxis={...axis('value',card.xTitle||M.axis),min:0,max:100,interval:25};option.yAxis={...axis('value',card.yTitle||'Certainty %'),min:0,max:100,interval:25};option.series=visible.map(j=>({name:names[j],type:'scatter',symbolSize:card.pointSize*1.6,data:rows.map((r,i)=>({value:[vals[i],r.certainty*100],_row:r})).filter(p=>p._row.label_index===j),itemStyle:{color:col(j),opacity:card.opacity,...ring}}));meta.legend=legendOf(visible);}
  else{const order=orderOf(visible,wins,names,card.order),lane=new Map(order.map((j,y)=>[j,y])),jitter=i=>(((i*2654435761)>>>0)%1000/1000-.5)*.56;
   option.xAxis={...axis('value',card.xTitle||M.axis),min:0,max:100,interval:25};option.yAxis={...axis('value',card.yTitle||''),min:-.5,max:order.length-.5,interval:1,inverse:true};option.yAxis.axisLabel.formatter=v=>Number.isInteger(v)&&order[v]!==undefined?names[order[v]]:'';option.yAxis.axisLabel.customValues=order.map((_,y)=>y);option.yAxis.axisTick={show:false,customValues:order.map((_,y)=>y)};option.yAxis.axisLabel.hideOverlap=false;meta.yCat=order.map(j=>names[j]);
   option.series=order.map(j=>({name:names[j],type:'scatter',symbolSize:card.pointSize*1.6,data:rows.map((r,i)=>({value:[vals[i],lane.get(j)+jitter(r.index)],_row:r})).filter(p=>p._row.label_index===j),itemStyle:{color:col(j),opacity:card.opacity,...ring}}));}
  if(card.valueLabels)option.series.forEach(s=>s.label={show:true,formatter:p=>'#'+(p.data._row.index+1),position:'top',color:t.text,fontSize:font-2});
 }else if(card.type==='ranked'){
  let sorted=rows.map((r,i)=>({r,value:vals[i]})).filter(p=>!hidden.has(cfg.options[p.r.label_index]?.label));if(card.sort!=='sequence')sorted.sort((a,b)=>card.sort==='ascending'?a.value-b.value:b.value-a.value);sorted=sorted.slice(0,card.maxItems);
  const top=card.yRange==='fit'?null:100;option.xAxis={...axis('value',card.xTitle||M.axis),min:card.yRange==='fit'?Math.max(0,Math.floor(Math.min(...sorted.map(p=>p.value),100)/5)*5-5):0,max:top??Math.min(100,Math.ceil(Math.max(...sorted.map(p=>p.value),0)/5)*5+5)};if(top)option.xAxis.interval=25;
  const names2=sorted.map(p=>itemName(card,job,p.r.index));option.yAxis={...axis('category',card.yTitle||''),data:names2,inverse:true};option.yAxis.axisLabel.hideOverlap=false;meta.yCat=names2;meta.ranked=true;
  option.series=[{type:'bar',data:sorted.map(p=>({value:p.value,_row:p.r,itemStyle:{color:alpha(col(p.r.label_index),.55),borderRadius:4}})),barWidth:Math.max(2,card.lineWidth),z:1,silent:false}];
  const used=visible.filter(j=>sorted.some(p=>p.r.label_index===j));option.series.push(...used.map(j=>({name:names[j],type:'scatter',data:sorted.map((p,i)=>({value:[p.value,i],_row:p.r})).filter(p=>p._row.label_index===j),symbolSize:card.pointSize*1.6,itemStyle:{color:col(j)},label:{show:!!card.valueLabels,position:'right',formatter:p=>p.value[0].toFixed(0),fontSize:font-1,color:t.text},z:3})));
  meta.legend=legendOf(used);meta.valueRight=card.valueLabels?28:0;
 }else if(card.type==='delta'){
  const pts=ordered(vals),ys=rolling(pts.map(p=>p.value[1]),win),diffs=pts.slice(1).map((p,i)=>({value:[p.value[0],ys[i+1]-ys[i]],_row:p._row}));diffs.forEach(d=>store.set(d._row.index,d.value[1]));
  let up,down,upName,downName;const quiet=mix(t.muted,t.bg,.2);
  if(M.key==='score'){up=optionCols[k-1];down=optionCols[0];upName='Toward '+names[k-1];downName='Toward '+names[0];if(up===down)down=quiet;}
  else if(M.label!==undefined){up=optionCols[M.label];down=quiet;upName='More '+names[M.label];downName='Less '+names[M.label];}
  else{up=strong;down=quiet;upName='More certain';downName='Less certain';}
  const top=niceCeil(Math.max(1,...diffs.map(d=>Math.abs(d.value[1])))*1.08);
  option.xAxis=xSeq();option.yAxis={...axis('value',card.yTitle||('Change in '+M.lower+(win>1?` · mean of ${win}`:''))),min:-top,max:top,interval:top/2};
  const bar=(name,color,keep,radius)=>({name,type:'bar',barMaxWidth:28,barGap:'-100%',data:diffs.filter(keep).map(d=>({...d,itemStyle:{color,opacity:card.opacity,borderRadius:radius}})),label:{show:!!card.valueLabels&&n<=60,position:'top',formatter:p=>(p.value[1]>0?'+':'')+p.value[1].toFixed(0),fontSize:font-1,color:t.muted}});
  option.series=[bar(upName,up,d=>d.value[1]>=0,[3,3,0,0]),bar(downName,down,d=>d.value[1]<0,[0,0,3,3])];option.series[0].markLine={symbol:'none',silent:true,label:{show:false},lineStyle:{color:alpha(t.muted,.5),type:'solid'},data:[{yAxis:0}]};
  meta.legend=[{name:upName,color:up},{name:downName,color:down}];
 }else if(card.type==='cumulative'){
  const sorted=vals.slice().sort((a,b)=>a-b),lineColor=M.label!==undefined?optionCols[M.label]:strong;option.xAxis={...axis('value',card.xTitle||M.axis),min:0,max:100,interval:25};option.yAxis={...axis('value',card.yTitle||'Items at or below %'),min:0,max:100,interval:25};
  option.series=[{type:'line',step:'end',symbol:'none',lineStyle:{width:card.lineWidth,color:lineColor},areaStyle:{color:gradient(lineColor,card.fill)},data:[[0,0],...sorted.map((v,i)=>[v,(i+1)/n*100]),[100,100]]}];
 }else if(card.type==='transitions'){
  const counts=Array(k).fill(0),edges={};rows.forEach(r=>counts[r.label_index]++);for(let i=1;i<n;i++){const a=rows[i-1].label_index,b=rows[i].label_index;if(a!==b&&visible.includes(a)&&visible.includes(b)){const key=a+':'+b;edges[key]=(edges[key]||0)+1;}}
  option.series=[{type:'graph',layout:'circular',circular:{rotateLabel:false},left:40,right:40,top:30,bottom:30,roam:false,categories:visible.map(j=>({name:names[j],itemStyle:{color:col(j)}})),data:visible.map((j,c)=>({id:String(j),name:names[j],category:c,value:counts[j],symbolSize:14+Math.sqrt(counts[j]/Math.max(1,n))*42,itemStyle:{color:col(j)},label:{show:!!card.labels,color:t.text,fontFamily:'Manrope',fontSize:font-1,position:'bottom',width:110,overflow:'break',lineHeight:Math.round((font-1)*1.25)}})),links:Object.entries(edges).map(([key,value])=>{const [a,b]=key.split(':');return {source:a,target:b,value,lineStyle:{color:col(+a),width:1+Math.sqrt(value)*card.lineWidth/2,opacity:card.opacity*.6,curveness:.23}};}),edgeSymbol:['none','arrow'],edgeSymbolSize:6,lineStyle:{curveness:.23},emphasis:{focus:'adjacency'}}];
  meta.legend=legendOf(visible);meta.graph=true;
 }else if(card.type==='timeline'){
  const audio=job.chunks.some(c=>c.peaks?.length),level=r=>{const peaks=job.chunks[r.index].peaks;return peaks?.length?Math.max(10,Math.min(100,peaks.reduce((a,b)=>a+b,0)/peaks.length*1.7)):Math.max(10,M.of(r));};
  option.xAxis=itemAxis();option.yAxis={...axis('value',card.yTitle||(audio?'Loudness':M.axis)),min:0,max:100,interval:50};
  option.series=visible.map(j=>({name:names[j],type:'bar',stack:'items',barCategoryGap:n>220?0:'16%',data:rows.map(r=>r.label_index===j?{value:level(r),_row:r,itemStyle:{color:col(j),borderRadius:n>120?0:2,opacity:card.opacity}}:null),itemStyle:{color:col(j)}}));meta.legend=legendOf(visible);
 }else if(card.type==='ribbon'||card.type==='overlay'){
  const held=card.compareData||compareStore.get(card.id),columns=held?.base===job.id?held.columns:[],place=new Map((held?.items||[]).map((v,i)=>[v,i])),runs=runNames(columns);
  const tone=run=>optionColors({mode:run.mode,options:run.options},paletteKey,themeMode,false),lines=categorySet(paletteKey,themeMode);
  if(columns.length<2)option.graphic=[{type:'text',left:'center',top:'middle',style:{text:held?'Judge this source with another model or rubric to compare it here':'Loading other runs…',fill:t.muted,font:'12px Manrope'}}];
  if(card.type==='ribbon'){
   option.xAxis=itemAxis();option.yAxis={type:'category',inverse:true,data:runs,axisLine:{show:false},axisTick:{show:false},axisLabel:{show:axesOn,color:t.muted,fontFamily:'Manrope',fontSize:font-1,margin:10}};meta.yCat=runs;
   option.series=columns.length<2?[]:[{type:'heatmap',progressive:0,data:columns.flatMap((run,y)=>{const colors=tone(run);return rows.flatMap((r,x)=>{const cell=held.series[run.id]?.[place.get(r.index)];return cell?[{value:[x,y,cell.index],_row:r,_run:y,itemStyle:{color:colors[cell.index],borderWidth:n>160?0:1,borderColor:t.bg,opacity:.45+cell.certainty*.55}}]:[];});})}];
   const seen=new Map();for(const run of columns){const colors=tone(run);(run.labels||[]).forEach((label,j)=>{const shown=(global?.labelNames||{})[label]||label;if(!seen.has(shown))seen.set(shown,colors[j]);});}
   if(columns.length>1)meta.legend=[...seen].slice(0,20).map(([name,color])=>({name,color}));
  }else{
   option.xAxis=xSeq();const kinds=new Set(columns.map(c=>c.mode==='ordinal'?'score':'certainty'));
   option.series=columns.length<2?[]:columns.map((run,i)=>{const pts=ordered(rows.map(r=>{const cell=held.series[run.id]?.[place.get(r.index)];return cell?(cell.score??cell.certainty*100):null;}));const ys=rolling(pts.map(p=>p.value[1]),win);return {name:runs[i],type:'line',showSymbol:n<40,symbolSize:card.pointSize,smooth:card.smooth,connectNulls:false,lineStyle:{width:card.lineWidth,color:lines[i%lines.length]},itemStyle:{color:lines[i%lines.length]},data:pts.map((p,x)=>({...p,value:[p.value[0],ys[x]]}))};});
   option.yAxis=yValue((kinds.size>1?'Score or certainty':kinds.has('score')?'Score (0–100)':'Certainty %')+(win>1?` · mean of ${win}`:''),card.yRange==='fit'?option.series.flatMap(s=>s.data.map(d=>d.value[1])):[]);
   if(columns.length>1)meta.legend=runs.map((name,i)=>({name,color:lines[i%lines.length]}));
  }
 }else if(card.type==='tagbars'){
  const totals=names.map((_,i)=>rows.filter(r=>tagsOf(r,job).includes(i)).length),order=orderOf(visible,totals,names,card.order,'count');
  option.xAxis={type:'value',show:false,min:0,max:Math.max(1,...totals)};option.yAxis={...axis('category',''),data:order.map(i=>names[i]),inverse:true};meta.yCat=order.map(i=>names[i]);meta.valueRight=textWidthOf(`${n} · 100%`,font-1)+12;
  option.series=[{type:'bar',barMaxWidth:22,data:order.map(i=>({value:totals[i],itemStyle:{color:col(i),borderRadius:[0,5,5,0],opacity:card.opacity}})),label:{show:true,position:'right',color:t.muted,fontFamily:'Manrope',fontSize:font-1,formatter:p=>`${p.value} · ${Math.round(p.value/Math.max(1,n)*100)}%`}}];
 }else if(card.type==='cooccur'){
  const table=names.map(()=>Array(k).fill(0));rows.forEach(r=>{const on=tagsOf(r,job);on.forEach(a=>on.forEach(b=>table[a][b]++));});const top=Math.max(1,...table.flat()),order=orderOf(visible,names.map((_,i)=>table[i][i]),names,card.order);
  option.xAxis={...axis('category',''),data:order.map(i=>names[i])};option.xAxis.axisLabel.interval=0;option.xAxis.axisLabel.hideOverlap=false;option.yAxis={...axis('category',''),data:order.map(i=>names[i]),inverse:true};option.yAxis.axisLabel.interval=0;meta.yCat=meta.xCat=order.map(i=>names[i]);
  option.series=[{type:'heatmap',progressive:0,data:order.flatMap((a,y)=>order.map((b,x)=>{const v=table[a][b];return {value:[x,y,v],itemStyle:{color:alpha(strong,.06+v/top*.84),borderWidth:2,borderColor:t.bg,borderRadius:4}};})),label:{show:order.length<=12,color:t.text,fontFamily:'Manrope',fontSize:font-2,formatter:p=>p.value[2]||''}}];
 }else if(card.type==='tagtrack'){
  option.xAxis=itemAxis();option.yAxis={type:'category',inverse:true,data:visible.map(j=>names[j]),axisLine:{show:false},axisTick:{show:false},splitLine:{show:true,lineStyle:{color:t.grid}},axisLabel:{show:axesOn,color:t.muted,fontFamily:'Manrope',fontSize:font-1,interval:0,margin:10}};meta.yCat=visible.map(j=>names[j]);const lane=new Map(visible.map((j,y)=>[j,y]));
  option.series=[{type:'heatmap',progressive:0,data:rows.flatMap((r,x)=>tagsOf(r,job).filter(y=>lane.has(y)).map(y=>({value:[x,lane.get(y),r.probabilities[y]],_row:r,_label:y,itemStyle:{color:col(y),opacity:.5+r.probabilities[y]*.5,borderWidth:n>160?0:1,borderColor:t.bg,borderRadius:n>160?0:2}})))}];
 }else if(card.type==='tagcount'){
  const counts=rows.map(r=>tagsOf(r,job).length),most=Math.max(0,...counts),bars=Array.from({length:most+1},(_,i)=>counts.filter(v=>v===i).length);
  option.xAxis={...axis('category',card.xTitle||'Tags on an item'),data:bars.map((_,i)=>String(i))};option.yAxis={...axis('value',card.yTitle||'Items'),minInterval:1};option.series=[{type:'bar',barMaxWidth:44,data:bars.map((value,i)=>({value,itemStyle:{color:rampAt(ramp,most?i/most:1),borderRadius:[5,5,0,0],opacity:card.opacity}})),label:{show:true,position:'top',color:t.muted,fontFamily:'Manrope',fontSize:font-1}}];meta.valueTop=true;
 }else if(card.type==='labelbars'){
  const order=orderOf(visible,wins,names,card.order,'count'),total=every.length;
  option.xAxis={type:'value',show:false,min:0,max:Math.max(1,...wins)};option.yAxis={...axis('category',''),data:order.map(i=>names[i]),inverse:true};option.yAxis.axisLabel.interval=0;meta.yCat=order.map(i=>names[i]);meta.valueRight=textWidthOf(`${total} · 100%`,font-1)+12;
  option.series=[{type:'bar',barMaxWidth:22,data:order.map(i=>({value:wins[i],_label:i,itemStyle:{color:col(i),borderRadius:[0,5,5,0],opacity:card.opacity}})),label:{show:true,position:'right',color:t.muted,fontFamily:'Manrope',fontSize:font-1,formatter:p=>`${p.value} · ${Math.round(p.value/Math.max(1,total)*100)}%`}}];
 }else if(card.type==='runnerup'){
  const table=names.map(()=>Array(k).fill(0));for(const r of every){const b=secondOf(r);if(b>=0)table[r.label_index][b]++;}const top=Math.max(1,...table.flat()),order=orderOf(visible,wins,names,card.order);
  option.xAxis={...axis('category',card.xTitle||'Next choice'),data:order.map(i=>names[i])};option.xAxis.axisLabel.interval=0;option.xAxis.axisLabel.hideOverlap=false;option.yAxis={...axis('category',''),data:order.map(i=>names[i]),inverse:true};option.yAxis.axisLabel.interval=0;meta.yCat=meta.xCat=order.map(i=>names[i]);
  option.series=[{type:'heatmap',progressive:0,data:order.flatMap((a,y)=>order.map((b,x)=>{const v=table[a][b];const share=.06+v/top*.84;return {value:[x,y,v],_label:a,itemStyle:{color:a===b?'transparent':alpha(strong,share),borderWidth:2,borderColor:t.bg,borderRadius:4},label:{color:share>.5?contrastInk(mix(strong,t.bg,1-share)):t.text}};})),label:{show:order.length<=12,color:t.text,fontFamily:'Manrope',fontSize:font-2,formatter:p=>p.value[2]||''}}];
 }else if(card.type==='breakdown'){
  const field=groupField(card,job);
  if(!field){option.graphic=[{type:'text',left:'center',top:'middle',style:{text:'This source has no columns to group by',fill:t.muted,font:'12px Manrope'}}];}
  else{
   const valueOf=r=>{const v=recordOf(job.chunks[r.index])?.[field];return v===undefined||v===null||String(v).trim()===''?'(blank)':String(v).trim();};
   const counts=new Map();for(const r of every){const v=valueOf(r);counts.set(v,(counts.get(v)||0)+1);}
   const most=Math.max(2,card.maxItems||16),sorted=[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)||a.localeCompare(b,undefined,{numeric:true})),keep=new Set(sorted.slice(0,sorted.length>most?most-1:most)),groups=[...keep,...(sorted.length>keep.size?['Other']:[])];
   const at=new Map(groups.map((g,i)=>[g,i])),table=visible.map(()=>Array(groups.length).fill(0)),lane=new Map(visible.map((j,i)=>[j,i]));
   for(const r of every){if(!lane.has(r.label_index))continue;const v=valueOf(r);table[lane.get(r.label_index)][at.get(keep.has(v)?v:'Other')]++;}
   const share=card.stackMode==='share',sums=groups.map((_,g)=>table.reduce((a,row)=>a+row[g],0));
   option.yAxis={...axis('category',''),data:groups,inverse:true};option.yAxis.axisLabel.interval=0;meta.yCat=groups;
   option.xAxis={...axis('value',card.xTitle||(share?'Share of items %':'Items')),...(share?{min:0,max:100,interval:25}:{minInterval:1})};
   option.series=visible.map((j,i)=>({name:names[j],type:'bar',stack:'labels',barMaxWidth:26,data:table[i].map((v,g)=>({value:share?(sums[g]?v/sums[g]*100:0):v,_label:j,itemStyle:{color:col(j),opacity:card.opacity}})),itemStyle:{borderColor:t.bg,borderWidth:1}}));
   meta.legend=legendOf(visible);
  }
 }else if(card.type==='treemap'){
  option.series=[{id:'judy-treemap',type:'treemap',roam:false,nodeClick:false,breadcrumb:{show:false},left:14,right:14,top:12,bottom:14,squareRatio:1.5,label:{show:card.labels!==false,overflow:'break',padding:8,fontFamily:'Manrope',fontSize:font,lineHeight:Math.round(font*1.3),formatter:p=>`${p.name}\n${Math.round(p.value/Math.max(1,n)*100)}%`},upperLabel:{show:false},itemStyle:{gapWidth:card.gap,borderWidth:0,borderRadius:8},data:visible.map(i=>({name:names[i],value:wins[i],_label:i,label:{color:contrastInk(col(i))},itemStyle:{color:col(i),opacity:card.opacity}})).filter(r=>r.value)}];
 }
 if(store.size)plotted.set(card.id,store);else plotted.delete(card.id);
 if(!n)option.graphic=[{type:'text',left:'center',top:'middle',style:{text:'No results in this range',fill:t.muted,font:'12px Manrope'}}];
 if(option.xAxis)for(const a of [option.xAxis,option.yAxis])if(a.axisLabel&&a.type!=='category'&&a.axisLabel.formatter===undefined&&a.type==='value')a.axisLabel.formatter=v=>fmtNum(v);
 const notes=notesFor(card,job,t);if(notes&&option.xAxis)option.series.push(notes);
 if(!exporting&&['area','stream','delta','timeline','ribbon','overlay','tagtrack'].includes(card.type))option.series.push({id:'judy-focus',type:'line',data:[],silent:true,showSymbol:false,markLine:focusMark(card,job)});
 // Every name in a key needs a series behind it; keys for colors that aren't series get an empty one.
 if(meta.legend&&option.xAxis){const have=new Set(option.series.map(s=>s.name));for(const item of meta.legend)if(!have.has(item.name))option.series.push({name:item.name,type:'scatter',data:[],silent:true,itemStyle:{color:item.color},tooltip:{show:false}});}
 for(const series of option.series){series.labelLayout=series.labelLayout||{hideOverlap:true};}
 META.set(option,meta);return layout(option,card,600,300,0,exporting);
}
/* --- Fitting a chart to its card: keys that wrap, label names in full, real axis titles, and room for each ----- */
let measureContext=null;
function textWidthOf(text,size,weight=400){const s=String(text??'');if(typeof document!=='undefined'){try{measureContext??=document.createElement('canvas').getContext('2d');measureContext.font=`${weight} ${size}px Manrope`;return measureContext.measureText(s).width;}catch(e){}}return s.length*size*.56;}
function fitText(text,size,width){let s=String(text);if(textWidthOf(s,size)<=width)return s;while(s.length>4&&textWidthOf(s+'…',size)>width)s=s.slice(0,-1);return s+'…';}
function layout(option,card,width,height,titleSpace=0,exporting=false){
 const meta=META.get(option);if(!meta)return option;width=Math.max(140,width||600);height=Math.max(110,height||300);
 const t=meta.t,font=meta.font,small=Math.max(10,font-1),pad=14,lineH=Math.round(small*1.3),axesOn=card.axes!==false;
 let top=titleSpace+12,bottom=10,left=pad,right=pad;
 option.graphic=(option.graphic||[]).filter(g=>!['judy-note','orbit-value','orbit-label'].includes(g.id));
 const note=meta.note&&(card.sourceLine==='always'||(exporting&&card.sourceLine!=='never'));
 if(note){option.graphic.push({id:'judy-note',type:'text',left:pad+2,bottom:8,silent:true,style:{text:fitText(meta.note,Math.max(10,font-2),width-2*pad),font:`${Math.max(10,font-2)}px Manrope`,fill:t.muted}});bottom+=Math.max(10,font-2)+10;}
 // Circular transitions name their nodes when there is room, and use the key when there isn't.
 let keyItems=meta.legend;if(meta.graph){const roomy=width>=420&&height>=260&&card.labels!==false;option.series[0].data.forEach(d=>d.label.show=roomy);if(roomy)keyItems=null;}
 const legendOn=keyItems?.length&&card.legend!==false&&card.legendPos!=='none';option.legend=[];
 if(legendOn){const size=small,gap=12,itemH=Math.round(size*1.3),legend={id:'labels',type:'plain',data:keyItems.map(i=>({name:i.name,icon:'circle',itemStyle:{color:i.color}})),selectedMode:false,itemWidth:8,itemHeight:8,itemGap:gap,textStyle:{fontFamily:'Manrope',fontSize:size,color:t.muted,lineHeight:itemH}};
  if(card.legendPos==='right'&&width>=360){const most=Math.max(...keyItems.map(i=>textWidthOf(i.name,size))),w=Math.ceil(Math.min(most,width*.28));Object.assign(legend,{orient:'vertical',right:pad,top:'middle',itemGap:8});legend.textStyle.width=w;legend.textStyle.overflow='break';right+=w+8+5+12;}
  else{const avail=width-2*pad;let lines=1,x=0;for(const i of keyItems){const w=Math.min(avail,8+5+textWidthOf(i.name,size)+gap);if(x&&x+w>avail){lines++;x=0;}x+=w;}
   Object.assign(legend,{orient:'horizontal',left:pad,width:avail});if(keyItems.some(i=>textWidthOf(i.name,size)+8+5>avail)){legend.textStyle.width=avail-20;legend.textStyle.overflow='truncate';}
   let h=lines*itemH+(lines-1)*gap;const most=Math.max(24,height*(exporting?.3:.34));if(h>most&&keyItems.length>2){for(const cols of [2,3]){const textW=Math.floor(avail/cols-8-5-gap);if(textW<44)break;lines=Math.ceil(keyItems.length/cols);h=lines*itemH+(lines-1)*gap;legend.textStyle.width=textW;legend.textStyle.overflow='truncate';legend.textStyle.ellipsis='…';if(h<=most)break;}}if(card.legendPos==='top'){legend.top=top;top+=h+10;}else{legend.bottom=bottom;bottom+=h+10;}}
  option.legend=[legend];}
 if(meta.scale&&option.visualMap){option.visualMap.bottom=bottom;bottom+=26;}
 if(option.xAxis&&option.yAxis&&!meta.polar){
  const xa=option.xAxis,ya=option.yAxis,yLabels=axesOn&&ya.axisLabel?.show!==false&&ya.show!==false,xLabels=axesOn&&xa.axisLabel?.show!==false&&xa.show!==false;
  top+=yLabels&&ya.type!=='category'?6:0;if(meta.valueTop)top+=lineH;
  const nameH=small+8;let yw=0;
  if(yLabels){if(meta.yCat?.length){const lanes=meta.yCat.length,plotH=Math.max(40,height-top-bottom-(xLabels?lineH+12:0)-(xa.name?nameH:0)),laneH=plotH/lanes,most=Math.max(...meta.yCat.map(s=>textWidthOf(s,small)),1),cap=Math.max(60,(width-2*pad)*(meta.ranked?.46:.36));yw=Math.min(most,cap);
    const lines=Math.max(1,Math.min(3,Math.floor((laneH-2)/lineH))),wrap=card.labelFit!=='cut'&&lines>1;Object.assign(ya.axisLabel,{width:Math.ceil(yw)+1,overflow:most>yw?(wrap?'break':'truncate'):'none',ellipsis:'…',lineHeight:lineH,interval:0,hideOverlap:false});if(wrap&&most>yw){ya.axisLabel.height=lines*lineH;ya.axisLabel.lineOverflow='truncate';}}
   else{const labels=[ya.max,ya.min].map(v=>typeof v==='number'?(ya.axisLabel.formatter?ya.axisLabel.formatter(v):String(v)):'100');yw=Math.max(...labels.map(s=>textWidthOf(s,small)),textWidthOf('100',small));}}
  if(ya.name){ya.nameGap=(yLabels?yw+10:0)+8;ya.nameRotate=90;ya.nameTextStyle={...ya.nameTextStyle,width:Math.max(40,height-top-bottom-40),overflow:'truncate',ellipsis:'…'};}
  left=pad+(yLabels?yw+10:0)+(ya.name?nameH:0);
  if(meta.valueRight)right+=meta.valueRight;
  let xh=0;
  if(xLabels){if(meta.xCat?.length){const plotW=Math.max(40,width-left-right),cell=plotW/meta.xCat.length,most=Math.max(...meta.xCat.map(s=>textWidthOf(s,small)),1);
    if(most<=cell-4){Object.assign(xa.axisLabel,{rotate:0,width:Math.floor(cell-2),overflow:'break',lineHeight:lineH});xh=lineH;}
    else{const words=Math.max(...meta.xCat.map(s=>Math.max(...String(s).split(/\s+/).map(w=>textWidthOf(w,small)))));if(words<=cell-4&&cell>=48){Object.assign(xa.axisLabel,{rotate:0,width:Math.floor(cell-2),overflow:'break',lineHeight:lineH,height:lineH*3,lineOverflow:'truncate'});xh=lineH*3;}else{const w=Math.min(most,110);Object.assign(xa.axisLabel,{rotate:40,width:w,overflow:'truncate',ellipsis:'…'});xh=Math.sin(40*Math.PI/180)*w+lineH*.8;right=Math.max(right,pad+8);}}}
   else xh=lineH;}
  if(xa.name){xa.nameGap=(xLabels?xh+10:0)+6;xa.nameTextStyle={...xa.nameTextStyle,width:Math.max(60,width-left-right),overflow:'truncate',ellipsis:'…',lineHeight:small+2};}
  bottom+=(xLabels?xh+10:0)+(xa.name?nameH:0);
  if(xLabels&&xa.type!=='category')right=Math.max(right,pad+Math.ceil(textWidthOf(xa.type==='time'?'Sept 99':String(xa.max??'100'),small)/2));
  option.grid={left:Math.round(left),right:Math.round(right),top:Math.round(top),bottom:Math.round(bottom),containLabel:false};
  if(ya.name){delete ya.nameTextStyle.width;ya.nameTruncate={maxWidth:Math.max(30,height-top-bottom-4),ellipsis:'…'};}if(xa.name){delete xa.nameTextStyle.width;xa.nameTruncate={maxWidth:Math.max(40,width-left-right),ellipsis:'…'};}
 }
 if(meta.polar){const availH=Math.max(60,height-top-bottom),margin=axesOn?24:8,outer=Math.max(36,Math.min((width-pad-right)/2-margin,availH/2-margin)),inner=outer*Math.max(.48,Math.min(.72,(card.innerRadius||52)/100)),cy=top+availH/2;
  option.polar={center:[(pad+width-right)/2,cy],radius:[inner,outer]};
  if(card.labels!==false&&meta.center){const size=Math.max(16,Math.min(28,inner*.6));option.graphic.push({id:'orbit-value',type:'text',left:'center',top:cy-size*.72,silent:true,style:{text:meta.center[0],font:`650 ${size}px Manrope`,fill:t.text}},{id:'orbit-label',type:'text',left:'center',top:cy+size*.5,silent:true,style:{text:meta.center[1],font:`${Math.max(9,Math.min(11,inner*.2))}px Manrope`,fill:t.muted}});}}
 if(meta.graph)Object.assign(option.series[0],{left:pad+28,right:right+28,top:top+18,bottom:bottom+(option.series[0].data[0]?.label.show?34:18)});
 if(meta.type==='treemap')Object.assign(option.series[0],{left:pad,right:pad,top,bottom});
 if(!option.graphic.length)delete option.graphic;
 return option;
}
/* After drawing: treemap blocks too narrow for their name turn it upright, and blocks too small for it show only the share. */
function finish(chart,card){if(card.type!=='treemap'||card.labels===false)return;try{const series=chart.getModel().getSeriesByIndex(0),data=series?.getData(),current=chart.getOption().series?.[0];if(!data||!current?.data)return;const font=Math.max(11,card.fontSize||12),boxes=new Map();
 data.each(i=>{const box=data.getItemLayout(i),name=data.getName(i);if(box&&name)boxes.set(name,box);});let changed=false;
 const items=current.data.map(d=>{const box=boxes.get(d.name);if(!box)return d;const word=Math.max(...String(d.name).split(/\s+/).map(w=>textWidthOf(w,font))),line=font*1.3,fitsFlat=box.width-16>=word&&box.height-16>=line*2,fitsUp=box.height-16>=word&&box.width-16>=line*2;
  const label={...d.label,rotate:0,overflow:'break',formatter:undefined};if(!fitsFlat&&fitsUp){label.rotate=90;label.overflow='none';}else if(!fitsFlat){const total=current.data.reduce((t,x)=>t+(+x.value||0),0);label.formatter=p=>`${Math.round(p.value/Math.max(1,total)*100)}%`;}
  if(label.rotate||label.formatter){changed=true;return {...d,label};}return d;});
 if(changed)chart.setOption({series:[{id:'judy-treemap',data:items}]});}catch(e){console.error(e);}}
function orbitGeometry(option,card,width,height,titleSpace=0){return layout(option,card,width,height,titleSpace);}
const api={PALETTES,secondOf,groupField,tagsOf,focusMark,compareStore,focus:null,swatches,TYPES,defaults,defaultCards,make,layout,finish,orbitGeometry,colors,theme,describe,rowsFor,plotRows,metric,measure,measureKey,labelNames,xAxisOf,xAt,xKey,fieldsOf,itemName,itemNameKey,runNames,windowOf,plotted,commonLabel,labelColor,alpha,categorySet,rampSet,rampAt,categoryIndices,optionColors,previewColors,SEQUENCE,MEASURED,NOTE_TYPES};
return api;
})();




