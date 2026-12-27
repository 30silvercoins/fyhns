import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rng, type Level } from './game'

const PAL:Record<string,[string,string]>={brick:['#94634f','#5a3c35'],stone:['#77808c','#4b525f'],panel:['#7d8266','#515742'],plank:['#8c6b47','#523c2a'],
  trim:['#c0ac83','#7d6d52'],metal:['#56636f','#30394a'],rust:['#8a5a3c','#4d342a'],crate:['#a07c4a','#5c432a'],locker:['#54718a','#2c3f52'],
  floor:['#625f55','#403f3b'],window:['#d9a95c','#3a3540'],roof:['#4c4660','#2e2a40'],leaf:['#5f7444','#34452c']}
const FIT=['crate','locker','window']
const cache:Record<string,THREE.Texture>={}
function texture(m:string){
  if(cache[m]) return cache[m]
  const c=document.createElement('canvas'); c.width=c.height=32
  const g=c.getContext('2d')!, r=rng(m.length*97), [base,line]=PAL[m], f=(x:number,y:number,w:number,h:number)=>g.fillRect(x,y,w,h)
  g.fillStyle=base; f(0,0,32,32)
  for(let i=0;i<260;i++){ g.fillStyle=r()<.5?'#00000022':'#ffffff18'; f(r()*32|0,r()*32|0,1+(r()*2|0),1) }
  g.fillStyle=line
  if(m==='brick') for(let y=0;y<32;y+=8){ f(0,y,32,1); for(let x=y%16?4:12;x<32;x+=16) f(x,y,1,8) }
  else if(m==='stone'||m==='floor'){ f(0,0,32,1); f(0,16,32,1); f(0,0,1,16); f(16,16,1,16) }
  else if(m==='panel'){ for(let x=0;x<32;x+=8) f(x,0,1,32); f(0,20,32,2) }
  else if(m==='plank'){ for(let y=0;y<32;y+=6){ f(0,y,32,1); f(r()*30|0,y,1,6) } }
  else if(m==='crate'){ f(0,0,32,4); f(0,28,32,4); f(0,0,4,32); f(28,0,4,32); for(let i=4;i<28;i++) f(i,i,3,2) }
  else if(m==='locker'){ f(0,0,2,32); f(30,0,2,32); for(const y of [4,7,10]) f(9,y,14,1); f(23,16,2,4) }
  else if(m==='window'){ f(0,0,32,3); f(0,29,32,3); for(let x=0;x<32;x+=10) f(x,0,2,32); f(0,15,32,2) }
  else for(let x=3;x<32;x+=13) for(let y=3;y<32;y+=13) f(x,y,2,2)
  for(let i=0;i<9;i++){ g.fillStyle='#1b1a2030'; f(r()*32|0,r()*20|0,1,4+r()*12) }
  const t=new THREE.CanvasTexture(c); t.magFilter=THREE.NearestFilter; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.colorSpace=THREE.SRGBColorSpace
  return cache[m]=t
}
// One merged mesh per material keeps draw calls low.
export function Scenery({level}:{level:Level}){
  const meshes=useMemo(()=>{
    const by:Record<string,THREE.BufferGeometry[]>={}
    for(const b of level.boxes){
      const h=b.y1-b.y0, g=b.round!==undefined?new THREE.CylinderGeometry(b.w/2*b.round,b.w/2,h,8):new THREE.BoxGeometry(b.w,h,b.d)
      const p=g.attributes.position, n=g.attributes.normal, uv=g.attributes.uv
      if(!FIT.includes(b.m)) for(let i=0;i<p.count;i++) uv.setXY(i,(Math.abs(n.getX(i))>.5?p.getZ(i):p.getX(i))/3,(Math.abs(n.getY(i))>.5?p.getZ(i):p.getY(i))/3)
      g.translate(b.x,b.y0+h/2,b.z); (by[b.m==='glow'?'glow':b.m]??=[]).push(g)
    }
    return Object.entries(by).map(([m,l])=>[m,mergeGeometries(l)] as const)
  },[level])
  return <>{meshes.map(([m,g])=><mesh key={m} geometry={g} castShadow={m!=='floor'} receiveShadow>
    {m==='glow'?<meshBasicMaterial color="#ffc766"/>:m==='window'?<meshBasicMaterial map={texture(m)}/>:<meshLambertMaterial map={texture(m)}/>}</mesh>)}</>
}
// A few real lights move to the lamps nearest the player.
export function Lights({level,at}:{level:Level;at:THREE.Vector3}){
  const pool=useRef<THREE.PointLight[]>([]), sun=useRef<THREE.DirectionalLight>(null!)
  useFrame(()=>{
    [...level.lamps].sort((a,b)=>Math.hypot(a[0]-at.x,a[2]-at.z)-Math.hypot(b[0]-at.x,b[2]-at.z)).slice(0,6).forEach((p,i)=>pool.current[i]?.position.set(...p))
    sun.current.position.set(at.x+14,32,at.z+9); sun.current.target.position.copy(at); sun.current.target.updateMatrixWorld()
  })
  return <>
    <color attach="background" args={['#3c4866']}/><fog attach="fog" args={['#3c4866',18,85]}/>
    <hemisphereLight args={['#a3b4da','#4a3b32',1.5]}/>
    <directionalLight ref={sun} color="#ffd2a6" intensity={1.3} castShadow shadow-mapSize={[1024,1024]} shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={30} shadow-camera-bottom={-30} shadow-camera-far={80}/>
    {[0,1,2,3,4,5].map(i=><pointLight key={i} ref={l=>{if(l) pool.current[i]=l}} color="#ffae52" intensity={28} distance={17} decay={1.4}/>)}
  </>
}
