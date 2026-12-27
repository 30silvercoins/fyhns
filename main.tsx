import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { create } from 'zustand'
import { generate, center, cellAt, move, hit, sees, route, thud, rng, N, type Agent, type Level } from './game'
import { Character } from './Character'

type Phase='menu'|'hiding'|'seeking'|'results'
const useUI = create(() => ({ phase:'menu' as Phase, round:0, seed:1, time:0, seeker:0, left:3, msg:'' }))
const keys = new Set<string>()
let agents:Agent[] = [], third = false
const first = () => !third && !agents[0]?.caught

function start() {
  const u=useUI.getState(), round=u.round+1, seed=Math.random()*1e9|0, seeker=round===1?seed%4:(u.seeker+1)%4
  agents=[0,1,2,3].map(id => { const [x,z]=center(14); return {id,x:x+(id%2)-.5,y:0,z:z+(id>>1)-.5,vx:0,vy:0,vz:0,yaw:0,crouch:false,ground:true,caught:false,path:[],wait:0,slide:0,step:0,tag:0} })
  useUI.setState({phase:'hiding',round,seed,seeker,time:15,left:3,msg:''})
  document.querySelector('canvas')?.requestPointerLock()
}
function tag(l:Level,s:Agent) {
  s.tag=.3
  const t=agents.find(a => { const dx=a.x-s.x, dz=a.z-s.z, d=Math.hypot(dx,dz)
    return a!==s && !a.caught && d<2 && Math.abs(a.y-s.y)<1.3 && (-Math.sin(s.yaw)*dx-Math.cos(s.yaw)*dz)/d>.5 && sees(l,s,a) })
  if (!t) return
  t.caught=true; thud(.4,0,220)
  const left=useUI.getState().left-1
  useUI.setState({left, ...(left?{}:{phase:'results' as Phase,msg:'The seeker found everyone.'})})
}
function bot(l:Level,a:Agent,dt:number) {
  const u=useUI.getState(), seeker=a.id===u.seeker
  let target:Agent|undefined
  if (seeker) {
    if (u.phase!=='seeking') return [0,0]
    target=agents.find(t => t!==a && !t.caught && Math.hypot(t.x-a.x,t.z-a.z)<(t.crouch?5:10) && sees(l,a,t))
    if (!a.path.length) a.path=route(l,cellAt(a.x,a.z),Math.random()*N*N|0)
  } else if (!a.wait && !a.path.length) {
    const s=l.spots[Math.random()*l.spots.length|0]
    if (s) a.path=[...route(l,cellAt(a.x,a.z),s.cell),[s.x,s.z]]
    a.wait=1
  }
  const direct=target && Math.hypot(target.x-a.x,target.z-a.z)<2.5
  const goal=direct?[target!.x,target!.z]:a.path[0]
  if (target && !direct && a.path.length<2) a.path=route(l,cellAt(a.x,a.z),cellAt(target.x,target.z))
  if (!goal) { a.crouch=true; return [0,0] }
  const dx=goal[0]-a.x, dz=goal[1]-a.z, d=Math.hypot(dx,dz)
  if (d<.2) { a.path.shift(); return [0,0] }
  a.yaw=Math.atan2(-dx,-dz)
  if (direct && d<1.8 && a.tag<=0) tag(l,a)
  const sp=seeker?(target?4.6:3.4):4
  return [dx/d*sp,dz/d*sp]
}

