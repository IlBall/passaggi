const $=id=>document.getElementById(id);
const store={get(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let place=store.get('place')||{lat:45.4642,lon:9.19,name:'Milano (provvisoria: tocca qui)'}, mode='main', run=0;
const URL_G=g=>`https://celestrak.org/NORAD/elements/gp.php?GROUP=${g}&FORMAT=json`;
async function tle(group,force){
  const c=store.get('gp-'+group);
  if(c && !force && Date.now()-c.at<2*36e5) return c; // CelesTrak aggiorna circa ogni 2 ore
  try{
    const r=await fetch(URL_G(group)); const text=await r.text();
    if(!r.ok || !text.startsWith('[')) throw new Error('risposta non valida');
    const n={at:Date.now(),text}; store.set('gp-'+group,n); return n; // se la rete manca si usa la copia salvata
  }catch(e){ if(c) return c; throw e; }
}
const hm=d=>d.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
const dir=a=>['N','NE','E','SE','S','SO','O','NO'][Math.round(a/45)%8];
const nice=n=>({25544:'ISS',48274:'Tiangong',20580:'Hubble'})[n.id]||n.name;
function group(all){
  all.sort((a,b)=>a.start.t-b.start.t); const out=[];
  for(const p of all){
    const train=p.sat.name.startsWith('STARLINK') && p.sat.launch;
    if(train){ // un solo riquadro per i satelliti dello stesso lancio vicini nel tempo
      const g=out.find(o=>o.train===p.sat.launch && p.start.t-o.last<6e5);
      if(g){g.count++; g.last=p.start.t; continue;}
      out.push({...p,train,count:1,last:p.start.t}); continue;
    }
    // un veicolo agganciato passa insieme alla stazione: non lo ripeto
    const docked=all.some(o=>o!==p && [25544,48274].includes(o.sat.id) && ![25544,48274].includes(p.sat.id) && Math.abs(o.top.t-p.top.t)<15000 && Math.abs(o.top.el-p.top.el)<1);
    if(!docked) out.push(p);
  }
  return out;
}
function el(tag,cls,text){const e=document.createElement(tag); if(cls)e.className=cls; if(text!==undefined)e.textContent=text; return e;}
function chart(p){
  const c=el('canvas'), S=300, k=window.devicePixelRatio||1; c.width=c.height=S*k; c.style.width=S+'px';
  const g=c.getContext('2d'); g.scale(k,k);
  const css=v=>getComputedStyle(document.body).getPropertyValue(v).trim(), m=S/2, R=m-20;
  const xy=q=>{const r=R*(90-q.el)/90, a=q.az*Math.PI/180; return [m-r*Math.sin(a), m-r*Math.cos(a)];}; // Est a sinistra: cielo visto dal basso
  g.strokeStyle=css('--dim'); g.fillStyle=css('--dim'); g.font='13px sans-serif'; g.textAlign='center'; g.textBaseline='middle';
  for(const h of [0,30,60]){g.beginPath(); g.arc(m,m,R*(90-h)/90,0,7); g.stroke();}
  for(const [t,a] of [['N',0],['E',90],['S',180],['O',270]]){const r=R+11,x=a*Math.PI/180; g.fillText(t,m-r*Math.sin(x),m-r*Math.cos(x));}
  g.strokeStyle=css('--acc'); g.lineWidth=3; g.beginPath(); p.track.forEach((q,i)=>i?g.lineTo(...xy(q)):g.moveTo(...xy(q))); g.stroke();
  g.fillStyle=css('--fg');
  for(const [q,t] of [[p.start,'inizio'],[p.end,'fine']]){const [x,y]=xy(q); g.beginPath(); g.arc(x,y,4,0,7); g.fill(); g.fillText(t,Math.max(20,Math.min(S-20,x)),y-12);}
  return c;
}
function card(p){
  const d=el('div','pass'), head=el('div','row');
  head.append(el('b','',p.train?(p.count>1?`Starlink, gruppo di ${p.count}`:p.sat.name+' (lancio recente)'):nice(p.sat)), el('b','',hm(p.start.t).slice(0,5)));
  const mins=Math.round((p.end.t-p.start.t)/6e4*10)/10;
  d.append(head, el('div','dim',`Altezza max ${Math.round(p.top.el)}° · da ${dir(p.start.az)} a ${dir(p.end.az)} · ${mins} min`+(p.mag===null?'':` · mag ${p.mag.toFixed(1)}`)));
  const cl=Weather.at(p.start.t); if(cl!==null) d.append(el('div','dim',Weather.label(cl)));
  d.onclick=()=>{
    const old=d.querySelector('.det'); if(old){old.remove(); return;}
    const x=el('div','det'), t=el('table');
    for(const [n,q] of [['Inizio',p.start],['Culmine',p.top],['Fine',p.end]]){const tr=el('tr'); for(const v of [n,hm(q.t),`${Math.round(q.el)}°`,`${dir(q.az)} (${Math.round(q.az)}°)`]) tr.append(el('td','',v)); t.append(tr);}
    const go=el('button','','Mostra sulla mappa del cielo'); go.onclick=e=>{e.stopPropagation(); tab('sky'); SkyMap.select(p);};
    const cal=el('button','cal','📅 Aggiungi al calendario'); cal.onclick=e=>{e.stopPropagation(); const n=p.train?'Starlink':nice(p.sat);
      addToCalendar(`${n}: passaggio visibile`, p.start.t, p.end.t, `Da ${dir(p.start.az)} a ${dir(p.end.az)}, altezza massima ${Math.round(p.top.el)} gradi. Luogo: ${place.name}.`);};
    x.append(chart(p),t,go,cal,el('div','dim',photoTips(p))); d.append(x);
  };
  return d;
}
async function refresh(){
  const me=++run, list=$('list'); list.textContent='';
  $('loc').textContent=`${place.name} · ${place.lat.toFixed(4)}, ${place.lon.toFixed(4)} · orari del telefono`;
  $('status').textContent='Scarico i dati orbitali…';
  try{
    const data=[], got={};
    for(const g of ['stations','visual','last-30-days']){
      try{const d=await tle(g); data.push(d); got[g]=parseGp(d.text);}catch(e){got[g]=[]; if(g!=='last-30-days') throw e;}
    }
    const main=got.stations.filter(s=>[25544,48274].includes(s.id)).concat(got.visual.filter(s=>s.id===20580));
    // veicoli in volo (i moduli agganciati vengono scartati più sotto)
    const ships=got.stations.filter(s=>/DRAGON|SOYUZ|PROGRESS|CYGNUS|SHENZHOU|TIANZHOU|HTV|STARLINER|ORION/.test(s.name));
    const trains=got['last-30-days'].filter(s=>s.name.startsWith('STARLINK'));
    const seen=new Map();
    for(const s of main.concat(ships,trains, mode==='bright'?got.visual:[])) if(!seen.has(s.id)) seen.set(s.id,s);
    const sats=[...seen.values()];
    SkyMap.setSats(sats);
    const obs={latitude:place.lat*D2R, longitude:place.lon*D2R, height:0};
    const picked=$('from').value, today=new Date();
    // giorno scelto: si parte da mezzogiorno, per includere la sera e la notte
    const now=picked && new Date(picked+'T12:00')>today ? new Date(picked+'T12:00') : today, win=darkWindows(now, 5, obs); let passes=[];
    const age=(now-Math.min(...data.map(d=>d.at)))/864e5;
    for(let i=0;i<sats.length;i++){
      passes.push(...passesFor(sats[i],win,obs));
      if(i%5===0){ $('status').textContent=`Calcolo ${i+1}/${sats.length}…`; await new Promise(r=>setTimeout(r)); if(me!==run) return; }
    }
    if(me!==run) return;
    passes=group(passes); window.PASSES=passes;
    await Weather.load(place); if(me!==run) return;
    $('status').textContent=`${passes.length} passaggi visibili · dati scaricati il ${new Date(Math.min(...data.map(d=>d.at))).toLocaleString('it-IT')}. Tocca un passaggio per la mappa.`+(age>3?` Attenzione: dati di ${Math.round(age)} giorni prima del periodo scelto, gli orari sono solo indicativi.`:'');
    let day='';
    for(const p of passes){
      const d=p.start.t.toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long'});
      if(d!==day){day=d; list.append(el('h2','',d));}
      list.append(card(p));
    }
  }catch(e){ $('status').textContent='Non riesco a scaricare o leggere i dati: controlla la connessione e riprova. ('+e.message+')'; }
}
for(const id of ['main','bright']) $(id).onclick=()=>{mode=id; $('main').classList.toggle('on',id==='main'); $('bright').classList.toggle('on',id==='bright'); refresh();};
$('red').onclick=()=>{document.body.classList.toggle('red'); $('red').classList.toggle('on'); refresh(); SkyMap.draw();};
const msg=t=>{$('msg').textContent=t;};
function setPlace(p){place=p; store.set('place',p); $('dlg').close(); SkyMap.setPlace(p); refresh();}
const num=v=>v.trim()===''?NaN:Number(v.trim().replace(',','.'));
function openPlace(){Favs.render(); msg(''); $('results').textContent=''; $('dlg').showModal();}
$('gps').onclick=$('loc').onclick=openPlace;
$('close').onclick=()=>$('dlg').close();
$('usegps').onclick=()=>{
  if(!navigator.geolocation) return msg('Questo browser non offre la posizione. Impostala qui sotto.');
  msg('Cerco la posizione…');
  navigator.geolocation.getCurrentPosition(
    p=>setPlace({lat:p.coords.latitude,lon:p.coords.longitude,name:'La mia posizione'}),
    e=>msg(e.code===1
      ?'Permesso negato. Su iPhone: Impostazioni → Privacy e sicurezza → Localizzazione, attiva il servizio e consenti «Siti web di Safari». Poi chiudi e riapri Scia.'
      :'Posizione non trovata. Riprova all\'aperto, oppure impostala qui sotto.'),
    {enableHighAccuracy:true,timeout:15000,maximumAge:600000});
};
$('manual').onsubmit=e=>{
  e.preventDefault(); const lat=num($('lat').value), lon=num($('lon').value);
  if(!(Math.abs(lat)<=90 && Math.abs(lon)<=180)) return msg('Coordinate non valide. Esempio: 45,46 e 9,19.');
  setPlace({lat,lon,name:'Posizione manuale'});
};
$('search').onsubmit=async e=>{
  e.preventDefault(); const q=$('q').value.trim(), box=$('results'); box.textContent=''; if(!q) return;
  msg('Cerco…');
  try{
    const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=5&language=it&name='+encodeURIComponent(q));
    if(!r.ok) throw 0;
    const list=(await r.json()).results||[];
    msg(list.length?'':'Nessun luogo trovato.');
    for(const x of list){
      const b=el('button','',[x.name,x.admin2||x.admin1,x.country].filter(Boolean).join(', '));
      b.onclick=()=>setPlace({lat:x.latitude,lon:x.longitude,name:x.name}); box.append(b);
    }
  }catch(err){ msg('La ricerca richiede la rete. Senza rete usa le coordinate.'); }
};
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
function tab(n){
  $('sky').hidden=n!=='sky'; $('passes').hidden=n!=='passes'; $('events').hidden=n!=='events';
  $('tabEv').classList.toggle('on',n==='events'); if(n==='events') Events.show(place);
  $('tabSky').classList.toggle('on',n==='sky'); $('tabPass').classList.toggle('on',n==='passes');
  if(n==='sky') SkyMap.draw();
}
$('tabSky').onclick=()=>tab('sky'); $('tabPass').onclick=()=>tab('passes'); $('tabEv').onclick=()=>tab('events');
function savedInfo(){
  const at=['stations','visual','last-30-days'].map(g=>store.get('gp-'+g)).map(c=>c&&c.at);
  $('saved').textContent=at.every(Boolean)?`Dati salvati sul telefono il ${new Date(Math.min(...at)).toLocaleString('it-IT')}.`:'Nessun dato completo salvato sul telefono.';
}
$('save').onclick=async()=>{
  $('saved').textContent='Scarico…';
  try{
    const start=Date.now();
    for(const g of ['stations','visual','last-30-days']){
      const d=await tle(g,true);
      if(d.at<start) throw new Error('rete non disponibile');
      if(!store.get('gp-'+g)) throw new Error('spazio insufficiente');
    }
    if(navigator.storage&&navigator.storage.persist) await navigator.storage.persist().catch(()=>{});
    await Weather.load(place,true); savedInfo(); $('saved').textContent+=' Pronto per l\'uso offline.'; refresh();
  }catch(e){ savedInfo(); $('saved').textContent='Salvataggio non riuscito ('+e.message+'). '+$('saved').textContent; }
};
const day=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
$('from').min=$('from').value=day(new Date());
$('from').onchange=refresh;
$('when').onchange=()=>SkyMap.setTime($('when').value?new Date($('when').value):null);
Favs.init(()=>place,setPlace);
SkyMap.init(place);
refresh().then(()=>{savedInfo(); if($('tonightDlg').open) Tonight.show(place);}); savedInfo();
// «Stasera in breve» si apre da solo una volta al giorno
if(store.get('place') && store.get('tonight')!==new Date().toDateString()){store.set('tonight',new Date().toDateString()); $('tonightbtn').onclick();}
if(!store.get('place')) openPlace();
