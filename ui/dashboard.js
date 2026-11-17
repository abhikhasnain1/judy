/* GridStack owns dashboard geometry; Sortable owns rank-card movement. */
let dashboard=null,rankSorter=null,suppressCardClickUntil=0;
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const dashboardColumns=()=>Math.max(4,Math.min(32,Math.floor($('bento').clientWidth/330)*4));
let layoutLoading=false,gridFrame=0;
function wireCard(c){
 const el=$('card-'+c.id);if(!el||el.dataset.wired)return;el.dataset.wired='1';
 const grip=el.querySelector('.card-grip');
 grip.onkeydown=e=>{const d=['ArrowLeft','ArrowUp'].includes(e.key)?-1:['ArrowRight','ArrowDown'].includes(e.key)?1:0;if(d){e.preventDefault();moveCard(c.id,clamp(state.cards.indexOf(c)+d,0,state.cards.length-1));$('card-'+c.id)?.querySelector('.card-grip').focus();}};
 el.addEventListener('click',e=>{if(performance.now()<suppressCardClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
}
function saveDashboard(){
 if(!dashboard||layoutLoading)return;const column=dashboard.getColumn();
 for(const node of dashboard.engine.nodes){const c=state.cards.find(c=>c.id===node.id);if(!c)continue;c.layouts??={};c.layouts[column]={x:node.x,y:node.y,w:node.w,h:node.h};c.span=node.w;c.height=node.h*36-72;}
 const order=new Map(dashboard.engine.nodes.map(n=>[n.id,n.y*100+n.x]));state.cards.sort((a,b)=>order.get(a.id)-order.get(b.id));syncPresetSelect();persist();
}
function chartGeometry(c){const chart=charts.get('chart-'+c.id);if(!chart)return;chart.resize({silent:true});if(c.type==='radial'){const option={polar:{},graphic:[]};VIZ.orbitGeometry(option,c,chart.getWidth(),chart.getHeight());chart.setOption(option);}}
const pendingChartSizes=new Set();
const chartSizer=new ResizeObserver(entries=>{entries.forEach(e=>pendingChartSizes.add(e.target.id.replace(/^context-chart-|^chart-/,'')));if(gridFrame)return;gridFrame=requestAnimationFrame(()=>{gridFrame=0;for(const id of pendingChartSizes){const c=state.cards.find(c=>c.id===id);if(c)chartGeometry(c);}pendingChartSizes.clear();if(state.edit)syncEditing();});});
function mountDashboard(){
 const cols=dashboardColumns();layoutLoading=true;
 dashboard=GridStack.init({column:cols,cellHeight:36,margin:8,animate:!reducedMotion(),float:false,minRow:1,handle:'.viz-card, .card-grip',draggable:{cancel:'button:not(.card-grip),input,textarea,select,sl-select,a',scroll:true,pause:false},resizable:{handles:'e,se,s,sw,w'},alwaysShowResizeHandle:true},$('bento'));
 dashboard.batchUpdate();for(const c of state.cards){const wrapper=document.createElement('div');wrapper.className='grid-stack-item';wrapper.setAttribute('gs-id',c.id);const saved=c.layouts?.[cols];const layout=saved||{w:Math.min(cols,c.span),h:Math.max(9,Math.round((c.height+72)/36))};for(const [k,v]of Object.entries(layout))wrapper.setAttribute('gs-'+k,v);wrapper.setAttribute('gs-min-w',Math.min(3,cols));wrapper.setAttribute('gs-min-h','9');wrapper.setAttribute('gs-max-h','24');wrapper.append(cardElement(c));$('bento').append(wrapper);dashboard.makeWidget(wrapper);}
 dashboard.batchUpdate(false);layoutLoading=false;
 for(const c of state.cards){mountChart(c);wireCard(c);}
 dashboard.on('dragstart resizestart',()=>{gesture={kind:'framework'};hideChartHover();document.body.classList.add('manipulating');});
 dashboard.on('dragstop resizestop',()=>{gesture=null;suppressCardClickUntil=performance.now()+120;document.body.classList.remove('manipulating');saveDashboard();for(const c of state.cards)chartGeometry(c);if(pendingGrid){pendingGrid=false;renderGrid();}});
 dashboard.on('change',()=>{if(!gesture&&!layoutLoading)saveDashboard();});
 dashboard.on('resize',(_e,el)=>{const c=state.cards.find(c=>c.id===el.gridstackNode?.id);if(c)chartGeometry(c);});
}
function adaptDashboard(){
 if(!dashboard||gesture)return;const cols=dashboardColumns();if(cols===dashboard.getColumn())return;
 layoutLoading=true;dashboard.column(cols,'list');dashboard.batchUpdate();
 for(const c of state.cards){const el=$('card-'+c.id)?.parentElement;if(!el)continue;const saved=c.layouts?.[cols];dashboard.update(el,saved||{w:Math.min(cols,c.span)});}
 dashboard.batchUpdate(false);layoutLoading=false;for(const c of state.cards)chartGeometry(c);
}
function finishGesture(){/* GridStack releases pointer ownership on mouseup. */}
function renderRankCards(options){
 rankSorter?.destroy();const cs=VIZ.swatches(state.global.palette,state.global.theme);state.rankExpanded??=new Set();
 $('options').innerHTML=options.map((o,i)=>{const slot=Number.isFinite(o.colorSlot)?o.colorSlot:i/Math.max(1,options.length-1),color=state.mode==='categories'?cs[Math.round(slot*(cs.length-1))]:VIZ.labelColor(i,cs,options.length),open=state.rankExpanded.has(o.label);return `<div class="option-row class-row" data-option="${i}" data-color-slot="${slot}" style="--class-color:${color}"><div class="rank-title"><span class="class-index">${state.mode==='ordinal'?i+1:'•'}</span><input aria-label="Option ${i+1}" placeholder="Label" maxlength="80" value="${esc(o.label)}"></div><div class="rank-actions"><button class="class-grip icon" title="Drag to reorder" aria-label="Move ${esc(o.label)}">${icon('grip')}</button><button class="icon rank-description" aria-expanded="${open}" aria-label="Description for ${esc(o.label)}" title="Description">${icon('edit')}</button><span></span><button class="icon rank-up" title="Move up" aria-label="Move ${esc(o.label)} up" ${i===0?'disabled':''}>${icon('up')}</button><button class="icon rank-down" title="Move down" aria-label="Move ${esc(o.label)} down" ${i===options.length-1?'disabled':''}>${icon('down')}</button><button class="icon rank-delete" title="Remove" aria-label="Remove ${esc(o.label)}" ${options.length<=2?'disabled':''}>${icon('trash')}</button></div><textarea aria-label="Description ${i+1}" placeholder="What belongs in this class?" rows="2" maxlength="1000" ${open?'':'hidden'}>${esc(o.description)}</textarea></div>`;}).join('');
 $('options').querySelectorAll('.class-row').forEach((row,i)=>{
  const area=row.querySelector('textarea');row.querySelector('.rank-description').onclick=()=>{area.hidden=!area.hidden;row.querySelector('.rank-description').setAttribute('aria-expanded',!area.hidden);const name=row.querySelector('input').value;area.hidden?state.rankExpanded.delete(name):state.rankExpanded.add(name);autoGrow(area);if(!area.hidden)area.focus();};
  area.oninput=()=>autoGrow(area);autoGrow(area);
  row.querySelector('.rank-up').onclick=()=>reorderClass(i,i-1);row.querySelector('.rank-down').onclick=()=>reorderClass(i,i+1);row.querySelector('.rank-delete').onclick=()=>renderOptions(optionsFromForm().filter((_,j)=>i!==j));
  row.querySelector('.class-grip').onkeydown=e=>{const d=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;if(d){e.preventDefault();reorderClass(i,i+d);$('options').children[clamp(i+d,0,options.length-1)]?.querySelector('.class-grip').focus();}};
 });
 rankSorter=Sortable.create($('options'),{animation:reducedMotion()?0:180,easing:'cubic-bezier(.2,.75,.25,1)',draggable:'.class-row',filter:'input,textarea,button:not(.class-grip)',preventOnFilter:false,forceFallback:true,fallbackOnBody:true,fallbackTolerance:4,ghostClass:'rank-ghost',fallbackClass:'rank-floating',onStart:()=>document.body.classList.add('class-dragging'),onEnd:()=>{document.body.classList.remove('class-dragging');renderOptions(optionsFromForm());}});classLabels();
}