function World({level}:{level:Level}) {
  const {camera,gl}=useThree(), look=useRef({yaw:0,pitch:0}), clock=useRef(0)
  const tex=useMemo(() => { const c=document.createElement('canvas'); c.width=c.height=16; const g=c.getContext('2d')!, r=rng(7)
    for (let i=0;i<256;i++) { const v=185+r()*70|0; g.fillStyle=`rgb(${v},${v},${v})`; g.fillRect(i%16,i/16|0,1,1) }
    const t=new THREE.CanvasTexture(c); t.magFilter=t.minFilter=THREE.NearestFilter; t.wrapS=t.wrapT=THREE.RepeatWrapping; return t },[])
  useEffect(() => {
    const down=(e:KeyboardEvent) => { if (e.code==='Space'||e.ctrlKey) e.preventDefault(); keys.add(e.code); if (e.code==='KeyV'&&!e.repeat) third=!third }
    const up=(e:KeyboardEvent) => keys.delete(e.code)
    const mouse=(e:MouseEvent) => { if (document.pointerLockElement!==gl.domElement) return; look.current.yaw-=e.movementX*.0024; look.current.pitch=Math.max(-1.3,Math.min(1.2,look.current.pitch-e.movementY*.0024)) }
    addEventListener('keydown',down); addEventListener('keyup',up); addEventListener('mousemove',mouse)
    return () => { removeEventListener('keydown',down); removeEventListener('keyup',up); removeEventListener('mousemove',mouse) }
  },[gl])
  useFrame((_,raw) => {
    const u=useUI.getState(), dt=Math.min(raw,.04), me=agents[0]
    if (!me) return
    const live=(u.phase==='hiding'||u.phase==='seeking') && !!document.pointerLockElement
    if (live) {
      clock.current+=dt
      if (clock.current>=1) { clock.current--
        if (u.time>1) useUI.setState({time:u.time-1})
        else if (u.phase==='hiding') useUI.setState({phase:'seeking',time:120})
        else useUI.setState({phase:'results',msg:'Time ran out. The hiders win.'}) }
      for (const a of agents) {
        if (a.caught) continue
        a.tag-=dt; a.slide-=dt
        const frozen=a.id===u.seeker&&u.phase==='hiding'
        let wx=0,wz=0
        if (a===me) {
          const {yaw}=look.current, f=+keys.has('KeyW')-+keys.has('KeyS'), s=+keys.has('KeyD')-+keys.has('KeyA')
          const low=keys.has('ControlLeft')||keys.has('KeyC')
          if (low&&!a.crouch&&a.ground&&Math.hypot(a.vx,a.vz)>5) { a.slide=.7; a.vx*=1.3; a.vz*=1.3; thud(.15,0,60) }
          a.crouch=low||(a.crouch&&!!hit(level,a.x,a.y,a.z,1.7)); a.yaw=yaw
          const sp=(a.crouch?2.2:keys.has('ShiftLeft')?6.2:4)/(Math.hypot(f,s)||1)
          if (!frozen) { wx=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*sp; wz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*sp
            if (keys.has('Space')) {
              // Vault: a ledge ahead that is low enough gets a bigger hand push.
              const b=hit(level,a.x-Math.sin(yaw)*.5,a.y+.2,a.z-Math.cos(yaw)*.5,1)
              if (b&&b.y1-a.y<1.5&&b.y1>a.y+.2&&a.vy<3) { a.vy=Math.sqrt(32*(b.y1-a.y+.25)); a.tag=0 }
              else if (a.ground) { a.vy=5.6; thud(.15,0,130) }
            }
            if (keys.has('KeyE')&&a.id===u.seeker&&u.phase==='seeking'&&a.tag<=0) tag(level,a) }
        } else [wx,wz]=bot(level,a,dt)
        const grip=a.slide>0?.6:a.ground?11:(wx||wz)?2.5:0, k=1-Math.exp(-grip*dt)
        a.vx+=(wx-a.vx)*k; a.vz+=(wz-a.vz)*k
        const air=!a.ground; move(level,a,dt)
        const before=Math.floor(a.step*2.4/Math.PI); a.step+=Math.hypot(a.vx,a.vz)*dt
        if ((air&&a.ground)||(a.ground&&!a.crouch&&before!==Math.floor(a.step*2.4/Math.PI))) {
          const dx=a.x-me.x, dz=a.z-me.z, d=Math.hypot(dx,dz)
          thud(a===me?.06:.25/(1+d*d*.15), d?Math.max(-1,Math.min(1,(dx*Math.cos(me.yaw)-dz*Math.sin(me.yaw))/d)):0, air?60:90)
        }
      }
    }
    // Spectators stay attached to a surviving hider, never a free camera.
    const view=me.caught ? agents.find(a=>!a.caught&&a.id!==u.seeker)??me : me
    const {yaw,pitch}=look.current
    const eye=new THREE.Vector3(view.x,view.y+(view.crouch?.8:1.75),view.z)
    camera.rotation.set(pitch,yaw,0,'YXZ'); camera.position.copy(eye)
    if (!first()) {
      const off=new THREE.Vector3(.55,.25,2.8).applyEuler(camera.rotation)
      for (let t=.1;t<=1;t+=.05) { const p=eye.clone().addScaledVector(off,t); if (hit(level,p.x,p.y-.1,p.z,.2)) break; camera.position.copy(p) }
    }
  })
  return <>
    <color attach="background" args={['#3b4659']}/><fog attach="fog" args={['#3b4659',8,32]}/>
    <hemisphereLight args={['#aebbd0','#4a3d30',1.3]}/>
    <directionalLight position={[10,18,6]} intensity={1.1} castShadow shadow-mapSize={[512,512]} shadow-camera-left={-22} shadow-camera-right={22} shadow-camera-top={22} shadow-camera-bottom={-22}/>
    {[-9,9].map(x => <pointLight key={x} position={[x,3,x/2]} color="#e0a458" intensity={18} distance={12}/>)}
    <mesh rotation-x={-Math.PI/2} receiveShadow><planeGeometry args={[30,30,15,15]}/><meshLambertMaterial map={tex} color="#6b6f55"/></mesh>
    {level.boxes.map((b,i) => <mesh key={i} position={[b.x,(b.y0+b.y1)/2,b.z]} castShadow receiveShadow><boxGeometry args={[b.w,b.y1-b.y0,b.d]}/><meshLambertMaterial map={tex} color={b.c}/></mesh>)}
    {agents.map(a => <Character key={a.id} agent={a} self={a.id===0} first={first}/>)}
  </>
}

