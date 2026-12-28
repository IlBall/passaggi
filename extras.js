// Meteo, calendario, luoghi preferiti, eventi
const Weather=(()=>{
  let data=null;
  const key=p=>p.lat.toFixed(2)+','+p.lon.toFixed(2);
  return {
    async load(p,force){
      const c=store.get('meteo'); data=c&&c.key===key(p)?c:null;
      if(data && !force && Date.now()-data.at<36e5) return;
      try{
        const ctl=new AbortController(); setTimeout(()=>ctl.abort(),8000);
        const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}&hourly=cloud_cover&forecast_days=16&timeformat=unixtime`,{signal:ctl.signal});
        if(!r.ok) return; const j=await r.json();
        data={key:key(p),at:Date.now(),t:j.hourly.time,c:j.hourly.cloud_cover}; store.set('meteo',data);
      }catch(e){} // senza rete resta l'ultima previsione salvata
    },
    at(d){ if(!data) return null; const s=d/1000, i=data.t.findIndex(t=>Math.abs(t-s)<=1800); return i<0||data.c[i]==null?null:data.c[i]; },
    label(c){ const old=Date.now()-data.at>12*36e5?` (previsione del ${new Date(data.at).toLocaleDateString('it-IT')})`:''; return `${c<30?'✨ Cielo sereno':c<70?'⛅ Parzialmente nuvoloso':'☁️ Coperto'} · nuvole ${Math.round(c)}%${old}`; }
  };
})();
function addToCalendar(title,start,end,note){
  const f=d=>d.toISOString().replace(/[-:]|\.\d{3}/g,''), esc=s=>s.replace(/([\\;,])/g,'\\$1').replace(/\n/g,'\\n');
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Scia//IT','BEGIN:VEVENT',`UID:${+start}-${title.length}@scia`,`DTSTAMP:${f(new Date())}`,`DTSTART:${f(start)}`,`DTEND:${f(new Date(Math.max(end,+start+6e4)))}`,`SUMMARY:${esc(title)}`,`DESCRIPTION:${esc(note)}`,
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT10M',`DESCRIPTION:${esc(title)}`,'END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([ics],{type:'text/calendar'})); a.download='scia.ics'; document.body.append(a); a.click(); a.remove();
}
const Favs=(()=>{
  let get,set;
  const all=()=>store.get('favs')||[];
  function render(){
    const box=$('favs'); box.textContent='';
    all().forEach((p,i)=>{
      const row=el('div','fav'), go=el('button','','★ '+p.name), del=el('button','','✕');
      del.setAttribute('aria-label','Elimina '+p.name);
      go.onclick=()=>set({...p}); del.onclick=()=>{const l=all(); l.splice(i,1); store.set('favs',l); render();};
      row.append(go,del); box.append(row);
    });
  }
  return {render, init(g,s){get=g; set=s; $('favsave').onclick=()=>{const n=$('favname').value.trim(); if(!n){msg('Scrivi un nome per il luogo.'); return;}
    const p={lat:get().lat,lon:get().lon,name:n}; store.set('favs',[...all().filter(x=>x.name!==n),p]); $('favname').value=''; render();};}};
})();
const Events=(()=>{
  // picchi medi degli sciami principali: [mese, giorno, nome, meteore/ora in condizioni ideali]
  const SHOWERS=[[1,3,'Quadrantidi',110],[4,22,'Liridi',18],[5,6,'Eta Aquaridi',50],[7,30,'Delta Aquaridi',25],[8,12,'Perseidi',100],[10,21,'Orionidi',20],[11,17,'Leonidi',15],[12,14,'Geminidi',150],[12,22,'Ursidi',10]];
  const BODIES={Moon:'Luna',Mercury:'Mercurio',Venus:'Venere',Mars:'Marte',Jupiter:'Giove',Saturn:'Saturno'};
  function list(place,from=new Date()){
    const out=[], end=+from+60*864e5, far=+from+365*864e5, obs=new Astronomy.Observer(place.lat,place.lon,0);
    const add=(t,title,note)=>out.push({t,title,note});
    let q=Astronomy.SearchMoonQuarter(from);
    while(+q.time.date<end){ add(q.time.date,['Luna nuova','Primo quarto di Luna','Luna piena','Ultimo quarto di Luna'][q.quarter], q.quarter===0?'Cielo buio: momento ideale per le stelle.':''); q=Astronomy.NextMoonQuarter(q); }
    const names=Object.keys(BODIES);
    for(let i=0;i<names.length;i++) for(let j=i+1;j<names.length;j++){
      const a=names[i], b=names[j], sep=t=>Astronomy.AngleBetween(Astronomy.GeoVector(a,t,true),Astronomy.GeoVector(b,t,true));
      const step=a==='Moon'?36e5*3:864e5; let s0=sep(new Date(+from-step)), s1=sep(from);
      for(let t=+from+step;t<end;t+=step){
        const s2=sep(new Date(t)), peak=new Date(t-step);
        if(s1<s0 && s1<=s2 && s1<(a==='Moon'?5:3) && Astronomy.AngleFromSun(b,peak)>15) add(peak,`Congiunzione ${BODIES[a]} e ${BODIES[b]}`,`Distanza apparente ${s1.toFixed(1)}°. Cercali vicini nelle ore di buio.`);
        s0=s1; s1=s2;
      }
    }
    for(const y of [from.getFullYear(),from.getFullYear()+1]) for(const [m,d,n,z] of SHOWERS){
      const t=new Date(y,m-1,d,23); if(t>=from && +t<end) add(t,`Sciame delle ${n}`,`Picco intorno a questa notte, fino a circa ${z} meteore l'ora con cielo ideale. Luna illuminata al ${Math.round(Astronomy.Illumination('Moon',t).phase_fraction*100)}%.`);
    }
    const KIND={penumbral:'di penombra',partial:'parziale',total:'totale',annular:'anulare'};
    let l=Astronomy.SearchLunarEclipse(from);
    while(+l.peak.date<far){
      const eq=Astronomy.Equator('Moon',l.peak,obs,true,true), h=Astronomy.Horizon(l.peak,obs,eq.ra,eq.dec,'normal');
      if(h.altitude>0) add(l.peak.date,`Eclissi di Luna ${KIND[l.kind]}`,'Orario del massimo.');
      l=Astronomy.NextLunarEclipse(l.peak);
    }
    let s=Astronomy.SearchLocalSolarEclipse(from,obs);
    while(+s.peak.time.date<far){
      if(s.peak.altitude>0) add(s.peak.time.date,`Eclissi di Sole ${KIND[s.kind]}`,`Coperto circa il ${Math.round(s.obscuration*100)}% del disco. Mai guardare il Sole senza filtri certificati.`);
      s=Astronomy.NextLocalSolarEclipse(s.peak.time,obs);
    }
    return out.sort((a,b)=>a.t-b.t);
  }
  return {list, show(place){
    const box=$('evlist'); box.textContent='';
    for(const e of list(place)){
      const d=el('div','pass'), head=el('div','row');
      head.append(el('b','',e.title));
      d.append(head, el('div','dim',e.t.toLocaleString('it-IT',{weekday:'short',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})));
      if(e.note) d.append(el('div','dim',e.note));
      const cal=el('button','cal','📅 Aggiungi al calendario'); cal.onclick=()=>addToCalendar(e.title,e.t,new Date(+e.t+36e5),e.note); d.append(cal);
      box.append(d);
    }
  }};
})();
