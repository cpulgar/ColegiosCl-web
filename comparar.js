'use strict';

// Cada RBD aporta un único valor, con independencia del número de participantes.
function comparisonData(schools,selected,getScore,inZone){
  const peers=[], national=[], groups=new Map();
  for(const school of schools){
    if(school.id===selected.id) continue;
    const score=getScore(school.id);
    if(!(score>0)) continue;
    const entry={school,score};
    if(school.type===selected.type) national.push(entry);
    if(!inZone(school)) continue;
    peers.push(entry);
    if(!groups.has(school.type)) groups.set(school.type,[]);
    groups.get(school.type).push(entry);
  }
  const own=getScore(selected.id);
  return {own:own>0?own:null,peers,national,groups,same:groups.get(selected.type)||[]};
}

const meanScore=rows=>rows.length?rows.reduce((sum,r)=>sum+r.score,0)/rows.length:null;
const pointLabel=n=>n===null?'—':n.toLocaleString('es-CL',{maximumFractionDigits:2});
function scoreGap(own,reference,verbose=false){
  if(own===null||reference===null) return '—';
  const delta=Math.round((own-reference)*100)/100;
  if(!delta) return verbose?'Al mismo nivel':'0';
  const label=pointLabel(Math.abs(delta));
  return verbose?label+' pts. '+(delta>0?'por encima':'por debajo'):(delta>0?'+':'−')+label;
}

