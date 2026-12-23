'use strict';

function createResults(admission=false,school=null){
  const key=admission?'admision':'simce';
  const name=admission?'Admisión':'SIMCE';
  const active=()=>scoreMetric()?.key===key;
  const grades=admission?{paes:'PAES',pdt:'PDT',psu:'PSU'}:{'2b':'2° básico','4b':'4° básico','6b':'6° básico','8b':'8° básico','2m':'II medio','3m':'III medio'};
  const subjects=admission?{prom:'Promedio de obligatorias',lect:'Competencia Lectora',leng:'Lenguaje y Comunicación',
    mate:'Matemática',m1:'Matemática 1 (M1)',m2:'Matemática 2 (M2)',cien:'Ciencias',hist:'Historia y Ciencias Sociales'}:{lect:'Lectura',mate:'Matemática',nat:'Ciencias Naturales',soc:'Historia, Geografía y Ciencias Sociales',
    com:'Comprensión del Medio',tot:'Inglés · Total',rea:'Inglés · Lectura',lis:'Inglés · Comprensión auditiva',
    cas:'Castellano',histo:'Historia y Geografía',escr:'Escritura',cas2:'Castellano · Escala 2',mat2:'Matemática · Escala 2'};
  const namesForExam=()=>admission&&current.grade==='pdt'?{...subjects,lect:'Comprensión Lectora'}:subjects;
  const mapBox=$('simceMap'), onlyScores=$('scoredOnly');
  const initial=new URLSearchParams(location.search).get(key);
  let exams, current, subject, nextMap, mapRequest=0;
  async function load(){
    if(current) return;
    exams=school?await readSchool(key,school.id):await readExamFile(key);
    const [year,grade,matter]=(initial||'').split('-');
    current=exams.find(p=>p.year===Number(year)&&p.grade===grade&&p.subjects.includes(matter))||exams[0];
    subject=current.subjects.includes(matter)?matter:current.subjects[0];
  }
  function scaleOf(p){
    if(admission) return p.grade;
    if(p.year<1998) return 'historical';
    if(p.grade==='3m') return p.year===2010?'english10':'english';
    return 'points';
  }
  const yearWarning=()=>current.year===2012&&current.grade==='3m'?
    ' El catálogo y el archivo de Inglés indican 2012, aunque la columna de año indica 2010.':'';
  const short=new Intl.NumberFormat('es-CL',{maximumFractionDigits:2}).format;
  const raw=(id,p=current,s=subject)=>p?.rows?.[id]?.[p.subjects.indexOf(s)];
  const value=(id,p=current,s=subject)=>{
    const v=raw(id,p,s);
    return Array.isArray(v)?v[0]:v;
  };
  const participants=c=>admission&&has(c)?fmt(raw(c.id)[1])+' participantes':'';
  const has=c=>value(c.id)>0;
  const label=()=>current?`${current.year} · ${grades[current.grade]} · ${namesForExam()[subject]}`:name;
  const display=c=>has(c)?short(value(c.id))+' pts.':'Sin puntaje';
  const cuts=()=>admission?(current?.grade==='paes'?[500,600,700,800]:[450,500,550,600]):!current||scaleOf(current)==='points'?[220,250,280,310]:
    scaleOf(current)==='historical'?[40,50,60,70]:
    scaleOf(current)==='english10'&&subject==='tot'?[60,80,100,120]:[30,40,50,60];
  function share(){
    const url=new URL(location.href);
    url.searchParams.delete(admission?'simce':'admision');
    if(current) url.searchParams.set(key, [current.year,current.grade,subject].join('-'));
    return url.href;
  }
  const scale={
    label:admission?'PAES, PDT y PSU':'Puntaje SIMCE',
    get items(){
      const [a,b,c,d]=cuts();
      const range=(low,high)=>admission?`${low}–${high-1},9`:current?.year<1998?`${low} a menos de ${high}`:`${low}–${high-1}`;
      return [[`Menos de ${a}`,'','#ad4a29'],[range(a,b),'','#996408'],[range(b,c),'','#226e97'],
        [range(c,d),'','#066e65'],[`${d} o más`,'','#123b41'],['Sin puntaje','–','#6a7581']];
    },
    key(c){
      const n=value(c.id);
      if(!(n>0)) return 5;
      const i=cuts().findIndex(cut=>n<cut);
      return i<0?4:i;
    }
  };
  function selectors(box,change){
    const onMap=box.id==='simceControls'||box.id==='compareExam'||box.id==='acFields';
    box.classList.toggle('admissionFields',admission&&onMap);
    box.innerHTML=admission?
      (onMap?'':'<label>Prueba<select name="grade"></select></label>')+
      '<label>Admisión<select name="year"></select></label><label>Resultado<select name="subject"></select></label>':
      `<label>Año<select name="year"></select></label><label>Curso<select name="grade"></select></label>
      <label>Asignatura<select name="subject"></select></label>`;
    const [year,grade,matter]=['year','grade','subject'].map(k=>box.querySelector('[name='+k+']'));
    function options(select,keys,names,selected){
      select.replaceChildren(...keys.map(k=>new Option(names?.[k]||k,k)));
      select.value=selected;
      select.title=select.selectedOptions[0].text;
    }
    function sync(){
      const years=admission?exams.filter(p=>p.grade===current.grade):exams;
      const levels=admission?exams:exams.filter(p=>p.year===current.year);
      options(year,[...new Set(years.map(p=>p.year))],null,current.year);
      if(grade) options(grade,[...new Set(levels.map(p=>p.grade))],grades,current.grade);
      options(matter,current.subjects,namesForExam(),subject);
    }
    let version=0;
    const choose=async()=>{
      const ticket=++version;
      const valid=exams.filter(p=>admission?p.grade===(grade?.value||current.grade):p.year===Number(year.value));
      const next=admission?(valid.find(p=>p.year===Number(year.value))||valid[0]):valid.find(p=>p.grade===grade.value)||valid.find(p=>p.subjects.includes(matter.value))||valid[0];
      const selected=next.subjects.includes(matter.value)?matter.value:next.subjects[0];
      const live=()=>ticket===version&&box.onchange===choose&&year.isConnected;
      if(onMap&&box.id!=='acFields'&&testKey(next)!==testKey(current)){
        box.setAttribute('aria-busy','true');
        try{
          const loaded=await readTest(key,next);
          if(!live()) return;
          current=loaded;
        }catch{
          if(live()){sync();notify('No se pudo cargar la medición. Vuelve a elegirla.')}
          return;
        }finally{if(live()) box.removeAttribute('aria-busy')}
      }else if(!onMap||box.id==='acFields') current=next;
      box.removeAttribute('aria-busy');
      subject=selected;
      sync();
      change();
    };
    box.onchange=choose;
    sync();
    return sync;
  }
  function failure(box,retry){
    box.innerHTML='<p>Los resultados de '+name+' no se pudieron cargar. <button class="link">Reintentar</button></p>';
    box.querySelector('button').onclick=retry;
  }
  async function showMap(onChange){
    const instrument=$('metric').value, ticket=++mapRequest;
    const target=nextMap;
    nextMap=null;
    mapBox.hidden=false;
    $('scaleNote').hidden=true;
    const box=$('simceControls');
    box.onchange=null;
    box.removeAttribute('aria-busy');
    box.textContent='Cargando resultados de '+name+'…';
    $('scoredOnly').disabled=true;
    const live=()=>ticket===mapRequest&&$('metric').value===instrument;
    try {
      await load();
      if(!live()) return;
      const next=target?exams.find(p=>testKey(p)===testKey(target.exam)):
        admission&&current.grade!==instrument?exams.find(p=>p.grade===instrument):current;
      const loaded=await readTest(key,next);
      if(!live()) return;
      current=loaded;
      subject=target?.subject||subject;
      if(!current.subjects.includes(subject)) subject=current.subjects[0];
    } catch {
      if(live()){
        onlyScores.checked=false;
        failure(box,()=>{nextMap=target;showMap(onChange)});
        onChange();
      }
      return;
    }
    $('scoredOnly').disabled=false;
    function apply(){
      const kind=scaleOf(current);
      const note=$('scaleNote');
      note.hidden=kind==='points';
      note.textContent=admission?
        `Admisión ${current.year} · Rendición regular · ${kind==='paes'?'100 a 1.000':'150 a 850'} puntos.${current.year===2020?' Se suspendió Historia.':''}`:
        kind==='historical'?'Escala histórica de 0 a 100.':
        kind==='english10'?'Escala de Inglés 2010.':'Escala de Inglés 2012 y 2014.';
      note.textContent+=yearWarning();
      onChange();
    }
    selectors(box,apply);
    apply();
  }
  async function detail(c){
    const section=$(key+'Detail');
    section.innerHTML='<div class="examFields">Cargando resultados…</div><div class="examResult" aria-live="polite"></div>';
    const fields=section.querySelector('.examFields'), result=section.querySelector('.examResult');
    try {await load();} catch {failure(fields,()=>detail(c));return;}
    if(!section.isConnected||section.hidden) return;
    const mapResults=admission?admision:simce;
    const source=mapResults.selection();
    if(source){
      current=exams.find(p=>testKey(p)===testKey(source.exam));
      subject=source.subject;
    }
    const latest=exams.find(p=>p.subjects.some(s=>value(c.id,p,s)>0));
    function useLatest(){
      current=latest;
      subject=current.subjects.find(s=>value(c.id,current,s)>0);
    }
    if(latest&&!active()&&!has(c)) useLatest();
    const sync=selectors(fields,changed);
    function sendToMap(){
      mapResults.setNext(selection());
      $('metric').value=admission?current.grade:key;
      $('metric').dispatchEvent(new Event('change'));
    }
    function changed(){
      if(active()) sendToMap();
      draw();
    }
    function draw(){
      const n=value(c.id), kind=scaleOf(current);
      const history=exams.filter(p=>p.grade===current.grade&&p.subjects.includes(subject)&&scaleOf(p)===kind);
      const note=admission?'Participan egresados de la promoción del año con RBD disponible. Estos resultados no miden la calidad del colegio.':
        kind==='historical'?'Escala histórica anterior a 1998.':kind.startsWith('english')?
        'Inglés tiene una escala propia. La medición de 2010 se muestra por separado.':'Los puntajes corresponden a generaciones distintas.';
      const missing=admission?(n===-1?'El grupo tiene menos de cinco participantes. Se omite el promedio.':
        latest?'No hay puntaje disponible para esta selección.':'No hay promedios de admisión disponibles para este RBD.'):
        n===-1?'La Agencia marcó este resultado por participación insuficiente, falta de representatividad u otra restricción.':
        n===-2?'La base registra que la prueba no se aplicó o no hubo participación válida.':
        n===-3?'Este registro requiere revisión antes de mostrarlo.':
        !latest?'No hay puntajes publicados para este RBD en la serie disponible.':'No hay un puntaje publicado para esta selección.';
      const max=admission?(kind==='paes'?1000:850):kind==='points'?450:kind==='english10'?(subject==='tot'?180:90):100;
      const chart=history.map(p=>{
        const score=value(c.id,p);
        const text=score>0?short(score):'–';
        return `<button data-year="${p.year}" aria-pressed="${p===current}" aria-label="${p.year} · ${score>0?text+' puntos':'Sin puntaje'}">
          <span>${text}</span><i style="height:${score>0?100*score/max:0}%"></i>${p.year}</button>`;
      }).join('');
      result.innerHTML=`<div class="examSummary"><div><span>${namesForExam()[subject]} · ${grades[current.grade]}</span>
        <strong>${admission?'Admisión ':''}${current.year}</strong></div>${n>0?`<b>${short(n)} <small>pts.</small></b>`:'<strong>Sin puntaje</strong>'}</div>
        ${admission?admissionContext(current,c,subject,participants(c)):''}
        ${n>0?'':`<p class="note">${missing}</p>${latest?'<button class="latest link">Ver último resultado disponible</button>':''}`}
        ${history.length>1&&history.some(p=>value(c.id,p)>0)?`<div class="examChart" role="group" aria-label="Historial por año">${chart}</div>`:''}
        <div class="examActions"><button class="compareAction">${icon('compare')}Comparar puntajes</button>
        ${c.coords?'<button class="link examMap">'+icon('map')+'Ver esta prueba en el mapa</button>':''}</div>
        <p class="note">${note}${yearWarning()} ${admission?
          `<a href="https://portal-transparencia.demre.cl/portal-base-datos" target="_blank" rel="noopener">Datos abiertos DEMRE ${current.year}</a>`:
          '<a href="https://informacionestadistica.agenciaeducacion.cl/" target="_blank" rel="noopener">Agencia de Calidad de la Educación</a>'}</p>`;
      const selected=result.querySelector('[aria-pressed="true"]');
      if(selected) selected.parentElement.scrollLeft=selected.offsetLeft-selected.parentElement.clientWidth/2+selected.offsetWidth/2;
    }
    result.onclick=e=>{
      const button=e.target.closest('button');
      if(!button) return;
      if(button.classList.contains('compareAction')) return compareSchools(c,selection());
      if(button.classList.contains('examMap')){
        if(!active()||mapResults.selection()?.exam.year!==current.year||mapResults.selection()?.exam.grade!==current.grade||mapResults.selection()?.subject!==subject) sendToMap();
        if(!has(c)&&onlyScores.checked){
          onlyScores.checked=false;
          onlyScores.dispatchEvent(new Event('change'));
        }
        showDetailOnMap(c);
        return;
      }
      if(button.dataset.year) current=exams.find(p=>p.year===Number(button.dataset.year)&&p.grade===current.grade);
      else useLatest();
      sync();
      changed();
      result.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    };
    draw();
    const url=new URL(location.href);
    if(url.searchParams.get('comparar')==='1'&&$('detail').open){
      url.searchParams.delete('comparar');
      history.replaceState(history.state,'',url);
      compareSchools(c,selection());
    }
  }
  const selection=()=>current&&{instrument:admission?current.grade:'simce',exam:current,subject};
  // La comparación tiene sus propios selectores y comparte solo las tablas de datos.
  async function prepare(instrument,source,c,one=false){
    await load();
    if(source){
      current=exams.find(p=>testKey(p)===testKey(source.exam));
      subject=source.subject;
    } else {
      const candidates=(await readSchool(key,c.id)).filter(p=>!admission||p.grade===instrument);
      current=candidates.find(p=>p.subjects.some(s=>value(c.id,p,s)>0))||candidates[0];
      subject=current.subjects.find(s=>value(c.id,current,s)>0)||current.subjects[0];
      current=exams.find(p=>testKey(p)===testKey(current));
    }
    if(one) current=await readTest(key,current);
  }
  function timeline(){
    const tests=exams.filter(p=>p.grade===current.grade&&p.year<=current.year&&scaleOf(p)===scaleOf(current))
      .sort((a,b)=>a.year-b.year);
    return {tests,subject,labels:namesForExam(),grade:grades[current.grade],admission,kind:scaleOf(current)};
  }
  return {setNext:s=>{nextMap=s},timeline,selection,prepare,selectors,value,yearWarning,key,scale,showMap,detail,label,has,participants,display,share,initial,pin:c=>has(c)?short(value(c.id)):'–',
    only:()=>active()&&onlyScores.checked};
}

