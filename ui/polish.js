/* One local visual system for the workspace, menus, source cards and fields. */
const selectControls=new Map();let hoverTimer=0,filesPage=0,hoverKey='';
function autoGrow(el){if(el.hidden||!el.isConnected)return;el.style.height='auto';el.style.height=Math.max(44,el.scrollHeight+2)+'px';}
function syncTheme(){
 const light=state.global.theme==='light',cs=VIZ.swatches(state.global.palette,state.global.theme),p=VIZ.PALETTES[state.global.palette]||VIZ.PALETTES.aurora;
 document.body.classList.toggle('light',light);
 const mix=(hex,bg,t)=>'#'+[0,2,4].map(i=>Math.round(parseInt(hex.slice(i+1,i+3),16)*(1-t)+parseInt(bg.slice(i+1,i+3),16)*t).toString(16).padStart(2,'0')).join('');
 const same=p.sameInBothModes,accent=same?(p.accent||cs[0]):light?mix(cs[1],'#18342D',.58):cs[0],bright=[1,3,5].map(i=>{const v=parseInt(accent.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}),ink=same?(bright[0]*.2126+bright[1]*.7152+bright[2]*.0722>.3?'#18282A':'#FFFFFF'):light?'#FFFFFF':'#18282A';document.body.style.setProperty('--accent',accent);document.body.style.setProperty('--accent-ink',ink);
 document.body.style.setProperty('--card',light?p.lightBackground:p.background);document.body.style.setProperty('--panel',light?mix(p.lightBackground,cs[0],.035):mix(p.background,'#0E1118',.38));
 document.body.style.setProperty('--field',light?mix('#FFFFFF',cs[0],.025):mix(p.background,'#FFFFFF',.025));
 $('themeSelect').value=state.global.theme;$('paletteDots').innerHTML=cs.map(c=>`<i style="background:${c}"></i>`).join('');syncSelects();
}
function syncSelects(){
 for(const [select,entry]of selectControls){if(!select.isConnected){entry.ui.remove();entry.observer.disconnect();selectControls.delete(select);continue;}const ui=entry.ui;ui.disabled=select.disabled;ui.hidden=select.hidden;const value=String(Math.max(0,select.selectedIndex));if(ui.value!==value)ui.value=value;}
}
function upgradeSelect(select){
 if(selectControls.has(select))return;
 const ui=document.createElement('sl-select');ui.className='judy-select';ui.size='small';ui.hoist=true;ui.setAttribute('aria-label',select.getAttribute('aria-label')||select.closest('label')?.childNodes[0]?.textContent?.trim()||'Choose an option');
 if(select.id)ui.dataset.select=select.id;else if(select.dataset.field)ui.dataset.fieldControl=select.dataset.field;
 select.classList.add('native-select');select.tabIndex=-1;select.setAttribute('aria-hidden','true');select.after(ui);
 const rebuild=()=>{const value=String(Math.max(0,select.selectedIndex));ui.innerHTML=[...select.options].map((o,i)=>`<sl-option value="${i}" ${o.disabled?'disabled':''} ${o.hidden?'hidden':''}>${esc(o.textContent)}</sl-option>`).join('');ui.value=value;ui.disabled=select.disabled;ui.hidden=select.hidden;};
 ui.addEventListener('sl-change',e=>{e.stopPropagation();const index=Number(ui.value);if(!Number.isInteger(index)||select.selectedIndex===index)return;select.selectedIndex=index;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));syncSelects();});
 const observer=new MutationObserver(rebuild);observer.observe(select,{subtree:true,childList:true,attributes:true,characterData:true,attributeFilter:['disabled','hidden','label','selected','value']});selectControls.set(select,{ui,observer});rebuild();
}
function installControls(){
 const upgrade=root=>{if(root.nodeType!==1)return;if(root.matches('select'))upgradeSelect(root);root.querySelectorAll('select').forEach(upgradeSelect);if(root.matches('textarea'))autoGrow(root);root.querySelectorAll('textarea').forEach(autoGrow);};upgrade(document.body);
 new MutationObserver(records=>{for(const r of records)for(const node of r.addedNodes)if(node.nodeType===1&&!node.matches('sl-select,sl-option'))upgrade(node);}).observe(document.body,{childList:true,subtree:true});
 document.addEventListener('input',e=>{if(e.target.tagName==='TEXTAREA')autoGrow(e.target);});setInterval(syncSelects,200);
}
function hideChartHover(){clearTimeout(hoverTimer);$('chartHover').hidden=true;hoverKey='';}
function positionHover(c,clientX,clientY){
 const panel=$('chartHover'),rect=$('card-'+c.id).getBoundingClientRect(),w=panel.offsetWidth,h=panel.offsetHeight,gap=14;
 const y=clamp(clientY-h*.35,12,innerHeight-h-12),candidates=[{x:rect.right+gap,y},{x:rect.left-w-gap,y},{x:clamp(clientX-w/2,12,innerWidth-w-12),y:rect.top-h-gap},{x:clamp(clientX-w/2,12,innerWidth-w-12),y:rect.bottom+gap}];
 const fits=p=>p.x>=8&&p.y>=8&&p.x+w<=innerWidth-8&&p.y+h<=innerHeight-8;
 const chartsRects=[...document.querySelectorAll('.card-chart')].map(el=>el.getBoundingClientRect());
 const clear=p=>!chartsRects.some(r=>p.x<r.right&&p.x+w>r.left&&p.y<r.bottom&&p.y+h>r.top);
 // The sidebar is a safe fallback when neighboring charts occupy every side.
 const pos=candidates.find(p=>fits(p)&&clear(p))||{x:Math.max(8,(document.querySelector('.sidebar').clientWidth-w)/2),y};
 panel.style.left=pos.x+'px';panel.style.top=pos.y+'px';
}
function showChartHover(c,p){
 if(gesture||!p||p.componentType!=='series')return;clearTimeout(hoverTimer);const panel=$('chartHover'),row=p.data?._row,job=state.job,t=VIZ.theme(c,state.global),cs=VIZ.colors(c,state.global);
 const key=[c.id,p.seriesIndex,p.dataIndex,row?.index].join(':');if(key===hoverKey&&!panel.hidden){const ev=p.event?.event;if(ev)positionHover(c,ev.clientX,ev.clientY);return;}hoverKey=key;
 const chunk=row?job.chunks[row.index]:null,label=c.type==='stream'?p.seriesName:row?job.config.options[row.label_index]?.label:p.name||p.seriesName||c.title;
 const M=VIZ.measure(c.type==='context'?{...c,type:c.contextViz||'area'}:c,job),score=row?M.of(row):null,smoothed=row&&c.type==='area'?VIZ.plotted.get(c.id)?.get(row.index):undefined,nameKey=row?VIZ.itemNameKey(c,job):'',title=row&&!row._bin&&nameKey.startsWith('field:')&&chunk?.timestamp===undefined?VIZ.itemName(c,job,row.index).replace(/^#/,'Item '):row?._bin?`Items ${(row._bin.from+1).toLocaleString()}–${(row._bin.to+1).toLocaleString()} · average of ${row._bin.count.toLocaleString()}`:chunk?(chunk.timestamp!==undefined?`Frame ${chunk.frame} · ${chunk.timestamp.toFixed(2)} s`:chunk.image?'Image '+(row.index+1):'Item '+(row.index+1)):c.title;
 let detail='';if(chunk?.image)detail=`<img src="${esc(state.status.media_base+chunk.image)}" alt="${esc(chunk.text||title)}">`;else if(chunk?.text)detail=`<p class="hover-excerpt">${esc(chunk.text.slice(0,420))}${chunk.text.length>420?'…':''}</p>`;
 const labelIndex=c.type==='stream'?p.seriesIndex:row?.label_index;const color=Number.isInteger(labelIndex)?VIZ.optionColors(job.config,c.palette==='global'?state.global.palette:c.palette,c.theme==='global'?state.global.theme:c.theme,c.reverse)[labelIndex]:cs[0];
 let metrics=row?`<div class="hover-metrics"><div><small>${esc(M.name)}</small><strong>${score.toFixed(1)}<span>${M.unit==='%'?'%':' / 100'}</span></strong></div>${smoothed!==undefined&&smoothed!==null&&Math.abs(smoothed-score)>.05?`<div><small>Rolling mean</small><strong>${smoothed.toFixed(1)}</strong></div>`:M.key==='certainty'?'':`<div><small>Top label</small><strong>${(row.certainty*100).toFixed(1)}<span>%</span></strong></div>`}</div>`:`<div class="hover-stat">${esc(Array.isArray(p.value)?p.value.at(-1):p.value??'')}</div>`;
 if(c.type==='heatmap'&&Array.isArray(p.value))metrics=`<div class="hover-metrics"><div><small>${esc(job.config.options[p.data?._label??p.value[1]]?.label)}</small><strong>${(p.value[2]*100).toFixed(1)}<span>%</span></strong></div></div>`;
 if(c.type==='stream'&&Array.isArray(p.value))metrics=`<div class="hover-metrics"><div><small>Probability</small><strong>${p.value[1].toFixed(1)}<span>%</span></strong></div></div>`;
 if(c.type==='delta'&&Array.isArray(p.value))metrics=`<div class="hover-metrics"><div><small>${VIZ.windowOf(c,VIZ.plotRows(c,job).length)>1?'Change in the rolling mean':'Change from the previous item'}</small><strong>${p.value[1]>0?'+':''}${p.value[1].toFixed(1)}<span> points</span></strong></div></div>`;
 if(c.type==='ridge'){const index=p.data?._label??(Array.isArray(p.value)?p.value[1]:p.value),items=VIZ.rowsFor(c,job).filter(r=>r.label_index===index);metrics=`<div class="hover-metrics"><div><small>Items</small><strong>${items.length}</strong></div><div><small>Mean ${esc(M.lower)}</small><strong>${items.length?(items.reduce((a,r)=>a+M.of(r),0)/items.length).toFixed(1):'—'}</strong></div></div>`;}
 if(c.type==='distribution')metrics=`<div class="hover-metrics"><div><small>Items in this interval</small><strong>${Number(p.value)||0}</strong></div></div>`;
 if(c.type==='treemap')metrics=`<div class="hover-metrics"><div><small>Items</small><strong>${p.value}</strong></div><div><small>Share</small><strong>${(p.value/Math.max(1,VIZ.rowsFor(c,job).length)*100).toFixed(1)}<span>%</span></strong></div></div>`;
 if(c.type==='transitions')metrics=`<div class="hover-metrics"><div><small>${p.dataType==='edge'?esc(job.config.options[+p.data.source]?.label)+' → '+esc(job.config.options[+p.data.target]?.label):'Items'}</small><strong>${p.value}</strong></div></div>`;
 if(c.type==='cumulative'&&Array.isArray(p.value))metrics=`<div class="hover-metrics"><div><small>${esc(M.name)} ≤ ${p.value[0].toFixed(1)}</small><strong>${p.value[1].toFixed(1)}<span>% of items</span></strong></div></div>`;
 panel.style.setProperty('--hover-bg',t.bg);panel.style.setProperty('--hover-text',t.text);panel.style.setProperty('--hover-muted',t.muted);panel.innerHTML=`${detail}<div class="hover-body"><div class="hover-heading">${esc(title)}</div><div class="hover-label"><i style="background:${color}"></i>${esc(label)}</div>${metrics}</div>`;panel.hidden=false;
 const e=p.event?.event,r=$('chart-'+c.id).getBoundingClientRect(),x=e?.clientX??r.left+r.width/2,y=e?.clientY??r.top+r.height/2;positionHover(c,x,y);panel.querySelector('img')?.addEventListener('load',()=>{if(!panel.hidden)positionHover(c,x,y);},{once:true});
}
function sourceEntries(){const doc=state.doc;if(!doc)return[];return doc.items?.length?doc.items.map((item,i)=>({...item,index:i,name:item.timestamp!==undefined?`Frame ${item.frame??i+1}`:(item.text||item.name||'Image '+(i+1))})): [{index:0,name:doc.name,kind:doc.structured?'data':'text',text:doc.text||'',words:doc.words}];}
function wireSequenceHover(c,chart){
 if(!['area','stream','delta'].includes(c.type))return;
 chart.getZr().on('mousemove',e=>{if(gesture)return;const pixel=[e.offsetX,e.offsetY];if(!chart.containPixel({gridIndex:0},pixel)){hideChartHover();return;}const [x,y]=chart.convertFromPixel({gridIndex:0},pixel),rows=VIZ.rowsFor(c,state.job);if(!rows.length)return;const X=VIZ.xAxisOf(c,state.job),M=VIZ.measure(c,state.job),gap=r=>{const v=X.at(r.index);return v===null||v===undefined?Infinity:Math.abs(v-x);};let row=rows.reduce((a,b)=>gap(a)<=gap(b)?a:b);let j=row.label_index,value=M.of(row);
  if(c.type==='stream'){let total=0;j=row.probabilities.findIndex(p=>(total+=p*100)>=y);j=Math.max(0,j);value=row.probabilities[j]*100;}
  if(c.type==='delta'){const i=rows.indexOf(row);if(!i){hideChartHover();return;}const own=VIZ.plotted.get(c.id)?.get(row.index);value=own??value-M.of(rows[i-1]);}
  const rect=chart.getDom().getBoundingClientRect();showChartHover(c,{componentType:'series',seriesIndex:j,seriesName:state.job.config.options[j].label,dataIndex:row.index,data:{_row:row},value:[x,value],event:{event:{clientX:rect.left+e.offsetX,clientY:rect.top+e.offsetY}}});
 });
}
function fileMarkup(item){return `<button class="file-tile" data-file-index="${item.index}" title="${esc(item.name)}">${item.image?`<img loading="lazy" src="${esc(state.status.media_base+item.image)}" alt="${esc(item.name)}">`:`<span class="file-art">${icon(item.kind==='data'?'grid':'file')}</span>`}<strong>${esc(item.name)}</strong>${item.timestamp!==undefined?`<small>${item.timestamp.toFixed(2)} s</small>`:''}</button>`;}
function bindFiles(root){root.querySelectorAll('[data-file-index]').forEach(b=>b.onclick=()=>guarded(async()=>{if($('filesDialog').open)$('filesDialog').close();$('chunksDialog').showModal();syncChunkControls();await refreshChunks();chunkSelection=+b.dataset.fileIndex;chunkPage=Math.floor(chunkSelection/60);renderChunkPreview();}));}
function renderFiles(){const entries=sourceEntries();$('currentFilesHeading').hidden=$('currentFiles').hidden=!entries.length;$('currentFiles').innerHTML=entries.slice(0,4).map(fileMarkup).join('');bindFiles($('currentFiles'));$('viewFilesBtn').textContent=entries.length>4?`View all ${entries.length}`:'View all';}
function renderFilesGallery(){const entries=sourceEntries(),pageSize=36;filesPage=clamp(filesPage,0,Math.max(0,Math.ceil(entries.length/pageSize)-1));$('filesGallery').innerHTML=entries.slice(filesPage*pageSize,(filesPage+1)*pageSize).map(fileMarkup).join('');bindFiles($('filesGallery'));$('filesPage').textContent=`${filesPage*pageSize+1}–${Math.min(entries.length,(filesPage+1)*pageSize)} / ${entries.length}`;$('filesPrevious').disabled=!filesPage;$('filesNext').disabled=(filesPage+1)*pageSize>=entries.length;}
function installPolish(){
 renderOptions=renderRankCards;
 cardElement=function(c){const t=VIZ.theme(c,state.global),el=document.createElement('article');el.id='card-'+c.id;el.className='viz-card grid-stack-item-content';el.style.background=t.bg;el.style.color=t.text;el.innerHTML=`<div class="card-head"><button class="card-grip icon" title="Drag card · arrow keys to reorder" aria-label="Move ${esc(c.title)}">${icon('grip')}</button><div class="card-title">${esc(c.title)}</div><div class="card-tools"><button class="icon" data-action="edit" aria-label="Edit ${esc(c.title)}" title="Edit">${icon('edit')}</button><button class="icon" data-action="source" aria-label="Explore source" title="Explore source">${icon('eye')}</button><button class="icon" data-action="export" aria-label="Export ${esc(c.title)}" title="Export">${icon('download')}</button></div></div><div class="card-chart" id="chart-${c.id}"></div>`;el.querySelector('[data-action=edit]').onclick=()=>editCard(c.id);el.querySelector('[data-action=source]').onclick=()=>inspect(VIZ.rowsFor(c,state.job)[0]?.index||0);el.querySelector('[data-action=export]').onclick=()=>guarded(()=>exportCard(c));return el;};
 mountChart=function(c){const el=$('chart-'+c.id);const chart=echarts.init(el,null,{renderer:'canvas',devicePixelRatio:devicePixelRatio});charts.set(el.id,chart);const option=VIZ.make(c,state.job,state.global);VIZ.layout(option,c,el.clientWidth,el.clientHeight);chart.setOption(option);VIZ.finish(chart,c);chart.on('click',p=>{if(performance.now()>=suppressCardClickUntil&&p.data?._row)inspect(p.data._row.index);});chart.on('mouseover',p=>showChartHover(c,p));chart.on('mousemove',p=>showChartHover(c,p));chart.on('mouseout',()=>{hoverTimer=setTimeout(hideChartHover,70);});chart.getZr().on('globalout',hideChartHover);wireSequenceHover(c,chart);chartSizer.observe(el);};
 renderGrid=function(){if(gesture){pendingGrid=true;return;}normalizeColors();syncTheme();hideChartHover();const has=!!state.job?.results.length;$('emptyState').hidden=has;$('workspaceTitle').textContent=state.job?.config.name||$('trackName').value;$('sourceTitle').textContent=state.job?.document_name||state.doc?.name||'CLASSIFY · VISUALIZE · EXPLORE';$('resultCount').textContent=has?`${state.job.results.length} items`:'';
  // Keep live chart instances across color and data updates. No DOM reflow during gestures.
  const ids=state.cards.map(c=>c.id),existing=dashboard?.engine.nodes.map(n=>n.id)||[];
  if(has&&dashboard&&!state.forceLayout&&ids.length===existing.length&&ids.every(id=>existing.includes(id))){layoutLoading=true;dashboard.batchUpdate();for(const c of state.cards){const layout=c.layouts?.[dashboard.getColumn()];if(layout){dashboard.update($('card-'+c.id).parentElement,layout);c.span=layout.w;c.height=layout.h*36-72;}}dashboard.batchUpdate(false);layoutLoading=false;for(const c of state.cards)updateCard(c);}
  else{chartSizer.disconnect();charts.forEach(c=>c.dispose());charts.clear();layoutLoading=true;dashboard?.destroy(false);dashboard=null;$('bento').innerHTML='';layoutLoading=false;if(has)mountDashboard();}
  state.forceLayout=false;syncEditing();syncPresetSelect();syncSelects();renderFiles();
 };
 updateCard=function(c){const el=$('card-'+c.id),chart=charts.get('chart-'+c.id);if(!el||!chart)return;const t=VIZ.theme(c,state.global);el.style.background=t.bg;el.style.color=t.text;el.querySelector('.card-title').textContent=c.title;layoutLoading=true;dashboard?.update(el.parentElement,{w:Math.min(dashboard.getColumn(),c.span),h:Math.max(9,Math.round((c.height+72)/36))});layoutLoading=false;const node=el.parentElement.gridstackNode;if(node){c.layouts??={};c.layouts[dashboard.getColumn()]={x:node.x,y:node.y,w:node.w,h:node.h};}chart.resize();const option=VIZ.make(c,state.job,state.global);VIZ.layout(option,c,chart.getWidth(),chart.getHeight());chart.setOption(option,true);syncEditing();};
 const oldShow=showDocument;showDocument=function(doc){oldShow(doc);filesPage=0;renderFiles();};
 const view=viewState;viewState=()=>({...view(),uiVersion:2});
 const opened=openRun;openRun=async function(id){await opened(id);if(!state.job.view?.uiVersion){for(const c of state.cards){c.legend=true;c.showSubtitle=false;c.fontSize=Math.max(12,c.fontSize);c.innerRadius=Math.max(48,c.innerRadius);}renderGrid();persist();}renderOptions(optionsFromForm());syncTheme();};
 const editor=renderEditor;renderEditor=function(){editor();syncSelects();};
 const edit=edited;edited=function(){edit();saveDashboard();};
 $('viewFilesBtn').onclick=()=>{renderFilesGallery();$('filesDialog').showModal();};$('filesPrevious').onclick=()=>{filesPage--;renderFilesGallery();};$('filesNext').onclick=()=>{filesPage++;renderFilesGallery();};
 let responsiveFrame=0;installControls();new ResizeObserver(()=>{cancelAnimationFrame(responsiveFrame);responsiveFrame=requestAnimationFrame(adaptDashboard);}).observe($('bento'));document.querySelector('main').addEventListener('scroll',hideChartHover,{passive:true});window.addEventListener('blur',hideChartHover);document.addEventListener('pointerdown',e=>{if(!e.target.closest('.card-chart'))hideChartHover();});
}