function compareSchools(first,source){
  const dialog=$('compare'), area=$('compareArea'), instrument=$('compareInstrument');
  if(dialog.open) return;
  let selected=first, data, score, request=0, sort='score', ascending=false;
  const original=atlas.comparisonArea();
  let viewport=original.bounds||original.visible;
  const choices=new Map();
  const center=original.origin;
  const km=m=>fmt(m/1000)+' km';
  const openName=()=> {
    $('compareName').textContent=selected.name;
    $('compareMeta').textContent=`${types[selected.type]} · ${selected.comuna} · RBD ${selected.id}`;
  };
  function zones(value){
    area.replaceChildren(new Option('Comuna de '+selected.comuna,'town'));
    if(viewport) area.add(new Option('Zona del mapa','view'));
    if(center&&original.radius) area.add(new Option(km(original.radius)+' desde mi punto','origin'));
    if(selected.coords) for(const radius of [500,1000,3000,5000,10000,25000,50000]){
      area.add(new Option((radius===500?'500 m':km(radius))+' desde el colegio',radius));
    }
    area.value=value;
    if(area.selectedIndex<0) area.value='town';
  }
  function inZone(){
    if(area.value==='town') return c=>c.town===selected.town;
    if(area.value==='view') return c=>c.coords&&viewport.contains(c.coords);
    const ref=area.value==='origin'?center:L.latLng(selected.coords);
    const meters=area.value==='origin'?original.radius:Number(area.value);
    return c=>c.coords&&ref.distanceTo(c.coords)<=meters;
  }
  zones(original.bounds?'view':center&&original.radius?'origin':'town');
  openName();
  instrument.value=source?.instrument||(first.courses.some(n=>[5,7].includes(n))?'paes':'simce');
  $('sameOnly').checked=false;
  $('compareContent').hidden=true;
  $('compareStatus').hidden=false;
  dialog.showModal();
  dialog.scrollTop=0;
  const map=L.map('compareMap',{zoomControl:false,minZoom:3,maxZoom:19,zoomAnimation:false,
    markerZoomAnimation:false,scrollWheelZoom:false}).setView(selected.coords||[-33.44,-70.65],13);
  map.attributionControl.setPrefix(false);
  L.control.zoom({position:'bottomright',zoomInTitle:'Acercar',zoomOutTitle:'Alejar'}).addTo(map);
  const layers=L.layerGroup().addTo(map), pins=L.layerGroup().addTo(map);
  let index, extent, tileFailure=location.protocol==='file:';
  if(location.protocol!=='file:'){
    const tiles=atlas.streetLayer();
    tiles.on('load',()=>{
      tileFailure=!$('compareMap').querySelector('.leaflet-tile-loaded');
      mapStatus();
    });
    tiles.addTo(map);
  }
  const resize=new ResizeObserver(()=>map.invalidateSize({pan:false}));
  resize.observe($('compareMap'));
  function mapStatus(){
    const msg=$('compareMapNote');
    msg.textContent=!selected.coords?'El colegio seleccionado no tiene coordenadas.':
      tileFailure?'Mapa sin calles. Los puntajes siguen disponibles.':
      area.value==='view'&&!viewport.contains(selected.coords)?'El colegio seleccionado está fuera de esta zona.':'';
    msg.hidden=!msg.textContent;
  }
  function fit(){
    if(!extent?.isValid()) return;
    map.fitBounds(extent,{paddingTopLeft:[28,53],paddingBottomRight:[28,22],maxZoom:16,animate:false});
    $('useView').hidden=true;
  }
  function drawPins(){
    if(!index) return;
    pins.clearLayers();
    const bounds=map.getBounds().pad(.12);
    for(const f of index.getClusters([bounds.getWest(),bounds.getSouth(),bounds.getEast(),bounds.getNorth()],map.getZoom())){
      const p=f.properties, [x,y]=f.geometry.coordinates;
      if(p.cluster){
        const marker=L.marker([y,x],{title:fmt(p.point_count)+' colegios',icon:L.divIcon({
          className:'cmpCluster',iconSize:[31,31],html:fmt(p.point_count)})}).addTo(pins);
        marker.on('click',()=>{
          if(map.getZoom()<19) map.setView([y,x],Math.min(19,index.getClusterExpansionZoom(p.cluster_id)));
          else L.popup().setLatLng([y,x]).setContent(index.getLeaves(p.cluster_id,Infinity).map(item=>{
            const c=byId.get(item.properties.id);
            return `<button class="link" data-school="${c.id}">${esc(c.name)} · ${score.pin(c)}</button>`;
          }).join('<br>')).openOn(map);
        });
      } else {
        const c=byId.get(p.id);
        const title=c.name+' · '+score.display(c);
        L.marker([y,x],{title,icon:L.divIcon({className:'cmpPin'+(c.type===selected.type?' same':''),
          iconSize:[46,24],html:score.pin(c)})}).bindTooltip(esc(title)).addTo(pins).on('click',()=>pick(c));
      }
    }
  }
  function drawMap(refit){
    map.closePopup();
    layers.clearLayers();
    map.invalidateSize({pan:false});
    const points=data.peers.filter(r=>r.school.coords).map(r=>r.school);
    index=new Supercluster({maxZoom:19,radius:100}).load(points.map(c=>({type:'Feature',
      geometry:{type:'Point',coordinates:[c.coords[1],c.coords[0]]},properties:{id:c.id}})));
    extent=L.latLngBounds(points.map(c=>c.coords));
    if(selected.coords){
      extent.extend(selected.coords);
      L.marker(selected.coords,{title:selected.name,zIndexOffset:10000,icon:L.divIcon({
        className:'cmpPin focus',iconSize:[58,32],iconAnchor:[29,50],html:score.pin(selected)})})
        .bindTooltip(esc(selected.name)+' · '+score.display(selected)).addTo(layers);
    }
    if(area.value==='view'){
      extent=viewport;
      L.rectangle(viewport,{interactive:false,color:'#0a7058',weight:1.5,fillOpacity:.035,dashArray:'5 4'}).addTo(layers);
    } else if(area.value!=='town'){
      const ref=area.value==='origin'?center:selected.coords;
      const radius=area.value==='origin'?original.radius:Number(area.value);
      const circle=L.circle(ref,{radius,color:'#0a7058',weight:1.5,fillOpacity:.045,interactive:false}).addTo(layers);
      if(area.value==='origin') L.circleMarker(ref,{radius:5,weight:2,color:'white',fillColor:'#123b41',fillOpacity:1}).addTo(layers);
      extent=circle.getBounds();
    }
    if(refit) fit();
    drawPins();
    mapStatus();
  }
  function stats(){
    const {own,peers,same,national}=data;
    const card=(name,rows)=>{
      const avg=meanScore(rows);
      return `<div><span>${name}</span><strong>${pointLabel(avg)}</strong>
        <small>${rows.length?fmt(rows.length)+(rows.length===1?' colegio':' colegios'):'Sin otros colegios con puntaje'}</small>
        ${own!==null&&avg!==null?`<b class="cmpDelta ${own<avg?'below':''}">${scoreGap(own,avg,true)}</b>`:''}</div>`;
    };
    $('compareStats').innerHTML=`<div class="cmpOwn"><span>Colegio seleccionado</span>
      <strong>${own===null?'Sin puntaje':pointLabel(own)+' pts.'}</strong>
      <small>${own===null?'Prueba con otra medición':score.participants(selected)||esc(selected.comuna)}</small></div>
      ${card('Resto de la zona',peers)}${card('Misma dependencia · zona',same)}${card('Misma dependencia · Chile',national)}`;
    $('compareGroups').innerHTML=[1,5,2,3,4].map(type=>{
      const rows=data.groups.get(type)||[], avg=meanScore(rows);
      return `<tr class="${type===selected.type?'cmpMatch':''}"><td>${types[type]}</td><td>${fmt(rows.length)}</td>
        <td>${pointLabel(avg)}</td><td>${scoreGap(own,avg)}</td></tr>`;
    }).join('');
  }
  function table(){
    const {own,peers,same}=data;
    const rows=[...($('sameOnly').checked?same:peers)];
    rows.sort((a,b)=>(ascending?1:-1)*(sort==='score'?a.score-b.score:collator.compare(a.school.name,b.school.name)));
    $('compareCount').textContent='Colegios · '+fmt(rows.length+1);
    for(const button of dialog.querySelectorAll('[data-sort]')){
      button.parentElement.setAttribute('aria-sort',button.dataset.sort!==sort?'none':ascending?'ascending':'descending');
    }
    const row=({school:c,score:v},focus=false)=>`<tr class="${focus?'cmpFocus':''}">
      <td>${focus?esc(c.name):`<button data-school="${c.id}" title="Comparar ${esc(c.name)} · RBD ${c.id}">${esc(c.name)}</button>`}<small>${types[c.type]}</small></td>
      <td>${types[c.type]}</td><td>${pointLabel(v)}</td><td>${focus?'—':scoreGap(own,v)}</td></tr>`;
    $('compareRows').innerHTML=row({school:selected,score:own},true)+rows.map(r=>row(r)).join('')+
      (rows.length?'':'<tr><td colspan="4">No hay otros colegios con puntaje en este grupo.</td></tr>');
    $('compareRows').closest('.cmpScroll').scrollTop=0;
  }
  function chart(){
    const {peers,own}=data;
    const plot=$('compareChart');
    $('comparePopulation').textContent=fmt(peers.length)+(peers.length===1?' colegio':' colegios');
    if(!peers.length){
      plot.textContent='Sin puntajes para distribuir. Amplía la zona o elige otra medición.';
      return;
    }
    const numbers=peers.map(p=>p.score);
    if(own!==null) numbers.push(own);
    const lo=Math.min(...numbers), hi=Math.max(...numbers);
    const width=Math.max(1,Math.ceil((hi-lo)/9));
    const start=Math.floor(lo/width)*width;
    const bins=Array.from({length:10},()=>({total:0,same:0}));
    for(const {school,score:v} of peers){
      const bin=bins[Math.min(9,Math.floor((v-start)/width))];
      bin.total++;
      if(school.type===selected.type) bin.same++;
    }
    const max=Math.max(...bins.map(b=>b.total));
    const bars=bins.map(({total,same},i)=>{
      const range=`${start+i*width} a menos de ${start+(i+1)*width} pts. · ${total} colegios · ${same} de la misma dependencia`;
      return `<div title="${range}" aria-label="${range}"><span>${total||''}</span>
        <i style="height:${70*total/max}%"><b style="height:${total?100*same/total:0}%"></b></i></div>`;
    }).join('');
    const line=own===null?'':`<em style="left:${(own-start)*10/width}%" title="Colegio seleccionado · ${pointLabel(own)} pts."></em>`;
    plot.innerHTML=`<div class="cmpBars">${bars}${line}</div><div class="cmpAxis">${[0,2,4,6,8,10].map(i=>`<span>${fmt(start+i*width)}</span>`).join('')}</div>`;
  }
  function update(refit=true){
    data=comparisonData(schools,selected,score.value,inZone());
    stats();
    table();
    chart();
    $('compareMethod').textContent='Cada promedio da el mismo peso a cada colegio con puntaje y excluye al seleccionado. Diferencia = seleccionado menos referencia. Se usa la dependencia de 2026 y la zona elegida aquí, sin otros filtros del buscador. '+
      (instrument.value==='simce'?'Fuente · Agencia de Calidad de la Educación.':'Los puntajes de admisión no miden la calidad del colegio. Datos abiertos DEMRE '+score.selection().exam.year+'.')+score.yearWarning();
    drawMap(refit);
  }
  function pick(c){
    selected=c;
    openName();
    zones(area.value);
    update(Number(area.value)>0);
  }
  async function load(){
    const token=++request, key=instrument.value;
    const result=createResults(key!=='simce');
    const status=$('compareStatus'), fields=$('compareExam');
    fields.replaceChildren();
    status.hidden=false;
    status.textContent='Cargando puntajes…';
    $('compareContent').hidden=true;
    try{
      await result.prepare(key,choices.get(key)||(source?.instrument===key?source:null),selected,true);
    }catch{
      if(request!==token) return;
      status.innerHTML='No se pudieron cargar los puntajes. <button class="link">Reintentar</button>';
      status.querySelector('button').onclick=load;
      return;
    }
    if(request!==token||!dialog.open) return;
    score=result;
    const render=()=>{
      choices.set(key,score.selection());
      update();
    };
    score.selectors(fields,render);
    status.hidden=true;
    $('compareContent').hidden=false;
    render();
  }
  map.on('moveend',drawPins);
  map.on('dragend zoomend',()=>{$('useView').hidden=false;});
  $('compareFit').onclick=fit;
  $('useView').onclick=()=>{
    viewport=map.getBounds();
    zones('view');
    $('useView').hidden=true;
    update(false);
  };
  $('acFromZone').onclick=()=>academic.addAndOpen(selected,score?.selection());
  $('compareBack').onclick=()=>dialog.close();
  $('sameOnly').onchange=table;
  area.onchange=()=>{if(data) update();};
  instrument.onchange=load;
  const choose=e=>{
    const button=e.target.closest('button');
    if(button?.dataset.school) pick(byId.get(button.dataset.school));
    if(button?.dataset.sort){
      ascending=sort===button.dataset.sort?!ascending:button.dataset.sort==='name';
      sort=button.dataset.sort;
      table();
    }
  };
  dialog.addEventListener('click',choose,true);
  dialog.onclose=()=>{
    request++;
    resize.disconnect();
    map.remove();
    dialog.removeEventListener('click',choose,true);
    $('compareRows').replaceChildren();
    $('compareExam').replaceChildren();
    dialog.onclose=area.onchange=instrument.onchange=$('sameOnly').onchange=null;
    $('acFromZone').onclick=$('compareBack').onclick=$('compareFit').onclick=$('useView').onclick=$('compareExam').onchange=null;
  };
  load();
}
