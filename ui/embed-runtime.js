const job={model_name:packageData.model,document_name:packageData.source_name,config:packageData.configuration,tag_cutoffs:packageData.tag_cutoffs,chunks:packageData.chunks,results:packageData.results},theme=packageData.theme;
document.body.style.background=VIZ.theme({theme:'global',palette:'global'},theme).bg;
for(const card of packageData.cards){
 if(['source','gallery','reader','across'].includes(card.type))continue;
 const article=document.createElement('article'),heading=document.createElement('h2'),plot=document.createElement('div'),t=VIZ.theme(card,theme);heading.textContent=card.title;article.style.background=t.bg;article.style.color=t.text;plot.className='plot';article.append(heading);document.querySelector('#cards').append(article);
 let source,slider;if(card.type==='context'){source=document.createElement('div');source.className='source';slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=Math.max(0,VIZ.rowsFor(card,job).length-1);slider.value=card.contextIndex||0;slider.setAttribute('aria-label','Browse source');article.append(source,slider);plot.style.height='130px';}
 article.append(plot);const chart=echarts.init(plot),proxy={...card,type:card.type==='context'?card.contextViz||'area':card.type};
 const draw=()=>{const option=VIZ.make(proxy,job,theme);VIZ.layout(option,proxy,plot.clientWidth,plot.clientHeight,0,true);chart.setOption(option,true);VIZ.finish(chart,proxy);};
 if(slider){const browse=()=>{source.replaceChildren();const rows=VIZ.rowsFor(card,job),row=rows[+slider.value],chunk=row&&job.chunks[row.index];if(!chunk)return;if(chunk.image){const img=document.createElement('img');img.src=chunk.image;img.alt=chunk.text||'Source';source.append(img);}else source.textContent=chunk.text||'Source omitted';};slider.oninput=browse;browse();chart.on('click',p=>{if(p.data?._row){slider.value=VIZ.rowsFor(card,job).findIndex(r=>r.index===p.data._row.index);browse();}});}
 new ResizeObserver(()=>{chart.resize();draw();}).observe(plot);document.fonts.ready.then(draw);draw();
}
