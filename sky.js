// Mappa del cielo interattiva. Coordinate locali: x=Est, y=Nord, z=alto
const SkyMap=(()=>{
  const rad=Math.PI/180, cv=()=>document.getElementById('map'), say=(id,t)=>document.getElementById(id).textContent=t;
  let place, sats=[], sel=null, when=null, az=180, alt=30, fov=70, gyro=false, M=null, offset=null, manual=0, last=null;
  const vec=(azd,eld)=>[Math.cos(eld*rad)*Math.sin(azd*rad), Math.cos(eld*rad)*Math.cos(azd*rad), Math.sin(eld*rad)];
  const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  // matrice telefono->mondo (convenzione W3C DeviceOrientation, Z-X'-Y'')
  function matrix(a,b,g){
    const cX=Math.cos(b*rad),cY=Math.cos(g*rad),cZ=Math.cos(a*rad),sX=Math.sin(b*rad),sY=Math.sin(g*rad),sZ=Math.sin(a*rad);
    return [[cZ*cY-sZ*sX*sY, -cX*sZ, cY*sZ*sX+cZ*sY],[cY*sZ+cZ*sX*sY, cZ*cX, sZ*sY-cZ*cY*sX],[-cX*sY, sX, cX*cY]];
  }
  function camera(){ // destra, alto, avanti
    if(gyro && M){ const col=i=>[M[0][i],M[1][i],M[2][i]]; return [col(0),col(1),col(2).map(v=>-v)]; }
    const a=az*rad, f=vec(az,alt), r=[Math.cos(a),-Math.sin(a),0];
    return [r,[r[1]*f[2]-r[2]*f[1], r[2]*f[0]-r[0]*f[2], r[0]*f[1]-r[1]*f[0]],f];
  }
  function onOrient(e){
    if(e.alpha==null || e.beta==null) return;
    if(typeof e.webkitCompassHeading==='number'){
      // su iPhone alpha non parte dal Nord: lo allineo con la bussola quando il telefono è poco inclinato
      if(Math.abs(e.beta)<60 && Math.abs(e.gamma)<45){
        const want=(360-e.webkitCompassHeading-e.alpha+720)%360;
        if(offset===null) offset=want; else offset+=0.05*(((want-offset+540)%360+360)%360-180);
      }
      if(offset===null){ say('hint','Tieni il telefono in piano per un secondo, per leggere la bussola.'); return; }
    } else if(e.absolute) offset=0; else if(offset===null) offset=0;
    say('hint',gyroHint);
    last=[e.alpha,e.beta,e.gamma]; M=matrix(e.alpha+offset+manual, e.beta, e.gamma); request();
  }
  let gyroHint='';
  async function toggleGyro(){
    const btn=document.getElementById('gyro');
    if(gyro){ gyro=false; M=null; removeEventListener('deviceorientation',onOrient); removeEventListener('deviceorientationabsolute',onOrient); btn.classList.remove('on'); canCalib(); Wake.set('gyro',false); say('hint',''); return draw(); }
    try{
      if(typeof DeviceOrientationEvent==='undefined') throw 0;
      if(DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission()!=='granted') throw 0;
    }catch(e){ say('hint','Sensori di movimento non disponibili o permesso negato.'); return; }
    gyro=true; offset=null; manual=0; gyroHint='Se la mappa è ruotata, trascina di lato'; setTimeout(()=>{gyroHint='';},8000); btn.classList.add('on'); canCalib(); Wake.set('gyro',true);
    addEventListener('ondeviceorientationabsolute' in window?'deviceorientationabsolute':'deviceorientation',onOrient);
  }
  let pending=false;
  function request(){ if(!pending){pending=true; requestAnimationFrame(()=>{pending=false; draw();});} }
  let cache={at:0,objs:[]};
  function objects(date){ // stelle, linee, pianeti: ricalcolati ogni 10 s
    if(Math.abs(date-cache.at)<10000 && cache.objs.length) return cache;
    const lst=satellite.gstime(date)+place.lon*rad, sp=Math.sin(place.lat*rad), cp=Math.cos(place.lat*rad);
    const enu=(ra,de)=>{const h=lst-ra*rad, d=de*rad; return [-Math.cos(d)*Math.sin(h), cp*Math.sin(d)-sp*Math.cos(d)*Math.cos(h), sp*Math.sin(d)+cp*Math.cos(d)*Math.cos(h)];};
    const objs=SKY.stars.map(([r,d,m,n])=>({v:enu(r,d),m,n,star:true}));
    const obs=new Astronomy.Observer(place.lat,place.lon,0);
    for(const [b,n,size] of [['Sun','Sole',9],['Moon','Luna',8],['Mercury','Mercurio',3],['Venus','Venere',5],['Mars','Marte',4],['Jupiter','Giove',5],['Saturn','Saturno',4]]){
      const q=Astronomy.Equator(b,date,obs,true,true), h=Astronomy.Horizon(date,obs,q.ra,q.dec,'normal');
      const il=Astronomy.Illumination(b,date);
      objs.push({v:vec(h.azimuth,h.altitude),n,size,body:b,mag:il.mag,au:il.geo_dist,phase:il.phase_fraction});
    }
    for(const [n,r,d] of DEEP) objs.push({v:enu(r,d),n,deep:true});
    const e=23.439*rad, ecl=Array.from({length:73},(_,i)=>{const l=i*5*rad; return enu(Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l))/rad, Math.asin(Math.sin(e)*Math.sin(l))/rad);});
    const paths=[['Mercury','Mercurio'],['Venus','Venere'],['Mars','Marte'],['Jupiter','Giove'],['Saturn','Saturno']].map(([b,n])=>({n,pts:Array.from({length:31},(_,i)=>{const q=Astronomy.Equator(b,new Date(+date+(i-15)*2*864e5),obs,true,true); return enu(q.ra*15,q.dec);})}));
    cache={at:+date,objs,ecl,paths,lines:SKY.lines.map(l=>l.map(([r,d])=>enu(r,d))),cons:SKY.cons.map(([r,d,n])=>({v:enu(r,d),n}))};
    return cache;
  }
  function draw(){
    const c=cv(); if(!place || !c.clientWidth) return;
    const k=devicePixelRatio||1, W=c.clientWidth, H=c.clientHeight;
    if(c.width!==Math.round(W*k)){c.width=Math.round(W*k); c.height=Math.round(H*k);}
    const g=c.getContext('2d'); g.setTransform(k,0,0,k,0,0); g.clearRect(0,0,W,H);
    const red=document.body.classList.contains('red'), col=(n)=>red?'#e0352b':n;
    const [r,u,f]=camera(), F=H/2/Math.tan(fov*rad/2);
    const proj=v=>{const z=dot3(v,f); return z<0.25?null:[W/2+F*dot3(v,r)/z, H/2-F*dot3(v,u)/z];};
    const arrow=(v,color)=>{const a=Math.atan2(-dot3(v,u),dot3(v,r)); g.save(); g.translate(W/2,H/2); g.rotate(a); g.fillStyle=col(color);
      g.beginPath(); g.moveTo(96,0); g.lineTo(68,-14); g.lineTo(68,14); g.fill(); g.restore();};
    const path=pts=>{g.beginPath(); let pen=false; for(const v of pts){const p=proj(v); if(!p){pen=false; continue;} pen?g.lineTo(...p):g.moveTo(...p); pen=true;} g.stroke();};
    const date=current(), sky=objects(date);
    g.font='14px sans-serif'; g.textAlign='center';
    g.lineWidth=1; g.strokeStyle=red?'#5a1510':'#2a5f8f'; for(const l of sky.lines) path(l);
    g.fillStyle=red?'#8a211b':'#6fa6d4'; for(const s of sky.cons){const p=proj(s.v); if(p) g.fillText(s.n,...p);}
    if(layers.ecl){g.strokeStyle=col('#b9772f'); g.setLineDash([6,6]); path(sky.ecl); g.setLineDash([]);}
    if(layers.paths){g.strokeStyle=col('#c9a46a'); g.fillStyle=col('#c9a46a'); for(const t of sky.paths){path(t.pts); const p=proj(t.pts[30]); if(p) g.fillText(t.n+' +30 g',p[0],p[1]-6);}}
    // orizzonte e punti cardinali
    g.strokeStyle=col('#F57C20'); g.lineWidth=2; path(Array.from({length:73},(_,i)=>vec(i*5,0)));
    g.fillStyle=col('#F57C20'); g.font='bold 16px sans-serif';
    ['N','NE','E','SE','S','SO','O','NO'].forEach((t,i)=>{const p=proj(vec(i*45,0)); if(p) g.fillText(t,p[0],p[1]+18);});
    g.font='14px sans-serif';
    let near=null; hits=[]; const mid=(p,n)=>{const d=Math.hypot(p[0]-W/2,p[1]-H/2); if(n && d<45 && (!near||d<near.d)) near={d,n};};
    const dotAt=(p,s,color)=>{g.fillStyle=color; g.beginPath(); g.arc(p[0],p[1],s,0,7); g.fill();};
    for(const o of sky.objs){
      const p=proj(o.v); if(!p) continue;
      if(o.deep){ if(!layers.deep && target?.n!==o.n) continue;
        g.globalAlpha=o.v[2]<0?0.3:1; g.strokeStyle=g.fillStyle=col('#9fd0ff'); g.lineWidth=1.5; g.beginPath(); g.arc(p[0],p[1],6,0,7); g.stroke(); g.fillText(o.n.split(' ')[0],p[0],p[1]-10); g.globalAlpha=1; hits.push({p,o}); mid(p,o.n); continue; }
      g.globalAlpha=o.v[2]<0?0.3:1;
      if(o.n) hits.push({p,o});
      dotAt(p, o.star?Math.max(0.6,(5.2-o.m)*0.65):o.size, col(o.star?'#fff':'#FFB066'));
      if(o.n){g.fillText(o.n,p[0],p[1]-7); mid(p,o.n);}
      g.globalAlpha=1;
    }
    // satelliti sopra l'orizzonte: pieni se illuminati dal Sole
    const obs={latitude:place.lat*rad, longitude:place.lon*rad, height:0};
    for(const s of sats){
      const q=sample(s.rec,date,obs); if(!q || q.el<0) continue;
      const p=proj(vec(q.az,q.el)); if(!p) continue;
      const lit=sunlit(q), starlink=s.name.startsWith('STARLINK'), name=nice(s);
      dotAt(p, starlink?2:4, lit?col('#FF8F33'):col('#6b7f93'));
      if(!starlink){g.fillText(name+(lit?'':' (in ombra)'),p[0],p[1]-8);}
      mid(p,name); hits.push({p,o:{n:name,v:vec(q.az,q.el),range:q.range,lit,sat:s,q}});
    }
    if(target){
      const t=locate(target,date,sky);
      if(t){
        const p=proj(t), up=t[2]>0;
        if(p && p[0]>0&&p[0]<W&&p[1]>0&&p[1]<H){g.strokeStyle=col('#F57C20'); g.lineWidth=2; g.beginPath(); g.arc(p[0],p[1],18,0,7); g.stroke();}
        else arrow(t,'#F57C20');
        say('gTurn',turn(t,f));
      }
    }
    if(sel){
      g.strokeStyle=col('#F57C20'); g.lineWidth=3; path(sel.track.map(q=>vec(q.az,q.el)));
      const q=sample(sel.sat.rec,date,obs);
      if(q){const v=vec(q.az,q.el), p=proj(v);
        if(!p || p[0]<0||p[0]>W||p[1]<0||p[1]>H) arrow(v,'#F57C20');
        else {g.strokeStyle=col('#fff'); g.beginPath(); g.arc(p[0],p[1],10,0,7); g.stroke();}
      }
    }
    g.strokeStyle=col('#aab'); g.lineWidth=1; g.beginPath(); g.arc(W/2,H/2,14,0,7); g.stroke();
    const azc=(Math.atan2(f[0],f[1])/rad+360)%360, elc=Math.asin(Math.max(-1,Math.min(1,f[2])))/rad;
    say('what',(near?near.n+' · ':'')+`${dir(azc)} ${Math.round(azc)}°, altezza ${Math.round(elc)}°`+(sel||when?` · cielo delle ${hm(date).slice(0,5)} del ${date.toLocaleDateString('it-IT')}`:''));
  }
  const azOf=v=>(Math.atan2(v[0],v[1])/rad+360)%360, elOf=v=>Math.asin(Math.max(-1,Math.min(1,v[2])))/rad;
  let hits=[], target=null, selT=0, playing=null;
  const current=()=>sel?new Date(selT):when||new Date();
  function locate(t,date,sky){
    if(t.sat){const q=sample(t.sat.rec,date,{latitude:place.lat*rad,longitude:place.lon*rad,height:0}); return q&&vec(q.az,q.el);}
    if(t.con){const c=sky.cons.find(c=>c.n===t.n); return c&&c.v;}
    const o=sky.objs.find(o=>o.n===t.n); return o&&o.v;
  }
  const CATS=['Pianeti','Satelliti','Costellazioni','Stelle','Nebulose']; let cat='Pianeti';
  function catalog(){
    const by=(a,b)=>a.n.localeCompare(b.n,'it');
    return {Pianeti:['Luna','Venere','Giove','Marte','Saturno','Mercurio','Sole'].map(n=>({n})),
      Satelliti:sats.filter(s=>[25544,48274,20580].includes(s.id)).map(s=>({n:nice(s),sat:s})),
      Costellazioni:SKY.cons.map(c=>({n:c[2],con:true})).sort(by), Stelle:SKY.stars.filter(s=>s[3]).map(s=>({n:s[3]})).sort(by), Nebulose:DEEP.map(d=>({n:d[0]}))};
  }
  function renderFind(){
    const all=catalog(), q=document.getElementById('findq').value.trim().toLowerCase(), d=current(), sky=objects(d);
    const chips=document.getElementById('chips'); chips.textContent='';
    for(const c of CATS){const b=document.createElement('button'); b.textContent=c; b.className=!q&&c===cat?'on':''; b.onclick=()=>{cat=c; document.getElementById('findq').value=''; renderFind();}; chips.append(b);}
    const items=(q?CATS.flatMap(c=>all[c]).filter(t=>t.n.toLowerCase().includes(q)):all[cat]).map(t=>({t,v:locate(t,d,sky)})).filter(x=>x.v);
    items.sort((a,b)=>(b.v[2]>0)-(a.v[2]>0)); // prima quelli sopra l'orizzonte
    const box=document.getElementById('findlist'); box.textContent='';
    if(!items.length) box.textContent=cat==='Satelliti'&&!q?'Dati dei satelliti non ancora disponibili.':'Nessun risultato.';
    for(const {t,v} of items){
      const b=document.createElement('button'), n=document.createElement('span'), w=document.createElement('small');
      n.textContent=t.n; w.textContent=v[2]>0?`${dir(azOf(v))} · ${Math.round(elOf(v))}° di altezza`:'sotto l\'orizzonte'; if(v[2]<=0) b.className='below';
      b.append(n,w); b.onclick=()=>{document.getElementById('findDlg').close(); guide(t);}; box.append(b);
    }
  }
  function guide(t){
    target=t; canCalib(); document.getElementById('guide').hidden=!t; document.getElementById('info').hidden=true; say('hint','');
    if(t){say('gName',t.n); if(!gyro){const d=current(), v=locate(t,d,objects(d)); if(v){az=azOf(v); alt=Math.max(-20,Math.min(89,elOf(v)));}}}
    draw();
  }
  const layers={ecl:false,paths:false,deep:false}; let stream=null, oldFov=70;
  function canCalib(){document.getElementById('calib').hidden=!(gyro&&target);}
  function calibrate(){ // l'oggetto vero è al centro del mirino: correggo la direzione
    if(!gyro||!target||!M) return; const d=current(), t=locate(target,d,objects(d)), f=camera()[2];
    if(!t||t[2]<=0) return say('hint',"Scegli un oggetto sopra l'orizzonte.");
    if(elOf(t)>75) return say('hint','Troppo vicino allo zenit: scegline uno più basso.');
    if(Math.abs(elOf(t)-elOf(f))>15) return say('hint',"Prima centra l'oggetto vero nel mirino.");
    const fix=((azOf(t)-azOf(f)+540)%360)-180; manual-=fix; M=matrix(last[0]+offset+manual,last[1],last[2]); say('hint','Bussola allineata ✓'); draw();
  }
  async function camOn(on){
    const v=document.getElementById('cam');
    if(!on){ if(stream) stream.getTracks().forEach(t=>t.stop()); stream=null; v.hidden=true; v.srcObject=null; cv().classList.remove('see'); if(oldFov) fov=oldFov; return false; }
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
      v.srcObject=stream; v.hidden=false; await v.play(); cv().classList.add('see'); oldFov=fov; fov=65; return true;
    }catch(e){ say('hint','Fotocamera non disponibile o permesso negato.'); camOn(false); return false; }
  }
  function marks(){for(const b of document.querySelectorAll('[data-layer]')) b.classList.toggle('on', b.dataset.layer==='camera'?!!stream:!!layers[b.dataset.layer]);}
  function turn(t,f){ // cosa fare per centrare l'oggetto
    if(t[2]<=0) return "È sotto l'orizzonte adesso";
    const da=((azOf(t)-azOf(f)+540)%360)-180, de=elOf(t)-elOf(f), out=[];
    if(Math.abs(da)>8) out.push(da>0?`→ a destra ${Math.round(da)}°`:`← a sinistra ${Math.round(-da)}°`);
    if(Math.abs(de)>8) out.push(de>0?`↑ su ${Math.round(de)}°`:`↓ giù ${Math.round(-de)}°`);
    return out.length?out.join('  '):'✓ Ce l\'hai davanti';
  }
  function info(x,y){
    const box=document.getElementById('info'); let best=null;
    for(const h of hits){const d=Math.hypot(h.p[0]-x,h.p[1]-y); if(d<36 && (!best||d<best.d)) best={d,...h};}
    if(!best){box.hidden=true; return;}
    const o=best.o, rows=[`Direzione ${dir(azOf(o.v))} (${Math.round(azOf(o.v))}°), altezza ${Math.round(elOf(o.v))}°`];
    if(o.deep) rows.push('Oggetto del profondo cielo: cercalo con un binocolo, lontano dalle luci');
    if(o.m!==undefined) rows.push(`Stella · magnitudine ${o.m.toFixed(1)}`);
    if(o.body) rows.push(`Magnitudine ${o.mag.toFixed(1)} · distanza ${o.body==='Moon'?Math.round(o.au*149597871/1000)+' mila km':(o.au*149.6).toFixed(0)+' milioni di km'}`);
    if(o.body==='Moon') rows.push(`Illuminata al ${Math.round(o.phase*100)}% · ${Astronomy.MoonPhase(current())<180?'crescente':'calante'}`);
    if(o.sat){const m=magnitude(o.sat.id,o.q,{latitude:place.lat*rad,longitude:place.lon*rad,height:0});
      rows.push(`Distanza ${Math.round(o.range)} km · ${o.lit?'illuminato dal Sole':'in ombra'}`+(o.lit&&m!==null?` · magnitudine stimata ${m.toFixed(1)}`:''));}
    box.textContent=''; const t=document.createElement('b'); t.textContent=o.n; box.append(t);
    for(const r of rows){const d=document.createElement('div'); d.className='dim'; d.textContent=r; box.append(d);}
    const x2=document.createElement('button'); x2.className='x'; x2.textContent='✕'; x2.setAttribute('aria-label','Chiudi scheda'); x2.onclick=()=>box.hidden=true;
    const wrap=document.createElement('div'); wrap.append(...box.childNodes); box.append(wrap,x2); box.hidden=false;
  }
  function setScrub(f){ const a=+sel.start.t, b=+sel.end.t; selT=a+(b-a)*f; document.getElementById('animTime').textContent=hm(new Date(selT)); }
  function stop(){ clearInterval(playing); playing=null; document.getElementById('play').textContent='▶︎'; }
  function clearSel(){ stop(); sel=null; Countdown.set(null); document.getElementById('anim').hidden=true; }
  function init(p){
    Object.assign(layers,store.get('layers')); // store è definito in app.js
    place=p; const c=cv(), touches=new Map(); let pinch=0;
    let down=null;
    c.onpointerdown=e=>{down=[e.clientX,e.clientY,Date.now()]; c.setPointerCapture(e.pointerId); touches.set(e.pointerId,[e.clientX,e.clientY]); pinch=0;};
    c.onpointercancel=e=>{touches.delete(e.pointerId); pinch=0;};
    c.onpointerup=e=>{if(down && touches.size===1 && Math.hypot(e.clientX-down[0],e.clientY-down[1])<8 && Date.now()-down[2]<500){const r=c.getBoundingClientRect(); info(e.clientX-r.left,e.clientY-r.top);} touches.delete(e.pointerId); pinch=0;};
    c.onpointermove=e=>{
      const old=touches.get(e.pointerId); if(!old) return; const now=[e.clientX,e.clientY]; touches.set(e.pointerId,now);
      if(touches.size===2){const [a,b]=[...touches.values()], d=Math.hypot(a[0]-b[0],a[1]-b[1]); if(pinch) fov=Math.max(25,Math.min(100,fov*pinch/d)); pinch=d;}
      else{const s=fov/c.clientHeight; if(gyro) manual+=(now[0]-old[0])*s; else{az=(az-(now[0]-old[0])*s+360)%360; alt=Math.max(-20,Math.min(89,alt+(now[1]-old[1])*s));}}
      request();
    };
    document.getElementById('gyro').onclick=toggleGyro;
    const $d=i=>document.getElementById(i);
    $d('findbtn').onclick=()=>{$d('findq').value=''; renderFind(); $d('findDlg').showModal();};
    $d('findq').oninput=renderFind; $d('gClose').onclick=()=>guide(null);
    $d('timebtn').onclick=()=>$d('timeDlg').showModal();
    $d('timenow').onclick=()=>{$d('nowbtn').onclick(); $d('timeDlg').close();};
    for(const b of document.querySelectorAll('[data-close]')) b.onclick=()=>b.closest('dialog').close();
    $d('calib').onclick=calibrate; $d('bell').onclick=()=>Countdown.toggle();
    $d('tonightbtn').onclick=async()=>{Tonight.show(place); $d('tonightDlg').showModal(); await Weather.load(place); if($d('tonightDlg').open) Tonight.show(place);};
    $d('layerbtn').onclick=()=>{marks(); $d('layerDlg').showModal();};
    for(const b of document.querySelectorAll('[data-layer]')) b.onclick=async()=>{const k=b.dataset.layer;
      if(k==='camera'){const on=await camOn(!stream); if(on){$d('layerDlg').close(); if(!gyro) await toggleGyro();}} else{layers[k]=!layers[k]; store.set('layers',layers);} marks(); draw();};
    document.addEventListener('visibilitychange',()=>{if(document.hidden && stream){camOn(false); draw();}});
    const scrub=document.getElementById('scrub');
    scrub.oninput=()=>{stop(); setScrub(scrub.value/1000); draw();};
    document.getElementById('play').onclick=()=>{ if(playing) return stop(); if(+scrub.value>=1000) scrub.value=0;
      document.getElementById('play').textContent='❚❚'; playing=setInterval(()=>{scrub.value=+scrub.value+8; setScrub(Math.min(1,scrub.value/1000)); draw(); if(+scrub.value>=1000) stop();},100);};
    document.getElementById('nowbtn').onclick=()=>{clearSel(); when=null; document.getElementById('when').value=''; document.getElementById('nowbtn').hidden=true; draw();};
    setInterval(()=>{if(!document.hidden && !sel && !when) draw();},1000); addEventListener('resize',draw); draw();
  }
  return {init,draw,
    setSats(s){sats=s; draw();},
    setPlace(p){place=p; cache={at:0,objs:[]}; clearSel(); document.getElementById('nowbtn').hidden=true; draw();},
    setTime(d){when=d; clearSel(); document.getElementById('nowbtn').hidden=!d; draw();},
    select(p){stop(); sel=p; guide(null); say('hint','Premi ▶︎ o sposta il cursore per seguire il passaggio.'); when=null; document.getElementById('when').value='';
      document.getElementById('anim').hidden=false; document.getElementById('animName').textContent=p.train?'Starlink':nice(p.sat);
      document.getElementById('scrub').value=0; setScrub(0); Countdown.set(p); if(!gyro){az=p.top.az; alt=p.top.el;} document.getElementById('nowbtn').hidden=false; draw(); scrollTo(0,0);},
    matrix, _view(a,h){az=a; alt=h; draw();}};
})();
