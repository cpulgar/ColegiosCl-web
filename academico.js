'use strict';

const acColors=['#08735d','#5048b3','#b54b15','#17669b','#ad3067'];
const acLetter=i=>'ABCDE'[i];
const acMean=values=>values.length?values.reduce((s,n)=>s+n,0)/values.length:null;
function academicResult(test,subject,rbd){
  const raw=test.rows[rbd]?.[test.subjects.indexOf(subject)];
  const value=Array.isArray(raw)?raw[0]:raw;
  return value>0?{value,n:Array.isArray(raw)?raw[1]:null}:{value:null,n:null};
}

// La referencia mantiene los mismos RBD durante todo el período visible.
function academicSeries(tests,subject,chosen,universe,include){
  const ids=new Set(chosen.map(c=>c.id));
  const rows=tests.map(test=>({year:test.year,test,values:chosen.map(c=>academicResult(test,subject,c.id))}));
  const sums=rows.map(()=>0);
  let count=0;
  for(const c of universe){
    if(!include(c)||ids.has(c.id)) continue;
    const scores=rows.map(r=>academicResult(r.test,subject,c.id).value);
    if(scores.some(v=>v===null)) continue;
    count++;
    scores.forEach((v,i)=>sums[i]+=v);
  }
  rows.forEach((r,i)=>r.reference=count?sums[i]/count:null);
  return {rows,count};
}

function academicStats(rows,index){
  const available=rows.filter(r=>r.values[index].value!==null);
  const values=available.map(r=>r.values[index].value);
  const mean=acMean(values), n=values.length;
  const refs=available.filter(r=>r.reference!==null);
  const leads=rows.filter(r=>r.values.length>1&&r.values.every(x=>x.value!==null));
  return {n,mean,min:n?Math.min(...values):null,max:n?Math.max(...values):null,
    change:n>1?values.at(-1)-values[0]:null,
    deviation:n>1?Math.sqrt(acMean(values.map(v=>(v-mean)**2))):null,
    above:refs.filter(r=>r.values[index].value>r.reference).length,refs:refs.length,
    leads:leads.filter(r=>r.values.every(x=>x.value<=r.values[index].value)).length,common:leads.length};
}

