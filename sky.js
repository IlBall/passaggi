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
    say('hint','Punta il retro del telefono verso il cielo. Se la mappa è ruotata, trascina di lato per allinearla.');
    M=matrix(e.alpha+offset+manual, e.beta, e.gamma); request();
  }
  async function toggleGyro(){
    const btn=document.getElementById('gyro');
    if(gyro){ gyro=false; M=null; removeEventListener('deviceorientation',onOrient); removeEventListener('deviceorientationabsolute',onOrient); btn.classList.remove('on'); say('hint','Trascina per muoverti, pizzica per ingrandire.'); return draw(); }
    try{
      if(typeof DeviceOrientationEvent==='undefined') throw 0;
      if(DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission()!=='granted') throw 0;
    }catch(e){ say('hint','Sensori di movimento non disponibili o permesso negato.'); return; }
    gyro=true; offset=null; manual=0; btn.classList.add('on');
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
      objs.push({v:vec(h.azimuth,h.altitude),n,size});
    }
    cache={at:+date,objs,lines:SKY.lines.map(l=>l.map(([r,d])=>enu(r,d))),cons:SKY.cons.map(([r,d,n])=>({v:enu(r,d),n}))};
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
    const path=pts=>{g.beginPath(); let pen=false; for(const v of pts){const p=proj(v); if(!p){pen=false; continue;} pen?g.lineTo(...p):g.moveTo(...p); pen=true;} g.stroke();};
    const date=sel?sel.top.t:when||new Date(), sky=objects(date);
    g.font='12px sans-serif'; g.textAlign='center';
    g.lineWidth=1; g.strokeStyle=red?'#5a1510':'#2b3d66'; for(const l of sky.lines) path(l);
    g.fillStyle=red?'#8a211b':'#6c7fb0'; for(const s of sky.cons){const p=proj(s.v); if(p) g.fillText(s.n,...p);}
    // orizzonte e punti cardinali
    g.strokeStyle=col('#3f8f5f'); g.lineWidth=2; path(Array.from({length:73},(_,i)=>vec(i*5,0)));
    g.fillStyle=col('#7fd39a'); g.font='bold 16px sans-serif';
    ['N','NE','E','SE','S','SO','O','NO'].forEach((t,i)=>{const p=proj(vec(i*45,0)); if(p) g.fillText(t,p[0],p[1]+18);});
    g.font='12px sans-serif';
    let near=null; const mid=(p,n)=>{const d=Math.hypot(p[0]-W/2,p[1]-H/2); if(n && d<45 && (!near||d<near.d)) near={d,n};};
    const dotAt=(p,s,color)=>{g.fillStyle=color; g.beginPath(); g.arc(p[0],p[1],s,0,7); g.fill();};
    for(const o of sky.objs){
      const p=proj(o.v); if(!p) continue;
      g.globalAlpha=o.v[2]<0?0.3:1;
      dotAt(p, o.star?Math.max(0.6,(5.2-o.m)*0.65):o.size, col(o.star?'#fff':'#ffd27f'));
      if(o.n){g.fillText(o.n,p[0],p[1]-7); mid(p,o.n);}
      g.globalAlpha=1;
    }
    // satelliti sopra l'orizzonte: pieni se illuminati dal Sole
    const obs={latitude:place.lat*rad, longitude:place.lon*rad, height:0};
    for(const s of sats){
      const q=sample(s.rec,date,obs); if(!q || q.el<0) continue;
      const p=proj(vec(q.az,q.el)); if(!p) continue;
      const lit=sunlit(q), starlink=s.name.startsWith('STARLINK'), name=nice(s);
      dotAt(p, starlink?2:4, lit?col('#7cffd4'):col('#56657a'));
      if(!starlink){g.fillText(name+(lit?'':' (in ombra)'),p[0],p[1]-8);}
      mid(p,name);
    }
    if(sel){
      g.strokeStyle=col('#7cc4ff'); g.lineWidth=3; path(sel.track.map(q=>vec(q.az,q.el)));
      const v=vec(sel.top.az,sel.top.el), p=proj(v);
      if(!p || p[0]<0||p[0]>W||p[1]<0||p[1]>H){ // freccia verso il passaggio scelto
        const a=Math.atan2(-dot3(v,u),dot3(v,r)); g.save(); g.translate(W/2,H/2); g.rotate(a); g.fillStyle=col('#7cc4ff');
        g.beginPath(); g.moveTo(90,0); g.lineTo(66,-12); g.lineTo(66,12); g.fill(); g.restore();
      }
    }
    g.strokeStyle=col('#aab'); g.lineWidth=1; g.beginPath(); g.arc(W/2,H/2,14,0,7); g.stroke();
    const azc=(Math.atan2(f[0],f[1])/rad+360)%360, elc=Math.asin(Math.max(-1,Math.min(1,f[2])))/rad;
    say('what',(near?near.n+' · ':'')+`${dir(azc)} ${Math.round(azc)}°, altezza ${Math.round(elc)}°`+(sel||when?` · cielo delle ${hm(date).slice(0,5)} del ${date.toLocaleDateString('it-IT')}`:''));
  }
  function init(p){
    place=p; const c=cv(), touches=new Map(); let pinch=0;
    c.onpointerdown=e=>{c.setPointerCapture(e.pointerId); touches.set(e.pointerId,[e.clientX,e.clientY]); pinch=0;};
    c.onpointerup=c.onpointercancel=e=>{touches.delete(e.pointerId); pinch=0;};
    c.onpointermove=e=>{
      const old=touches.get(e.pointerId); if(!old) return; const now=[e.clientX,e.clientY]; touches.set(e.pointerId,now);
      if(touches.size===2){const [a,b]=[...touches.values()], d=Math.hypot(a[0]-b[0],a[1]-b[1]); if(pinch) fov=Math.max(25,Math.min(100,fov*pinch/d)); pinch=d;}
      else{const s=fov/c.clientHeight; if(gyro) manual+=(now[0]-old[0])*s; else{az=(az-(now[0]-old[0])*s+360)%360; alt=Math.max(-20,Math.min(89,alt+(now[1]-old[1])*s));}}
      request();
    };
    document.getElementById('gyro').onclick=toggleGyro;
    document.getElementById('nowbtn').onclick=()=>{sel=null; when=null; document.getElementById('when').value=''; document.getElementById('nowbtn').hidden=true; draw();};
    setInterval(()=>{if(!document.hidden && !sel && !when) draw();},1000); addEventListener('resize',draw); draw();
  }
  return {init,draw,
    setSats(s){sats=s; draw();},
    setPlace(p){place=p; cache={at:0,objs:[]}; sel=null; document.getElementById('nowbtn').hidden=true; draw();},
    setTime(d){when=d; sel=null; document.getElementById('nowbtn').hidden=!d; draw();},
    select(p){sel=p; when=null; document.getElementById('when').value=''; if(!gyro){az=p.top.az; alt=p.top.el;} document.getElementById('nowbtn').hidden=false; draw(); scrollTo(0,0);},
    matrix, _view(a,h){az=a; alt=h; draw();}};
})();
