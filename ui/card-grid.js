/* The workspace grid. Cards occupy whole cells: any number of columns wide, any whole number of rows tall. */
const GRID_GAP=16,GRID_MIN_COLUMN=250,GRID_MAX_COLUMNS=6,GRID_MAX_ROWS=4,GRID_ROW_SIZES={compact:280,comfortable:350,tall:440};
const WIDE_CARDS=['area','stream','heatmap','ranked','context'];

/* Places cards in order, each in the first gap it fits, then grows cards into any cell left empty. */
function packCards(items,columns){
 const cells=[],taken=(x,y)=>!!cells[y]?.[x],free=(x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)if(i<0||i>=columns||taken(i,j))return false;return true;},mark=(p,x,y,w,h)=>{for(let j=y;j<y+h;j++){cells[j]??=[];for(let i=x;i<x+w;i++)cells[j][i]=p;}};
 const placed=items.map(item=>{const w=Math.max(1,Math.min(columns,item.w||1)),h=Math.max(1,Math.min(GRID_MAX_ROWS,item.h||1));for(let y=0;;y++)for(let x=0;x<=columns-w;x++)if(free(x,y,w,h)){const p={id:item.id,x,y,w,h};mark(p,x,y,w,h);return p;}});
 const bottom=Math.max(0,...placed.map(p=>p.y+p.h));
 for(let changed=true;changed;){changed=false;for(const p of placed){
  if(free(p.x+p.w,p.y,1,p.h)){mark(p,p.x+p.w,p.y,1,p.h);p.w++;changed=true;}
  if(free(p.x-1,p.y,1,p.h)){mark(p,p.x-1,p.y,1,p.h);p.x--;p.w++;changed=true;}
  if(p.y+p.h<bottom&&free(p.x,p.y+p.h,p.w,1)){mark(p,p.x,p.y+p.h,p.w,1);p.h++;changed=true;}
 }}
 return placed;
}
function normalizeCardSize(c){if(!Number.isInteger(c.w))c.w=(c.ratio||1)>=1.3||WIDE_CARDS.includes(c.type)?2:1;if(!Number.isInteger(c.h))c.h=(c.rowHeight||0)>=560?2:1;}

