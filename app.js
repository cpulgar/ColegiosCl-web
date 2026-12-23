'use strict';
const $ = id => document.getElementById(id);
const paths = {
  compare:'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  globe:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
  map:'m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17',
  target:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v4m0 12v4M2 12h4m12 0h4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  frame:'M3 8V4h4m10 0h4v4m0 8v4h-4m-10 0H3v-4M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  heart:'M20.8 5.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z',
  search:'M20.5 20.5 16 16M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.3',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  cap:'m2 9 10-5 10 5-10 5L2 9Zm4 2v6q6 4.5 12 0v-6m4-2v7',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  sliders:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  sort:'M7 20V4L3 8m4-4 4 4m6-4v16l4-4m-4 4-4-4',
  x:'m6 6 12 12M6 18 18 6', prev:'m15 6-6 6 6 6',next:'m9 6 6 6-6 6',
  link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5m2 6a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19',
  school:'M3 21h18M5 21V9l7-4 7 4v12M12 5V2h5M9 21v-6h6v6M9 11h.5m5 0h.5'
};
const icon = name => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML=icon(el.dataset.icon));

const regions = ['', 'Tarapacá','Antofagasta','Atacama','Coquimbo','Valparaíso','O’Higgins','Maule','Biobío','La Araucanía','Los Lagos','Aysén','Magallanes','Metropolitana','Los Ríos','Arica y Parinacota','Ñuble'];
const types = ['', 'Municipal','Particular subvencionado','Particular pagado','Administración delegada','Servicio Local (SLEP)'];
const levels = ['', 'Parvularia', 'Básica', 'Básica de adultos', 'Especial', 'Media humanístico-científica', 'Media HC de adultos','Media técnico-profesional','Media TP de adultos'];
const amounts = new Map([['gratuito','Gratuita'],['1000-10000','$1.000 a $10.000'],['10001-25000','$10.001 a $25.000'],['25001-50000','$25.001 a $50.000'],['50001-100000','$50.001 a $100.000'],['>100000','Más de $100.000'],[null,'Sin información']]);
const ranks = [...amounts.keys()];
const fmt = new Intl.NumberFormat('es-CL').format;
const norm = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim();
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const title = s => s.replace(/[´‘’]/g,"'").replace(/\p{L}+/gu, (w,i) => {
  if (/^(II|III|IV|VI|VII|VIII|IX|XI|XII|XXI|TP|HC|CEIA|EE|NUEVAERA|SLEP|IDEALAB|PIE|TPA|USA|INACAP|DAS|CEI)$/.test(w)) return w;
  if (i && /^(DEL|DE|Y|LA|LOS|LAS|EN|EL|A|E|PARA)$/.test(w)) return w.toLowerCase();
  return w[0].toUpperCase()+w.slice(1).toLowerCase();
});
const collator = new Intl.Collator('es-CL',{sensitivity:'base',numeric:true,ignorePunctuation:true});
const towns = Object.entries(directorio.comunas).map(([id,[region,name]])=>({id,region,name:title(name)}))
  .sort((a,b)=>collator.compare(a.name,b.name));
