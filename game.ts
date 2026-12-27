export const N = 6, S = 5, HALF = N * S / 2
export type Box = { x:number; z:number; w:number; d:number; y0:number; y1:number; c:string }
export type Agent = { id:number; x:number; y:number; z:number; vx:number; vy:number; vz:number; yaw:number; crouch:boolean; ground:boolean; caught:boolean; path:[number,number][]; wait:number; slide:number; step:number; tag:number }
export type Level = { boxes:Box[]; open:number[][]; spots:{cell:number;x:number;z:number}[] }

export const rng = (a:number) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296 }
export const center = (c:number):[number,number] => [(c % N) * S - HALF + S/2, Math.floor(c / N) * S - HALF + S/2]
export const cellAt = (x:number, z:number) => Math.max(0, Math.min(N-1, Math.floor((z+HALF)/S))) * N + Math.max(0, Math.min(N-1, Math.floor((x+HALF)/S)))
const near = (c:number) => [c%N>0?c-1:-1, c%N<N-1?c+1:-1, c-N, c+N<N*N?c+N:-1].filter(n => n >= 0)

// Same seed, same level. Spanning tree guarantees every cell is reachable.
export function generate(seed:number):Level {
  const r = rng(seed), open:number[][] = Array.from({length:N*N}, () => [])
  const link = (a:number,b:number) => { if (!open[a].includes(b)) { open[a].push(b); open[b].push(a) } }
  const seen = new Set([0]), stack = [0]
  while (stack.length) {
    const c = stack[stack.length-1], free = near(c).filter(n => !seen.has(n))
    if (!free.length) { stack.pop(); continue }
    const n = free[Math.floor(r()*free.length)]; link(c,n); seen.add(n); stack.push(n)
  }
  const boxes:Box[] = [], spots:Level['spots'] = []
  const add = (x:number,z:number,w:number,d:number,y1:number,c:string,y0=0) => boxes.push({x,z,w,d,y0,y1,c})
  for (const s of [-HALF, HALF]) { add(s,0,.6,N*S,4,'#56606e'); add(0,s,N*S,.6,4,'#56606e') }
  for (let c=0;c<N*N;c++) {
    const [x,z] = center(c)
    for (const n of near(c)) if (n > c) {
      if (r() < .4) link(c,n)
      if (!open[c].includes(n)) { const side = n === c+1; add(x+(side?S/2:0), z+(side?0:S/2), side?.4:S+.4, side?S+.4:.4, 2.6, r()<.5?'#8a7a62':'#8d5f4c') }
    }
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      if (r() > .3) continue
      const px = x+sx*1.4, pz = z+sz*1.4, k = Math.floor(r()*5)
      if (k===0) add(px,pz,1.2,1.2,1.1,'#7a5a38')                 // crate
      else if (k===1) add(px,pz,.9,.9,2.2,'#4e6178')              // locker
      else if (k===2) add(px,pz,.9,.9,1.2,'#6e7043')              // barrel
      else if (k===3) add(px,pz,1.2,.6,2,'#5d4a36')               // shelf
      else add(px,pz,1.2,1.2,1.3,'#b39a5b',1.05)                  // table: crouch under
      spots.push({cell:c, x:x+sx*1.5, z:z+sz*.3})
    }
  }
  return { boxes, open, spots }
}

export const hit = (l:Level,x:number,y:number,z:number,h:number) => l.boxes.find(b => Math.abs(x-b.x) < b.w/2+.33 && Math.abs(z-b.z) < b.d/2+.33 && y < b.y1 && y+h > b.y0)
export function sees(l:Level,a:Agent,b:Agent) {
  const ay = a.y+(a.crouch?.7:1.45), by = b.y+(b.crouch?.6:1.2), n = Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.15)
  for (let i=1;i<n;i++) { const t=i/n, x=a.x+(b.x-a.x)*t, y=ay+(by-ay)*t, z=a.z+(b.z-a.z)*t
    if (l.boxes.some(q => Math.abs(x-q.x)<q.w/2 && Math.abs(z-q.z)<q.d/2 && y>q.y0 && y<q.y1)) return false }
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
    if (hit(l,a.x,a.y,a.z,h())) { a[k]=old; if(k==='x') a.vx=0; else a.vz=0 }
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
