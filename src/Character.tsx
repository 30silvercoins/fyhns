import { useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Agent } from './game'

const skins = ['#c9b8c0','#9aa67a','#c79a78','#8aa0b8'], cloth = ['#8d4f3f','#39496b','#6e7043','#b89445']
const M = ({c}:{c:string}) => <meshLambertMaterial color={c} flatShading />
// Tapered limb hanging from its pivot.
const Limb = ({r,len,c,children}:{r:number;len:number;c:string;children?:ReactNode}) => <>
  <mesh position-y={-len/2} castShadow><cylinderGeometry args={[r,r*.7,len,5]} /><M c={c}/></mesh>
  <group position-y={-len}>{children}</group></>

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
  const skin=skins[a.id], top=cloth[a.id]
  return <group ref={root}><group ref={hips}>
    <mesh position-y={.08} castShadow><cylinderGeometry args={[.13,.2,.2,6]}/><M c={top}/></mesh>
    <mesh position-y={.4} castShadow><cylinderGeometry args={[.23,.12,.46,6]}/><M c={top}/></mesh>
    <mesh position-y={.68}><cylinderGeometry args={[.06,.06,.12,5]}/><M c={skin}/></mesh>
    <group ref={head} position-y={.93}>
      <mesh castShadow><icosahedronGeometry args={[.27,1]}/><M c={skin}/></mesh>
      {[-1,1].map(d => <group key={d}><mesh position={[d*.27,-.03,0]}><boxGeometry args={[.07,.13,.1]}/><M c={skin}/></mesh>
        <mesh position={[d*.09,.02,-.26]}><boxGeometry args={[.05,.06,.02]}/><M c="#1c1b22"/></mesh></group>)}
      {a.id===1 && <mesh position-y={.24}><coneGeometry args={[.2,.28,5]}/><M c={top}/></mesh>}
      {a.id===2 && <mesh position-y={.2}><boxGeometry args={[.46,.14,.46]}/><M c="#3d2d24"/></mesh>}
      {a.id===3 && [-1,1].map(d => <mesh key={d} position={[d*.2,.24,0]}><icosahedronGeometry args={[.12,0]}/><M c="#3d2d24"/></mesh>)}
    </group>
    {[-1,1].map((d,i) => <group key={d}>
      <group ref={ref(i*4)} position={[d*.27,.56,0]}><Limb r={.075} len={.38} c={top}><group ref={ref(i*4+1)}><Limb r={.06} len={.38} c={skin}>
        <mesh position-y={-.07}><boxGeometry args={[.12,.17,.14]}/><M c={skin}/></mesh></Limb></group></Limb></group>
      <group ref={ref(i*4+2)} position={[d*.11,0,0]}><Limb r={.1} len={.43} c="#2f3345"><group ref={ref(i*4+3)}><Limb r={.075} len={.43} c="#2f3345">
        <mesh position={[0,0,-.06]} castShadow><boxGeometry args={[.16,.12,.3]}/><M c="#d8c9a5"/></mesh></Limb></group></Limb></group>
    </group>)}
  </group></group>
}
