'use strict';

// Rango medio sobre los colegios disponibles en cada medición. La selección no
// altera el universo: un RBD forma parte del grupo si cumple el criterio.
function percentileRank(score,sorted){
  if(!(score>0)||!sorted.length) return null;
  let below=0;
  while(below<sorted.length&&sorted[below]<score) below++;
  let end=below;
  while(end<sorted.length&&sorted[end]===score) end++;
  return 50*(below+end)/sorted.length;
}

function admissionPath(admission,simce,area){
  const year=admission.year;
  const steps=[['4b','4° básico',9],['6b','6° básico',7],['8b','8° básico',5],['2m','II medio',3]];
  const path=steps.map(([grade,title,offset])=>{
    const test=simce.find(p=>p.year===year-offset&&p.grade===grade&&p.subjects.includes(area));
    return {year:year-offset,title,subject:area,test};
  });
  const subject=area==='mate'?(admission.grade==='paes'?'m1':'mate'):(admission.grade==='psu'?'leng':'lect');
  path.push({year,title:admission.grade.toUpperCase(),subject,test:admission});
  return path;
}

function percentileRows(steps,chosen,population){
  return steps.map(step=>{
    const {test,subject}=step;
    const read=id=>test?academicResult(test,subject,id):{value:null,n:null};
    const scores=test?population.map(c=>read(c.id).value).filter(v=>v!==null).sort((a,b)=>a-b):[];
    const values=chosen.map(c=>{
      const result=read(c.id);
      return {...result,points:result.value,value:percentileRank(result.value,scores)};
    });
    return {...step,values,reference:50,count:scores.length};
  });
}

function costRows(tests,subject,group,location,priceBands){
  const columns=tests.map(p=>[p.rows,p.subjects.indexOf(subject)]);
  return group.map(c=>{
    let n=0,total=0;
    for(const [rows,column] of columns){
      const raw=rows[c.id]?.[column];
      const value=Array.isArray(raw)?raw[0]:raw;
      if(value>0){n++;total+=value}
    }
    return {c,n,mean:n&&n===tests.length?total/n:null,
      band:c.price==null?null:priceBands.indexOf(c.price),
      meters:location&&c.coords?location.distanceTo(c.coords):null};
  });
}

function costStatus(row,cap,radius){
  if(row.mean===null) return 'Faltan puntajes';
  if(cap!==null&&row.band===null) return 'Costo por confirmar';
  if(cap!==null&&row.band>cap) return 'Sobre presupuesto';
  if(radius!==null&&row.meters===null) return 'Sin distancia';
  if(radius!==null&&row.meters>radius) return 'Fuera del radio';
  return '';
}

function compareWithFirst(row,first,dist){
  if(row===first) return '';
  const parts=[];
  if(row.mean!==null&&first.mean!==null) parts.push(scoreGap(row.mean,first.mean)+' pts.');
  if(row.band!==null&&first.band!==null)
    parts.push(row.band===first.band?'mismo tramo':row.band<first.band?'tramo más bajo':'tramo más alto');
  if(row.meters!==null&&first.meters!==null){
    const gap=Math.round(row.meters-first.meters);
    parts.push(!gap?'igual distancia':dist(Math.abs(gap))+(gap>0?' más lejos':' más cerca'));
  }
  return parts.length?'Respecto de A · '+parts.join(' · '):'';
}

