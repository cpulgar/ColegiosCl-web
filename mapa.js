'use strict';

function buildSchoolIndex(features,categories,radius){
  return new Supercluster({maxZoom:19,radius,
    map:props=>({counts:categories.map((_,i)=>Number(i===props.category))}),
    // Supercluster copia las propiedades de forma superficial. Cada nivel necesita
    // su propio arreglo para no alterar la distribución de los grupos hijos.
    reduce:(a,b)=>{a.counts=a.counts.map((n,i)=>n+b.counts[i])}
  }).load(features);
}

// Todos los cálculos de proximidad se realizan localmente, en metros.
function createAtlas() {
  const panel=$('atlas'), near=$('nearby'), metric=$('metric'), radius=$('radius');
  panel.insertBefore(near,panel.querySelector('.canvas'));
  const initial=[-33.444,-70.644];
  const map=L.map('map',{zoomControl:false,scrollWheelZoom:false,minZoom:3,maxZoom:19,
    worldCopyJump:true, zoomAnimation:false,markerZoomAnimation:false}).setView(initial,14);
  L.control.zoom({position:'bottomright',zoomInTitle:'Acercar',zoomOutTitle:'Alejar'}).addTo(map);
  L.control.scale({position:'bottomleft',imperial:false,maxWidth:105}).addTo(map);
  map.attributionControl.setPrefix(false);
  const streetLayer=()=>L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    maxZoom:19,noWrap:true,keepBuffer:2
  });
  const streets=streetLayer();
  const markers=L.layerGroup().addTo(map);
  let origin=null,anchor=null,ring=null,segment=null,bounds=null,selecting=false;
  let distance=new Map(), results=[],points=[],index=null,lastSearch='',geoRequest=0,dirty=false;
  let redrawTimer,needsFit=false,failedTiles=false,metricReady;
  const meters=c=>distance.get(c.id)??Infinity;
  const formatDist=d=>!Number.isFinite(d)?'Sin ubicación':d<1000?fmt(Math.round(d))+' m':fmt(Math.round(d/100)/10)+' km';
  const distanceLine=c=>origin?`<p class="meta distance">${icon('target')}${c.coords?formatDist(meters(c))+' en línea recta':'Distancia no disponible'}</p>`:'';
  const unknown=['Sin información','?','#69737d'];
  const costs=[...amounts.values()].map((label,i)=>[label,['0','1','2','3','4','5','?'][i],
    ['#087861','#3e8318','#a58903','#dc771c','#cd4528','#9b2256',unknown[2]][i]]);
  // Cada indicador define la misma clasificación para pines, leyenda y grupos.
  const scales={
    type:{label:'Tipo de colegio',items:[
      ['Municipal','M','#007d67'],['Particular subvencionado','S','#2863c8'],
      ['Particular pagado','P','#8843bb'],['Administración delegada','D','#bd5318'],
      ['Servicio Local (SLEP)','L','#b52960']],key:c=>c.type-1},
    simce:simce.scale,
    paes:admision.scale,
    pdt:admision.scale,
    psu:admision.scale,
    price:{label:'Mensualidad',items:costs,key:c=>ranks.indexOf(c.price)},
    fee:{label:'Costo de matrícula',items:costs,key:c=>ranks.indexOf(c.fee)},
    size:{label:'N.º de estudiantes',items:[
      ['1 a 100','1','#067e97'],['101 a 500','2','#3867c1'],['501 a 1.000','3','#6944bb'],
      ['Más de 1.000','4','#852475'],['Sin matrícula','0','#69737d']],
      key:c=>!c.total?4:c.total<=100?0:c.total<=500?1:c.total<=1000?2:3},
    pie:{label:'Convenio PIE',items:[['Sin convenio','−','#636e84'],['Con convenio','+','#00765c']],key:c=>c.pie},
    near:{label:'Distancia',items:[['Hasta 500 m','1','#07745a'],['500 m a 1 km','2','#427a20'],
      ['1 a 2 km','3','#bd6b00'],['2 a 5 km','4','#be4531'],['Más de 5 km','5','#892458']],
      key:c=>meters(c)<=500?0:meters(c)<=1000?1:meters(c)<=2000?2:meters(c)<=5000?3:4}
  };
  for(const [id,item] of Object.entries(scales)){
    const label=item===admision.scale?'Puntaje '+id.toUpperCase():item.label;
    metric.add(new Option(label,id));
  }
  const nearOption=metric.querySelector('[value="near"]');
  nearOption.disabled=true;
  const scale=()=>scales[metric.value];
  const scoring=()=>!!scoreMetric();
  function legend(){
    $('legend').classList.toggle('scoreLegend',scoring());
    $('legend').innerHTML=scale().items.map(([label,symbol,color])=>
      `<span><b style="--tone:${color}">${symbol}</b>${label}</span>`).join('');
  }
  function status(text='') {
    $('mapStatus').textContent=text;
    $('mapStatus').hidden=!text;
  }
  function message(){
    let text='';
    if(!points.length) text=results.length?'Los resultados no tienen coordenadas. Consulta la lista.':
      origin&&Number(radius.value)?'No hay resultados en este radio. Amplíalo o cambia los filtros.':'No hay colegios con estos filtros.';
    else if(failedTiles) text=location.protocol==='file:'?'Abre el sitio por HTTP para ver las calles.':'No se pudieron cargar las calles. Puedes consultar los pines o el listado.';
    $('mapMessage').textContent=text;
    $('mapMessage').hidden=!text;
  }
  if(location.protocol==='file:') failedTiles=true;
  else {
    streets.on('tileerror',()=>{failedTiles=true;message();});
    streets.on('load',()=>{
      failedTiles=!$('map').querySelector('.leaflet-tile-loaded');
      message();
    });
    streets.addTo(map);
  }
  function pinContent(c){
    const info=scale().items[scale().key(c)];
    const extra={size:fmt(c.total)+' estudiantes',pie:info[0],fee:'Matrícula · '+amounts.get(c.fee)};
    const score=scoreMetric();
    if(score) extra[metric.value]=`<b>${score===simce?'SIMCE':'Admisión'} · ${score.display(c)}</b><br>${score.label()}${score.participants(c)?'<br>'+score.participants(c):''}`;
    return `<div class="pinCard"><small>${esc(c.comuna)} · RBD ${c.id}</small>
      <strong>${esc(c.name)}</strong><span>${types[c.type]}</span>
      <span>Mensualidad · ${amounts.get(c.price)}</span>${extra[metric.value]?`<span>${extra[metric.value]}</span>`:''}
      ${distanceLine(c)}${academic.toggleButton(c)}<button class="compareAction" data-compare="${c.id}">${icon('compare')}Comparar con la zona</button>
      <a href="#/colegio/${c.id}">Ver ficha ${icon('next')}</a></div>`;
  }
  function popup(coords,group){
    map.closePopup();
    $('inBounds').hidden=true;
    if(origin&&group.length===1){
      segment=L.polyline([origin,coords],{interactive:false,color:'#103e35',dashArray:'6 7',weight:3}).addTo(map);
    }
    const content=group.length===1?pinContent(group[0]):
      `<div class="pinGroup">${group.map(pinContent).join('')}</div>`;
    L.popup({offset:[0,-24],maxWidth:Math.min(285,map.getSize().x-68),autoPanPadding:[20,26]})
      .setLatLng(coords).setContent(content).openOn(map);
  }
  $('map').addEventListener('click',e=>{
    const id=e.target.closest('[data-compare]')?.dataset.compare;
    if(id) compareSchools(byId.get(id),scoreMetric()?.selection());
  },true);
  map.on('popupclose',()=>{segment?.remove();segment=null;});
  function clusterIcon(props,items){
    let total=0;
    const stops=props.counts.map((count,i)=>{
      const start=total;
      total+=count/props.point_count*100;
      return `${items[i][2]} ${start}% ${total}%`;
    });
    const size=props.point_count<10?36:props.point_count<100?42:48;
    return L.divIcon({className:'clusterPin',iconSize:[size,size],
      html:`<span style="background:conic-gradient(${stops.join(',')})"><b>${fmt(props.point_count)}</b></span>`});
  }
  function draw(){
    if(!index||panel.hidden) return;
    markers.clearLayers();
    const box=map.getBounds().pad(.12);
    const zoom=map.getZoom();
    const items=scale().items;
    for(const f of index.getClusters([box.getWest(),box.getSouth(),box.getEast(),box.getNorth()],zoom)){
      const p=f.properties, [lon,lat]=f.geometry.coordinates;
      const pos=[lat,lon];
      let marker;
      if(p.cluster){
        const title=fmt(p.point_count)+' colegios · ' + p.counts.map((n,i)=>n?fmt(n)+' '+items[i][0]:'').filter(Boolean).join(' · ');
        marker=L.marker(pos,{icon:clusterIcon(p,items),title});
        marker.on('click',()=>{
          if(selecting) return put(pos);
          if(zoom>=map.getMaxZoom()){
            popup(pos,index.getLeaves(p.cluster_id,Infinity).map(item=>byId.get(item.properties.id)));
          } else {
            map.setView(pos,Math.min(index.getClusterExpansionZoom(p.cluster_id),map.getMaxZoom()));
          }
        });
      } else {
        const c=byId.get(p.id);
        const [label,symbol,tone]=items[p.category];
        const title=c.name+' · '+(scoring()?scoreMetric().label()+' · '+scoreMetric().display(c):label)+(origin?' · '+formatDist(meters(c)):'');
        const pin=scoring()?L.divIcon({className:'scorePin',iconSize:[48,32],iconAnchor:[24,32],
          html:`<b style="--tone:${tone}">${scoreMetric().pin(c)}</b>`}):L.divIcon({className:'schoolPin',iconSize:[30,36],iconAnchor:[15,35],
          html:`<span style="--tone:${tone}"><b>${symbol}</b></span>`});
        marker=L.marker(pos,{icon:pin,title}).on('click',()=>selecting?put(pos):popup(pos,[c]));
      }
      markers.addLayer(marker);
      marker.getElement().setAttribute('aria-label',marker.options.title);
    }
  }
  function rebuild(){
    clearTimeout(redrawTimer);
    if(!dirty||panel.hidden||$('academic').open||$('detail').open||metricReady) return;
    const current=scale();
    const categories=current.items;
    const features=points.map(c=>({type:'Feature',geometry:{type:'Point',coordinates:[c.coords[1],c.coords[0]]},
      properties:{id:c.id,category:current.key(c)}}));
    // Supercluster usa un extent de 512 y las teselas de Leaflet miden 256 px.
    // Reservar el ancho de un pin con decimal al agrupar los puntajes de admisión.
    index=buildSchoolIndex(features,categories,scoreMetric()===admision?100:82);
    dirty=false;
    if(needsFit){
      map.off('moveend',draw);
      fitSearch();
      map.on('moveend',draw);
    }
    needsFit=false;
    draw();
  }
  function fitSearch(force=false){
    if(panel.hidden){needsFit=true;return;}
    if(origin && !force && (Number(radius.value)||!points.length||(!favoritesOnly&&!$('town').value&&!$('region').value&&!$('q').value.trim()))) return focusOrigin();
    if(!points.length) return;
    if(!force&&!$('region').value&&!$('town').value&&!$('q').value.trim()&&!favoritesOnly){
      map.setView(initial,14);
      return;
    }
    map.fitBounds(L.latLngBounds(points.map(c=>c.coords)),{padding:[40,42],maxZoom:16,animate:false});
    $('inBounds').hidden=true;
  }
  function update(items,search){
    const changed=lastSearch!==search;
    lastSearch=search;
    const same=items.length===results.length&&items.every((c,i)=>c===results[i]);
    results=items;
    points=items.filter(c=>c.coords);
    const missing=items.length-points.length;
    $('coverage').textContent=fmt(points.length)+(points.length===1?' colegio con ubicación':' colegios con ubicación')+
        (scoring()&&!scoreMetric().only()?' · '+fmt(points.filter(scoreMetric().has).length)+' con puntaje':'')+
        (missing?' · '+fmt(missing)+' sin coordenadas':'');
    $('listTitle').textContent=origin&&$('order').value==='near'?'Colegios más cercanos':'Resultados';
    $('fit').disabled=!points.length;
    $('inBounds').hidden=true;
    message();
    if(same&&!changed&&!dirty&&index) return;
    map.closePopup();
    dirty=true;
    needsFit ||= changed&&!bounds;
    clearTimeout(redrawTimer);
    markers.clearLayers();
    index=null;
    if(!panel.hidden) redrawTimer=setTimeout(rebuild,50);
  }
  for(const dialog of [$('academic'),$('detail')]) dialog.addEventListener('close',()=>{
    if(dirty) redrawTimer=setTimeout(rebuild,0);
  });
  function focusOrigin(){
    if(!origin||panel.hidden) return;
    if(ring) map.fitBounds(ring.getBounds(),{padding:[24,26],maxZoom:17,animate:false});
    else map.setView(origin,14);
    $('inBounds').hidden=true;
  }
  function drawRadius(){
    ring?.remove();ring=null;
    if(origin&&Number(radius.value)) ring=L.circle(origin,{radius:Number(radius.value),color:'#076257',weight:2,
      fillOpacity:.06,dashArray:'6 5',interactive:false}).addTo(map);
  }
  function choose(enabled){
    selecting=enabled;
    $('mark').setAttribute('aria-pressed',enabled);
    $('mark').querySelector('span').textContent=enabled?'Cancelar':origin?'Mover punto':'Marcar punto';
    $('map').classList.toggle('picking',enabled);
    status(enabled?'Toca el mapa para fijar el punto de referencia. También puedes pulsar Intro para usar el centro.':'');
    if(enabled){
      map.closePopup();
      $('inBounds').hidden=true;
      if(!panel.classList.contains('expanded')) panel.scrollIntoView({block:'nearest'});
      $('map').focus({preventScroll:true});
    }
  }
  function put(coords,source='Punto de referencia'){
    geoRequest++;
    $('locate').disabled=false;
    origin=L.latLng(coords);
    bounds=null;
    choose(false);
    near.hidden=false;
    $('originLabel').textContent=source;
    $('nearSort').hidden=nearOption.disabled=false;
    $('order').value='near';
    distance=new Map(schools.filter(c=>c.coords).map(c=>[c.id,origin.distanceTo(c.coords)]));
    anchor?.remove();
    anchor=L.marker(origin,{draggable:true,zIndexOffset:3000,title:'Punto de referencia · Arrastra para mover',
      icon:L.divIcon({className:'refPin',iconSize:[26,26],html:'<span></span>'})}).addTo(map);
    anchor.on('dragend',()=>put(anchor.getLatLng()));
    anchor.on('click',()=>choose(true));
    drawRadius();
    dirty=true;
    filter();
    focusOrigin();
  }
  function resetOrigin(){
    geoRequest++;
    $('locate').disabled=false;
    origin=null;
    distance.clear();
    anchor?.remove();anchor=null;
    ring?.remove();ring=null;
    choose(false);
    near.hidden=true;
    radius.value='3000';
    $('nearSort').hidden=nearOption.disabled=true;
    if($('order').value==='near') $('order').value='az';
    if(metric.value==='near') metric.value='type';
    dirty=true;
    legend();
  }
  function reset(){
    $('scoredOnly').checked=false;
    resetOrigin();
    bounds=null;
    needsFit=true;
  }
  function setVisible(visible){
    panel.hidden=!visible;
    $('results').classList.toggle('withoutMap',!visible);
    if(!visible){
      choose(false);
      $('results').insertBefore(near,$('cardTools'));
    } else {
      panel.insertBefore(near,panel.querySelector('.canvas'));
      map.invalidateSize({pan:false});
      if(dirty) rebuild();
      else if(needsFit) {fitSearch();needsFit=false;}
      else draw();
    }
  }
  async function showSchool(c){
    if(metricReady) await metricReady;
    if(!results.includes(c)) {
      if(favoritesOnly) mode(false); else clearFilters();
    }
    $('mapView').click();
    if(dirty) rebuild();
    panel.scrollIntoView({block:'center'});
    map.setView(c.coords,17);
    popup(c.coords,[c]);
  }
  function expand(enable){
    panel.classList.toggle('expanded',enable);
    $('expand').innerHTML=icon(enable?'x':'expand');
    const name=enable?'Salir del mapa ampliado':'Ampliar mapa';
    $('expand').title=name;
    $('expand').setAttribute('aria-label',name);
    if(enable) map.scrollWheelZoom.enable();else map.scrollWheelZoom.disable();
    map.invalidateSize();
    if(!enable) panel.scrollIntoView({block:'center'});
  }
  function refreshMetric(){
    dirty=true;
    legend();
    filter();
  }
  let previousScore;
  metric.onchange=()=>{
    const score=scoreMetric();
    if(score!==previousScore) $('scoredOnly').checked=score===admision;
    previousScore=score;
    $('simceMap').hidden=!scoring();
    $('groupHint').textContent=score?'Los pines muestran puntos. Los círculos cuentan colegios.':
      'Los círculos agrupan colegios. Pulsa para acercarte.';
    $('simceControls').onchange=null;
    metricReady=null;
    if(score){
      clearTimeout(redrawTimer);
      markers.clearLayers();
      index=null;
      dirty=true;
      const pending=score.showMap(refreshMetric);
      metricReady=pending;
      pending.finally(()=>{if(metricReady===pending) metricReady=null});
    }else refreshMetric();
  };
  $('scoredOnly').onchange=()=>filter();
  $('fit').onclick=()=>fitSearch(true);
  $('locate').onclick=()=>{
    choose(false);
    if(!navigator.geolocation) return status('No hay acceso a tu ubicación. Usa «Marcar punto» en el mapa.');
    const id=++geoRequest;
    $('locate').disabled=true;
    status('Buscando tu ubicación…');
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(geoRequest===id) put([coords.latitude,coords.longitude],'Mi ubicación');
    },()=>{
      if(geoRequest!==id) return;
      $('locate').disabled=false;
      status('No pudimos obtener tu ubicación. Puedes marcar un punto en el mapa.');
    },{timeout:10000,maximumAge:60000});
  };
  $('mark').onclick=()=>{geoRequest++;$('locate').disabled=false;choose(!selecting);};
  map.on('click',e=>{if(selecting) put(e.latlng);});
  map.on('moveend',draw);
  map.on('dragend zoomend',()=>{$('inBounds').hidden=selecting||!!$('map').querySelector('.leaflet-popup');});
  $('map').addEventListener('keydown',e=>{if(selecting&&e.key==='Enter'&&e.target===$('map')) put(map.getCenter());});
  $('expand').onclick=()=>expand(!panel.classList.contains('expanded'));
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.querySelector('dialog[open]')) return;
    if(selecting) choose(false);
    else if(panel.classList.contains('expanded')) expand(false);
  });
  $('inBounds').onclick=()=>{bounds=map.getBounds();filter();};
  $('removeRef').onclick=()=>{resetOrigin();filter();};
  $('centerRef').onclick=()=>{$('mapView').click();panel.scrollIntoView({block:'center'});focusOrigin();};
  radius.onchange=()=>{bounds=null;drawRadius();filter();focusOrigin();};
  new ResizeObserver(()=>map.invalidateSize()).observe($('map'));
  legend();
  return {streetLayer,comparisonArea:()=>({bounds,visible:panel.hidden?null:map.getBounds(),origin,radius:origin?Number(radius.value):0}),
    distanceLine,meters,hasOrigin:()=>!!origin,update,setVisible,fitSearch,showSchool,reset,
    bounded:()=>!!bounds,clearBounds:()=>{bounds=null;},
    predicate(){
      const score=scoreMetric(),only=score?.only(),limit=origin&&Number(radius.value);
      return c=>(!only||score.has(c))&&(!bounds||c.coords&&bounds.contains(c.coords))&&(!limit||meters(c)<=limit);
    }};
}