const townNames=new Map(towns.map(c=>[c.id,c.name]));
const schools = directorio.colegios.map(([id,dv,raw,town,type,fee,price,total,courses,rural,pie,pace,slep,coords]) => {
  const [region,comuna] = directorio.comunas[town];
  const name=title(raw);
  return {id,dv,name,town,type,fee,price,total,courses,rural,pie,pace,slep,coords,region,comuna:townNames.get(String(town)),
    search:norm([raw,comuna,regions[region],direcciones[id]].join(' '))};
}).sort((a,b)=>collator.compare(a.name,b.name)||a.id-b.id);
const byId = new Map(schools.map(c=>[c.id,c]));
const selects = ['region','town','price','fee','level','area'];
const perPage=12;
let page=1, favoritesOnly=false, matches=[], lastCard=null, timer;
let saved = new Set();
try { saved = new Set(JSON.parse(localStorage.getItem('colegioscl.v1')||'[]').filter(id=>byId.has(id))); } catch {}
function notify(text) {
  const toast=$('detail').open ? $('message') : $('toast');
  clearTimeout(timer);
  $('toast').hidden=true;
  toast.textContent=text;
  toast.hidden=false;
  timer=setTimeout(()=>toast.hidden=true,2800);
}
function setTowns() {
  const region=$('region').value, town=$('town').value;
  $('town').length=1;
  for(const c of towns) if(!region || region===String(c.region)) $('town').add(new Option(c.name,c.id));
  $('town').value=town;
  if($('town').selectedIndex<0) $('town').value='';
}
for (const n of [15,1,2,3,4,5,13,6,7,16,8,9,14,10,11,12]) $('region').add(new Option(regions[n],n));
setTowns();
for (const n of [1,5,2,3,4]) $('types').insertAdjacentHTML('beforeend',`<label class="check"><input type="checkbox" value="${n}">${types[n]}</label>`);
for(const id of ['price','fee']) for(const [key,label] of amounts) $(id).add(new Option(label,key??'unknown'));
for(const [key,label] of [['1','Parvularia'],['2','Básica'],['media','Media'],['5',levels[5]],['7',levels[7]],['4','Especial'],['adults','Educación de adultos']]) $('level').add(new Option(label,key));
const checkedTypes=()=>[...$('types').querySelectorAll(':checked')].map(el=>Number(el.value));
const simce=createResults(), admision=createResults(true);
const scoreTypes={simce,paes:admision,pdt:admision,psu:admision};
const scoreMetric=()=>scoreTypes[$('metric').value];
const academic=createAcademic();
const atlas=createAtlas();
let searchTimer;
function filter(reset=true) {
  clearTimeout(searchTimer);
  if(reset) page=1;
  const [reg,town,price,fee,level,area]=selects.map(id=>$(id).value);
  const query=$('q').value.trim(), tokens=norm(query).split(' ');
  const rbd=query.match(/^(?:rbd\s*)?(\d+)(?:\s*-\s*([\dk]))?$/i);
  const type=checkedTypes(), pie=$('pie').checked;
  const courseIds=level==='media'?[5,7]:level==='adults'?[3,6,8]:[Number(level)];
  const inMap=atlas.predicate();
  matches=schools.filter(c=>
    (!favoritesOnly||saved.has(c.id)) && (!reg||Number(reg)===c.region) && (!town||c.town===town)
    && (!type.length||type.includes(c.type)) && (!price||price===(c.price??'unknown')) && (!fee||fee===(c.fee??'unknown'))
    && (!level||courseIds.some(id=>c.courses.includes(id))) && (!area||Number(area)===c.rural) && (!pie||c.pie)
    && (rbd? c.id===String(Number(rbd[1]))&&(!rbd[2]||c.dv.toUpperCase()===rbd[2].toUpperCase()):tokens.every(t=>c.search.includes(t)))
    && inMap(c)
  );
  const order=$('order').value;
  if(order==='za') matches.reverse();
  if(order==='size') matches.sort((a,b)=>b.total-a.total);
  if(order==='near') matches.sort((a,b)=>atlas.meters(a)-atlas.meters(b));
  if(['low','high'].includes(order)) matches.sort((a,b)=>
    (a.price===null)-(b.price===null)||(ranks.indexOf(a.price)-ranks.indexOf(b.price))*(order==='low'?1:-1));
  const chips=[];
  function chip(key,label) {
    chips.push(`<button data-unset="${key}" aria-label="Quitar ${esc(label)}">${esc(label)} ${icon('x')}</button>`);
  }
  for (const id of selects) if($(id).value) chip(id, (id==='fee'?'Matrícula · ':id==='price'?'Mensualidad · ':'')+$(id).selectedOptions[0].text);
  for(const n of type) chip(n,types[n]);
  if(pie) chip('pie','Convenio PIE');
  if(scoreMetric()?.only()) chip('scoredOnly',scoreMetric().label());
  if(atlas.bounded()) chip('bounds','Zona del mapa');
  $('showFilters').querySelector('span').textContent='Filtros'+(chips.length?' ('+chips.length+')':'');
  if(query) chip('q',query);
  $('chips').innerHTML=chips.join('');
  $('clearFilters').disabled=!chips.length&&!atlas.hasOrigin();
  atlas.update(matches,[reg,town,query,favoritesOnly].join('|'));
  render();
}
function favorite(c) {
  const on=saved.has(c.id);
  return `<button class="icon heart" data-fav="${c.id}" aria-pressed="${on}" aria-label="${on?'Quitar de guardados':'Guardar'} ${esc(c.name)}">${icon('heart')}</button>`;
}
const tag=c=>`<span class="tag t${c.type}">${types[c.type]}</span>`;
const locationLine=c=>`<p class="meta">${icon('pin')}${esc(c.comuna)}, ${regions[c.region]}</p>`;
const prices=c=>`<div class="prices">${[['Mensualidad',c.price],['Matrícula',c.fee]].map(([label,value])=>
  `<div><span>${label}</span><strong class="${value==='gratuito'?'free':value===null?'unknown':''}">${amounts.get(value)}</strong></div>`).join('')}</div>`;