function createCostView({body,label,plain,mark,add}){
  let point,source,cap,radius,axis,highlight,map,observer,custom,order;
  const shortBands=['Gratis','1–10','10–25','25–50','50–100','>100','S/d'];
  const distances=[500,1000,2000,3000,5000,10000,15000,25000,50000];
  const dist=d=>d===null?'—':d<1000?fmt(Math.round(d))+' m':fmt(Math.round(d/100)/10)+' km';
  function reset(origin){
    source=origin.origin;
    point=source;
    custom=null;
    cap=null;
    radius=null;
    axis='price';
    order='score';
    highlight=null;
  }
  function clear(){
    observer?.disconnect();
    observer=null;
    if($('acLocation').open) $('acLocation').close();
  }
  function locate(chosen,apply){
    const box=$('acLocation');
    box.showModal();
    const coords=chosen.filter(c=>c.coords).map(c=>c.coords);
    const start=point||L.latLng(coords[0]||[-33.44,-70.65]);
    map=L.map('acLocationMap',{maxZoom:19,minZoom:3,zoomAnimation:false}).setView(start,14);
    map.attributionControl.setPrefix(false);
    const warning=$('acStreetWarning');
    warning.hidden=location.protocol!=='file:';
    if(warning.hidden) atlas.streetLayer().once('tileerror',()=>{warning.hidden=false}).addTo(map);
    const marker=L.marker(start,{draggable:true,zIndexOffset:1000,title:'Punto de partida',icon:L.divIcon({
      className:'acOrigin',iconSize:[24,24],html:icon('target')})}).addTo(map);
    chosen.forEach((c,i)=>{
      if(!c.coords) return;
      L.marker(c.coords,{interactive:false,icon:L.divIcon({className:'acMapSchool',iconSize:[27,27],
        html:mark(i)})}).addTo(map);
    });
    if(coords.length) map.fitBounds(L.latLngBounds([...coords,start]),{padding:[38,38],maxZoom:15,animate:false});
    map.on('click',e=>marker.setLatLng(e.latlng));
    $('acCenter').onclick=()=>marker.setLatLng(map.getCenter());
    $('acLocate').onclick=()=>{custom=marker.getLatLng();box.close();apply(custom)};
    box.onclose=()=>{
      map.remove();map=null;
      $('acCenter').onclick=$('acLocate').onclick=box.onclose=null;
    };
  }
  function render({tests,info,chosen,include,title,reference},cached){
    clear();
    const chosenIds=new Map(chosen.map((c,i)=>[c.id,i]));
    const options=[];
    if(source) options.push(['origin','Mi punto del mapa',source]);
    if(custom) options.push(['custom','Punto elegido',custom]);
    chosen.forEach((c,i)=>{if(c.coords) options.push([c.id,acLetter(i)+' · '+c.name,L.latLng(c.coords)])});
    const start=options.find(o=>o[2]===point)||options.find(o=>point&&o[2].equals(point))||options[0];
    point=start?.[2]||null;
    if(!point){radius=null;axis='price';order='score'}
    const origin=point;
    const rows=cached||costRows(tests,info.subject,chosen.concat(schools.filter(c=>!chosenIds.has(c.id)&&include(c))),point,ranks);
    const again=()=>render({tests,info,chosen,include,title,reference},point===origin?rows:null);
    const mine=rows.slice(0,chosen.length);
    const valid=rows.filter(row=>!costStatus(row,cap,radius));
    const shown=valid.filter(row=>axis==='price'||row.meters!==null);
    const proximity=(a,b)=>(a.meters??Infinity)-(b.meters??Infinity);
    const other=shown.filter(r=>!chosenIds.has(r.c.id)).sort((a,b)=>order==='near'?
      proximity(a,b)||b.mean-a.mean:b.mean-a.mean||proximity(a,b));
    const focus=shown.find(r=>r.c.id===highlight)||shown[0];
    const entry=row=>{
      const i=chosenIds.get(row.c.id);
      return `<tr><td>${label(row.c,i)}<small>${compareWithFirst(row,mine[0],dist)}</small></td><td>${plain(row.mean)}</td><td>${row.n}/${tests.length}</td>
        <td>${amounts.get(row.c.price)}</td><td>${dist(row.meters)}</td>
        <td>${costStatus(row,cap,radius)||(axis==='distance'&&row.meters===null?'Sin distancia':'En el gráfico')}</td></tr>`;
    };
    const limits=['Solo gratuita','Hasta $10.000','Hasta $25.000','Hasta $50.000','Hasta $100.000'];
    body.innerHTML=`<section class="acPanel">
      <div class="costSettings">
        <label>Desde<select id="acFrom">${options.map(([k,t])=>`<option value="${k}">${esc(t)}</option>`).join('')||'<option>Sin coordenadas</option>'}</select></label>
        <button class="acBack" id="acPickPoint">${icon('pin')} Marcar punto</button>
        <label>Distancia máxima<select id="acRadius" ${!point?'disabled':''}><option value="">Sin límite</option>
          ${distances.map(d=>`<option value="${d}">${dist(d)}</option>`).join('')}</select></label>
        <label>Mensualidad 2026<select id="acBudget"><option value="">Sin límite</option>
          ${limits.map((l,i)=>`<option value="${i}">${l}</option>`).join('')}</select></label>
      </div>
      </section>
      <div class="acEvo"><section class="acPanel"><div class="acHeading">
        <h3>${title} · ${tests.length===1?tests[0].year:'Media de '+tests.length+' mediciones'}</h3>
        <div class="acSwitch"><button data-axis="price" aria-pressed="${axis==='price'}">Mensualidad</button><button data-axis="distance" aria-pressed="${axis==='distance'}" ${point?'':'disabled'}>Distancia</button></div></div>
        <div class="acLegend">${fmt(shown.length)} colegios visibles · Selección en color y otros de ${esc(reference)} en gris</div>
        <div id="costPlot"></div>
        <div class="acLegend">${axis==='price'?'Mensualidad en miles de pesos · S/d = sin información':'Distancia en línea recta desde '+esc(start[1])+' · km'}</div>
        </section>
        <section class="acPanel"><div class="acHeading"><h3>Detalle del punto</h3><span>Selecciona un colegio</span></div>
          <div id="costFocus" aria-live="polite"></div>
          <div class="acHeading"><h3>Otras opciones · ${fmt(other.length)}</h3>
            <select aria-label="Ordenar otras opciones" id="acOrder"><option value="score">Mayor puntaje</option><option value="near" ${point?'':'disabled'}>Más cerca</option></select></div>
          <div class="costList">${other.slice(0,50).map(r=>`<button data-point="${r.c.id}"><span>${esc(r.c.name)}<small>${amounts.get(r.c.price)} · ${dist(r.meters)}</small></span><b>${plain(r.mean)}</b></button>`).join('')||'<p class="acLegend">Sin otras opciones. Prueba ampliar la zona o reducir las mediciones.</p>'}
          ${other.length>50?'<p class="acLegend">Se muestran las primeras 50 opciones.</p>':''}</div>
        </section></div>
      <section class="acPanel"><div class="acHeading"><h3>Colegios seleccionados</h3><span>Mediciones · ${tests.map(t=>t.year).join(', ')}</span></div>
        <div class="acScroll"><table><thead><tr><th>Colegio</th><th>${tests.length===1?'Puntaje':'Media'}</th><th>Con dato</th><th>Mensualidad 2026</th><th>Distancia</th><th>Estado</th></tr></thead>
        <tbody>${mine.map(entry).join('')}</tbody></table></div></section>`;
    $('acFrom').value=start?.[0]||'';
    $('acFrom').onchange=e=>{point=options.find(o=>o[0]===e.target.value)[2];again()};
    $('acPickPoint').onclick=()=>locate(chosen,p=>{point=p;again()});
    $('acRadius').value=radius??'';
    $('acBudget').value=cap??'';
    $('acOrder').value=order;
    $('acOrder').onchange=e=>{order=e.target.value;again()};
    $('acRadius').onchange=e=>{radius=e.target.value===''?null:+e.target.value;again()};
    $('acBudget').onchange=e=>{cap=e.target.value===''?null:+e.target.value;again()};
    body.querySelectorAll('[data-axis]').forEach(b=>b.onclick=()=>{axis=b.dataset.axis;again()});
    const plot=$('costPlot');
    const lookup=new Map(shown.map(r=>[r.c.id,r]));
    const positions=new Map();
    function inspect(row){
      highlight=row?.c.id;
      if(!row){
        $('costFocus').innerHTML='<p class="acLegend">No hay puntos para esta selección.</p>';
        return;
      }
      const {c,meters,mean}=row;
      const index=chosenIds.get(c.id);
      $('costFocus').innerHTML=`<div class="costDetail">${index===undefined?'<strong>'+esc(c.name)+'</strong>':label(c,index)}
        <small>${esc(c.comuna)} · ${types[c.type]} · RBD ${c.id}</small>
        <div><b>${plain(mean)} pts.</b><span>${amounts.get(c.price)}</span><span>${dist(meters)}</span></div>
        <small>${compareWithFirst(row,mine[0],dist)}</small>
        ${index===undefined?(chosen.length<5?'<button class="link" id="acAddPoint">+ Añadir al grupo</button>':'<small>Grupo completo · Quita un colegio para añadir otro.</small>'):''}</div>`;
      if($('acAddPoint')) $('acAddPoint').onclick=()=>add(c);
      body.querySelectorAll('.costList button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.point===highlight));
      const pos=positions.get(highlight);
      plot.querySelector('.costHalo')?.remove();
      if(pos) plot.querySelector('svg').insertAdjacentHTML('beforeend',`<circle class="costHalo" cx="${pos.x}" cy="${pos.y}" r="8" fill="none" stroke="#152f35" stroke-width="1.8" pointer-events="none"/>`);
    }
    body.querySelectorAll('.costList button').forEach(b=>b.onclick=()=>inspect(lookup.get(b.dataset.point)));
    function nearest(e){
      const target=e.target.closest('[data-point]');
      if(target) return lookup.get(target.dataset.point);
      const box=plot.getBoundingClientRect();
      const x=e.clientX-box.left,y=e.clientY-box.top;
      let best=49,closest;
      for(const [id,p] of positions){
        const d=(p.x-x)**2+(p.y-y)**2;
        if(d<=best){best=d;closest=id}
      }
      return lookup.get(closest);
    }
    plot.onclick=e=>{
      const row=nearest(e);
      if(row) inspect(row);
    };
    plot.onpointermove=e=>{
      const row=nearest(e);
      plot.style.cursor=row?'pointer':'';
      plot.title=row?row.c.name+' · '+plain(row.mean)+' pts.':'';
    };
    let width,height;
    function draw(){
      if(!plot.isConnected||width===plot.clientWidth&&height===plot.clientHeight) return;
      width=plot.clientWidth;
      height=plot.clientHeight;
      plot.innerHTML=costScatter(shown,axis,chosenIds,width,height,plain,shortBands,positions);
      // Un único lienzo para los otros colegios. Las letras y los ejes quedan en SVG.
      if(shown.length){
        const canvas=document.createElement('canvas');
        const ratio=Math.min(devicePixelRatio,2);
        canvas.width=width*ratio;
        canvas.height=height*ratio;
        plot.prepend(canvas);
        const ctx=canvas.getContext('2d');
        ctx.scale(ratio,ratio);
        ctx.fillStyle='rgba(82,111,105,.36)';
        for(const [id,p] of positions){
          if(chosenIds.has(id)) continue;
          ctx.beginPath();
          ctx.arc(p.x,p.y,3.5,0,2*Math.PI);
          ctx.fill();
        }
      }
      inspect(lookup.get(highlight)||focus);
    }
    observer=new ResizeObserver(draw);
    observer.observe(plot);
    draw();
  }
  return {reset,render,clear};
}

function costScatter(rows,axis,chosen,w,h,plain,bands,positions){
  if(!rows.length) return '<p class="acBlank">Sin coincidencias. Amplía el radio, el presupuesto o la referencia, o elige menos mediciones.</p>';
  const price=axis==='price',small=w<465;
  const scores=rows.map(r=>r.mean);
  const lo=Math.min(...scores),hi=Math.max(...scores);
  const step=[1,2,5,10,20,25,50,100,200,250].find(v=>v>=(hi-lo)/5)||500;
  const min=Math.floor(lo/step)*step-(hi===lo?step:0);
  const max=Math.ceil(hi/step)*step+(hi===lo?step:0);
  const start=43,end=w-23,bottom=h-(small&&price?48:29);
  const distance=Math.max(.1,...rows.map(r=>r.meters/1000));
  const unit=10**Math.floor(Math.log10(distance/4));
  const tick=Math.ceil(distance/4/unit)*unit;
  const x=v=>start+(end-start)*(price?(v+.5)/bands.length:v/(4*tick));
  const y=v=>20+(bottom-20)*(max-v)/(max-min);
  let svg=`<svg width="${w}" height="${h}" role="img" aria-label="Puntaje por ${price?'mensualidad':'distancia'}">`;
  for(let v=min;v<=max;v+=step){
    svg+=`<path d="M${start-8} ${y(v)}H${w-10}" stroke="#e4eae7"/><text x="31" y="${y(v)+4}" text-anchor="end">${plain(v)}</text>`;
  }
  const ticks=price?bands:[0,1,2,3,4].map(i=>plain(tick*i));
  ticks.forEach((label,i)=>{
    const slant=small&&price;
    svg+=`<text transform="translate(${x(price?i:i*tick)} ${bottom+18}) rotate(${slant?-40:0})" text-anchor="${slant?'end':'middle'}">${label}</text>`;
  });
  const badges=[];
  for(const {c,mean,meters,band} of [...rows].reverse()){
    const i=chosen.get(c.id),mine=i!==undefined;
    const cx=x(price?band??bands.length-1:meters/1000),cy=y(mean);
    positions.set(c.id,{x:cx,y:cy});
    if(!mine) continue;
    const color=acColors[i];
    svg+=`<circle data-point="${c.id}" cx="${cx}" cy="${cy}" r="5.5" fill="${color}" stroke="white"/>`;
    const offsets=[[15,-13],[-15,-13],[16,14],[-16,14],[0,-32],[0,32],[33,0],[-33,0]];
    const candidates=offsets.map(([dx,dy])=>[cx+dx,cy+dy]);
    const [bx,by]=candidates.find(([a,b])=>a>35&&a<w-10&&b>10&&b<bottom+3&&badges.every(o=>Math.hypot(o.bx-a,o.by-b)>19))||candidates[0];
    badges.push({bx,by,html:`<path d="M${cx} ${cy}L${bx} ${by}" stroke="${color}"/><g data-point="${c.id}"><circle cx="${bx}" cy="${by}" r="9" fill="${color}"/><text x="${bx}" y="${by+4}" text-anchor="middle" fill="white" font-weight="700">${acLetter(i)}</text></g>`});
  }
  return svg+badges.map(b=>b.html).join('')+'</svg>';
}