function createAcademic(){
  const dialog=$('academic'),picker=$('acPicker'),body=$('acBody'),fields=$('acFields');
  const exam=$('acExam'),period=$('acPeriod'),ref=$('acRef');
  const choices=new Map();
  let ids=[],draft=[],pickSource,initial,view='evolution',score,request=0,limit=4,activeYear;
  let origin,reference='town',relative=false,matrixSubject,series,info,observer;
  const selected=()=>ids.map(id=>byId.get(id));
  const mark=i=>`<span class="acMark" style="--tone:${acColors[i]}">${acLetter(i)}</span>`;
  const label=(c,i)=>`<div class="acLabel">${mark(i)}<span>${esc(c.name)}</span></div>`;
  const signed=v=>v===null?'—':scoreGap(v,0);
  const plain=v=>v===null?'—':pointLabel(Number(v.toFixed(8)));
  let visibleTests=[];
  const isFull=()=>ids.length===5;
  const cohort=$('acCohort'),area=$('acArea');
  const ranked=()=>view==='percentiles'||view==='trayectorias';
  let revision=0,baseRef,positionRef,startView,graduation;
  const costs=createCostView({body,label,mark,plain,add(c){
    if(!isFull()&&!ids.includes(c.id)){change(c.id);refreshGroup()}
  }});
  function toggleButton(c){
    const on=ids.includes(c.id);
    return `<button class="acToggle" data-ac-id="${c.id}" aria-pressed="${on}"
      aria-label="${on?'Quitar de la comparación':'Añadir a la comparación'} · ${esc(c.name)}" ${!on&&isFull()?'disabled title="Máximo de cinco colegios"':''}>
      ${icon('compare')}${on?'En comparación':'Comparar'}</button>`;
  }
  function sync(){
    $('acDock').hidden=!ids.length;
    $('acCount').textContent=ids.length===1?'Elegir otro colegio · 1/5':'Comparar '+ids.length+' colegios';
    document.querySelectorAll('[data-ac-id]').forEach(b=>{
      const c=byId.get(b.dataset.acId),on=ids.includes(c.id);
      b.setAttribute('aria-pressed',on);
      b.setAttribute('aria-label',(on?'Quitar de la comparación':'Añadir a la comparación')+' · '+c.name);
      b.disabled=!on&&isFull();
      b.title=b.disabled?'Máximo de cinco colegios':'';
      b.lastChild.textContent=on?'En comparación':'Comparar';
    });
    $('openAcademic').title=ids.length?ids.length+' de 5 colegios seleccionados':'Comparar hasta 5 colegios';
  }
  function change(id){
    if(!byId.has(id)) return;
    if(ids.includes(id)) ids=ids.filter(r=>r!==id);
    else if(!isFull()) ids.push(id);
    sync();
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b) return;
    if(b.dataset.acId){
      change(b.dataset.acId);
      if($('detail').contains(b)&&ids.includes(b.dataset.acId)) open();
    }
    if(b.hasAttribute('data-open-academic')) open();
  },true);
  $('acClear').onclick=()=>{ids=[];sync()};
  $('acClose').onclick=()=>dialog.close();
  function chips(list,edit){
    return list.map((id,i)=>{
      const c=byId.get(id);
      return `<div class="acChip" style="--tone:${acColors[i]}">${mark(i)}<div title="${esc(c.name)} · RBD ${id}">
        <strong>${esc(c.name)}</strong><small>${esc(c.comuna)} · ${types[c.type]}</small></div>
        <button data-${edit?'drop':'remove'}="${id}" aria-label="Quitar ${esc(c.name)}">${icon('x')}</button></div>`;
    }).join('');
  }
  function choose(source){
    initial=source;
    draft=[...ids];
    pickSource=[...saved].some(id=>!draft.includes(id))?'saved':'all';
    $('acSearch').value='';
    drawPicker();
    picker.showModal();
    $('acSearch').focus();
  }
  function drawPicker(){
    $('acChosen').innerHTML=chips(draft,true);
    $('acLimit').textContent=draft.length===5?'5 de 5 · Quita uno para cambiarlo':draft.length+' de 5 seleccionados';
    $('acStart').disabled=draft.length<2;
    for(const b of $('acSources').children){
      b.setAttribute('aria-pressed',b.dataset.source===pickSource);
      if(b.dataset.source==='saved') b.textContent='Guardados ('+saved.size+')';
    }
    const q=norm($('acSearch').value.trim()),terms=q.split(' ');
    const base=pickSource==='saved'?[...saved].map(id=>byId.get(id)):schools;
    const matches=base.filter(c=>!q||(/^\d+$/.test(q)?c.id===q:terms.every(x=>c.search.includes(x))));
    const results=$('acResults');
    results.innerHTML=matches.slice(0,80).map(c=>{
      const on=draft.includes(c.id);
      return `<button data-pick="${c.id}" aria-pressed="${on}" ${!on&&draft.length===5?'disabled':''}>
        <span><strong>${esc(c.name)}</strong><small>${esc(c.comuna)} · ${types[c.type]} · RBD ${c.id}</small></span>
        <b>${on?'✓':'+'}</b></button>`;
    }).join('')+(matches.length>80?'<p class="note">Se muestran los primeros 80. Acota la búsqueda.</p>':'')||
      '<p class="note">'+(!base.length?'Aún no hay guardados. Usa Todos para buscar un colegio.':'Sin coincidencias. Prueba otro nombre, comuna o RBD.')+'</p>';
  }
  $('acSearch').oninput=()=>{drawPicker();$('acResults').scrollTop=0};
  picker.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button) return;
    const {source,pick,drop}=button.dataset;
    if(source){pickSource=source;drawPicker();$('acResults').scrollTop=0;return}
    const id=pick||drop;
    if(!id) return;
    if(draft.includes(id)) draft=draft.filter(r=>r!==id);
    else if(draft.length<5) draft.push(id);
    drawPicker();
    picker.querySelector('[data-pick="'+id+'"]')?.focus({preventScroll:true});
  });
  $('acStart').onclick=()=>{
    ids=draft.slice();
    sync();
    picker.close();
    if(dialog.open) refreshGroup();
    else open(initial);
  };
  function addAndOpen(c,source){
    if(!ids.includes(c.id)){
      if(isFull()) return choose(source);
      change(c.id);
    }
    open(source);
  }
  function open(source=scoreMetric()?.selection()){
    if(ids.length<2) return choose(source);
    if(dialog.open) return;
    origin=atlas.comparisonArea();
    costs.reset(origin);
    baseRef=origin.bounds?'view':origin.origin&&origin.radius?'radius':'town';
    positionRef='country';
    relative=false;
    view=startView||'evolution';
    startView=null;
    reference=ranked()?positionRef:baseRef;
    cohort.replaceChildren();
    exam.value=source?.instrument||(selected().every(c=>c.courses.some(n=>[5,7].includes(n)))?'paes':'simce');
    dialog.showModal();
    dialog.scrollTop=0;
    refreshGroup();
    load(source);
  }
  function refreshGroup(){
    const first=selected()[0];
    $('acSchools').innerHTML=chips(ids,false)+`<button id="acEdit">${ids.length===5?'Editar grupo':'+ Añadir'} · ${ids.length}/5</button>`;
    $('acEdit').onclick=()=>choose();
    const options=[['town','Comuna de '+first.comuna],['local',types[first.type]+' · '+first.comuna],
      ['type',types[first.type]+' · Chile'],['country','Todo Chile']];
    if(origin.visible||origin.bounds) options.push(['view','Zona del mapa']);
    if(origin.origin&&origin.radius) options.push(['radius',fmt(origin.radius/1000)+' km desde mi punto']);
    ref.replaceChildren(...options.map(([k,v])=>new Option(v,k)));
    ref.value=reference;
    if(score) render();
  }
  $('acSchools').onclick=e=>{
    const id=e.target.closest('[data-remove]')?.dataset.remove;
    if(!id) return;
    if(ids.length===2){choose();draft=draft.filter(r=>r!==id);drawPicker();return}
    change(id);
    refreshGroup();
  };
  function inGroup(){
    const first=selected()[0];
    switch(reference){
      case 'town':return c=>c.town===first.town;
      case 'local':return c=>c.town===first.town&&c.type===first.type;
      case 'type':return c=>c.type===first.type;
      case 'view':return c=>c.coords&&(origin.bounds||origin.visible).contains(c.coords);
      case 'radius':return c=>c.coords&&origin.origin.distanceTo(c.coords)<=origin.radius;
      default:return ()=>true;
    }
  }
  async function load(source,focusYear){
    const token=++request, key=exam.value, result=createResults(key!=='simce');
    revision++;
    costs.clear();
    score=null;
    observer?.disconnect();
    fields.replaceChildren();
    body.replaceChildren();
    $('acMethod').textContent='';
    $('acStatus').textContent='Cargando resultados…';
    period.disabled=true;
    try{await result.prepare(key,source||choices.get(key),selected()[0])}
    catch{
      if(token!==request||!dialog.open) return;
      $('acStatus').innerHTML='No se pudo cargar esta prueba. <button class="link">Reintentar</button>';
      $('acStatus').querySelector('button').onclick=()=>load(source);
      return;
    }
    if(token!==request||!dialog.open) return;
    score=result;
    $('acStatus').textContent='';
    period.disabled=false;
    const update=()=>{
      choices.set(key,score.selection());
      info=score.timeline();
      activeYear=focusYear||info.tests.at(-1).year;
      focusYear=null;
      matrixSubject=info.subject;
      render();
    };
    result.selectors(fields,update);
    fields.querySelector('[name=year]').parentNode.firstChild.textContent=key!=='simce'?'Hasta admisión':'Hasta el año';
    update();
  }
  function setView(next){
    view=next;
    reference=ranked()?positionRef:baseRef;
    ref.value=reference;
    if(score) render();
  }
  dialog.querySelector('.acNav').onclick=e=>{
    if(e.target.dataset.view) setView(e.target.dataset.view);
  };
  exam.onchange=()=>load();
  ref.onchange=()=>{
    reference=ref.value;
    if(ranked()) positionRef=reference;
    else baseRef=reference;
    if(score) render();
  };
  cohort.onchange=()=>{activeYear=+cohort.value+1;render()};
  area.onchange=()=>render();
  period.onchange=()=>{limit=Number(period.value);render()};
  dialog.onclose=()=>{
    request++;
    revision++;
    costs.clear();
    score=null;
    series=info=null;
    visibleTests=[];
    observer?.disconnect();
    body.replaceChildren();
    fields.onchange=null;
  };
  function loadFailure(token){
    if(token!==revision) return;
    $('acStatus').innerHTML='No se pudieron cargar los resultados. <button class="link">Reintentar</button>';
    $('acStatus').querySelector('button').onclick=render;
  }
  async function render(){
    const token=++revision;
    observer?.disconnect();
    costs.clear();
    $('acStatus').textContent='';
    const matrix=view==='strengths';
    const path=view==='trayectorias';
    exam.parentElement.hidden=fields.hidden=period.parentElement.hidden=path;
    cohort.parentElement.hidden=area.parentElement.hidden=!path;
    for(const b of dialog.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed',b.dataset.view===view);
    fields.querySelector('[name=subject]').parentElement.hidden=matrix;
    fields.classList.toggle('acNoSubject',matrix);
    $('acRefLabel').hidden=matrix;
    if(path) return drawPath(token);
    const candidates=info.tests.filter(t=>matrix||t.subjects.includes(info.subject));
    const lengths=candidates.map((_,i)=>i+1);
    period.replaceChildren(...lengths.map(n=>new Option(n===1?'Última':n===candidates.length?'Todas ('+n+')':'Últimas '+n,n)));
    const length=Math.min(limit,candidates.length);
    period.value=length;
    const wanted=candidates.slice(-length);
    const ready=wanted.map(t=>visibleTests.find(p=>p.year===t.year&&p.grade===t.grade)||t);
    let tests=ready;
    if(ready.some(t=>!t.rows)){
      body.replaceChildren();
      $('acMethod').textContent='';
      $('acStatus').textContent='Cargando mediciones…';
      try{
        tests=await Promise.all(ready.map(t=>readTest(score.key,t)));
      }catch{return loadFailure(token)}
      if(token!==revision) return;
      $('acStatus').textContent='';
    }
    visibleTests=tests;
    if(!tests.some(t=>t.year===activeYear)) activeYear=tests.at(-1).year;
    if(view==='percentiles') return positions(tests.map(test=>({test,year:test.year,subject:info.subject})),false);
    if(view==='costos'){
      series=null;
      $('acMethod').textContent='Cada punto usa todas las mediciones elegidas con igual peso. Los cobros son tramos de 2026, incluso para puntajes históricos. Las distancias son en línea recta. El punto elegido aquí no cambia el mapa principal. Los límites excluyen los datos desconocidos. La referencia de A delimita las otras opciones. Una asociación no demuestra causalidad.'+score.yearWarning();
      return costs.render({tests,info,chosen:selected(),include:inGroup(),title:subheading(),reference:ref.selectedOptions[0].text});
    }
    series=academicSeries(tests,info.subject,selected(),matrix?[]:schools,inGroup());
    const kind=info.kind==='historical'?'Escala anterior a 1998. ':info.kind.startsWith('english')?'Inglés en su propia escala. ':'';
    $('acMethod').textContent=kind+(matrix?'Cada celda compara colegios con puntaje en esa medición. ':
      'Referencia fija de '+fmt(series.count)+' colegios con datos en todo el período, sin los seleccionados. Cada colegio pesa igual. Para las referencias por comuna o dependencia se usa el colegio A y el directorio 2026. ')+
      'Cada año corresponde a una generación distinta. — indica un resultado ausente o reservado. '+
      (info.admission?'Admisión regular · DEMRE. Los puntajes de quienes rinden la prueba no miden la calidad del colegio.':'Fuente · Agencia de Calidad de la Educación.')+score.yearWarning();
    if(!matrix&&!series.count) relative=false;
    if(matrix) strengths();
    else if(view==='stability') stability();
    else evolution();
  }
  async function drawPath(token){
    visibleTests=[];
    series=null;
    body.replaceChildren();
    $('acMethod').textContent='';
    $('acStatus').textContent='Preparando trayectoria…';
    let simce,admissions;
    try{
      [simce,admissions]=await Promise.all([readExamFile('simce'),readExamFile('admision')]);
    }catch{
      if(token!==revision) return;
      $('acStatus').innerHTML='No se pudo cargar la trayectoria. <button class="link">Reintentar</button>';
      $('acStatus').querySelector('button').onclick=render;
      return;
    }
    if(token!==revision) return;
    $('acStatus').textContent='';
    if(!cohort.options.length){
      const year=graduation||(info.admission?info.tests.at(-1).year-1:null);
      graduation=null;
      cohort.replaceChildren(...admissions.map(p=>new Option(`${p.year-1} · ${p.grade.toUpperCase()} ${p.year}`,p.year-1)));
      if(admissions.some(p=>p.year===year+1)) cohort.value=year;
      area.value=['lect','leng'].includes(info.subject)?'lect':'mate';
      activeYear=+cohort.value+1;
    }
    const admission=admissions.find(p=>p.year===+cohort.value+1);
    const steps=admissionPath(admission,simce,area.value);
    $('acStatus').textContent='Cargando etapas…';
    try{
      await Promise.all(steps.map(async step=>{
        if(step.test) step.test=await readTest(step===steps.at(-1)?'admision':'simce',step.test);
      }));
    }catch{return loadFailure(token)}
    if(token!==revision) return;
    $('acStatus').textContent='';
    positions(steps,true);
  }
  const percentile=v=>v===null?'—':'P'+plain(Math.round(v*10)/10);
  function positions(steps,path){
    const list=selected();
    const rows=percentileRows(steps,list,schools.filter(inGroup()));
    series={rows,count:rows.some(r=>r.count>0)?1:0};
    if(!rows.some(r=>r.year===activeYear)) activeYear=rows.at(-1).year;
    const title=path?'Egreso '+cohort.value+' · '+area.selectedOptions[0].text:subheading();
    const description=path?'Percentil por etapa de una generación estimada. El alumnado puede cambiar.':'P75 equivale a dejar por debajo a 3 de cada 4 colegios, contando la mitad de los empates.';
    body.innerHTML=`<div class="acEvo">
      <section class="acPanel"><div class="acHeading"><h3>${title}</h3><span>┄ P50 · ${esc(ref.selectedOptions[0].text)}</span></div>
      <div class="acLegend">${description}</div>
      <div id="acPlot"></div>
      <div class="acYearBar">${rows.map(r=>`<button data-ac-year="${r.year}">${path?r.title+'<br>':''}${r.year}</button>`).join('')}</div>
      </section><section class="acPanel" id="acReading" aria-live="polite"></section></div>
      <section class="acPanel acRanks"><div class="acHeading"><h3>${path?'Etapas de la generación':'Percentiles históricos'}</h3><span>Percentil y puntaje · Cambio entre extremos en puntos de percentil</span></div>
      <div class="acScroll"><table><thead><tr><th>Colegio</th>${rows.map(r=>`<th>${path?r.title+' · ':''}${r.year}<small>${r.test?fmt(r.count)+' colegios':'Sin medición'}</small></th>`).join('')}<th>Cambio</th></tr></thead>
      <tbody>${list.map((c,i)=>{
        const first=rows[0].values[i].value,last=rows.at(-1).values[i].value;
        const change=rows.length>1&&first!==null&&last!==null?signed(Math.round((last-first)*10)/10):'—';
        return `<tr><td>${label(c,i)}</td>${rows.map(r=>{
          const v=r.values[i];
          return `<td><b style="color:${acColors[i]}">${percentile(v.value)}</b>${v.points!==null?`<small>${plain(v.points)} pts.</small>`:''}</td>`;
        }).join('')}<td><b>${change}</b></td></tr>`;
      }).join('')}</tbody></table></div></section>`;
    $('acMethod').textContent=(path?
      'Se estima el avance de un curso por año hasta IV medio y la admisión siguiente. Se vinculan resultados agregados del mismo RBD, sin seguimiento individual. En admisión se usa M1 o Matemática, o bien Lectura o Lenguaje. El cambio describe posición relativa entre pruebas diferentes. ':
      'Cada año evalúa una generación distinta. ')+
      'El percentil suma el porcentaje de colegios con menor puntaje y la mitad del porcentaje con igual puntaje. La referencia cambia en cada medición e incluye los seleccionados que cumplen el criterio. Se usa el directorio 2026 y la comuna o dependencia de A. Interpreta con cautela los grupos pequeños. — indica que falta un dato. Fuentes · Agencia de Calidad de la Educación y DEMRE.'+(path?'':score.yearWarning());
    body.querySelectorAll('[data-ac-year]').forEach(b=>b.onclick=()=>inspect(+b.dataset.acYear));
    inspect(activeYear);
    observer=new ResizeObserver(plot);
    observer.observe($('acPlot'));
  }
  function inspectPosition(row){
    const caption=row.test?fmt(row.count)+' colegios con puntaje en la referencia':'Sin medición disponible para esta etapa';
    $('acReading').innerHTML=`<div class="acHeading"><h3>${row.title||'Percentiles'} · ${row.year}</h3></div>
      <div class="acLegend">${caption}</div>
      ${selected().map((c,i)=>{
        const v=row.values[i];
        const detail=v.points===null?(row.test?'Sin puntaje':'Sin medición'):plain(v.points)+' pts.'+(v.n?' · '+fmt(v.n)+' participantes':'');
        return `<div class="acReadRow">${label(c,i)}<div><strong>${percentile(v.value)}</strong><span>${detail}</span></div></div>`;
      }).join('')}`;
    plot();
  }
  function subheading(){
    return esc(info.grade+' · '+info.labels[info.subject]);
  }
  function evolution(){
    body.innerHTML=`<div class="acEvo">
      <section class="acPanel"><div class="acHeading"><h3>${subheading()}</h3>
        <div class="acSwitch"><button data-gap="0" aria-pressed="${!relative}">Puntaje</button>
        <button data-gap="1" aria-pressed="${relative}" ${series.count?'':'disabled'}>Brecha</button></div></div>
        <div class="acLegend">${series.count?'┄ '+esc(ref.selectedOptions[0].text)+' · '+fmt(series.count)+' colegios':'Sin referencia común. Prueba con menos mediciones u otra zona.'}</div>
        <div id="acPlot"></div>
        <div class="acYearBar">${series.rows.map(r=>`<button data-ac-year="${r.year}" aria-pressed="${r.year===activeYear}">${r.year}</button>`).join('')}</div>
      </section>
      <section class="acPanel" id="acReading" aria-live="polite"></section></div>
      <section class="acPanel acHistory"><div class="acHeading"><h3>Historial de puntajes</h3><span>${info.admission?'Puntos · participantes':'Puntos por año'}</span></div>
      <div class="acScroll"><table><thead><tr><th>Colegio</th>${series.rows.map(r=>`<th>${r.year}</th>`).join('')}</tr></thead><tbody>
      ${selected().map((c,i)=>`<tr><td>${label(c,i)}</td>${series.rows.map(r=>`<td>${resultText(r.values[i])}</td>`).join('')}</tr>`).join('')}
      <tr><td>Promedio de referencia</td>${series.rows.map(r=>`<td>${plain(r.reference)}</td>`).join('')}</tr></tbody></table></div></section>`;
    body.querySelectorAll('[data-gap]').forEach(b=>b.onclick=()=>{relative=b.dataset.gap==='1';render()});
    body.querySelectorAll('[data-ac-year]').forEach(b=>b.onclick=()=>inspect(+b.dataset.acYear));
    inspect(activeYear);
    observer=new ResizeObserver(plot);
    observer.observe($('acPlot'));
  }
  function resultText(r){
    return plain(r.value)+(r.n?` <small>${fmt(r.n)} participantes</small>`:'');
  }
  function inspect(year){
    activeYear=year;
    const row=series.rows.find(r=>r.year===year);
    body.querySelectorAll('[data-ac-year]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.acYear===year));
    if(ranked()) return inspectPosition(row);
    $('acReading').innerHTML=`<div class="acHeading"><h3>${info.admission?'Admisión ':'Resultados '}${year}</h3></div>
      <div class="acLegend">Referencia · ${row.reference===null?'Sin promedio':plain(row.reference)+' pts.'}</div>
      ${selected().map((c,i)=>{
        const result=row.values[i];
        return `<div class="acReadRow">${label(c,i)}<div><strong>${resultText(result)}</strong><span>${row.reference===null||result.value===null?'':scoreGap(result.value,row.reference,true)}</span></div></div>`;
      }).join('')}`;
    plot();
  }
  function plot(){
    const box=$('acPlot');
    if(!box||!box.clientWidth) return;
    const {rows,count}=series;
    const gap=!ranked()&&relative&&count>0;
    const values=ids.map((_,i)=>rows.map(r=>{
      const v=r.values[i].value;
      return v===null?null:gap?v-r.reference:v;
    }));
    const numbers=values.flat().filter(v=>v!==null);
    const crowded=rows.length*53>box.clientWidth-30;
    box.classList.toggle('acCrowded',crowded);
    box.onclick=null;
    if(!numbers.length){
      box.innerHTML='<p class="acBlank">'+(ranked()&&!count?'Sin colegios con puntaje en la referencia. Elige otra zona o dependencia.':
        view==='trayectorias'?'Sin resultados en estas etapas. Prueba otro año de egreso u otra área.':
        'Sin resultados para los colegios elegidos. Prueba otro curso, año o asignatura.')+'</p>';
      return;
    }
    if(count) numbers.push(...rows.map(r=>gap?0:r.reference));
    const w=box.clientWidth,h=box.clientHeight,lo=Math.min(...numbers),hi=Math.max(...numbers);
    const step=ranked()?25:[1,2,5,10,20,25,50,100,200,250,500].find(n=>n>=(hi-lo)/5)||500;
    const min=ranked()?0:Math.floor(lo/step)*step-(lo===hi?step:0),max=ranked()?100:Math.ceil(hi/step)*step+(lo===hi?step:0);
    const x=j=>rows.length===1?w/2:46+(w-68)*j/(rows.length-1),y=v=>15+(h-(crowded?48:32))*(max-v)/(max-min);
    let svg=`<svg width="${w}" height="${h}" aria-hidden="true">`;
    for(let tick=min;tick<=max;tick+=step){
      svg+=`<path d="M40 ${y(tick)}H${w-10}" stroke="#e4eae7"/><text x="33" y="${y(tick)+4}" text-anchor="end">${plain(tick)}</text>`;
    }
    const column=rows.findIndex(r=>r.year===activeYear);
    if(crowded){
      const stepX=Math.ceil(rows.length*50/(w-65));
      rows.forEach((r,j)=>{
        if(j===column||Math.abs(column-j)>=stepX&&j%stepX===0)
          svg+=`<text x="${x(j)}" y="${h-7}" text-anchor="middle">${r.year}</text>`;
      });
    }
    svg+=`<path d="M${x(column)} 7V${h-(crowded?25:7)}" stroke="#b0c1b9" stroke-dasharray="3 3"/>`;
    function line(nums,color,i){
      let path='';
      nums.forEach((v,j)=>{if(v!==null) path+=(nums[j-1]==null?'M':'L')+x(j)+' '+y(v)+' '});
      svg+=`<path d="${path}" stroke="${color}" stroke-width="${i<0?2:2.7}" fill="none" stroke-linejoin="round" ${i<0?'stroke-dasharray="6 4"':''}/>`;
      nums.forEach((v,j)=>{
        if(v===null||i<0&&rows.length>1) return;
        const size=j===column?5:3.5;
        svg+=`<g transform="translate(${x(j)} ${y(v)})" fill="${color}" stroke="white" stroke-width="1.3">${i===1||i===3?`<rect x="-${size}" y="-${size}" width="${size*2}" height="${size*2}" transform="rotate(${i===1?45:0})"/>`:`<circle r="${size}"/>`}</g>`;
      });
    }
    if(count) line(rows.map(r=>gap?0:r.reference),'#70817c',-1);
    values.forEach((vs,i)=>line(vs,acColors[i],i));
    box.innerHTML=svg+'</svg>';
    box.onclick=e=>{
      const px=e.clientX-box.getBoundingClientRect().left;
      const j=rows.reduce((best,_,i)=>Math.abs(x(i)-px)<Math.abs(x(best)-px)?i:best,0);
      inspect(rows[j].year);
    };
  }
  function strengths(){
    const {rows}=series;
    const subjects=[...new Set(rows.flatMap(r=>r.test.subjects))];
    if(!subjects.includes(matrixSubject)) matrixSubject=info.subject;
    const list=selected();
    const ranked=(row,s)=>list.map((c,i)=>({...academicResult(row.test,s,c.id),i,c}))
      .filter(r=>r.value!==null).sort((a,b)=>b.value-a.value);
    function cell(row,s){
      if(!row.test.subjects.includes(s)) return '<td>—</td>';
      const ranks=ranked(row,s);
      const winner=ranks[0],delta=ranks.length>1?winner.value-ranks[1].value:null;
      const tone=delta?acColors[winner.i]:'#536761';
      const text=delta===null?(winner?'1 dato':'—'):delta?acLetter(winner.i)+' +'+plain(delta):'Empate';
      return `<td><button data-sub="${s}" data-year="${row.year}" style="--tone:${tone}" aria-label="${esc(info.labels[s])}, ${row.year} · ${text}">${text}</button></td>`;
    }
    body.innerHTML=`<div class="acEvo"><section class="acPanel acMatrix">
      <div class="acHeading"><h3>Fortalezas por asignatura · ${esc(info.grade)}</h3></div>
      <div class="acLegend">Colegio con mayor puntaje y ventaja sobre el segundo. Selecciona una celda para ver el detalle.</div>
      <div class="acScroll"><table><thead><tr><th>Resultado</th>${rows.map(r=>`<th>${r.year}</th>`).join('')}</tr></thead>
      <tbody>${subjects.map(s=>`<tr><td>${esc(info.labels[s])}</td>${rows.map(r=>cell(r,s)).join('')}</tr>`).join('')}</tbody></table></div>
      </section><section class="acPanel" id="acBreakdown" aria-live="polite"></section></div>
      <section class="acPanel"><div class="acHeading"><h3>Veces con el mayor puntaje</h3><span>Solo años con datos de todo el grupo · Incluye empates</span></div>
      <div class="acScroll"><table><thead><tr><th>Colegio</th>${subjects.map(s=>`<th>${esc(info.labels[s])}</th>`).join('')}</tr></thead>
      <tbody>${list.map((c,i)=>`<tr><td>${label(c,i)}</td>${subjects.map(s=>{
        const full=rows.map(r=>ranked(r,s)).filter(group=>group.length===ids.length);
        const times=full.filter(g=>g.find(v=>v.i===i).value===g[0].value).length;
        return `<td>${full.length?times+' de '+full.length:'—'}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div></section>`;
    const buttons=body.querySelectorAll('[data-sub]');
    const show=()=>{
      const row=rows.find(r=>r.year===activeYear);
      const valid=ranked(row,matrixSubject);
      const missing=list.map((c,i)=>({c,i,value:null})).filter(r=>!valid.some(x=>x.i===r.i));
      for(const b of buttons) b.setAttribute('aria-pressed',b.dataset.sub===matrixSubject&&+b.dataset.year===activeYear);
      $('acBreakdown').innerHTML=`<div class="acHeading"><h3>${esc(info.labels[matrixSubject])} · ${activeYear}</h3></div>
        <div class="acLegend">${valid.length} de ${ids.length} colegios con puntaje</div>
        ${[...valid,...missing].map((r,j)=>`<div class="acReadRow">${label(r.c,r.i)}
          <div><strong>${resultText(r)}</strong><span>${j&&r.value!==null?scoreGap(r.value,valid[0].value)+' pts.':''}</span></div></div>`).join('')}
        <button id="acFollow" class="link">${icon('compare')} Ver evolución de este resultado</button>`;
      $('acFollow').onclick=()=>{
        const last=info.tests.filter(t=>t.subjects.includes(matrixSubject)).at(-1);
        view='evolution';
        dialog.scrollTop=0;
        load({instrument:exam.value,exam:last,subject:matrixSubject},activeYear);
      };
    };
    buttons.forEach(b=>b.onclick=()=>{
      matrixSubject=b.dataset.sub;
      activeYear=+b.dataset.year;
      show();
    });
    const available=rows.find(r=>r.year===activeYear).test.subjects;
    if(!available.includes(matrixSubject)) matrixSubject=available[0];
    show();
  }
  function sensitivity(){
    const {rows}=series;
    const measures=[...new Set(rows.flatMap(r=>r.test.subjects))];
    const comparisons=measures.map(s=>{
      const common=rows.map(r=>({year:r.year,points:ids.map(id=>academicResult(r.test,s,id).value)}))
        .filter(r=>r.points.every(v=>v!==null));
      const rank=ids.map((id,i)=>({i,mean:acMean(common.map(r=>r.points[i]))}))
        .sort((a,b)=>b.mean-a.mean);
      const a=rank[0],b=rank[1],latest=common.at(-1);
      if(!latest) return {s};
      const wins=common.filter(r=>r.points[a.i]===Math.max(...r.points)).length;
      return {s,year:latest.year,n:common.length,wins,avg:a.mean-b.mean,i:a.i,
        last:latest.points[a.i]-latest.points[b.i],j:b.i};
    });
    const max=Math.max(1,...comparisons.map(r=>Math.abs(r.avg||0)));
    const row=r=>{
      if(!r.n) return `<tr><td>${esc(info.labels[r.s])}</td><td colspan="5">Sin mediciones comunes</td></tr>`;
      const tie=Math.abs(r.avg)<.00001;
      const winner=r.last<0?r.j:r.i;
      return `<tr><td>${esc(info.labels[r.s])}</td>
        <td><div class="acPair">${mark(r.i)}<span>y</span>${mark(r.j)}</div></td>
        <td><div class="acAdvantage">${tie?'Empate':mark(r.i)+' +'+plain(r.avg)}
          <i style="--fill:${100*r.avg/max}%;--tone:${acColors[r.i]}"></i></div></td>
        <td>${tie?'—':r.wins+' de '+r.n}</td>
        <td>${r.year}</td><td>${!r.last?'Empate':mark(winner)+' +'+plain(Math.abs(r.last))}</td></tr>`;
    };
    return `<section class="acPanel"><div class="acHeading"><h3>¿Cambia la ventaja al mirar más años?</h3>
      <div class="acSwitch">${Array.from(period.options).filter(o=>+o.value<=4).map(o=>`<button data-window="${o.value}" aria-pressed="${period.value===o.value}">${o.value==='1'?'Última':o.value}</button>`).join('')}</div></div>
      <div class="acLegend">Las dos mejores medias de cada asignatura, comparadas también en su última medición común.</div>
      <div class="acScroll"><table><thead><tr><th>Resultado</th><th>Par</th><th>Ventaja media</th><th>Veces en primer lugar</th><th>Año</th><th>Ventaja en ese año</th></tr></thead>
      <tbody>${comparisons.map(row).join('')}</tbody></table></div></section>`;
  }
  function stability(){
    const {rows}=series;
    const common=rows.filter(r=>r.values.every(x=>x.value!==null));
    const list=selected(),stats=list.map((_,i)=>academicStats(common,i));

    body.innerHTML=`${sensitivity()}<section class="acPanel"><div class="acHeading"><h3>Estabilidad · ${subheading()}</h3>
       <span>${common.length} de ${rows.length} mediciones en común</span></div>
       <div class="acLegend">${common.length?'Años comparados · '+common.map(r=>r.year).join(', '):'Sin años comunes. Amplía el período o modifica el grupo para comparar los promedios.'}</div>
       <div class="acScroll"><table><thead><tr><th>Colegio</th><th>Con dato</th><th>Media</th><th>Mínimo</th><th>Máximo</th><th>Desv. estándar</th><th>Cambio neto</th><th>Sobre referencia</th><th>Mayor puntaje</th></tr></thead>
       <tbody>${list.map((c,i)=>{
         const s=stats[i],total=rows.filter(r=>r.values[i].value!==null).length;
         return `<tr><td>${label(c,i)}</td><td>${total}/${rows.length}</td><td><b>${plain(s.mean)}</b></td><td>${plain(s.min)}</td><td>${plain(s.max)}</td>
           <td>${plain(s.deviation)}</td><td>${signed(s.change)}</td><td>${s.refs?s.above+' de '+s.refs:'—'}</td><td>${s.common?s.leads+' de '+s.common:'—'}</td></tr>`;
       }).join('')}</tbody></table></div>
       <p class="acExplain">La media da el mismo peso a cada generación. Una desviación menor indica menos variación entre años. El cambio neto compara la última medición común con la primera. Los empates cuentan para todos los primeros lugares.</p>
       </section>
       <p class="acExplain">${common.length<2?'Se necesitan al menos dos mediciones comunes para analizar la variación. ':''}Las diferencias son descriptivas y no prueban que un colegio sea mejor que otro.</p>`;
    body.querySelectorAll('[data-window]').forEach(b=>b.onclick=()=>{limit=+b.dataset.window;render()});
  }
  function fromUrl(){
    const query=new URLSearchParams(location.search);
    const group=[...new Set((query.get('comparador')||'').split(',').filter(id=>byId.has(id)))].slice(0,5);
    if(group.length<2) return;
    if(['percentiles','trayectorias','costos'].includes(query.get('vista'))) startView=query.get('vista');
    if(startView==='trayectorias') graduation=Number(query.get('egreso'));
    ids=group;
    sync();
    const current=scoreMetric();
    if(!current) return open();
    readExamFile(current.key).then(()=>open(current.selection())).catch(()=>open());
  }
  return {toggleButton,addAndOpen,fromUrl};
}
