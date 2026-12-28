import { Suspense, useEffect, useRef, useState } from 'react'
import '@fontsource/jersey-15'
import '@fontsource/vt323'
import './ui.css'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { create } from 'zustand'
import { generate, center, cellAt, move, hit, sees, path, thud, sweep, audio, rng, mids, N, HALF, type Agent, type Level } from './game'
import { Character } from './Character'
import { Gates } from './Gates'
import { Effects, queue, type Vfx } from './Effects'
import { Scenery, Lights } from './Scenery'
import { CHARS } from './chars'
import { Showcase } from './Showcase'
import { net, hostRoom, joinRoom } from './net'

const useUI=create(()=>({phase:'menu' as 'menu'|'lobby'|'playing'|'results',round:0,time:0,it:0,code:'',msg:'',size:4,feed:{n:0,text:''},faces:[] as string[],chars:[0,4,5,1],humans:[0],hud:{cd:0,stun:0,scores:[0,0,0,0]}}))
const ui=useUI.getState, set=useUI.setState, keys=new Set<string>()
let agents:Agent[]=[], level:Level=generate(1), third=true, pads:number[][]=[], orbs:number[][]=[], orbT:number[]=[]
let beam={p:[0,0,0,0,0,0],t:0,c:'#fff'}, clock=0, sync=0
const first=()=>!third
const points=(seed:number,n:number,dz:number)=>{ const r=rng(seed+n); return Array.from({length:n},()=>{ const [x,z]=center(r()*N*N|0); return [x,z+dz] }) }
const pose=(a:Agent)=>[a.x,a.y,a.z,a.vx,a.vz,a.yaw,+a.crouch,+a.ground]
const unpose=(a:Agent,s:number[])=>{ a.to=s.slice(0,3); a.vx=s[3]; a.vz=s[4]; a.yaw=s[5]; a.crouch=!!s[6]; a.ground=!!s[7] }

function begin(seed:number,chars:number[],it:number,count:number){
  level=generate(seed,count); queue.length=0; stam=1; lastIt=-1; pads=points(seed,count*6,2.2); orbs=points(seed,count*3,-2.2); orbT=orbs.map(()=>0)
  agents=chars.slice(0,count).map((char,id)=>{ const [x,z]=center(mids()[id]); return {id,char,x,y:0,z,vx:0,vy:0,vz:0,yaw:0,crouch:false,ground:true,caught:false,path:[],wait:0,slide:0,step:0,tag:0,stuck:0,cd:0,stun:id===it?2:0,hide:0,immune:0,score:0,boost:0} })
  set({phase:'playing',chars,it,time:120,round:ui().round+1,msg:'',hud:{cd:0,stun:0,scores:agents.map(()=>0)}})
  document.querySelector('canvas')?.requestPointerLock()
}
function start(){
  const room=!!net.peer
  if(room){ const picks=[0,...net.conns.keys()].sort().map(i=>ui().chars[i]); net.compact(); set({chars:ui().chars.map((c,i)=>picks[i]??c)}); for(const id of net.conns.keys()) net.send({t:'id',id},id) }
  lobby()
  const u=ui(), seed=Math.random()*1e9|0, count=room?Math.max(2,u.humans.length):u.size, it=seed%count
  const chars=u.chars.map((c,id)=>u.humans.includes(id)?c:(u.chars[0]+id+(seed%3))%CHARS.length)
  begin(seed,chars,it,count); net.send({t:'start',seed,chars,it,count})
}
type Fx={p?:number[];v?:number[];s?:number}
function applyFx(a:Agent,f:Fx){ if(f.p){ [a.x,a.y,a.z]=f.p } if(f.v){ [a.vx,a.vy,a.vz]=f.v; a.ground=false } if(f.s) a.slide=f.s }
const shove=(a:Agent,f:Fx)=>a.id!==net.id&&ui().humans.includes(a.id)?net.send({t:'fx',f},a.id):applyFx(a,f)
const aimed=(a:Agent,range:number,cos:number)=>agents.filter(t=>{ const dx=t.x-a.x,dz=t.z-a.z,d=Math.hypot(dx,dz)
  return t!==a&&t.hide<=0&&d<range&&(-Math.sin(a.yaw)*dx-Math.cos(a.yaw)*dz)/d>cos&&sees(level,a,t) }).sort((p,q)=>Math.hypot(p.x-a.x,p.z-a.z)-Math.hypot(q.x-a.x,q.z-a.z))[0]