function admissionContext(exam,c,subject,participants){
  const labels={H1:'Humanista científico diurno',H2:'Humanista científico nocturno',T1:'TP comercial',
    T2:'TP industrial',T3:'TP servicios y técnica',T4:'TP agrícola',T5:'TP marítima'};
  const branches=exam.branches[c.id]?.[exam.subjects.indexOf(subject)];
  const pair={paes:'Competencia Lectora y M1',pdt:'Comprensión Lectora y Matemática',psu:'Lenguaje y Matemática'};
  const note=subject==='prom'?pair[exam.grade]:'Rendición regular';
  return `${participants?`<p class="sampleSize">${participants} · ${note}</p>`:''}
    ${branches?`<details class="byBranch"><summary>Resultados por rama educacional</summary>
      ${Object.entries(branches).map(([g,[v,n]])=>`<div><span>${labels[g]} · ${fmt(n)} participantes</span><b>${fmt(v)} pts.</b></div>`).join('')}</details>`:''}
    ${exam.year===2020?'<p class="note">La prueba de Historia se suspendió en este proceso.</p>':''}`;
}

function schoolResults(c){
  const tabs=$('examTabs');
  function select(key){
    const selected=createResults(key==='admision',c);
    for(const button of tabs.querySelectorAll('button')){
      const show=button.dataset.exam===key;
      button.setAttribute('aria-pressed',show);
      $(button.dataset.exam+'Detail').hidden=!show;
    }
    selected.detail(c);
    $('copy').onclick=async()=>{
      const url=selected.share();
      try {await navigator.clipboard.writeText(url);notify('Enlace copiado');}
      catch {window.prompt('Copia este enlace a la ficha',url);}
    };
  }
  tabs.onclick=e=>{
    const button=e.target.closest('button');
    if(button&&button.getAttribute('aria-pressed')!=='true') select(button.dataset.exam);
  };
  select(scoreMetric()?.key||'simce');
}
