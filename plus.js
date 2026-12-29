// Stasera in breve, livelli, schermo acceso, conto alla rovescia, consigli foto
const DEEP=[['M31 Galassia di Andromeda',10.68,41.27],['M33 Galassia del Triangolo',23.46,30.66],['NGC 869 Ammasso doppio',34.75,57.13],['M45 Pleiadi',56.75,24.12],['M42 Nebulosa di Orione',83.82,-5.39],['M37 Ammasso in Auriga',88.07,32.55],['M35 Ammasso nei Gemelli',92.25,24.33],['M44 Presepe',130.1,19.67],['M81 Galassia di Bode',148.9,69.07],['M104 Galassia Sombrero',189.99,-11.62],['M51 Galassia Vortice',202.47,47.2],['M3 Ammasso globulare',205.55,28.38],['M5 Ammasso globulare',229.64,2.08],['M13 Ammasso di Ercole',250.42,36.46],['M8 Nebulosa Laguna',270.9,-24.38],['M17 Nebulosa Omega',275.2,-16.18],['M22 Ammasso del Sagittario',279.1,-23.9],['M11 Ammasso Anatra Selvatica',282.77,-6.27],['M57 Nebulosa Anello',283.4,33.03],['M27 Nebulosa Manubrio',299.9,22.72]];

// schermo sempre acceso
const Wake=(()=>{
  let lock=null; const why=new Set();
  async function sync(){
    try{
      if(why.size && !lock && navigator.wakeLock && !document.hidden){lock=await navigator.wakeLock.request('screen'); lock.onrelease=()=>{lock=null;};}
      else if(!why.size && lock){const l=lock; lock=null; await l.release();}
    }catch(e){lock=null;}
  }
  document.addEventListener('visibilitychange',sync);
  return {set(k,on){on?why.add(k):why.delete(k); sync();}};
})();

// conto alla rovescia con segnale sonoro (solo con l'app aperta)
const Countdown=(()=>{
  let pass=null, ctx=null, armed=false, rung=new Set();
  const beep=n=>{ if(!ctx) return; for(let i=0;i<n;i++){const o=ctx.createOscillator(), g=ctx.createGain(), t=ctx.currentTime+i*0.35; o.frequency.value=880; g.gain.setValueAtTime(0.3,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.25); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t+0.26);} };
  function text(ms){const s=Math.ceil(ms/1000), d=Math.floor(s/86400), h=Math.floor(s%86400/3600), m=Math.floor(s%3600/60); return d?`tra ${d} g ${h} h`:h?`tra ${h} h ${m} min`:`tra ${m}:${String(s%60).padStart(2,'0')}`;}
  function tick(){
    const el_=$('countdown'); if(!pass){el_.textContent=''; return;}
    const left=pass.start.t-Date.now();
    el_.textContent=left>0?`Inizia ${text(left)}`:Date.now()<pass.end.t?'In corso: guarda ora!':'Passaggio concluso';
    if(armed) for(const [k,at,n] of [['minuto',60000,2],['via',0,3]]) if(left<=at && left>at-5000 && !rung.has(k)){rung.add(k); beep(n);}
  }
  setInterval(tick,500);
  return {
    set(p){pass=p; rung=new Set(); if(!p){armed=false; $('bell').classList.remove('on');} Wake.set('pass',!!p); tick();},
    toggle(){ armed=!armed; $('bell').classList.toggle('on',armed); if(armed){ctx=ctx||new (window.AudioContext||window.webkitAudioContext)(); ctx.resume(); beep(1);} }
  };
})();

function photoTips(p){
  const sec=Math.round((p.end.t-p.start.t)/1000), bright=p.mag!==null&&p.mag<-1;
  return `📷 Treppiede e autoscatto. Grandangolo verso ${dir(p.top.az)}, fuoco su infinito. `+
    (bright?'Parti da ISO 400, f/2.8, 10 secondi.':'Oggetto debole: parti da ISO 1600, f/2.8, 10 secondi.')+
    ` La visibilità dura circa ${sec} s: scatta in sequenza per coprire tutta la scia. Con iPhone usa la modalità Notte su treppiede.`;
}