class CardGrid {
 constructor(host){this.host=host;this.engine={nodes:[]};this.sorter=null;this.frame=0;this.host.classList.add('balanced-grid');this.host.classList.remove('grid-stack');this.main=host.closest('main');this.observer=new ResizeObserver(()=>{cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>this.layout());});this.observer.observe(this.main);this.observer.observe(this.host);}
 maxColumns(){return clamp(Math.floor((this.host.clientWidth+GRID_GAP)/(GRID_MIN_COLUMN+GRID_GAP)),1,GRID_MAX_COLUMNS);}
 getColumn(){return Math.min(this.maxColumns(),clamp(state.global.columns||4,1,GRID_MAX_COLUMNS));}
 rowHeight(){return GRID_ROW_SIZES[state.global.rowSize]||GRID_ROW_SIZES.comfortable;}
 cellWidth(){const n=this.getColumn();return (this.host.clientWidth-GRID_GAP*(n-1))/n;}
 layout(){
  const scrollbar=this.main.offsetWidth-this.main.clientWidth;this.main.style.setProperty('--workspace-right',Math.max(0,GRID_GAP-scrollbar)+'px');
  state.cards.forEach(normalizeCardSize);const columns=this.getColumn(),row=this.rowHeight();this.host.style.setProperty('--grid-columns',columns);this.host.style.setProperty('--grid-row',row+'px');
  this.engine.nodes=packCards(state.cards,columns);
  for(const node of this.engine.nodes){const el=$('card-'+node.id);if(!el)continue;el.style.gridColumn=`${node.x+1} / span ${node.w}`;el.style.gridRow=`${node.y+1} / span ${node.h}`;const full=node.w>=columns,button=el.querySelector('[data-action=full]');if(button){button.setAttribute('aria-pressed',full);button.title=button.ariaLabel=full?'Return to previous width':'Fill the whole row';button.disabled=columns===1;}const c=state.cards.find(c=>c.id===node.id);if(c)c.height=node.h*row+(node.h-1)*GRID_GAP-64;}
 }
 /* Sets a card's size. Cards beside it give up or take the difference, so rows stay filled. */
 resizeCard(c,w,h,live=false){
  const columns=this.getColumn(),nodes=this.engine.nodes,self=nodes.find(n=>n.id===c.id),card=n=>state.cards.find(x=>x.id===n.id);if(!self)return;
  w=clamp(w,1,columns);h=clamp(h,1,GRID_MAX_ROWS);const row=nodes.filter(n=>n.y===self.y).sort((a,b)=>a.x-b.x);row.forEach(n=>{card(n).w=n.w;});
  const right=row.filter(n=>n.x>self.x),left=row.filter(n=>n.x<self.x).reverse();let change=self.w-w;
  if(change>0){const beside=right[0]||left[0];if(beside)card(beside).w+=change;else{const next=state.cards[state.cards.indexOf(c)+1];if(next)next.w=change;}}
  else for(const n of [...right,...left]){if(!change)break;const give=Math.min(-change,card(n).w-1);card(n).w-=give;change+=give;}
  c.w=w;c.h=h;this.layout();if(!live){syncPresetSelect();persist();}
 }
 toggleFull(c){const node=this.engine.nodes.find(n=>n.id===c.id),columns=this.getColumn();if(!node||columns===1)return;if(node.w>=columns)this.resizeCard(c,clamp(c.restoreWidth||Math.ceil(columns/2),1,columns-1),node.h);else{c.restoreWidth=node.w;this.resizeCard(c,columns,node.h);}}
 mount(){
  this.layout();this.sorter=Sortable.create(this.host,{draggable:'.viz-card',handle:'.card-head,.card-grip',filter:'button:not(.card-grip),input,textarea,sl-select,.card-resize',preventOnFilter:false,animation:reducedMotion()?0:160,forceFallback:true,fallbackOnBody:true,fallbackTolerance:4,ghostClass:'card-sort-placeholder',fallbackClass:'card-sort-floating',swapThreshold:.65,
   onClone:({item,clone})=>{const source=item.querySelectorAll('canvas');clone.querySelectorAll('canvas').forEach((canvas,i)=>{canvas.width=source[i].width;canvas.height=source[i].height;canvas.getContext('2d').drawImage(source[i],0,0);});},
   onStart:({item})=>{requestAnimationFrame(()=>{const floating=document.querySelector('.card-sort-floating'),source=item.querySelectorAll('canvas');floating?.querySelectorAll('canvas').forEach((canvas,i)=>{canvas.width=source[i].width;canvas.height=source[i].height;canvas.getContext('2d').drawImage(source[i],0,0);});});gesture={kind:'card-sort'};hideChartHover();document.body.classList.add('manipulating');closeFloatingPanels();},
   onChange:()=>{const order=[...this.host.children].filter(el=>el.classList.contains('viz-card')&&!el.classList.contains('sortable-fallback')).map(el=>el.id.slice(5));state.cards.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));this.layout();},
   onEnd:()=>{gesture=null;document.body.classList.remove('manipulating');suppressCardClickUntil=performance.now()+150;this.layout();syncPresetSelect();persist();if(pendingGrid){pendingGrid=false;renderGrid();}}
  });
  this.host.querySelectorAll('.card-resize').forEach(handle=>{const el=handle.closest('.viz-card');handle.onpointerdown=e=>this.startResize(e,el,handle.dataset.axis);handle.onkeydown=e=>{if(!e.key.startsWith('Arrow'))return;e.preventDefault();const c=state.cards.find(c=>c.id===el.id.slice(5)),node=this.engine.nodes.find(n=>n.id===c.id),dw=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0,dh=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;this.resizeCard(c,node.w+dw,node.h+dh);$('card-'+c.id)?.querySelector(`.card-resize[data-axis="${handle.dataset.axis}"]`)?.focus();};});
 }
 startResize(e,el,axis){
  if(e.button!==0||gesture)return;e.preventDefault();e.stopPropagation();closeFloatingPanels();hideChartHover();
  const handle=e.currentTarget,c=state.cards.find(c=>c.id===el.id.slice(5)),columns=this.getColumn(),cell=this.cellWidth(),row=this.rowHeight(),ghost=document.createElement('div'),before=state.cards.map(x=>[x,x.w,x.h]);let node=this.engine.nodes.find(n=>n.id===c.id);const start={w:node.w,h:node.h};let w=node.w,h=node.h;
  ghost.className='card-resize-ghost';ghost.innerHTML='<span></span>';this.host.append(ghost);
  const paint=()=>{ghost.style.left=node.x*(cell+GRID_GAP)+'px';ghost.style.top=node.y*(row+GRID_GAP)+'px';ghost.style.width=w*cell+(w-1)*GRID_GAP+'px';ghost.style.height=h*row+(h-1)*GRID_GAP+'px';ghost.firstChild.textContent=(w>=columns?'Full width':`${w} of ${columns} columns`)+` · ${h} ${h===1?'row':'rows'}`;};paint();
  gesture={kind:'card-resize'};this.sorter.option('disabled',true);document.body.classList.add('manipulating','resizing-cards');handle.setPointerCapture(e.pointerId);
  const move=event=>{const box=this.host.getBoundingClientRect();if(axis!=='s')w=clamp(Math.round((event.clientX-box.left-node.x*(cell+GRID_GAP)+GRID_GAP)/(cell+GRID_GAP)),1,columns-node.x);if(axis!=='e')h=clamp(Math.round((event.clientY-box.top-node.y*(row+GRID_GAP)+GRID_GAP)/(row+GRID_GAP)),1,GRID_MAX_ROWS);if(w!==node.w||h!==node.h){this.resizeCard(c,w,h,true);node=this.engine.nodes.find(n=>n.id===c.id);}paint();};
  const end=apply=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',release);handle.removeEventListener('pointercancel',cancel);document.removeEventListener('keydown',key);window.removeEventListener('blur',cancel);try{handle.releasePointerCapture(e.pointerId);}catch(_){}ghost.remove();gesture=null;this.sorter.option('disabled',false);document.body.classList.remove('manipulating','resizing-cards');suppressCardClickUntil=performance.now()+150;if(apply){if(w!==start.w||h!==start.h){syncPresetSelect();persist();}}else if(w!==start.w||h!==start.h){before.forEach(([x,bw,bh])=>{x.w=bw;x.h=bh;});this.layout();}if(pendingGrid){pendingGrid=false;renderGrid();}};
  const release=()=>end(true),cancel=()=>end(false),key=event=>{if(event.key==='Escape')end(false);};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',release);handle.addEventListener('pointercancel',cancel);document.addEventListener('keydown',key);window.addEventListener('blur',cancel);
 }
 destroy(){this.observer.disconnect();this.sorter?.destroy();cancelAnimationFrame(this.frame);}
}
function renderGridControls(){
 const host=$('gridControls'),limit=dashboard?.maxColumns?.()||GRID_MAX_COLUMNS,columns=clamp(state.global.columns||4,1,GRID_MAX_COLUMNS),size=GRID_ROW_SIZES[state.global.rowSize]?state.global.rowSize:'comfortable';
 host.innerHTML=`<div class="grid-control"><span>Cards per row</span><div class="grid-segment" role="group" aria-label="Cards per row">${[1,2,3,4,5,6].map(n=>`<button data-grid-columns="${n}" aria-pressed="${n===columns}" ${n>limit?'disabled title="The window is too narrow for this many"':''}>${n}</button>`).join('')}</div></div><div class="grid-control"><span>Row height</span><div class="grid-segment" role="group" aria-label="Row height">${[['compact','Compact'],['comfortable','Medium'],['tall','Tall']].map(([key,name])=>`<button data-grid-size="${key}" aria-pressed="${key===size}">${name}</button>`).join('')}</div></div>`;
 host.querySelectorAll('[data-grid-columns]').forEach(b=>b.onclick=()=>{state.global.columns=+b.dataset.gridColumns;state.cards.forEach(c=>{c.w=1;});dashboard?.layout();renderGridControls();persist();});
 host.querySelectorAll('[data-grid-size]').forEach(b=>b.onclick=()=>{state.global.rowSize=b.dataset.gridSize;dashboard?.layout();renderGridControls();persist();});
}