function App() {
  const u=useUI(), level=useMemo(()=>generate(u.seed),[u.seed]), [locked,setLocked]=useState(false)
  useEffect(() => { if (u.phase==='results') document.exitPointerLock() },[u.phase])
  useEffect(() => { const f=()=>{ setLocked(!!document.pointerLockElement); keys.clear() }; document.addEventListener('pointerlockchange',f); return ()=>document.removeEventListener('pointerlockchange',f) },[])
  const playing=u.phase==='hiding'||u.phase==='seeking', seeking=u.seeker===0, caught=agents[0]?.caught
  return <>
    <Canvas shadows={{type:THREE.BasicShadowMap}} dpr={.45} gl={{antialias:false}} camera={{fov:75,near:.1}}><World key={u.round} level={level}/></Canvas>
    {playing && <div className="hud">{u.phase==='hiding'?(seeking?'Wait':'Hide'):caught?'Caught. Watching a hider':seeking?'Find them (E)':'Stay hidden'} {u.time}s<br/>{u.left} still hiding</div>}
    {playing && seeking && u.phase==='hiding' && <div className="o blind">You are the seeker. Release in {u.time}</div>}
    {(!playing||!locked) && <div className="o">
      <h1>Found You</h1>
      <p>{u.phase==='results'?u.msg:'WASD move, Shift sprint, Space jump or vault, Ctrl or C crouch and slide, V camera, E tag, Esc pause'}</p>
      <button onClick={()=>playing?document.querySelector('canvas')!.requestPointerLock():start()}>{playing?'Resume':u.phase==='results'?'Play again':'Play with bots'}</button>
    </div>}
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