function transfer(t:Agent){ if(t.immune>0) return; const by=agents[ui().it]; by.immune=2; by.score+=10; vfx({k:'tag',id:t.id,by:by.id,a:at(t)}); t.stun=.8; t.hide=0; set({it:t.id}); thud(.4,0,220) }
let wasLow=false, wasSpace=false, spare=1, stam=1, tired=false, sens=1, lastIt=-1, itAt=180
const label=(i:number)=>i===net.id?'You':ui().humans.includes(i)?`Player ${i+1}`:`Bot ${CHARS[ui().chars[i]].name}`
const note=(v:Vfx)=>{ if(v.k==='tag') set({feed:{n:ui().feed.n+1,text:`${label(v.by!)} tagged ${label(v.id)}`}}) }
const vfx=(v:Vfx)=>{ queue.push(v); note(v); net.send({t:'vfx',v}) }
// The longer someone stays It, the faster they get, so no round stalls.
const rage=()=>Math.min(.25,Math.max(0,itAt-ui().time-10)*.012)
const at=(a:Agent,h=0)=>[a.x,a.y+h,a.z]
function tagTry(a:Agent){ if(a.id!==ui().it||a.stun>0) return; a.tag=.3; a.hide=0; const t=aimed(a,2.5,.4); if(t&&Math.abs(t.y-a.y)<1.5) transfer(t) }
function use(a:Agent){
  if(a.cd>0||a.stun>0) return
  a.cd=CHARS[a.char].cd; a.tag=.3
  const fx=-Math.sin(a.yaw), fz=-Math.cos(a.yaw)
  const line=(t:Agent|undefined,c:string)=>{ let d=2; while(!t&&d<22&&!hit(level,a.x+fx*d,a.y+1.2,a.z+fz*d,.1)) d+=.4
    beam={p:[a.x,a.y+1.2,a.z,t?t.x:a.x+fx*d,t?t.y+1:a.y+1.2,t?t.z:a.z+fz*d],t:.25,c}; return d }
  if(a.char===0){ shove(a,{v:[fx*19,1,fz*19],s:.4}); vfx({k:'dash',id:a.id,a:[a.x,a.y,a.z]}) }
  if(a.char===1){ vfx({k:'slam',id:a.id,a:at(a)}); for(const t of agents){ const dx=t.x-a.x,dz=t.z-a.z,d=Math.hypot(dx,dz)||1; if(t!==a&&d<6&&sees(level,a,t)){ t.stun=1.4; shove(t,{v:[dx/d*11,6,dz/d*11],s:.5}) } } }
  if(a.char===2) for(let d=10;d>1;d--){ const x=a.x+fx*d,z=a.z+fz*d; if(Math.abs(x)<HALF-1&&Math.abs(z)<HALF-1&&!hit(level,x,a.y+.05,z,1.7)){ vfx({k:'blink',id:a.id,a:[a.x,a.y,a.z],b:[x,a.y,z]}); shove(a,{p:[x,a.y,z]}); return } }
  if(a.char===2) a.cd=1
  if(a.char===3){ a.hide=5; vfx({k:'vanish',id:a.id,a:at(a)}) }
  if(a.char===4){ const t=aimed(a,28,.97); line(t,'#ffd45e'); vfx({k:'shot',id:a.id,a:beam.p.slice(0,3),b:beam.p.slice(3)}); if(t){ if(a.id===ui().it&&Math.hypot(t.x-a.x,t.z-a.z)<14) transfer(t); else t.stun=1.6 } }
  if(a.char===5){ const t=aimed(a,22,.94), d=line(t,'#6fe0d0')
    vfx({k:'grapple',id:a.id,a:beam.p.slice(0,3),b:beam.p.slice(3)})
    if(t){ const dx=a.x-t.x,dz=a.z-t.z,l=Math.hypot(dx,dz)||1; shove(t,{v:[dx/l*18,6,dz/l*18],s:Math.min(1,l/20)}) } else shove(a,{v:[fx*Math.min(20,d*1.6),8,fz*Math.min(20,d*1.6)],s:.7}) }
}
function action(t:'use'|'tag'){ const me=agents[net.id]; if(!me||ui().phase!=='playing') return
  if(net.host) (t==='use'?use:tagTry)(me); else { net.send({t:'me',s:pose(me)}); net.send({t}) } }

