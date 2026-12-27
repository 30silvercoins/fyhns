export const N=8, S=15, HALF=60
export type Box={x:number;z:number;w:number;d:number;y0:number;y1:number;m:string;solid:boolean;round?:number}
export type Agent={id:number;x:number;y:number;z:number;vx:number;vy:number;vz:number;yaw:number;crouch:boolean;ground:boolean;caught:boolean;path:[number,number][];wait:number;slide:number;step:number;tag:number;stuck:number}
export type Level={boxes:Box[];grid:Box[][];open:number[][];lamps:[number,number,number][];spots:{cell:number;via:[number,number];x:number;z:number}[]}
export const rng = (a:number) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296 }
export const center = (c:number):[number,number] => [(c % N) * S - HALF + S/2, Math.floor(c / N) * S - HALF + S/2]
export const cellAt = (x:number, z:number) => Math.max(0, Math.min(N-1, Math.floor((z+HALF)/S))) * N + Math.max(0, Math.min(N-1, Math.floor((x+HALF)/S)))
const near = (c:number) => [c%N>0?c-1:-1, c%N<N-1?c+1:-1, c-N, c+N<N*N?c+N:-1].filter(n => n >= 0)

const G=24, bi=(v:number)=>Math.max(0,Math.min(G-1,Math.floor((v+HALF)/5))), bucket=(x:number,z:number)=>bi(z)*G+bi(x)
export function generate(seed:number):Level {
  const r=rng(seed), open:number[][]=Array.from({length:N*N},()=>[])
  const link=(a:number,b:number)=>{ if(!open[a].includes(b)){open[a].push(b);open[b].push(a)} }
  const seen=new Set([0]), stack=[0]
  while(stack.length){ const c=stack[stack.length-1], free=near(c).filter(n=>!seen.has(n))
    if(!free.length){stack.pop();continue} const n=free[r()*free.length|0]; link(c,n); seen.add(n); stack.push(n) }
  const mid=[27,28,35,36]; link(27,28); link(27,35); link(28,36); link(35,36)
  const boxes:Box[]=[], spots:Level['spots']=[], lamps:Level['lamps']=[]
  const put=(m:string,x:number,z:number,w:number,h:number,d:number,y=0,solid=true,round?:number)=>{boxes.push({m,x,z,w,d,y0:y,y1:y+h,solid,round})}
  const deco=(m:string,x:number,z:number,w:number,h:number,d:number,y=0,round?:number)=>put(m,x,z,w,h,d,y,false,round)
  const crate=(x:number,z:number,s:number,y=0)=>{ put('crate',x,z,s,s,s,y); deco('trim',x,z,s+.08,.1,s+.08,y+s-.1) }
  const barrel=(x:number,z:number)=>{ put('rust',x,z,1,1.4,1,0,true,1); for(const y of [.25,1.1]) deco('metal',x,z,1.08,.1,1.08,y,1) }
  const rows=[1,r()<.5?3:4,6]
  for(const s of [-HALF,HALF]){ put('stone',s,0,1.2,12,121); put('stone',0,s,121,12,1.2)
    for(let k=-52.5;k<60;k+=7.5){ deco('trim',s,k,2,12.4,1); deco('trim',k,s,1,12.4,2) } }
  deco('floor',0,0,120,.02,120,-.01)
  // Central clock tower, the landmark.
  put('brick',0,0,5,14,5); for(const y of [0,4.5,9,13.6]) deco('trim',0,0,5.5,.4,5.5,y)
  for(const s of [-1,1]){ deco('glow',s*2.55,0,.1,2,2,10.5); deco('glow',0,s*2.55,2,2,.1,10.5) }
  deco('roof',0,0,8,4,8,14,0)
  for(let c=0;c<N*N;c++){
    const [x,z]=center(c), i=c%N, j=c/N|0, zone=(i>3?1:0)+(j>3?2:0), wm=['brick','stone','panel','plank'][zone]
    for(const n of near(c)) if(n>c){
      if(r()<.35) link(c,n)
      if(mid.includes(c)&&mid.includes(n)) continue
      const side=n===c+1, bx=x+(side?7.5:0), bz=z+(side?0:7.5)
      const seg=(m:string,off:number,len:number,h:number,y:number,solid=true,t=.6)=>put(m,bx+(side?0:off),bz+(side?off:0),side?t:len,h,side?len:t,y,solid)
      for(const d of [-1,1]){ seg(wm,d*5,5,8,0); seg('trim',d*5,5,.5,0,false,.8); seg('trim',d*5,5,.35,7.8,false,.9); seg('trim',d*2.65,.5,8,0,false,1); seg('window',d*5,1.6,2,4.5,false,.7) }
      const o=open[c].includes(n)
      if(side&&rows.includes(j)){ if(!o) seg(wm,0,5,3.9,0); seg(wm,0,5,1.2,6.8) }  // hatch for the catwalk
      else if(o){ seg(wm,0,5,3.2,4.8); for(const d of [-1,1]){ seg('trim',d*2,1,.5,4.3,false,.8); seg('trim',d*2.3,.4,.5,3.8,false,.8) } }
      else { seg(wm,0,5,8,0); seg('metal',0,3,3.4,0,false,.75); seg('trim',0,3.4,.3,3.4,false,.85) }
    }
    if(i&&j){ const px=x-7.5,pz=z-7.5
      if(px||pz){ put('stone',px,pz,1.2,8.6,1.2); deco('trim',px,pz,1.6,.5,1.6,8.4); deco('trim',px,pz,1.5,.7,1.5); deco('glow',px+.7,pz+.7,.35,.6,.35,4.6); lamps.push([px+1.4,4.6,pz+1.4]) } }
    deco('metal',x,z-7.5,15,.4,.35,8.7)
    const cat=rows.includes(j), ssz=cat&&[0,3,7].includes(i)?(r()<.5?-1:1):0
    if(cat){ put('metal',x,z,15,.3,2.6,3.9)
      for(const s of [-1,1]) if(s!==ssz){ deco('rust',x,z+s*1.25,15,.12,.12,5.2); for(let u=-6;u<=6;u+=3) deco('rust',x+u,z+s*1.25,.12,1,.12,4.2) }
      if(ssz) for(let k=0;k<10;k++) put('plank',x+1.5+k*.6,z+ssz*2.15,.6,.42*(k+1),1.8) }
    for(const sx of [-1,1]) for(const sz of [-1,1]){
      if(mid.includes(c)&&sx===(x<0?1:-1)&&sz===(z<0?1:-1)) continue
      const X=(u:number)=>x+sx*u, Z=(v:number)=>z+sz*v
      if(sx===1&&sz===ssz){ crate(X(4),Z(6.4),1.4); crate(X(5.5),Z(6.4),1.4); continue }
      let k=mid.includes(c)?3:r()<.65?[0,2,5,1][zone]:r()*6|0
      if(zone===3&&k===1&&r()<.5) k=4
      spots.push({cell:c,via:[x,Z(4.5)],x:X(5.9),z:Z(4.5)})
      if(k===0) for(const v of [2.6,6.4]){ for(const u of [2.4,4.6,6.8]) deco('rust',X(u),Z(v),.18,5.2,1.05)
        for(const y of [0,1.7,3.4]){ put('metal',X(4.6),Z(v),4.5,.15,1,y); for(const u of [3.4,5.7]) if(r()<.7) crate(X(u),Z(v),.9,y+.15) } }
      if(k===1) for(const v of [2.6,6.4]) for(const u of [2.8,4.4,6]) for(let q=0,h=r()*4|0;q<h;q++) crate(X(u),Z(v),1.4,q*1.4)
      if(k===2) for(const v of [2.6,6.4]){ const gap=r()*4|0; for(let q=0;q<4;q++) if(q!==gap){ const u=2.6+q*1.1
        put('locker',X(u),Z(v),1.05,2.7,1); deco('trim',X(u),Z(v),1.12,.15,1.08,2.7); deco('rust',X(u)+.25,Z(v),.08,.35,1.12,1.3) } }
      if(k===3){ put('plank',X(5.9),Z(4.5),2.6,.25,5,2.95); for(const u of [4.75,7.05]) for(const v of [2.15,6.85]) put('metal',X(u),Z(v),.25,2.95,.25)
        deco('rust',X(7.15),Z(4.5),.1,.1,5,4.2); for(const v of [2.1,4.5,6.9]) deco('rust',X(7.15),Z(v),.1,1,.1,3.2)
        for(let q=0;q<8;q++) put('plank',X(2.16+q*.325),Z(6.2),.33,.4*(q+1),1.5); crate(X(5),Z(2.6),1.2) }
      if(k===4){ put('plank',X(4.5),Z(2.6),2.8,.15,1.4,1.1); for(const u of [3.25,5.75]) deco('metal',X(u),Z(2.6),.15,1.1,1.2)
        put('plank',X(4),Z(6.3),2.4,.5,.7); put('plank',X(4),Z(6.75),2.4,1.3,.2); put('rust',X(6.5),Z(6.4),1,.8,1,0,true,1.2)
        for(const y of [.8,1.5,2.2]) deco('leaf',X(6.5),Z(6.4),2.2-y*.4,1.2,2.2-y*.4,y,0) }
      if(k===5){ put(wm,X(2.4),Z(2.7),.35,4,1.4); put(wm,X(2.4),Z(6.4),.35,4,1.6); put(wm,X(4.2),Z(2.1),3.6,4,.35)
        deco('trim',X(2.4),Z(4.5),.5,.4,2.4,3.6); for(const u of [3.8,5,6.2]) if(r()<.8) barrel(X(u),Z(6.4)) }
    }
  }
  const grid:Box[][]=Array.from({length:G*G},()=>[])
  for(const b of boxes) if(b.solid) for(let j=bi(b.z-b.d/2-.4);j<=bi(b.z+b.d/2+.4);j++) for(let i=bi(b.x-b.w/2-.4);i<=bi(b.x+b.w/2+.4);i++) grid[j*G+i].push(b)
  return {boxes,grid,open,spots,lamps}
}
export function hit(l:Level,x:number,y:number,z:number,h:number){
  let out:Box|undefined
  for(const b of l.grid[bucket(x,z)]) if(Math.abs(x-b.x)<b.w/2+.33&&Math.abs(z-b.z)<b.d/2+.33&&y<b.y1&&y+h>b.y0&&(!out||b.y1>out.y1)) out=b
  return out
}
export function sees(l:Level,a:Agent,b:Agent){
  const ay=a.y+(a.crouch?.7:1.45), by=b.y+(b.crouch?.6:1.2), n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.2)
  for(let i=1;i<n;i++){ const t=i/n, x=a.x+(b.x-a.x)*t, y=ay+(by-ay)*t, z=a.z+(b.z-a.z)*t
    if(l.grid[bucket(x,z)].some(q=>Math.abs(x-q.x)<q.w/2&&Math.abs(z-q.z)<q.d/2&&y>q.y0&&y<q.y1)) return false }
  return true
}
export function route(l:Level,from:number,to:number):[number,number][] {
  const prev = new Map([[from,from]]), q=[from]
  for (const c of q) for (const n of l.open[c]) if (!prev.has(n)) { prev.set(n,c); q.push(n) }
  const out = [center(to)]
  for (let c=to;c!==from;) { c=prev.get(c)!; out.unshift(center(c)) }
  return out
}
export function move(l:Level,a:Agent,dt:number) {
  a.vy -= 16*dt
  const h = () => a.crouch ? .9 : 1.7
  for (const k of ['x','z'] as const) {
    const old = a[k]; a[k] += (k==='x'?a.vx:a.vz)*dt
    const s=hit(l,a.x,a.y,a.z,h())
    if (s) { if (a.ground && s.y1-a.y<=.45 && !hit(l,a.x,s.y1,a.z,h())) a.y=s.y1; else { a[k]=old; if(k==='x') a.vx=0; else a.vz=0 } }
  }
  const old = a.y; a.y += a.vy*dt; a.ground = false
  const b = hit(l,a.x,a.y,a.z,h())
  if (b) { if (a.vy<0) { a.y = old>=b.y1-.01 ? b.y1 : old; a.ground = true } else a.y = old; a.vy = 0 }
  if (a.y<=0) { a.y=0; a.vy=0; a.ground=true }
}
let ctx:AudioContext|undefined
export function thud(vol:number,pan:number,freq=90) {
  if (vol<.005) return
  ctx ??= new AudioContext()
  const o=ctx.createOscillator(), g=ctx.createGain(), p=ctx.createStereoPanner()
  o.frequency.value=freq; p.pan.value=pan; g.gain.setValueAtTime(vol,ctx.currentTime); g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.09)
  o.connect(g).connect(p).connect(ctx.destination); o.start(); o.stop(ctx.currentTime+.1)
}
