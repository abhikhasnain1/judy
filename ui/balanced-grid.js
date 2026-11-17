/* Filled, equal-height rows. Order and ratios are saved; empty cells cannot exist. */
class BalancedGrid {
 constructor(host){this.host=host;this.rows=[];this.engine={nodes:[]};this.sorter=null;this.frame=0;this.resizing=false;this.resizeFrame=0;this.host.classList.add('balanced-grid');this.host.classList.remove('grid-stack');this.main=host.closest('main');this.observer=new ResizeObserver(()=>{cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>this.layout());});this.observer.observe(this.main);}
 getColumn(){return Math.max(1,Math.min(4,Math.floor((this.host.clientWidth+16)/456)));}
 rowLimit(index){return Math.min(600,...this.rows[index].map(c=>$('card-'+c.id).getBoundingClientRect().width));}
 resizeRow(index,delta,heights=this.rows.map(row=>$('card-'+row[0].id).getBoundingClientRect().height),filled=this.fillsViewport){
  if(filled){if(this.rows.length===1)return;const other=index===this.rows.length-1?index-1:index+1,change=clamp(delta,Math.max(300-heights[index],heights[other]-this.rowLimit(other)),Math.min(this.rowLimit(index)-heights[index],heights[other]-300)),next=[...heights];next[index]+=change;next[other]-=change;this.rows.forEach((row,i)=>row.forEach(c=>c.fillWeight=Math.max(0,next[i]-300)));}
  else this.rows[index].forEach(c=>c.rowHeight=clamp(heights[index]+delta,Math.min(300,this.rowLimit(index)),this.rowLimit(index)));
 }
 layout(){
  const gap=16,scrollbar=this.main.offsetWidth-this.main.clientWidth;this.main.style.setProperty('--workspace-right',Math.max(0,gap-scrollbar)+'px');
  const hostWidth=this.host.clientWidth,count=this.getColumn(),cards=state.cards,rows=[],numRows=Math.ceil(cards.length/count);let offset=0;
  for(let r=0;r<numRows;r++){const size=Math.ceil((cards.length-offset)/(numRows-r));rows.push(cards.slice(offset,offset+size));offset+=size;}
  this.rows=rows;const nodes=[];let top=0;
  // Compute widths once, before any DOM writes can create a temporary scrollbar.
  const rowWidths=rows.map(list=>{const available=hostWidth-gap*(list.length-1),base=Math.min(400,available/list.length),weights=list.map(c=>clamp(c.ratio||(['area','stream','heatmap','ranked','context'].includes(c.type)?1.35:1),.5,2)),sum=weights.reduce((a,b)=>a+b,0),extra=Math.max(0,available-base*list.length);return weights.map(w=>base+extra*w/sum-.04/list.length);});
  const limits=rowWidths.map(widths=>Math.min(600,Math.floor(Math.min(...widths)))),minimum=limits.map(h=>Math.min(300,h));
  const preferred=rows.map((list,i)=>clamp(Math.round(list.reduce((a,c)=>a+(c.rowHeight??((c.height||296)+64)),0)/list.length),minimum[i],limits[i]));
  const room=Math.max(0,this.main.clientHeight-this.main.querySelector('.workspace-bar').offsetHeight-gap),natural=preferred.reduce((a,b)=>a+b,0)+gap*Math.max(0,rows.length-1);
  const capacity=limits.reduce((a,b)=>a+b,0)+gap*Math.max(0,rows.length-1);
  this.fillsViewport=!!cards.length&&natural<=room&&capacity>=room;
  const heights=[...preferred];
  if(natural<room){
   const weights=rows.map((list,i)=>list.reduce((a,c)=>a+(c.fillWeight??Math.max(1,preferred[i]-minimum[i])),0)/list.length);
   heights.splice(0,heights.length,...minimum);let remaining=Math.min(room,capacity)-gap*Math.max(0,rows.length-1)-minimum.reduce((a,b)=>a+b,0);
   let active=rows.map((_,i)=>i);while(remaining>.01&&active.length){const total=active.reduce((a,i)=>a+weights[i],0),budget=remaining;for(const i of active){const share=total?weights[i]/total:1/active.length,add=Math.min(limits[i]-heights[i],budget*share);heights[i]+=add;remaining-=add;}active=active.filter(i=>limits[i]-heights[i]>.01);}
  }
  for(const [ri,list]of rows.entries()){
   const height=heights[ri];let left=0;
   for(const [i,c]of list.entries()){
    const el=$('card-'+c.id);if(!el)continue;const width=rowWidths[ri][i];
    el.style.setProperty('--slot-width',width+'px');el.style.setProperty('--slot-height',height+'px');el.style.width=width+'px';el.style.height=height+'px';el.dataset.row=ri;el.dataset.column=i;
    c.rowHeight??=preferred[ri];c.height=height-64;nodes.push({id:c.id,x:left,y:top,w:width,h:height,el});left+=width+16;
   }top+=height+16;
  }this.engine.nodes=nodes;this.host.style.minHeight=cards.length?top-16+'px':'0';
 }
 mount(){
  this.layout();this.sorter=Sortable.create(this.host,{draggable:'.viz-card',handle:'.card-head,.card-grip',filter:'button:not(.card-grip),input,textarea,sl-select,.ratio-resize',preventOnFilter:false,animation:reducedMotion()?0:160,forceFallback:true,fallbackOnBody:true,fallbackTolerance:4,ghostClass:'card-sort-placeholder',fallbackClass:'card-sort-floating',swapThreshold:.7,invertSwap:false,
   direction:(_e,target,dragged)=>target?.dataset.row===dragged?.dataset.row?'horizontal':'vertical',
   onClone:({item,clone})=>{const source=item.querySelectorAll('canvas');clone.querySelectorAll('canvas').forEach((canvas,i)=>{canvas.width=source[i].width;canvas.height=source[i].height;canvas.getContext('2d').drawImage(source[i],0,0);});},
   onStart:({item})=>{requestAnimationFrame(()=>{const floating=document.querySelector('.card-sort-floating'),source=item.querySelectorAll('canvas');floating?.querySelectorAll('canvas').forEach((canvas,i)=>{canvas.width=source[i].width;canvas.height=source[i].height;canvas.getContext('2d').drawImage(source[i],0,0);});});gesture={kind:'balanced-sort'};hideChartHover();document.body.classList.add('manipulating');closeFloatingPanels();},
   onChange:()=>{const order=[...this.host.children].filter(el=>el.classList.contains('viz-card')&&!el.classList.contains('sortable-fallback')).map(el=>el.id.slice(5));state.cards.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));this.layout();},
   onEnd:()=>{gesture=null;document.body.classList.remove('manipulating');suppressCardClickUntil=performance.now()+150;this.layout();syncPresetSelect();persist();if(pendingGrid){pendingGrid=false;renderGrid();}}
  });
  this.host.querySelectorAll('.ratio-resize').forEach(handle=>{handle.onpointerdown=e=>this.startResize(e,handle.closest('.viz-card'));handle.onkeydown=e=>{if(!e.key.startsWith('Arrow'))return;e.preventDefault();const c=state.cards.find(c=>c.id===handle.closest('.viz-card').id.slice(5)),index=+handle.closest('.viz-card').dataset.row;if(['ArrowUp','ArrowDown'].includes(e.key))this.resizeRow(index,e.key==='ArrowDown'?20:-20);else c.ratio=clamp((c.ratio||1)+(e.key==='ArrowRight'?.15:-.15),.5,2);this.layout();persist();};});
 }
 startResize(e,el){
  if(e.button!==0||gesture)return;e.preventDefault();e.stopPropagation();closeFloatingPanels();hideChartHover();const handle=e.currentTarget,c=state.cards.find(c=>c.id===el.id.slice(5)),row=this.rows[+el.dataset.row],i=row.indexOf(c),other=row[i===row.length-1?i-1:i+1];
  const rect=el.getBoundingClientRect(),otherRect=other?$('card-'+other.id).getBoundingClientRect():null,start=state.cards.map(c=>({id:c.id,ratio:c.ratio,rowHeight:c.rowHeight,fillWeight:c.fillWeight})),heights=this.rows.map(row=>$('card-'+row[0].id).getBoundingClientRect().height),filled=this.fillsViewport;
  gesture={kind:'balanced-resize'};this.resizing=true;this.sorter.option('disabled',true);document.body.classList.add('manipulating','resizing-cards');handle.setPointerCapture(e.pointerId);
  const move=event=>{cancelAnimationFrame(this.resizeFrame);this.resizeFrame=requestAnimationFrame(()=>{
   this.resizeRow(+el.dataset.row,event.clientY-e.clientY,heights,filled);
   if(other){const total=rect.width+otherRect.width,delta=(event.clientX-e.clientX)*(i===row.length-1?-1:1),min=Math.min(400,total/2),newWidth=clamp(rect.width+delta,min,total-min),available=this.host.clientWidth-16*(row.length-1),base=Math.min(400,available/row.length),extra=available-base*row.length;
    if(extra>1){const ratios=row.map(c=>clamp(c.ratio||(['area','stream','heatmap','ranked','context'].includes(c.type)?1.35:1),.5,2)),sum=ratios.reduce((a,b)=>a+b,0),pool=ratios[i]+ratios[row.indexOf(other)],fraction=clamp((newWidth-base)/Math.max(1,total-base*2),.2,.8);c.ratio=clamp(pool*fraction,.5,2);other.ratio=clamp(pool*(1-fraction),.5,2);}
   }this.layout();
  });};
  const end=(cancel=false)=>{cancelAnimationFrame(this.resizeFrame);if(cancel)for(const saved of start){const c=state.cards.find(c=>c.id===saved.id);Object.assign(c,saved);}handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',release);handle.removeEventListener('pointercancel',cancelled);document.removeEventListener('keydown',key);window.removeEventListener('blur',cancelled);try{handle.releasePointerCapture(e.pointerId);}catch(_){}gesture=null;this.resizing=false;this.sorter.option('disabled',false);document.body.classList.remove('manipulating','resizing-cards');this.layout();persist();if(pendingGrid){pendingGrid=false;renderGrid();}};
  const release=()=>end(false),cancelled=()=>end(true),key=e=>{if(e.key==='Escape')end(true);};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',release);handle.addEventListener('pointercancel',cancelled);document.addEventListener('keydown',key);window.addEventListener('blur',cancelled);
 }
 update(el,values){const c=state.cards.find(c=>c.id===el.id?.slice(5));if(c){if(values.h)c.rowHeight=clamp(values.h,300,600);if(values.w)c.ratio=clamp(values.w,.5,2);}this.layout();}
 destroy(){this.observer.disconnect();this.sorter?.destroy();cancelAnimationFrame(this.frame);cancelAnimationFrame(this.resizeFrame);}
}