const Tonight=(()=>{
  const hhmm=d=>d?d.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'}):'—';
  const LIMITS=[['Vedo solo pochissime stelle','città, Bortle 8–9'],['Vedo l\'Orsa Maggiore ma poco altro','periferia, Bortle 6–7'],['Vedo molte stelle, la Via Lattea appena','campagna, Bortle 4–5'],['La Via Lattea è netta e ricca di dettagli','cielo molto buio, Bortle 1–3']];
  function show(place){
    const box=$('tonightBody'); box.textContent='';
    const row=(t,v)=>{const d=el('div','panel'); d.append(el('div','dim',t), el('div','',v)); box.append(d); return d;};
    const obs=new Astronomy.Observer(place.lat,place.lon,0), now=new Date(), noon=new Date(now); noon.setHours(12,0,0,0); if(now.getHours()<7) noon.setDate(noon.getDate()-1);
    const find=(f)=>{const r=f(); return r?r.date:null;};
    const set=find(()=>Astronomy.SearchRiseSet('Sun',obs,-1,noon,1)), from=set||noon;
    const civil=find(()=>Astronomy.SearchAltitude('Sun',obs,-1,noon,1,-6)), dark=find(()=>Astronomy.SearchAltitude('Sun',obs,-1,noon,1,-18));
    const rise=find(()=>Astronomy.SearchRiseSet('Sun',obs,+1,from,1));
    row('🌆 Buio',`Tramonto ${hhmm(set)} · prime stelle ${hhmm(civil)} · buio pieno ${hhmm(dark)} · alba ${hhmm(rise)}`);
    const il=Astronomy.Illumination('Moon',from).phase_fraction;
    row('🌙 Luna',`Illuminata al ${Math.round(il*100)}% · sorge ${hhmm(find(()=>Astronomy.SearchRiseSet('Moon',obs,+1,noon,1)))} · tramonta ${hhmm(find(()=>Astronomy.SearchRiseSet('Moon',obs,-1,noon,1)))}`);
    const clouds=row('☁️ Nuvole ora per ora',''), strip=el('div','hours'); let any=false;
    for(let h=17;h<=31;h++){const t=new Date(noon); t.setHours(h,0,0,0); const c=Weather.at(t); if(c===null) continue; any=true;
      const cell=el('div'); cell.append(el('small','',String(h%24).padStart(2,'0')), el('b','',c<30?'✨':c<70?'⛅':'☁️'), el('small','',Math.round(c)+'%')); strip.append(cell);}
    clouds.append(any?strip:el('div','dim','Previsione non disponibile: apri Passaggi con la rete attiva.'));
    const seen=[];
    for(const [b,n] of [['Mercury','Mercurio'],['Venus','Venere'],['Mars','Marte'],['Jupiter','Giove'],['Saturn','Saturno']]){
      for(let t=+(civil||from); rise&&t<+rise; t+=18e5){const d=new Date(t), q=Astronomy.Equator(b,d,obs,true,true), h=Astronomy.Horizon(d,obs,q.ra,q.dec,'normal'), sun=Astronomy.Equator('Sun',d,obs,true,true), hs=Astronomy.Horizon(d,obs,sun.ra,sun.dec,'normal');
        if(h.altitude>10 && hs.altitude<-6){seen.push(`${n} dalle ${hhmm(d)} (${dir(h.azimuth)})`); break;}}
    }
    row('🪐 Pianeti visibili',seen.join(' · ')||'Nessuno ben visibile stanotte.');
    const next=(window.PASSES||[]).find(p=>p.end.t>now);
    row('🛰 Prossimo passaggio',next?`${next.train?'Starlink':nice(next.sat)} · ${next.start.t.toLocaleDateString('it-IT',{weekday:'short',day:'numeric'})} alle ${hhmm(next.start.t)}, altezza ${Math.round(next.top.el)}°`:'Calcolo in corso o nessun passaggio nei dati.');
    const lp=row('🌃 Quanto è buio il tuo cielo?','Fuori, dopo 15 minuti al buio, cosa vedi?'), out=el('div','dim',store.get('sky-test')?.text||'');
    for(const [a,v] of LIMITS){const b=el('button','wide',a); b.onclick=()=>{const t=`Stima: ${v}.`; out.textContent=t; store.set('sky-test',{text:t});}; lp.append(b);}
    const link=el('a','','Apri la mappa dell\'inquinamento luminoso ↗'); link.href='https://www.lightpollutionmap.info/'; link.target='_blank'; link.rel='noopener'; lp.append(out,link);
  }
  return {show};
})();