function card(c) {
  const courses=[...new Set(c.courses.map(i=>[5,7].includes(i)?'Media':[3,6,8].includes(i)?'Adultos':levels[i]))];
  const score=scoreMetric();
  return `<article>
    <div class="cardTop">${tag(c)}<div class="acActions">${academic.toggleButton(c)}${favorite(c)}</div></div>
    <div class="school"><h3><a href="#/colegio/${c.id}">${esc(c.name)}</a></h3>
    ${locationLine(c)}${atlas.distanceLine(c)}
    <p class="meta">${icon('cap')}${courses.join(' · ')||'Niveles sin informar'}</p></div>
    ${score?`<p class="cardScore"><strong>${score===simce?'SIMCE':'Admisión'} · ${score.display(c)}</strong> ${score.label()}</p>`:''}
    ${prices(c)}
    <div class="bottom"><span>RBD ${c.id}</span><span class="link">Ver ficha ${icon('next')}</span></div>
  </article>`;
}
function render() {
  const n=matches.length, max=Math.ceil(n/perPage);
  page=Math.min(page,max||1);
  $('badge').textContent=saved.size;
  const label=fmt(n)+(n===1?' colegio':' colegios')+(favoritesOnly?(n===1?' guardado':' guardados'):'');
  $('count').textContent=label;
  $('apply').textContent='Ver '+label;
  const empty=favoritesOnly&&!saved.size;
  $('cards').innerHTML=n?matches.slice((page-1)*perPage,page*perPage).map(card).join(''):
    `<div class="empty">${icon(empty?'heart':'search')}<h3>${empty?'Aún no guardas colegios':'No encontramos colegios'}</h3>
    <p>${empty?'Marca el corazón de una ficha para guardarla en este navegador.':'Prueba con otro nombre o cambia los filtros.'}</p>
    <button class="primary" id="restart">${empty?'Explorar colegios':'Limpiar búsqueda y filtros'}</button></div>`;
  if(!n) $('restart').onclick=()=>empty?mode(false):clearFilters();
  const items=[];
  function button(i,html,label,active=false) {
    items.push(`<button data-page="${i}" aria-label="${label}" ${active?'aria-current="page"':''} ${i<1||i>max?'disabled':''}>${html}</button>`);
  }
  if(max>1) {
    button(page-1,icon('prev'),'Página anterior');
    const start=Math.min(Math.max(page-1,2),Math.max(max-3,2));
    for(let i=1;i<=max;i++) {
      if(i===1||i===max||i>=start&&i<=start+2) button(i,i,'Página '+i,i===page);
      else if(i===start-1||i===start+3) items.push('<span>…</span>');
    }
    button(page+1,icon('next'),'Página siguiente');
  }
  $('pages').innerHTML=items.join('');
}

const detail=$('detail'), drawer=$('drawer'), baseTitle=document.title;

