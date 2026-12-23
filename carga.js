'use strict';

// Los JSON se comparten entre vistas. Las peticiones en curso se deduplican y
// los resultados ya leídos se expulsan por antigüedad de uso.
const partialData=new Map(),pendingData=new Map(),localFiles=new Map();
function partial(path){
  if(partialData.has(path)){
    const data=partialData.get(path);
    partialData.delete(path);
    partialData.set(path,data);
    return Promise.resolve(data);
  }
  if(!pendingData.has(path)){
    const request=fetch('parciales/'+path+'.json').then(response=>{
      if(!response.ok) throw new Error(path);
      return response.json();
    }).then(data=>{
      partialData.set(path,data);
      if(partialData.size>12) partialData.delete(partialData.keys().next().value);
      return data;
    }).finally(()=>pendingData.delete(path));
    pendingData.set(path,request);
  }
  return pendingData.get(path);
}

// file:// restringe fetch. Conservamos la edición completa para abrir sin servidor.
function localData(key){
  if(!localFiles.has(key)){
    const script=document.createElement('script');
    script.src=key==='contactos'?'contactos.js':key+'-datos.js';
    localFiles.set(key,new Promise((resolve,reject)=>{
      script.onload=()=>resolve(key==='contactos'?contactos:key==='simce'?simceDatos:admisionDatos);
      script.onerror=()=>{script.remove();localFiles.delete(key);reject(new Error(key))};
      document.head.append(script);
    }));
  }
  return localFiles.get(key);
}
function readExamFile(key){
  return location.protocol==='file:'?localData(key):partial(key+'/indice');
}
const testKey=p=>p.year+'-'+p.grade;
async function readTest(key,test){
  if(test.rows) return test;
  return {...test,rows:await partial(key+'/'+testKey(test))};
}
async function readSchool(key,id){
  if(location.protocol==='file:'){
    const data=await localData(key);
    return key==='contactos'?data[id]:data;
  }
  const group=partial(key+'/rbd-'+(Number(id)%64));
  if(key==='contactos') return (await group)[id];
  const [index,schools]=await Promise.all([readExamFile(key),group]);
  const records=schools[id]||{};
  return index.map(p=>({...p,rows:{[id]:records[testKey(p)]},branches:{[id]:records[testKey(p)+'-ramas']}}));
}