function lobby(){ const humans=[0,...net.conns.keys()]; set({humans}); net.send({t:'lobby',chars:ui().chars,humans,size:ui().size}) }
function leave(msg=''){ net.close(); document.exitPointerLock(); agents=[]; set({phase:'menu',code:'',humans:[0],msg}) }
net.on=(d,from)=>{
  if(net.host){
    if(d.t==='join'){ net.send({t:'welcome',id:from},from); if(ui().phase!=='playing') lobby(); else net.send({t:'lobby',chars:ui().chars,size:ui().size,humans:[...ui().humans,from]},from) }
    if(d.t==='left') lobby()
    if(d.t==='pick'){ const chars=[...ui().chars]; chars[from]=d.c; set({chars}); lobby() }
    const a=agents[from]; if(!a||ui().phase!=='playing') return
    if(d.t==='me') unpose(a,d.s); if(d.t==='use') use(a); if(d.t==='tag') tagTry(a)
    return
  }
  if(d.t==='welcome'){ net.id=d.id; net.send({t:'pick',c:ui().chars[0]}); set({phase:'lobby',msg:''}) }
  if(d.t==='vfx'){ queue.push(d.v); note(d.v) }
  if(d.t==='id') net.id=d.id
  if(d.t==='lobby') set({chars:d.chars,humans:d.humans,size:d.size})
  if(d.t==='start') begin(d.seed,d.chars,d.it,d.count)
  if(d.t==='fx'&&agents[net.id]) applyFx(agents[net.id],d.f)
  if(d.t==='end'){ set({phase:'results'}); document.exitPointerLock() }
  if(d.t==='snap'&&agents.length){ d.a.forEach((s:number[],i:number)=>{ const a=agents[i]; if(i!==net.id) unpose(a,s); [a.cd,a.stun,a.hide,a.immune,a.score,a.boost]=s.slice(8) }); orbT=d.orbs; beam=d.beam; set({time:d.time,it:d.it}) }
}
function hostTick(dt:number){
  const u=ui()
  for(const a of agents){ a.cd-=dt; a.stun-=dt; a.hide-=dt; a.immune-=dt; a.boost-=dt }
  orbs.forEach(([x,z],i)=>{ orbT[i]-=dt; const a=orbT[i]<=0&&agents.find(a=>Math.hypot(a.x-x,a.z-z)<1&&a.y<1.5); if(a){ a.cd=0; a.boost=4; orbT[i]=7; vfx({k:'orb',id:a.id,a:at(a,1)}) } })
  clock+=dt; if(clock<1) return
  clock--; agents.forEach(a=>{ if(a.id!==u.it) a.score+=u.time<=30?2:1 })
  if(u.time>1) set({time:u.time-1}); else { set({phase:'results',time:0}); net.send({t:'end'}); document.exitPointerLock() }
}
function bot(a:Agent,dt:number){
  const it=ui().it, hunter=agents[it]
  const go=(x:number,z:number)=>{ a.path=path(level,a.x,a.z,x,z); a.wait=1.2 }
  const anywhere=()=>level.spots[Math.random()*level.spots.length|0]
  a.wait-=dt
  const threat=a.id!==it&&hunter.hide<=0&&Math.hypot(hunter.x-a.x,hunter.z-a.z)<14&&sees(level,a,hunter)
  if(threat&&a.wait<=0){ const away=(p:{x:number;z:number})=>Math.hypot(p.x-hunter.x,p.z-hunter.z)-.5*Math.hypot(p.x-a.x,p.z-a.z)
    const to=Array.from({length:8},anywhere).sort((p,q)=>away(q)-away(p))[0]; go(to.x,to.z); a.wait=2.5 }
  if(a.stuck>1.3){ a.path=[]; a.wait=0; a.stuck=0 }
  const prey=a.id===it?agents.filter(t=>t!==a&&t.hide<=0&&t.immune<=0).sort((p,q)=>Math.hypot(p.x-a.x,p.z-a.z)-Math.hypot(q.x-a.x,q.z-a.z))[0]:undefined
  if(prey){ if(a.wait<=0||!a.path.length) go(prey.x,prey.z) } else if(!a.path.length){ const to=anywhere(); go(to.x,to.z) }
  const close=prey&&Math.hypot(prey.x-a.x,prey.z-a.z)<5&&sees(level,a,prey)
  const goal=close?[prey!.x,prey!.z]:a.path[0]
  if(!goal) return [0,0]
  const dx=goal[0]-a.x,dz=goal[1]-a.z,d=Math.hypot(dx,dz)
  if(d<.4&&!close){ a.path.shift(); return [0,0] }
  a.yaw=Math.atan2(-dx,-dz); if(close) tagTry(a)
  if(Math.random()<dt*(close?.8:!prey&&Math.hypot(hunter.x-a.x,hunter.z-a.z)<10?.6:0)) use(a)
  // Bots slide under anything that would stop them standing.
  const duck=[0,.8].some(t=>!!hit(level,a.x+dx/d*t,a.y+.05,a.z+dz/d*t,1.6)&&!hit(level,a.x+dx/d*t,a.y+.05,a.z+dz/d*t,.85))
  a.crouch=duck; if(duck) a.slide=Math.max(a.slide,.15)
  const sp=a.id===it?9*(1+rage()):threat?8.6:7
  return [dx/d*sp,dz/d*sp]
}
const getAgents=()=>agents, getMe=()=>net.id
function World(){
  const {camera,gl,setDpr}=useThree(), speed=useRef({t:0,n:0,dpr:.55}), look=useRef({yaw:0,pitch:-.1}), spot=useRef(new THREE.Vector3())
  const marker=useRef<THREE.Mesh>(null!), ray=useRef<THREE.Mesh>(null!), balls=useRef<THREE.Mesh[]>([])
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{ if(document.pointerLockElement){ e.preventDefault() } keys.add(e.code); if(e.repeat) return; if(e.code==='KeyV') third=!third; if(e.code==='KeyQ') action('use'); if(e.code==='KeyE') action('tag') }
    const up=(e:KeyboardEvent)=>keys.delete(e.code)
    const click=(e:MouseEvent)=>{ if(document.pointerLockElement) action(e.button===2?'use':'tag') }
    const mouse=(e:MouseEvent)=>{ if(document.pointerLockElement!==gl.domElement) return; look.current.yaw-=e.movementX*.0024*sens; look.current.pitch=Math.max(-1.3,Math.min(1.2,look.current.pitch-e.movementY*.0024*sens)) }
    addEventListener('keydown',down); addEventListener('keyup',up); addEventListener('mousemove',mouse); addEventListener('mousedown',click)
    return ()=>{ removeEventListener('keydown',down); removeEventListener('keyup',up); removeEventListener('mousemove',mouse); removeEventListener('mousedown',click) }
  },[gl])
  useFrame((_,raw)=>{
    const u=ui(), dt=Math.min(raw,.05), me=agents[net.id]
    if(!me) return
    const locked=!!document.pointerLockElement, paused=!locked&&u.humans.length===1
    if(u.phase==='playing'&&!paused){
      if(net.host) hostTick(dt)
      beam.t-=dt
      for(const a of agents){
        a.tag-=dt; a.slide-=dt
        if(a!==me&&(!net.host||u.humans.includes(a.id))){ if(a.to){ const k=Math.hypot(a.to[0]-a.x,a.to[2]-a.z)>4?1:Math.min(1,dt*15); a.x+=(a.to[0]-a.x)*k; a.y+=(a.to[1]-a.y)*k; a.z+=(a.to[2]-a.z)*k } a.step+=Math.hypot(a.vx,a.vz)*dt; continue }
        let wx=0,wz=0
        const free=a.stun<=0, fury=a.id===u.it?1+rage():1
        if(a===me){
          const {yaw}=look.current, f=+keys.has('KeyW')-+keys.has('KeyS'), s=+keys.has('KeyD')-+keys.has('KeyA'), low=keys.has('ControlLeft')||keys.has('KeyC')
          const speed=Math.hypot(a.vx,a.vz)
          if(low&&!wasLow&&a.ground&&speed>4){ const k=Math.min(16,Math.max(13,speed*1.3))/speed; a.vx*=k; a.vz*=k; a.slide=.85; sweep(300,80,.16,.35) }
          wasLow=low
          const sprint=keys.has('ShiftLeft')&&!tired&&!!(f||s)
          stam=Math.max(0,Math.min(1,stam+dt*(sprint?-(a.id===u.it?1/9:1/6):.4))); if(!stam) tired=true; if(stam>.25) tired=false
          a.crouch=low||a.slide>0||(a.crouch&&!!hit(level,a.x,a.y,a.z,1.7)); a.yaw=yaw
          const sp=(a.crouch?4:sprint?10:7.2)*(a.boost>0?1.3:1)*fury/(Math.hypot(f,s)||1)
          if(free&&locked){ wx=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*sp; wz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*sp
            const space=keys.has('Space'), press=space&&!wasSpace; wasSpace=space
            if(a.ground) spare=1
            const b=space&&hit(level,a.x-Math.sin(yaw)*.55,a.y+.2,a.z-Math.cos(yaw)*.55,.8)
            if(b&&b.y1-a.y<1.5&&b.y1>a.y+.2&&b.y0<=a.y+.3&&a.vy<3) a.vy=Math.sqrt(32*(b.y1-a.y+.25))
            else if(press){
              if(a.ground){ if(!hit(level,a.x,a.y+.05,a.z,1.6)){ a.vy=6.6; if(a.slide>0){ a.vy=7.4; a.vx*=1.1; a.vz*=1.1; a.slide=0; a.crouch=false } thud(.15,0,130) } }
              else { const wall=[[1,0],[-1,0],[0,1],[0,-1]].find(([x,z])=>hit(level,a.x+x*.35,a.y+.5,a.z+z*.35,.9))
                if(wall){ a.vy=7.4; a.vx=wall[0]?-wall[0]*11:a.vx; a.vz=wall[1]?-wall[1]*11:a.vz; spare=1; queue.push({k:'pad',id:a.id,a:at(a)}) }
                else if(spare){ spare=0; a.vy=7; if(f||s){ const v=Math.max(speed,sp); a.vx=wx/sp*v; a.vz=wz/sp*v } queue.push({k:'orb',id:a.id,a:at(a,.6)}) } } } }
        } else if(free) [wx,wz]=bot(a,dt)
        // Momentum is kept in the air: steering turns you without braking.
        const cur=Math.hypot(a.vx,a.vz), want=Math.hypot(wx,wz), keep=!a.ground&&want>0&&cur>want?cur/want:1
        const k=1-Math.exp(-(a.slide>0?.35:a.ground?14:want?4:0)*dt)
        a.vx+=(wx*keep-a.vx)*k; a.vz+=(wz*keep-a.vz)*k
        const before=Math.floor(a.step*1.3); for(let i=0,n=Math.ceil(Math.hypot(a.vx,a.vz)*dt/.22)||1;i<n;i++) move(level,a,dt/n); a.step+=Math.hypot(a.vx,a.vz)*dt
        if(a.ground&&pads.some(([x,z])=>Math.hypot(a.x-x,a.z-z)<1)&&a.y<.5){ a.vy=12.5; a.ground=false; queue.push({k:'pad',id:a.id,a:at(a)}) }
        if(a===me&&a.ground&&before!==Math.floor(a.step*1.3)) thud(.06,0,80)
      }
      sync+=dt
      if(sync>.05&&u.humans.length>1){ sync=0
        if(net.host) net.send({t:'snap',a:agents.map(a=>[...pose(a),a.cd,a.stun,a.hide,a.immune,a.score,a.boost]),time:ui().time,it:ui().it,orbs:orbT,beam})
        else net.send({t:'me',s:pose(me)}) }
      const hud={cd:Math.max(0,Math.ceil(me.cd)),stun:Math.max(0,Math.ceil(me.stun)),scores:agents.map(a=>a.score)}
      if(JSON.stringify(hud)!==JSON.stringify(u.hud)) set({hud})
    }
    if(u.it!==lastIt){ lastIt=u.it; itAt=u.time }
    const it=agents[u.it]
    // Sense: runners feel It nearby; It gets a short ping toward the nearest runner.
    const radar=document.getElementById('radar'), bar=document.getElementById('stam')
    if(bar) bar.style.width=stam*100+'%'
    if(radar){ const hunt=it===me, target=hunt?agents.filter(a=>a!==me&&a.hide<=0).sort((p,q)=>Math.hypot(p.x-me.x,p.z-me.z)-Math.hypot(q.x-me.x,q.z-me.z))[0]:it
      const dx=target?target.x-me.x:0, dz=target?target.z-me.z:0, d=Math.hypot(dx,dz), y=look.current.yaw
      const show=!!target&&target.hide<=0&&(hunt?performance.now()%3500<1500:d<30)
      radar.style.opacity=show?'1':'0'
      if(show){ radar.style.setProperty('--a',Math.atan2(dx*Math.cos(y)-dz*Math.sin(y),-dx*Math.sin(y)-dz*Math.cos(y))+'rad'); radar.dataset.d=(hunt?'Prey ':'It ')+Math.round(d)+' m'; radar.className=!hunt&&d<12?'near':hunt?'hunt':'' } }
    marker.current.visible=it!==me&&it.hide<=0; marker.current.position.set(it.x,it.y+2.5,it.z); marker.current.rotation.y+=dt*4
    balls.current.forEach((b,i)=>{ b.visible=orbT[i]<=0; b.position.set(orbs[i][0],1,orbs[i][1]); b.rotation.y+=dt*2 })
    const [x1,y1,z1,x2,y2,z2]=beam.p, A=new THREE.Vector3(x1,y1,z1), B=new THREE.Vector3(x2,y2,z2)
    ray.current.visible=beam.t>0; ray.current.position.lerpVectors(A,B,.5); ray.current.lookAt(B); ray.current.scale.z=A.distanceTo(B); (ray.current.material as THREE.MeshBasicMaterial).color.set(beam.c)
    // Trade a little sharpness for frame rate on slower machines.
    const s=speed.current; s.t+=raw; s.n++
    if(s.t>2){ const ms=s.t/s.n*1000, next=ms>22?Math.max(.35,s.dpr-.05):ms<15?Math.min(.55,s.dpr+.05):s.dpr; if(next!==s.dpr) setDpr(s.dpr=next); s.t=s.n=0 }
    const {yaw,pitch}=look.current, eye=new THREE.Vector3(me.x,me.y+(me.crouch?.8:1.75),me.z)
    spot.current.set(me.x,me.y,me.z); const pace=Math.hypot(me.vx,me.vz), lines=document.getElementById('speed')
    if(lines) lines.style.opacity=String(Math.max(0,Math.min(.8,(pace-9)/6)))
    camera.rotation.set(pitch,yaw,(+keys.has('KeyA')-+keys.has('KeyD'))*.018+(me.slide>0?.05:0),'YXZ'); camera.position.copy(eye)
    if(third){ const off=new THREE.Vector3(.7,.45,3.6).applyEuler(camera.rotation)
      for(let t=.1;t<=1;t+=.05){ const p=eye.clone().addScaledVector(off,t); if(hit(level,p.x,p.y-.1,p.z,.2)) break; camera.position.copy(p) } }
  })
  return <>
    <Lights level={level} at={spot.current}/>
    <Scenery level={level}/>
    <Gates level={level}/>
    <Effects agents={getAgents} me={getMe}/>
    {pads.map(([x,z],i)=><mesh key={i} position={[x,.08,z]}><cylinderGeometry args={[.9,1,.16,8]}/><meshBasicMaterial color="#8fd14f"/></mesh>)}
    {orbs.map((_,i)=><mesh key={i} ref={m=>{ if(m) balls.current[i]=m }}><octahedronGeometry args={[.35]}/><meshBasicMaterial color="#63c7ff"/></mesh>)}
    <mesh ref={marker} rotation-x={Math.PI}><coneGeometry args={[.3,.6,4]}/><meshBasicMaterial color="#ff4a3d"/></mesh>
    <mesh ref={ray}><boxGeometry args={[.16,.16,1]}/><meshBasicMaterial/></mesh>
    {agents.map(a=><Character key={a.id+'-'+a.char} agent={a} self={a.id===net.id} first={first}/>)}
  </>
}
const MAPS:Record<number,string>={2:'Crypt · 60 m',3:'Keep · 90 m',4:'Labyrinth · 120 m'}
function App(){
  const u=useUI(), [locked,setLocked]=useState(false), [join,setJoin]=useState('')
  useEffect(()=>{ const f=()=>{ setLocked(!!document.pointerLockElement); keys.clear() }; document.addEventListener('pointerlockchange',f); return ()=>document.removeEventListener('pointerlockchange',f) },[])
  const me=net.id, mine=CHARS[u.chars[me]], setup=u.phase==='menu'||u.phase==='lobby'
  const hue=(c:number)=>({'--c':CHARS[c].color}) as React.CSSProperties
  const face=(c:number)=><i className="face" style={{...hue(c),backgroundImage:u.faces[c]&&`url(${u.faces[c]})`}}/>
  const who=(i:number)=>i===me?'You':u.humans.includes(i)?`Player ${i+1}`:'Bot'
  const pick=(c:number)=>{ const chars=[...u.chars]; chars[me]=c; set({chars}); if(net.host) lobby(); else net.send({t:'pick',c}) }
  const resize=(size:number)=>{ set({size}); lobby() }
  const sizes=<div className="sizes">{[2,3,4].map(n=><button key={n} disabled={!net.host||n<u.humans.length} className={u.size===n?'on':''} onClick={()=>resize(n)}><b>{n}</b><span>{MAPS[n].split(' · ')[0]}</span><small>{MAPS[n].split(' · ')[1]}</small></button>)}</div>
  const scores=<div className="scores">{u.hud.scores.map((s,i)=>({s,i})).sort((a,b)=>b.s-a.s).map(({s,i},rank)=><div key={i} className={'row'+(i===u.it?' it':'')+(i===me?' me':'')}>
    <em>{rank+1}</em>{face(u.chars[i])}<span>{who(i)}<small>{CHARS[u.chars[i]].name}</small></span><b>{s}</b></div>)}</div>
  return <>
    <Canvas frameloop={setup?'never':'always'} flat shadows={{type:THREE.PCFShadowMap}} dpr={.55} gl={{antialias:false,powerPreference:'high-performance'}} camera={{fov:75,near:.1,far:60}} onContextMenu={e=>e.preventDefault()}><Suspense fallback={null}><World key={u.round}/></Suspense></Canvas>
    {setup&&<div className="lobby" style={hue(u.chars[me])}>
      <header><h1>Found You</h1><span className="ribbon">Dungeon tag</span></header>
      <nav data-t={u.phase==='lobby'?'/LOBBY.EXE':'/STARTUP.EXE'} className={u.phase==='lobby'?'room':''}>
        {u.msg&&<p className="warn">{u.msg}</p>}
        {u.phase==='menu'?<>
          <p className="how">Don’t be <b>It</b>. Tag someone to pass it on. Most points wins.</p>
          <label>Players in a bot match</label>{sizes}
          <button className="play" onClick={()=>{ net.close(); set({humans:[0]}); start() }}>Play</button>
          <button onClick={()=>{ const code=Math.random().toString(36).slice(2,7).toUpperCase(); set({phase:'lobby',code,humans:[0],msg:''}); hostRoom(code,leave) }}>Host a room</button>
          <div className="join"><input placeholder="ROOM CODE" maxLength={5} value={join} onChange={e=>setJoin(e.target.value.toUpperCase())}/><button disabled={join.length<5} onClick={()=>{ set({code:join,msg:'Connecting…'}); joinRoom(join,leave) }}>Join</button></div>
        </>:<>
          <label>Room code</label><div className="code">{[...u.code].map((l,i)=><b key={i}>{l}</b>)}</div>
          <div className="map"><b>{MAPS[Math.max(2,u.humans.length)]}</b><span>{u.humans.length} of 4 players{u.humans.length<2?', plus 1 bot':''}</span></div>
          <div className="slots">{u.humans.map(i=><div key={i}>{face(u.chars[i])}<span>{who(i)}</span></div>)}{u.humans.length<2&&<div className="empty"><i className="face"/><span>Bot</span></div>}</div>
          <div className="actions">{net.host?<button className="play" onClick={start}>Start</button>:<p>Waiting for host…</p>}<button onClick={()=>leave()}>Leave</button></div>
        </>}
      </nav>
      <section className="stage" data-t="/FIGHTER.VIEW"><div className="disc"/><Showcase char={u.chars[me]} onFaces={faces=>set({faces})}/>
        <div className="info"><h2>{mine.name}</h2><strong>{mine.power}</strong><p>{mine.desc}.</p><small>Cooldown <b>{mine.cd} s</b></small></div></section>
      <footer data-t="/SELECT.DIR">{CHARS.map((c,i)=><button key={c.name} style={hue(i)} className={'tile'+(u.chars[me]===i?' on':'')} onClick={()=>pick(i)}>{face(i)}<span>{c.name}</span></button>)}</footer>
      <div className="taskbar"><b>START</b><span>FOUND YOU OS v0.5</span><time>{new Date().toTimeString().slice(0,5)}</time></div>
    </div>}
    {u.phase==='playing'&&<>
      <div className={'timer'+(u.time<=30?' hot':'')}>{Math.floor(u.time/60)}:{String(u.time%60).padStart(2,'0')}</div>
      <div className={'banner'+(u.it===me?' it':'')} key={u.it+'-'+u.hud.stun}>{u.hud.stun?(u.time>116?`${u.it===me?'You are It! Go':'Hide! It moves'} in ${u.hud.stun}`:'Stunned!'):u.it===me?'You are It!':'Run!'}</div>
      {u.it===me&&<div className="danger"/>}
      <div className="board" data-t="/SCORES.TXT">{scores}</div>
      <div className={'ability'+(u.hud.cd?' wait':'')} style={{...hue(u.chars[me]),'--p':u.hud.cd/mine.cd} as React.CSSProperties}><div>{face(u.chars[me])}<b>{u.hud.cd||'Q'}</b></div><span>{mine.power}</span></div>
      <div className="dot"/>
      <div id="speed"/><div id="fx"/><div id="radar"/>
      <div className="stamina"><i id="stam"/></div>
      <div className="hint"><span><kbd>Q</kbd>Power</span><span><kbd>E</kbd>Tag</span><span><kbd>Shift</kbd>Sprint</span><span><kbd>C</kbd>Slide</span><span><kbd>Space ×2</kbd>Double jump</span><span><kbd>V</kbd>View</span></div>
      {u.time<=30&&<div className="frenzy">Frenzy: double points</div>}
      {u.feed.n>0&&<div className="feed" key={u.feed.n}>{u.feed.text}</div>}
    </>}
    {(u.phase==='results'||(u.phase==='playing'&&!locked))&&<div className="screen"><div className="panel" data-t={u.phase==='results'?'/RESULTS.LOG':'/PAUSE.EXE'}>
      {u.phase==='results'?<><h2>{(()=>{ const w=u.hud.scores.indexOf(Math.max(...u.hud.scores)); return w===me?'You win!':who(w)+' '+CHARS[u.chars[w]].name+' wins' })()}</h2><p>+1 each second free, +10 for a tag, double in the last 30 s</p>{scores}{net.host&&<button className="play" onClick={start}>Play again</button>}<button onClick={()=>leave()}>Main menu</button></>
      :<><h2>{u.humans.length>1?'Menu':'Paused'}</h2>{u.humans.length>1&&<p>The match keeps running</p>}<div className="keys">{[['WASD','Move'],['Shift','Sprint'],['Space ×2','Jump, wall jump'],['C','Slide'],['Q','Power'],['E / Click','Tag'],['V','Camera']].map(([k,v])=><span key={k}><kbd>{k}</kbd>{v}</span>)}</div>
        <p>Green pads launch you. Blue gems recharge your power.</p>
        <label className="opt">Mouse speed<input type="range" min=".4" max="2" step=".1" defaultValue={sens} onChange={e=>{ sens=+e.target.value }}/></label>
        <label className="opt">Sound<input type="checkbox" defaultChecked={audio.on} onChange={e=>{ audio.on=e.target.checked }}/></label><button className="play" onClick={()=>document.querySelector('canvas')!.requestPointerLock()}>Play</button><button onClick={()=>leave()}>Quit</button></>}
    </div></div>}
  </>
}
// Pixel wallpaper: clouds and mountains, drawn once at low resolution.
function wallpaper(){
  const c=document.createElement('canvas'); c.width=320; c.height=180; const g=c.getContext('2d')!, r=rng(5)
  const disc=(x:number,y:number,s:number)=>{ for(let i=-s;i<=s;i++){ const w=Math.sqrt(s*s-i*i)|0; g.fillRect(x-w,y+i,w*2,1) } }
  g.fillStyle='#35ad68'; g.fillRect(0,0,320,180); g.fillStyle='#e4d8b4'
  for(const [x,y] of [[20,80],[55,105],[5,125],[295,55],[265,95],[315,125],[165,25],[215,140],[110,130]]) for(let k=0;k<8;k++) disc(x+(r()*56-28|0),y+(r()*18-9|0),5+(r()*11|0))
  for(let x=0;x<320;x++){ const y=148+(Math.abs(x%74-37)*.7|0)+(x*7%3); g.fillStyle='#1f7a52'; g.fillRect(x,y,1,180-y); g.fillStyle='#e4d8b4'; g.fillRect(x,y,1,y<156?5:1) }
  document.documentElement.style.setProperty('--wall',`url(${c.toDataURL()})`)
}
wallpaper()
createRoot(document.getElementById('root')!).render(<App/>)