const resultsTop=()=>$('directory').scrollIntoView({block:'start'});
function clearFilters() {
  atlas.reset();
  $('filters').reset();
  $('q').value='';
  setTowns();
  filter();
}
function mode(onlySaved) {
  favoritesOnly=onlySaved;
  $('saved').setAttribute('aria-pressed',onlySaved);
  $('explore').setAttribute('aria-pressed',!onlySaved);
  clearFilters();
  if(onlySaved) resultsTop();
  else window.scrollTo(0,0);
}
function arancel(c) {
  const data=directorio.aranceles[c.id];
  if(!data) return '';
  return `<details><summary>Aranceles publicados por el colegio</summary>
    <table><thead><tr><th>Año</th><th>Matrícula</th><th>Arancel anual</th></tr></thead><tbody>
    ${[...data.serie].reverse().map(a=>`<tr><td>${a.anio}</td><td>${fmt(a.matricula_anual)} UF</td><td>${fmt(a.arancel_anual)} UF</td></tr>`).join('')}
    </tbody></table><p class="note">En 2027 la incorporación es de 200 UF para familias nuevas y 170 UF para familias con hijos en el colegio. Consulta los demás cargos en el sitio institucional.</p>
    <a class="link" href="${esc(data.fuente)}" target="_blank" rel="noopener">Ver aranceles del colegio</a></details>`;
}
function contactSection(c,entry) {
  const place=entry?.maps;
  const external=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const mime='https://mi.mineduc.cl/mvc/mime/ficha?rbd='+c.id;
  const params=new URLSearchParams({api:'1',query:[c.name,entry?.direccion,c.comuna,'Chile'].filter(Boolean).join(', ')});
  if(place?.place_id) params.set('query_place_id',place.place_id);
  const search='https://www.google.com/maps/search/?'+params;
  const direct=place?.tipo==='establecimiento';
  const mapsUrl=direct&&!place.place_id?place.url:search;
  const social=Object.entries(entry?.redes||{}).map(([label,url])=>external(url,esc(label))).join('');
  const date=s=>esc(s.split('-').reverse().join('/'));
  const labels={direccion:'Dirección',sitio:'Sitio web',redes:'Redes sociales'};
  const manual=Object.entries(entry?.revision||{}).filter(([field])=>entry[field])
    .map(([field,[url,day]])=>external(url,labels[field]+' · Revisión manual del '+date(day))).join('');
  const extra=(entry?.otrasSedes||[]).map(address=>`<li>${esc(address)}</li>`).join('');
  return `<section class="contact">
    <h3>Contacto y ubicación</h3>
    ${entry?.direccion?`<p class="street">${icon('pin')}<span>${esc(entry.direccion)}, ${esc(c.comuna)}</span></p>`:'<p class="note">Dirección por confirmar. El punto del mapa es referencial.</p>'}
    ${extra?`<details><summary>Otras sedes informadas</summary><ul>${extra}</ul></details>`:''}
    ${entry?.sitio||social?`<div class="social">${entry.sitio?external(entry.sitio,icon('globe')+(entry.fechaWeb?'Sitio del colegio':'Sitio oficial')):''}${social}</div>`:'<p class="note">Sin sitio ni redes confirmados.</p>'}
    ${entry?.origenRedes==='MIME'?'<p class="note">Perfil informado al Mineduc. La actividad de la cuenta no se ha comprobado.</p>':''}
    <div class="directions">
      ${c.coords?`<button class="link" id="onMap">${icon('map')}Ver en el mapa</button>`:''}
      ${external(mapsUrl,direct?'Abrir colegio en Google Maps':'Buscar colegio en Google Maps')}
      ${place?.tipo==='direccion'?external(place.url,'Ver dirección publicada por el colegio'):''}
    </div>
    ${direct?'<p class="note">El colegio publicó este enlace en su plan de seguridad. El punto puede diferir del registrado por el Mineduc.</p>':''}
    ${entry?`<details><summary>Fuentes y verificación</summary>
      ${entry.origenDireccion?`<p class="note">Dirección informada en ${esc(entry.origenDireccion)}.</p>`:''}
      ${external(mime,'Ficha del Mineduc (MIME) · '+date(entry.revisado))}
      ${entry.zonaSae?external('https://admision.mineduc.cl/vitrina-vue/establecimiento/'+c.id,'Admisión Escolar (SAE) · '+date(entry.fechaSae)):''}
      ${entry.fuente?external(entry.fuente,entry.fechaWeb?'Portada contrastada automáticamente · '+date(entry.fechaWeb):'Página institucional · Revisión manual'):''}
      ${entry.origenRedes==='Portada'?'<p class="note">Perfiles enlazados desde la portada del colegio.</p>':''}
      ${manual}
      ${place?.fuente&&place.fuente!==entry.fuente?external(place.fuente,'Fuente del enlace a Google Maps'):''}
      ${entry.respaldo?external(entry.respaldo,'Documento del colegio'):''}
    </details>`:external(mime,'Consultar ficha del Mineduc por RBD')}
  </section>`;
}
function showDetailOnMap(c){
  detail.addEventListener('close',()=>atlas.showSchool(c),{once:true});
  goBack();
}
function route() {
  const id=location.hash.match(/^#\/colegio\/([^/]*)$/)?.[1];
  if(id===undefined) {
    detail.close();
    document.title=baseTitle;
    return;
  }
  const c=byId.get(id);
  const close=`<button class="icon close" aria-label="Cerrar ficha">${icon('x')}</button>`;
  if(!c) detail.innerHTML=close+'<h2 id="schoolName">Colegio no encontrado</h2><p>El RBD no figura en el directorio de establecimientos en funcionamiento de 2026.</p><button class="link" data-back>Volver al buscador</button>';
  else {
    document.title=c.name+' · ColegiosCL';
    const row=(key,value)=>`<div><dt>${key}</dt><dd>${value}</dd></div>`;
    detail.innerHTML=`${close}<div class="tags">${tag(c)}<span>RBD ${c.id}-${esc(c.dv)}</span></div>
      <h2 id="schoolName">${esc(c.name)}</h2>${locationLine(c)}${atlas.distanceLine(c)}
      <div class="actions">${favorite(c)}${academic.toggleButton(c)}<button class="link" id="copy">${icon('link')} Copiar enlace</button></div>
      <div id="message" role="status" hidden></div>
      <h3>Costos 2026</h3>${prices(c)}
      <p class="note">Tramos en pesos chilenos declarados por el establecimiento al Mineduc. Confirma los montos y otros cargos con el colegio.</p>
      ${arancel(c)}
      <h3>Resultados históricos</h3>
      <div id="examTabs" role="group" aria-label="Evaluación">
        <button data-exam="simce" aria-controls="simceDetail">SIMCE</button>
        <button data-exam="admision" aria-controls="admisionDetail">PAES, PDT y PSU</button>
      </div>
      <section id="simceDetail" aria-label="Resultados SIMCE" hidden></section>
      <section id="admisionDetail" aria-label="Resultados de admisión" hidden></section>
      <div id="schoolContact"><p class="note">Cargando contacto…</p></div>
      <h3>Información del establecimiento</h3>
      <dl>${row('Niveles de enseñanza',c.courses.map(i=>levels[i]).join(', ')||'Sin información')}
      ${row('Estudiantes al 30/04/2026',c.total?fmt(c.total):'Sin matrícula registrada')}
      ${row('Zona',c.rural?'Rural':'Urbana')}
      ${c.slep?row('Servicio Local',esc(title(c.slep))):''}
      ${row('Integración Escolar (PIE)',c.pie?'Con convenio':'Sin convenio')}
      ${row('Programa PACE',c.pace?'Sí':'No')}
      ${row('Coordenadas del Mineduc',c.coords?`<a href="https://www.google.com/maps/search/?api=1&amp;query=${c.coords.join(',')}" target="_blank" rel="noopener noreferrer">Ver punto referencial</a>`:'Sin coordenadas')}</dl>
      <a class="source" href="https://datosabiertos.mineduc.cl/directorio-de-establecimientos-educacionales/" target="_blank" rel="noopener">Fuente · Directorio oficial del Mineduc 2026</a>`;
    schoolResults(c);
    const contact=$('schoolContact');
    async function showContact(){
      try{
        const data=await readSchool('contactos',c.id);
        if(!contact.isConnected) return;
        contact.innerHTML=contactSection(c,data);
      }catch{
        contact.innerHTML='<p class="note">No se pudo cargar el contacto. <button class="link">Reintentar</button></p>';
        contact.querySelector('button').onclick=showContact;
        return;
      }
      if(c.coords) $('onMap').onclick=()=>showDetailOnMap(c);
    }
    showContact();
  }
  if(!detail.open) detail.showModal();
  detail.scrollTop=0;
}
function goBack() {
  if(history.state?.fromSearch) history.back();
  else {
    history.replaceState(null,'',location.href.split('#')[0]);
    route();
  }
}
function toggleSaved(button) {
  const id=button.dataset.fav, on=!saved.has(id);
  if(on) saved.add(id); else saved.delete(id);
  let stored=true;
  try {localStorage.setItem('colegioscl.v1',JSON.stringify([...saved]));} catch {stored=false;}
  const fromDetail=detail.contains(button);
  if(favoritesOnly) filter(false);
  $('badge').textContent=saved.size;
  document.querySelectorAll(`[data-fav="${id}"]`).forEach(b=>{
    b.setAttribute('aria-pressed',on);
    b.setAttribute('aria-label',(on?'Quitar de guardados ':'Guardar ')+byId.get(id).name);
  });
  if(!stored) notify('Guardados disponibles solo durante esta sesión.');
  else if(!fromDetail) notify(on?'Colegio guardado':'Colegio eliminado de guardados');
}
$('search').onsubmit=e=>{e.preventDefault();filter();$('q').blur();resultsTop();atlas.fitSearch();};
$('q').oninput=()=>{
  clearTimeout(searchTimer);
  searchTimer=setTimeout(filter,80);
};
$('order').onchange=()=>filter();
$('filters').onchange=e=>{
  if(e.target.id==='region') setTowns();
  if(['region','town'].includes(e.target.id)) atlas.clearBounds();
  filter();
};
$('filters').onsubmit=e=>{e.preventDefault();drawer.close();resultsTop();};
$('clearFilters').onclick=clearFilters;
$('chips').onclick=e=>{
  const key=e.target.closest('button')?.dataset.unset;
  if(!key) return;
  if(key==='bounds') atlas.clearBounds();
  else if(Number(key)) $('types').querySelector(`[value="${key}"]`).checked=false;
  else if(key==='pie'||key==='scoredOnly') $(key).checked=false;
  else $(key).value='';
  if(key==='region') setTowns();
  filter();
};
$('pages').onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn) return;
  page=Number(btn.dataset.page);
  render();
  $('cardTools').scrollIntoView({block:'start'});
  $('cards').querySelector('a')?.focus({preventScroll:true});
};
for(const view of ['mapView','grid','list']) $(view).onclick=()=>{
  $('cards').classList.toggle('list',view==='list');
  for(const id of ['mapView','grid','list']) $(id).setAttribute('aria-pressed',view===id);
  atlas.setVisible(view==='mapView');
};
$('saved').onclick=()=>mode(!favoritesOnly);
$('explore').onclick=()=>mode(false);
$('about').onclick=()=>$('info').showModal();
$('showFilters').onclick=()=>{drawer.append($('filters'));drawer.showModal();};
$('hideFilters').onclick=()=>drawer.close();
drawer.onclose=()=>$('sidebar').append($('filters'));
matchMedia('(min-width: 901px)').onchange=e=>{if(e.matches) drawer.close();};
detail.oncancel=e=>{e.preventDefault();goBack();};
detail.onclose=()=>{if(lastCard?.isConnected) lastCard.focus({preventScroll:true});lastCard=null;};
document.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if(button?.dataset.fav) return toggleSaved(button);
  const dialog=e.target.closest('dialog');
  if(dialog && (button?.matches('.close,[data-back]'))) {
    if(dialog===detail) goBack(); else dialog.close();
    return;
  }
  if(dialog && e.target===dialog) {
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom) {
      if(dialog===detail) goBack(); else dialog.close();
    }
  }
  const link=e.target.closest('article a, .pinCard a');
  if(link && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();lastCard=link;
    history.pushState({fromSearch:true},'',link.hash);
    route();
  }
});
window.addEventListener('hashchange',route);
if(admision.initial!==null||simce.initial!==null){
  const instrument=admision.initial?.split('-')[1];
  $('metric').value=admision.initial===null?'simce':scoreTypes[instrument]===admision?instrument:'paes';
  $('metric').dispatchEvent(new Event('change'));
} else filter();
route();
academic.fromUrl();
