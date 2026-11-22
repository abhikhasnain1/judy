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
const TYPES={area:{name:'Trajectory',description:'Score through the sequence',span:8,height:300},radial:{name:'Orbit',description:'Sequence clockwise · radius = score',span:4,height:300},stream:{name:'Probability river',description:'All label probabilities · stacked to 100%',span:6,height:260},heatmap:{name:'Probability matrix',description:'Each item × each label',span:6,height:260},ridge:{name:'Ridges',description:'Score distribution within each winning label',span:4,height:260},distribution:{name:'Distribution',description:'Items per score interval',span:4,height:260},scatter:{name:'Certainty map',description:'Score × top-label probability',span:4,height:260},ranked:{name:'Ranked lollipops',description:'Highest scores',span:6,height:300},delta:{name:'Changes',description:'Difference from the previous item',span:6,height:300},cumulative:{name:'Percentile curve',description:'Cumulative share at or below each score',span:4,height:260},transitions:{name:'Label transitions',description:'Directed changes between consecutive items',span:4,height:260},treemap:{name:'Label landscape',description:'Area = share of winning labels',span:4,height:260},timeline:{name:'Source timeline',description:'Every item in order, colored by label',span:12,height:220,extra:true},ribbon:{name:'Run ribbons',description:'Each run’s label for every item, stacked',span:12,height:220,extra:true},overlay:{name:'Run overlay',description:'Scores from several runs on one chart',span:6,height:260,extra:true},tagtrack:{name:'Tag timeline',description:'Which tags apply to each item, in order',span:12,height:240,extra:true},tagbars:{name:'Tag frequency',description:'How many items carry each tag',span:6,height:260,extra:true},cooccur:{name:'Tag pairs',description:'How often two tags appear together',span:6,height:260,extra:true},tagcount:{name:'Tags per item',description:'How many tags items usually carry',span:4,height:260,extra:true}};
const compareStore=new Map();
const uid=()=>Math.random().toString(36).slice(2,10);
function defaults(type,index=0){return {id:uid(),type,title:TYPES[type].name,span:TYPES[type].span,height:TYPES[type].height,palette:'global',theme:'global',axes:true,grid:false,labels:false,legend:true,smooth:0,lineWidth:2.5,fill:.3,pointSize:5,opacity:.9,rotation:-90,innerRadius:52,bins:12,maxItems:16,gap:3,sort:'descending',start:1,end:0,window:1,threshold:50,showThreshold:false,reverse:false,showSubtitle:false,fontSize:12,background:'auto',customBackground:'#191c24'};}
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
const BIN_LIMIT={area:2000,stream:1500,heatmap:800,radial:720,timeline:1500};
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
function describe(card,job){const category=job.config.mode==='categories';if(!category)return TYPES[card.type].description;return ({area:'Top-label probability through the sequence',radial:'Sequence clockwise · radius = certainty',ridge:'Certainty distribution by winning category',distribution:'Items per certainty interval',scatter:'Certainty × category',ranked:'Highest top-label probabilities',delta:'Change in top-label probability',cumulative:'Cumulative share at or below each certainty'})[card.type]||TYPES[card.type].description;}
/* A dashed line at the selected item, on charts that run through the items in order. */
function focusMark(card,job){const index=api.focus;const rows=plotRows(card,job);if(index===null||index===undefined)return {data:[]};const at=rows.findIndex(r=>r._bin?index>=r._bin.from&&index<=r._bin.to:r.index===index);if(at<0)return {data:[]};const category=['timeline','ribbon','tagtrack'].includes(card.type);return {silent:true,symbol:'none',animation:false,label:{show:false},lineStyle:{color:theme(card,api.global).text,width:1.5,type:'dashed',opacity:.75},data:[{xAxis:category?at:job.chunks[index].position}]};}
function make(card,job,global,exporting=false){api.global=global;
 const rows=plotRows(card,job),cfg=job.config,k=cfg.options.length,cs=colors(card,global),t=theme(card,global),ordinal=cfg.mode==='ordinal',metricName=ordinal?'Score':'Certainty',vals=rows.map(r=>metric(r,job)),labels=cfg.options.map(o=>o.label),paletteKey=card.palette==='global'?global.palette:card.palette,themeMode=t.light?'light':'dark',optionCols=optionColors(cfg,paletteKey,themeMode,card.reverse),col=i=>optionCols[i],ramp=rampSet(paletteKey,themeMode),strong=strongStep(ramp,t.bg),n=rows.length;if(card.reverse)ramp.reverse();
 const font=Math.max(11,card.fontSize), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const gradient=(color,opacity=card.fill)=>new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:alpha(color,opacity)},{offset:1,color:alpha(color,0)}]);
 const axis=(type,name)=>({type,name:card.axes?name:'',nameTextStyle:{fontFamily:'Manrope',fontSize:font-1,color:t.muted,padding:[0,0,3,0]},axisLabel:{show:card.axes,color:t.muted,fontFamily:'Manrope',fontSize:font-1,hideOverlap:true,margin:12,showMinLabel:true,showMaxLabel:true},axisLine:{show:false},axisTick:{show:false},splitLine:{show:card.grid,lineStyle:{color:t.grid,type:'dashed'}}});
 const option={backgroundColor:t.bg,animation:!exporting&&!matchMedia('(prefers-reduced-motion:reduce)').matches,animationDuration:0,animationDurationUpdate:0,textStyle:{fontFamily:'Manrope',color:t.text,fontSize:font},color:cs,grid:{left:card.axes?52:20,right:30,top:36,bottom:card.axes?52:20,containLabel:false},tooltip:{show:true,showContent:false,trigger:'item'},series:[]};
 const xy=()=>{option.xAxis={...axis('value','Position %'),min:0,max:100,splitNumber:4};option.yAxis={...axis('value',metricName),min:0,max:100,splitNumber:4};};
 const points=rows.map((r,i)=>({value:[job.chunks[r.index].position,vals[i]],_row:r,itemStyle:{color:col(r.label_index)}}));
 const valueOf=i=>card.window>1?vals.slice(Math.max(0,i-card.window+1),i+1).reduce((a,b)=>a+b,0)/Math.min(i+1,card.window):vals[i];
 if(card.type==='area'){
  xy();option.yAxis.splitLine.show=card.grid;option.series=[{type:'line',data:points.map((p,i)=>({...p,value:[p.value[0],valueOf(i)]})),smooth:card.smooth,showSymbol:card.labels||n<50,symbolSize:card.pointSize,lineStyle:{width:card.lineWidth,color:strong},itemStyle:{color:strong},areaStyle:{color:gradient(strong)},label:{show:card.labels&&card.valueLabels,formatter:p=>p.value[1].toFixed(0),fontSize:font-1,color:t.text},markLine:card.showThreshold?{symbol:'none',label:{formatter:String(card.threshold),fontSize:font-1},lineStyle:{color:cs[3],type:'dashed'},data:[{yAxis:card.threshold}]}:undefined}];
 }else if(card.type==='radial'){
  const data=rows.map((r,i)=>({name:labels[r.label_index],value:vals[i],_row:r,itemStyle:{color:col(r.label_index),opacity:card.opacity}}));
  option.polar={radius:[Math.max(48,card.innerRadius)+'%','80%'],center:['50%','45%']};option.angleAxis={type:'category',data:rows.map(r=>'#'+(r.index+1)),startAngle:-card.rotation,clockwise:true,axisLine:{show:false},axisTick:{show:false},axisLabel:{show:card.labels,color:t.muted,fontSize:font-2,interval:Math.max(0,Math.floor(n/12))}};option.radiusAxis={min:0,max:100,axisLine:{show:false},axisTick:{show:false},axisLabel:{show:false},splitLine:{show:card.grid,lineStyle:{color:t.grid}}};option.series=labels.map((name,j)=>({name,type:'bar',coordinateSystem:'polar',data:data.map((d,i)=>({...d,value:rows[i].label_index===j?d.value:null})),barGap:'-100%',barCategoryGap:card.gap+'%',roundCap:true,itemStyle:{color:col(j)}}));
  const every=rows.some(r=>r._bin)?rowsFor(card,job):rows,mean=every.length?every.reduce((a,r)=>a+metric(r,job),0)/every.length:0;option.graphic=[{id:'orbit-value',type:'text',left:'center',top:'35%',silent:true,style:{text:mean.toFixed(1),font:'650 26px Manrope',fill:t.text}},{id:'orbit-label',type:'text',left:'center',top:'48%',silent:true,style:{text:'Mean '+metricName.toLowerCase(),font:'10px Manrope',fill:t.muted}}];
 }else if(card.type==='stream'){
  xy();option.yAxis.name=card.axes?'Probability %':'';option.series=labels.map((label,j)=>({name:label,type:'line',stack:'probability',symbol:'none',smooth:card.smooth,lineStyle:{width:.5,color:col(j)},itemStyle:{color:col(j)},areaStyle:{color:col(j),opacity:card.opacity},data:rows.map(r=>({value:[job.chunks[r.index].position,r.probabilities[j]*100],_row:r}))}));
 }else if(card.type==='heatmap'){
  option.grid.left=card.axes?85:18;option.xAxis={...axis('category',''),data:rows.map(r=>r.index+1),axisLabel:{show:card.axes,color:t.muted,fontSize:font-1,interval:Math.max(0,Math.floor(n/7))},splitArea:{show:false}};option.yAxis={...axis('category',''),data:labels,inverse:true,axisLabel:{show:card.axes,color:t.muted,fontSize:font-1,width:65,overflow:'truncate'}};
  option.series=[{type:'heatmap',data:rows.flatMap((r,i)=>r.probabilities.map((p,j)=>({value:[i,j,p],_row:r,itemStyle:{color:alpha(strong,.06+p*.94),borderWidth:card.gap/3,borderColor:t.bg,borderRadius:card.gap}}))),label:{show:card.labels&&card.valueLabels,formatter:p=>Math.round(p.value[2]*100),fontSize:font-2,color:t.text}}];
 }else if(card.type==='ridge'){
  const bins=card.bins,hist=Array.from({length:k},()=>Array(bins).fill(0));rows.forEach((r,i)=>hist[r.label_index][Math.min(bins-1,Math.floor(vals[i]/100*bins))]++);const max=Math.max(1,...hist.flat());
  option.grid={left:card.axes?85:16,right:18,top:16,bottom:30};option.xAxis={...axis('value',metricName),min:0,max:100,splitNumber:4};option.yAxis={...axis('category',''),data:labels,inverse:true,axisLabel:{show:card.axes,color:t.muted,fontSize:font-1,width:65,overflow:'truncate'}};
  option.series=[{type:'custom',data:hist.map((h,i)=>[i]),renderItem:(params,api)=>{const j=api.value(0),baseline=api.coord([0,j])[1]+7,amplitude=Math.min(34,api.size([0,1])[1]*.7);let points=[[api.coord([0,j])[0],baseline]];hist[j].forEach((count,b)=>points.push([api.coord([(b+.5)*100/bins,j])[0],baseline-count/max*amplitude]));points.push([api.coord([100,j])[0],baseline]);return {type:'polygon',shape:{points},style:{fill:gradient(col(j),.65),stroke:col(j),lineWidth:card.lineWidth/2,opacity:card.opacity}};},tooltip:{show:false}}];
 }else if(card.type==='distribution'){
  const bins=card.bins,hist=Array.from({length:bins},(_,i)=>({name:`${Math.round(i*100/bins)}–${Math.round((i+1)*100/bins)}`,value:0,itemStyle:{color:rampAt(ramp,bins>1?i/(bins-1):1),borderRadius:[5,5,0,0]}}));vals.forEach(v=>hist[Math.min(bins-1,Math.floor(v/100*bins))].value++);
  option.xAxis={...axis('category',metricName),data:hist.map(h=>h.name),axisLabel:{show:card.axes,color:t.muted,fontSize:font-2,interval:Math.max(0,Math.floor(bins/5))}};option.yAxis={...axis('value','Items'),minInterval:1};option.series=[{type:'bar',data:hist,barCategoryGap:card.gap*2+'%',itemStyle:{opacity:card.opacity},label:{show:card.labels&&card.valueLabels,position:'top',color:t.text,fontSize:font}}];
 }else if(card.type==='scatter'){
  xy();option.xAxis.name=card.axes?(ordinal?'Score':'Certainty %'):'';option.yAxis.name=card.axes?(ordinal?'Certainty %':'Category'):'';
  if(!ordinal)option.yAxis={...axis('category',''),data:labels,axisLabel:{show:card.axes,color:t.muted,fontSize:font-1,width:65,overflow:'truncate'}};
  option.series=[{type:'scatter',symbolSize:card.pointSize*2.5,data:rows.map((r,i)=>({value:[vals[i],ordinal?r.certainty*100:r.label_index],_row:r,itemStyle:{color:col(r.label_index),opacity:card.opacity,borderColor:alpha(col(r.label_index),.3),borderWidth:4,shadowColor:alpha(col(r.label_index),.25),shadowBlur:12}})),label:{show:card.labels&&card.valueLabels,formatter:p=>'#'+(p.data._row.index+1),position:'top',color:t.text,fontSize:font-1}}];
 }else if(card.type==='ranked'){
  let sorted=rows.map((r,i)=>({r,value:vals[i]}));if(card.sort!=='sequence')sorted.sort((a,b)=>card.sort==='ascending'?a.value-b.value:b.value-a.value);sorted=sorted.slice(0,card.maxItems);
  option.grid={left:50,right:35,top:16,bottom:30};option.xAxis={...axis('value',metricName),min:0,max:100,splitNumber:4};option.yAxis={...axis('category',''),data:sorted.map(p=>'#'+(p.r.index+1)),inverse:true};
  const data=sorted.map(p=>({value:p.value,_row:p.r,itemStyle:{color:alpha(col(p.r.label_index),.6),borderRadius:5}}));option.series=[{type:'bar',data,barWidth:Math.max(2,card.lineWidth),z:1},{type:'scatter',data:sorted.map((p,i)=>({value:[p.value,i],_row:p.r,itemStyle:{color:col(p.r.label_index)}})),symbolSize:card.pointSize*1.6,label:{show:card.labels&&card.valueLabels,position:'right',formatter:p=>p.value[0].toFixed(0),fontSize:font-1,color:t.text},z:3}];
 }else if(card.type==='delta'){
  xy();option.yAxis={...axis('value','Δ '+metricName),min:-100,max:100,splitNumber:4};option.series=[{type:'bar',barMaxWidth:28,data:rows.slice(1).map((r,i)=>({value:[job.chunks[r.index].position,vals[i+1]-vals[i]],_row:r,itemStyle:{color:vals[i+1]>=vals[i]?cs[0]:cs[cs.length-1],opacity:card.opacity,borderRadius:4}})),label:{show:card.labels&&card.valueLabels,position:'top',formatter:p=>(p.value[1]>0?'+':'')+p.value[1].toFixed(0),fontSize:font-1,color:t.muted},markLine:{symbol:'none',label:{show:false},lineStyle:{color:t.grid,type:'solid'},data:[{yAxis:0}]}}];
 }else if(card.type==='cumulative'){
  const sorted=vals.slice().sort((a,b)=>a-b);xy();option.xAxis.name=card.axes?metricName:'';option.yAxis.name=card.axes?(ordinal?'Items ≤ score %':'Items ≤ certainty %'):'';option.series=[{type:'line',step:'end',symbol:'none',lineStyle:{width:card.lineWidth,color:strong},areaStyle:{color:gradient(strong,card.fill)},data:[[0,0],...sorted.map((v,i)=>[v,(i+1)/n*100]),[100,100]]}];
 }else if(card.type==='transitions'){
  const counts=Array(k).fill(0),edges={};rows.forEach(r=>counts[r.label_index]++);for(let i=1;i<n;i++){const a=rows[i-1].label_index,b=rows[i].label_index;if(a!==b){const key=a+':'+b;edges[key]=(edges[key]||0)+1;}}
  option.series=[{type:'graph',layout:'circular',circular:{rotateLabel:false},left:55,right:55,top:40,bottom:40,roam:false,data:labels.map((name,i)=>({id:String(i),name,value:counts[i],symbolSize:14+Math.sqrt(counts[i]/Math.max(1,n))*42,itemStyle:{color:col(i)},label:{show:card.labels,color:t.text,fontSize:font-1,position:'bottom',width:80,overflow:'truncate'}})),links:Object.entries(edges).map(([key,value])=>{const [a,b]=key.split(':');return {source:a,target:b,value,lineStyle:{color:col(+a),width:1+Math.sqrt(value)*card.lineWidth/2,opacity:card.opacity*.6,curveness:.23}};}),edgeSymbol:['none','arrow'],edgeSymbolSize:6,lineStyle:{curveness:.23},emphasis:{focus:'adjacency'}}];
 }else if(card.type==='timeline'){
  const level=r=>{const peaks=job.chunks[r.index].peaks;return peaks?.length?Math.max(10,Math.min(100,peaks.reduce((a,b)=>a+b,0)/peaks.length*1.7)):Math.max(10,metric(r,job));};
  option.grid={left:12,right:12,top:12,bottom:card.legend!==false?48:12};option.xAxis={type:'category',data:rows.map(r=>r.index+1),show:false};option.yAxis={type:'value',min:0,max:100,show:false};
  option.series=labels.map((name,j)=>({name,type:'bar',stack:'items',barCategoryGap:n>220?0:'16%',data:rows.map(r=>r.label_index===j?{value:level(r),_row:r,itemStyle:{color:col(j),borderRadius:n>120?0:2,opacity:card.opacity}}:null),itemStyle:{color:col(j)}}));
 }else if(card.type==='ribbon'||card.type==='overlay'){
  const held=card.compareData||compareStore.get(card.id),columns=held?.base===job.id?held.columns:[],place=new Map((held?.items||[]).map((v,i)=>[v,i]));
  const tone=run=>optionColors({mode:run.mode,options:run.options},paletteKey,themeMode,false),lines=categorySet(paletteKey,themeMode);
  if(columns.length<2)option.graphic=[{type:'text',left:'center',top:'middle',style:{text:held?'Judge this source with another model or rubric to compare it here':'Loading other runs…',fill:t.muted,font:'12px Manrope'}}];
  if(card.type==='ribbon'){
   option.grid={left:card.axes?104:14,right:14,top:12,bottom:14};option.xAxis={type:'category',data:rows.map(r=>r.index+1),show:false,splitArea:{show:false}};option.yAxis={type:'category',inverse:true,data:columns.map((run,i)=>`R${i+1} ${run.model_name}`),axisLine:{show:false},axisTick:{show:false},axisLabel:{show:card.axes,color:t.muted,fontFamily:'Manrope',fontSize:font-1,width:92,overflow:'truncate'}};
   option.series=columns.length<2?[]:[{type:'heatmap',progressive:0,data:columns.flatMap((run,y)=>{const colors=tone(run);return rows.flatMap((r,x)=>{const cell=held.series[run.id]?.[place.get(r.index)];return cell?[{value:[x,y,cell.index],_row:r,itemStyle:{color:colors[cell.index],borderWidth:n>160?0:1,borderColor:t.bg,opacity:.45+cell.certainty*.55}}]:[];});})}];
  }else{
   xy();option.yAxis.name='';option.series=columns.length<2?[]:columns.map((run,i)=>({name:`R${i+1} ${run.model_name}`,type:'line',showSymbol:n<40,symbolSize:card.pointSize,smooth:card.smooth,connectNulls:false,lineStyle:{width:card.lineWidth,color:lines[i]},itemStyle:{color:lines[i]},data:rows.map(r=>{const cell=held.series[run.id]?.[place.get(r.index)];return {value:[job.chunks[r.index].position,cell?(cell.score??cell.certainty*100):null],_row:r};})}));
   if(columns.length>1&&card.legend!==false){option.legend={type:'scroll',data:columns.map((run,i)=>({name:`R${i+1} ${run.model_name}`,icon:'circle',itemStyle:{color:lines[i]}})),selectedMode:false,bottom:8,left:18,right:18,itemWidth:7,itemHeight:7,itemGap:15,textStyle:{fontFamily:'Manrope',fontSize:11,color:t.muted},pageIconSize:10};option.grid.bottom=62;}
  }
 }else if(card.type==='tagbars'){
  const totals=labels.map((_,i)=>rows.filter(r=>tagsOf(r,job).includes(i)).length),order=labels.map((_,i)=>i).sort((a,b)=>totals[b]-totals[a]);
  option.grid={left:card.axes?116:14,right:62,top:14,bottom:14};option.xAxis={type:'value',show:false,min:0,max:Math.max(1,...totals)};option.yAxis={...axis('category',''),data:order.map(i=>labels[i]),inverse:true,axisLabel:{show:card.axes,color:t.muted,fontFamily:'Manrope',fontSize:font-1,width:102,overflow:'truncate'}};
  option.series=[{type:'bar',barMaxWidth:22,data:order.map(i=>({value:totals[i],itemStyle:{color:col(i),borderRadius:[0,5,5,0],opacity:card.opacity}})),label:{show:true,position:'right',color:t.muted,fontFamily:'Manrope',fontSize:font-1,formatter:p=>`${p.value} · ${Math.round(p.value/Math.max(1,n)*100)}%`}}];
 }else if(card.type==='cooccur'){
  const table=labels.map(()=>Array(k).fill(0));rows.forEach(r=>{const on=tagsOf(r,job);on.forEach(a=>on.forEach(b=>table[a][b]++));});const top=Math.max(1,...table.flat());
  option.grid={left:card.axes?104:14,right:14,top:12,bottom:card.axes?72:14};option.xAxis={...axis('category',''),data:labels,axisLabel:{show:card.axes,color:t.muted,fontFamily:'Manrope',fontSize:font-2,rotate:35,width:70,overflow:'truncate',interval:0}};option.yAxis={...axis('category',''),data:labels,inverse:true,axisLabel:{show:card.axes,color:t.muted,fontFamily:'Manrope',fontSize:font-1,width:92,overflow:'truncate',interval:0}};
  option.series=[{type:'heatmap',progressive:0,data:table.flatMap((line,y)=>line.map((v,x)=>({value:[x,y,v],itemStyle:{color:alpha(strong,.06+v/top*.84),borderWidth:2,borderColor:t.bg,borderRadius:4}}))),label:{show:k<=12,color:t.text,fontFamily:'Manrope',fontSize:font-2,formatter:p=>p.value[2]||''}}];
 }else if(card.type==='tagtrack'){
  option.grid={left:card.axes?116:14,right:14,top:12,bottom:14};option.xAxis={type:'category',data:rows.map(r=>r.index+1),show:false};option.yAxis={type:'category',inverse:true,data:labels,axisLine:{show:false},axisTick:{show:false},splitLine:{show:true,lineStyle:{color:t.grid}},axisLabel:{show:card.axes,color:t.muted,fontFamily:'Manrope',fontSize:font-1,width:102,overflow:'truncate',interval:0}};
  option.series=[{type:'heatmap',progressive:0,data:rows.flatMap((r,x)=>tagsOf(r,job).map(y=>({value:[x,y,r.probabilities[y]],_row:r,itemStyle:{color:col(y),opacity:.5+r.probabilities[y]*.5,borderWidth:n>160?0:1,borderColor:t.bg,borderRadius:n>160?0:2}})))}];
 }else if(card.type==='tagcount'){
  const counts=rows.map(r=>tagsOf(r,job).length),most=Math.max(0,...counts),bars=Array.from({length:most+1},(_,i)=>counts.filter(v=>v===i).length);
  option.grid={left:card.axes?44:14,right:18,top:24,bottom:card.axes?34:14};option.xAxis={...axis('category',''),data:bars.map((_,i)=>String(i))};option.yAxis={...axis('value',''),minInterval:1};option.series=[{type:'bar',barMaxWidth:44,data:bars.map((value,i)=>({value,itemStyle:{color:rampAt(ramp,most?i/most:1),borderRadius:[5,5,0,0],opacity:card.opacity}})),label:{show:true,position:'top',color:t.muted,fontFamily:'Manrope',fontSize:font-1}}];
 }else if(card.type==='treemap'){
  const counts=Array(k).fill(0);rows.forEach(r=>counts[r.label_index]++);option.series=[{type:'treemap',roam:false,nodeClick:false,breadcrumb:{show:false},left:14,right:14,top:12,bottom:15,squareRatio:1.5,label:{show:card.labels,overflow:'truncate',width:100,padding:8,color:t.light?'#22342E':'#17242B',fontFamily:'Manrope',fontSize:font+1,formatter:p=>`${p.name}\n${Math.round(p.value/Math.max(1,n)*100)}%`},itemStyle:{gapWidth:card.gap,borderWidth:0,borderRadius:8},data:labels.map((name,i)=>({name,value:counts[i],label:{show:card.labels,color:contrastInk(col(i))},itemStyle:{color:col(i),opacity:card.opacity}})).filter(r=>r.value)}];
 }
 if(card.type==='area'){
  option.series[0].showSymbol=false;option.series[0].name=metricName;
  option.series.push(...labels.map((name,j)=>({name,type:'scatter',data:points.filter(p=>p._row.label_index===j),symbolSize:card.pointSize,itemStyle:{color:col(j),opacity:card.opacity}})));
 }else if(card.type==='scatter'){
  const original=option.series[0];option.series=labels.map((name,j)=>({...original,name,data:original.data.filter(p=>p._row.label_index===j),itemStyle:{color:col(j)}}));
 }else if(card.type==='ranked'){
  const original=option.series.pop();option.series.push(...labels.map((name,j)=>({...original,name,data:original.data.filter(p=>p._row.label_index===j),itemStyle:{color:col(j)}})));
 }else if(card.type==='ridge'){
  const original=option.series[0];option.series=labels.map((name,j)=>({...original,name,data:[[j]],itemStyle:{color:col(j)}}));
 }else if(card.type==='transitions'){
  option.series[0].categories=labels.map((name,i)=>({name,itemStyle:{color:col(i)}}));option.series[0].data.forEach((d,i)=>d.category=i);
 }
 if(card.legend!==false&&['area','radial','stream','scatter','ranked','ridge','transitions','timeline'].includes(card.type)){
  option.legend={type:'scroll',data:labels.map((name,i)=>({name,icon:'circle',itemStyle:{color:col(i)}})),selectedMode:false,bottom:8,left:18,right:18,itemWidth:7,itemHeight:7,itemGap:15,textStyle:{fontFamily:'Manrope',fontSize:11,color:t.muted},pageIconColor:cs[0],pageIconInactiveColor:t.grid,pageTextStyle:{fontFamily:'Manrope',color:t.muted},pageIconSize:10};
  if(card.type!=='timeline')option.grid.bottom=76;if(card.type==='transitions')option.series[0].bottom=62;
 }
 if(card.type==='heatmap'&&card.legend!==false){
  option.grid.bottom=68;option.visualMap={show:true,type:'continuous',min:0,max:1,dimension:2,orient:'horizontal',left:'center',bottom:5,itemWidth:8,itemHeight:100,calculable:false,text:['100%','0%'],textStyle:{fontFamily:'Manrope',fontSize:10,color:t.muted},inRange:{color:[alpha(strong,.12),strong]},showLabel:false};
 }
 if(!n)option.graphic=[{type:'text',left:'center',top:'middle',style:{text:'No results in this range',fill:t.muted,font:'12px Manrope'}}];
 if(option.xAxis&&!['timeline','ribbon','tagbars','cooccur','tagtrack','tagcount'].includes(card.type)){
  for(const a of [option.xAxis,option.yAxis])if(a.type==='value'&&a.max===100&&a.min===0)a.interval=25;
  if(card.type==='delta')option.yAxis.interval=50;
  for(const a of [option.xAxis,option.yAxis])if(a.type==='value'&&a.max===100&&a.min===0)a.interval=25;
  if(card.type==='delta')option.yAxis.interval=50;
  const names={area:['Position %',metricName],stream:['Position %','Probability %'],heatmap:['Item','Class'],ridge:[metricName,'Class'],distribution:[metricName,'Items'],scatter:[metricName,ordinal?'Certainty %':'Class'],ranked:[metricName,'Item'],delta:['Position %','Δ '+metricName],cumulative:[metricName,'Cumulative %']}[card.type];
  option.xAxis.name='';option.yAxis.name='';
  for(const [key,a]of [['x',option.xAxis],['y',option.yAxis]]){a.axisLabel={...a.axisLabel,fontFamily:'Manrope',fontSize:font-1,margin:12,hideOverlap:true,showMinLabel:true,showMaxLabel:true};if(key==='y')a.axisLabel.align='right';else a.axisLabel.align='center';}
  option.grid.left=Math.max(option.grid.left,card.axes?(['heatmap','ridge'].includes(card.type)?92:54):18);option.grid.right=34;option.grid.top=card.axes?48:22;option.grid.bottom=card.axes?Math.max(42,option.grid.bottom):20;
  if(names&&card.axes){const axisNames=names.map((name,i)=>(i?'↑ ':'→ ')+name);option.series.push(...axisNames.map(name=>({name,type:'line',data:[],silent:true,lineStyle:{opacity:0},itemStyle:{color:t.muted},tooltip:{show:false}})));const axisLegend={id:'axis-key',data:axisNames.map(name=>({name,icon:'none'})),selectedMode:false,left:18,right:18,top:7,itemWidth:0,itemHeight:0,itemGap:18,textStyle:{fontFamily:'Manrope',fontSize:10,color:t.muted},type:'scroll',pageIconSize:8,pageTextStyle:{color:t.muted}};option.legend=option.legend?[axisLegend,option.legend]:[axisLegend];}
 }
 if(!exporting&&['area','stream','delta','timeline','ribbon','overlay','tagtrack'].includes(card.type))option.series.push({id:'judy-focus',type:'line',data:[],silent:true,showSymbol:false,markLine:focusMark(card,job)});
 if(card.type==='radial'&&!card.labels)option.graphic=[];
 for(const series of option.series){series.labelLayout={hideOverlap:true};} return option;
}
function orbitGeometry(option,card,width,height,titleSpace=0){
 const legend=card.legend!==false?38:12,available=Math.max(100,height-titleSpace-legend),outer=Math.max(45,Math.min(width*.42,available*.44)),inner=outer*Math.max(.48,Math.min(.72,card.innerRadius/100));
 const cy=titleSpace+available/2;option.polar={center:[width/2,cy],radius:[inner,outer]};
 const size=Math.max(17,Math.min(28,inner*.65));
 if(!card.labels){option.graphic=[];return;}const current=option.graphic||[];
 option.graphic=[{...(current.find(g=>g.id==='orbit-value')||{}),id:'orbit-value',type:'text',left:'center',top:cy-size*.7,style:{...(current.find(g=>g.id==='orbit-value')?.style||{}),font:`650 ${size}px Manrope`}},{...(current.find(g=>g.id==='orbit-label')||{}),id:'orbit-label',type:'text',left:'center',top:cy+size*.55,style:{...(current.find(g=>g.id==='orbit-label')?.style||{}),font:`${Math.max(8,Math.min(10,inner*.22))}px Manrope`}}];
}
const api={PALETTES,tagsOf,focusMark,compareStore,focus:null,swatches,TYPES,defaults,defaultCards,make,orbitGeometry,colors,theme,describe,rowsFor,plotRows,metric,labelColor,alpha,categorySet,rampSet,rampAt,categoryIndices,optionColors,previewColors};
return api;
})();




