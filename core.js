// Calcolo dei passaggi visibili
const D2R = Math.PI/180, R_E = 6378.137;
function sunEci(date){ // vettore unitario Terra->Sole
  const n = date.getTime()/86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474*n)*D2R, g = (357.528 + 0.9856003*n)*D2R;
  const l = L + (1.915*Math.sin(g) + 0.02*Math.sin(2*g))*D2R, e = (23.439 - 4e-7*n)*D2R;
  return {x:Math.cos(l), y:Math.cos(e)*Math.sin(l), z:Math.sin(e)*Math.sin(l)};
}
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
function sunElevation(date, obs){
  const s=sunEci(date), lst=satellite.gstime(date)+obs.longitude;
  const up={x:Math.cos(obs.latitude)*Math.cos(lst), y:Math.cos(obs.latitude)*Math.sin(lst), z:Math.sin(obs.latitude)};
  return Math.asin(dot(s,up))/D2R;
}
function sample(rec, date, obs){
  const pv = satellite.propagate(rec, date);
  if(!pv || !pv.position) return null;
  const gmst = satellite.gstime(date), p = pv.position;
  const look = satellite.ecfToLookAngles(obs, satellite.eciToEcf(p, gmst));
  return {t:date, el:look.elevation/D2R, az:(look.azimuth/D2R+360)%360, range:look.rangeSat, p, gmst};
}
function sunlit(p){
  const s=sunEci(p.t||new Date()), along=dot(p.p,s);
  if(along>0) return true;
  return Math.hypot(p.p.x-along*s.x, p.p.y-along*s.y, p.p.z-along*s.z) > R_E;
}
const STD_MAG = {25544:-1.8, 48274:-0.5, 20580:2.2}; // valori indicativi a 1000 km
function magnitude(id, q, obs){
  if(!(id in STD_MAG)) return null;
  const s=sunEci(q.t), o=satellite.ecfToEci(satellite.geodeticToEcf(obs), q.gmst);
  const v={x:o.x-q.p.x, y:o.y-q.p.y, z:o.z-q.p.z};
  const phi=Math.acos(Math.max(-1,Math.min(1,dot(v,s)/Math.hypot(v.x,v.y,v.z))));
  return STD_MAG[id] + 5*Math.log10(q.range/1000) - 2.5*Math.log10(Math.sin(phi)+(Math.PI-phi)*Math.cos(phi)+1e-6);
}
// finestre di buio (Sole sotto -6 gradi)
function darkWindows(start, days, obs){
  const out=[]; let from=null; const end=start.getTime()+days*864e5;
  for(let t=start.getTime(); t<=end; t+=300000){
    const dark = sunElevation(new Date(t),obs) < -6;
    if(dark && from===null) from=t;
    if(!dark && from!==null){ out.push([from,t]); from=null; }
  }
  if(from!==null) out.push([from,end]);
  return out;
}
function passesFor(sat, windows, obs){
  const out=[];
  for(const [a,b] of windows){
    for(let t=a; t<=b; t+=30000){
      const q=sample(sat.rec,new Date(t),obs);
      if(!q || q.el<=0) continue;
      // trovato il satellite sopra l'orizzonte: rifinisce a 5 s
      let u=t; while(u>t-9e5){ const r=sample(sat.rec,new Date(u-5000),obs); if(!r||r.el<=0) break; u-=5000; }
      const pts=[]; let v=u;
      for(; v<u+18e5; v+=5000){ const r=sample(sat.rec,new Date(v),obs); if(!r||r.el<=0) break; pts.push(r); }
      t = Math.max(t,v);
      const vis=pts.filter(r=>r.el>=10 && sunlit(r) && sunElevation(r.t,obs)<-6);
      if(vis.length<3) continue;
      const top=vis.reduce((m,r)=>r.el>m.el?r:m);
      const mags=vis.map(r=>magnitude(sat.id,r,obs)).filter(m=>m!==null);
      out.push({sat, start:vis[0], top, end:vis[vis.length-1], track:vis, mag:mags.length?Math.min(...mags):null});
    }
  }
  return out;
}
function parseTle(text){
  const l=text.split(/\r?\n/).map(s=>s.trimEnd()).filter(Boolean), out=[];
  for(let i=0;i+2<l.length;i++) if(l[i+1].startsWith('1 ') && l[i+2].startsWith('2 ')){
    out.push({name:l[i].trim(), id:+l[i+1].slice(2,7), launch:l[i+1].slice(9,14), rec:satellite.twoline2satrec(l[i+1],l[i+2])}); i+=2;
  }
  return out;
}
