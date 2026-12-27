import { useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Agent } from './game'

const skins = ['#c9b8c0','#9aa67a','#c79a78','#8aa0b8'], cloth = ['#8d4f3f','#39496b','#6e7043','#b89445']
const M = ({c}:{c:string}) => <meshLambertMaterial color={c} flatShading />
// Tapered limb hanging from its pivot, with a faceted joint.
const Limb = ({r,end,len,c,children}:{r:number;end:number;len:number;c:string;children?:ReactNode}) => <>
  <mesh><icosahedronGeometry args={[r*1.05,0]}/><M c={c}/></mesh>
  <mesh position-y={-len/2} castShadow><cylinderGeometry args={[r,end,len,6]} /><M c={c}/></mesh>
  <group position-y={-len}>{children}</group></>
const lathe=(p:number[][])=>new THREE.LatheGeometry(p.map(([x,y])=>new THREE.Vector2(x,y)),8).rotateY(Math.PI/8)
const HEAD=lathe([[0,-.25],[.15,-.23],[.26,-.1],[.29,.08],[.23,.23],[.1,.29],[0,.3]])
const TORSO=lathe([[0,0],[.17,0],[.15,.14],[.27,.36],[.29,.47],[.12,.57],[0,.57]])
const Bx=({s,p,c,r}:{s:[number,number,number];p:[number,number,number];c:string;r?:[number,number,number]})=><mesh position={p} rotation={r} castShadow><boxGeometry args={s}/><M c={c}/></mesh>
export function Character({agent:a, self, first}:{agent:Agent;self:boolean;first:()=>boolean}) {
  const root=useRef<THREE.Group>(null!), head=useRef<THREE.Group>(null!), hips=useRef<THREE.Group>(null!), j=useRef<THREE.Group[]>([])
  const ref = (i:number) => (g:THREE.Group|null) => { if (g) j.current[i]=g }
  useFrame(({clock}) => {
    const g=root.current, sp=Math.hypot(a.vx,a.vz), s=Math.sin(a.step*2.4)*Math.min(sp/5,1)
    g.visible=!a.caught; g.position.set(a.x,a.y,a.z); g.rotation.y=a.yaw
    head.current.visible=!(self&&first())
    hips.current.position.y = a.crouch ? .5 : .92+Math.sin(clock.elapsedTime*2)*.01
    hips.current.rotation.x = a.slide>0 ? .9 : a.crouch ? -.5 : -sp*.025
    for (const i of [0,1]) {
      const d=i?1:-1, air=!a.ground, [sh,el,th,kn]=j.current.slice(i*4,i*4+4)
      sh.rotation.x = a.tag>0&&i ? 1.6 : air ? (a.vy>0?2.4:1.2) : -d*s*1.1
      sh.rotation.z = d*(air?.5:.15); el.rotation.x = .25+Math.abs(s)*.6
      th.rotation.x = air ? .5*d+.3 : d*s*.9 + (a.crouch?1.3:0)
      kn.rotation.x = air ? -.8 : -Math.max(0,-d*s)*1.2 - (a.crouch?1.9:0)
    }
  })
  const skin=skins[a.id], top=cloth[a.id], dark='#2b2b3a', trim='#d8c9a5'
  return <group ref={root} scale={.92}><group ref={hips}>
    <mesh position-y={.03}><cylinderGeometry args={[.17,.19,.2,8]}/><M c={dark}/></mesh>
    <mesh geometry={TORSO} position-y={.08} scale={[1,1,.72]} castShadow><M c={top}/></mesh>
    <Bx s={[.36,.07,.27]} p={[0,.13,0]} c="#4a3427"/><Bx s={[.08,.08,.02]} p={[0,.13,-.14]} c="#d9a441"/>
    <Bx s={[.04,.36,.02]} p={[0,.39,-.18]} c={trim}/><Bx s={[.11,.1,.03]} p={[.13,.3,-.16]} c={dark}/>
    {[-1,1].map(d=><Bx key={d} s={[.15,.05,.13]} p={[d*.09,.62,-.09]} r={[.4,0,d*.5]} c={trim}/>)}
    <mesh position-y={.68}><cylinderGeometry args={[.07,.09,.14,6]}/><M c={skin}/></mesh>
    {a.id===1&&<Bx s={[.34,.38,.17]} p={[0,.36,.24]} c="#8d5f3c"/>}
    {a.id===2&&<><mesh position-y={.65} rotation-x={Math.PI/2}><torusGeometry args={[.12,.055,4,8]}/><M c="#b5533c"/></mesh><Bx s={[.1,.34,.05]} p={[.1,.46,-.21]} c="#b5533c"/></>}
    {a.id===3&&[-1,1].map(d=><Bx key={d} s={[.06,.42,.03]} p={[d*.13,.38,-.19]} c="#39496b"/>)}
    <group ref={head} position-y={.95}>
      <mesh geometry={HEAD} castShadow><M c={skin}/></mesh>
      {[-1,1].map(d => <group key={d}><Bx s={[.07,.14,.11]} p={[d*.3,-.02,0]} c={skin}/>
        <Bx s={[.1,.08,.02]} p={[d*.1,.02,-.27]} c="#efe8d6"/><Bx s={[.05,.06,.02]} p={[d*.09,.015,-.283]} c="#1c1b22"/>
        <Bx s={[.13,.03,.04]} p={[d*.1,.095,-.27]} r={[0,0,d*(a.id%2?.25:-.15)]} c="#3d2d24"/></group>)}
      <Bx s={[.06,.09,.07]} p={[0,-.06,-.28]} c={skin}/><Bx s={[.13,.025,.02]} p={[0,-.15,-.25]} c="#6b3f3c"/>
      {a.id===0&&<><mesh position-y={.2}><cylinderGeometry args={[.2,.29,.16,8]}/><M c="#39496b"/></mesh><Bx s={[.3,.04,.2]} p={[0,.14,-.33]} c="#39496b"/></>}
      {a.id===1&&<><mesh position={[0,.14,.04]}><sphereGeometry args={[.32,8,4,0,Math.PI*2,0,1.5]}/><M c={top}/></mesh><mesh position={[0,.4,.14]} rotation-x={.7}><coneGeometry args={[.13,.3,6]}/><M c={top}/></mesh></>}
      {a.id===2&&[0,1,2,3].map(i=><mesh key={i} position={[0,.32-i*.03,-.15+i*.11]} rotation-x={i*.3-.2}><coneGeometry args={[.08,.24,4]}/><M c="#3d2d24"/></mesh>)}
      {a.id===3&&[-1,1].map(d=><group key={d}><mesh position={[d*.23,.24,.03]}><icosahedronGeometry args={[.13,0]}/><M c="#4a2f28"/></mesh><Bx s={[.3,.1,.34]} p={[d*.13,.23,.02]} r={[0,0,-d*.35]} c="#4a2f28"/></group>)}
    </group>
    {[-1,1].map((d,i) => <group key={d}>
      <group ref={ref(i*4)} position={[d*.3,.53,0]}><Limb r={.095} end={.065} len={.42} c={top}><group ref={ref(i*4+1)}><Limb r={.065} end={.085} len={.43} c={skin}>
        <Bx s={[.17,.07,.18]} p={[0,.04,0]} c={trim}/><Bx s={[.14,.14,.17]} p={[0,-.06,0]} c={skin}/>
        {[-1,0,1].map(f=><Bx key={f} s={[.04,.12,.05]} p={[f*.048,-.18,-.04]} c={skin}/>)}<Bx s={[.05,.11,.05]} p={[-d*.1,-.08,-.06]} r={[0,0,-d*.6]} c={skin}/>
      </Limb></group></Limb></group>
      <group ref={ref(i*4+2)} position={[d*.12,0,0]}><Limb r={.115} end={.075} len={.43} c={dark}><group ref={ref(i*4+3)}><Limb r={.075} end={.095} len={.4} c={dark}>
        <Bx s={[.2,.13,.3]} p={[0,-.02,-.06]} c={top}/><Bx s={[.23,.06,.36]} p={[0,-.09,-.07]} c={trim}/><Bx s={[.18,.09,.09]} p={[0,-.03,-.23]} c={trim}/>
      </Limb></group></Limb></group>
    </group>)}
  </group></group>
}
