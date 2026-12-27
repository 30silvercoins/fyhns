import { useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { type Level, type Box } from './game'

const NAMES=['wall','wall_cracked','wall_shelves','wall_gated','wall_archedwindow_gated','pillar','pillar_decorated','column','floor_tile_large','floor_wood_large','floor_wood_large_dark','floor_foundation_allsides','box_large','box_stacked','barrel_large','barrel_small','torch_lit','banner_red','banner_blue']
// Which kit model dresses a collision box. The box stays authoritative for physics.
function pick(b:Box,k:number):string|null{
  const h=b.y1-b.y0, long=Math.max(b.w,b.d)
  switch(b.m){
    case 'floor': return 'floor_tile_large'
    case 'crate': return 'box_large'
    case 'locker': return 'box_stacked'
    case 'torch': return 'torch_lit'
    case 'rust': return b.round!==undefined?(h>1?'barrel_large':'barrel_small'):h>=1?'column':null
    case 'window': return k%3?null:k%2?'banner_red':'banner_blue'
    case 'trim': return h>=3&&long<=1.1?'column':null
    case 'plank': if(h<=.3) return 'floor_wood_large'
      if(!(b.w===.33||(b.w===.6&&b.d===1.8))&&h>=2) return k%5?'wall':'wall_cracked'
      return 'step'
    case 'metal': return h<=.45?'floor_wood_large_dark':long<.5?'column':'wall_gated'
    case 'brick': case 'stone': case 'panel':
      if(b.w>=4&&b.d>=4) return 'pillar_decorated'
      if(long<2) return 'pillar'
      return b.m==='panel'&&k%3===0?'wall_shelves':k%7===0?'wall_archedwindow_gated':k%4===0?'wall_cracked':'wall'
    default: return null
  }
}
// Zone colours, so each quarter of the map reads differently.
const TINT:Record<string,string>={brick:'#ffb296',panel:'#c9dba0',plank:'#e8c492',stone:'#ffffff'}
const tile=(n:string):[number,number,number]=>n.startsWith('wall')?[4,4,9]:n.startsWith('floor')?[n==='floor_tile_large'?2.5:4,9,n==='floor_tile_large'?2.5:4]:n==='column'?[9,4,9]:n==='pillar_decorated'?[9,4.7,9]:[9,9,9]

export function Scenery({level}:{level:Level}){
  const gltfs=useLoader(GLTFLoader,NAMES.map(n=>`/models/${n}.glb`))
  // Normalise every model to a 1x1x1 box standing on the ground.
  const kit=useMemo(()=>({step:{geo:new THREE.BoxGeometry(1,1,1).translate(0,.5,0) as THREE.BufferGeometry,mat:new THREE.MeshLambertMaterial({color:'#8d7a66'}) as THREE.Material},...Object.fromEntries(gltfs.map((g,i)=>{
    const parts:THREE.BufferGeometry[]=[]; let mat:THREE.Material|undefined
    g.scene.updateMatrixWorld(true)
    g.scene.traverse(o=>{ const m=o as THREE.Mesh; if(m.isMesh){ parts.push(m.geometry.clone().applyMatrix4(m.matrixWorld)); mat??=m.material as THREE.Material } })
    const geo=mergeGeometries(parts); geo.computeBoundingBox()
    const bb=geo.boundingBox!, s=bb.getSize(new THREE.Vector3()), c=bb.getCenter(new THREE.Vector3())
    geo.translate(-c.x,-bb.min.y,-c.z).scale(1/s.x,1/s.y,1/s.z)
    if(NAMES[i]==='floor_tile_large'){ const m=(mat as THREE.MeshStandardMaterial).clone(); m.color.set('#a19d93'); mat=m }
    return [NAMES[i],{geo,mat:mat!}]
  }))}),[gltfs])
  // Instanced, and split into 40 m chunks so off-screen areas are culled.
  const groups=useMemo(()=>{
    const out:Record<string,{n:string;tint:string;ms:THREE.Matrix4[]}>={}, up=new THREE.Vector3(0,1,0)
    const torches=level.lamps.map(p=>({x:p[0]-.6,z:p[2]-.6,w:.5,d:.5,y0:3.6,y1:5,m:'torch',solid:false}))
    ;[...level.boxes,...torches].forEach((b,k)=>{
      const n=pick(b,k); if(!n) return
      const rot=b.d>b.w, L=rot?b.d:b.w, T=rot?b.w:b.d, h=b.y1-b.y0, [tx,ty,tz]=tile(n)
      const nx=Math.max(1,Math.round(L/tx)), ny=Math.max(1,Math.round(h/ty)), nz=Math.max(1,Math.round(T/tz))
      const q=new THREE.Quaternion().setFromAxisAngle(up,rot?Math.PI/2:0), tint=n.startsWith('wall')?TINT[b.m]??'#ffffff':'#ffffff', g=out[`${n}|${tint}|${Math.floor(b.x/40)}|${Math.floor(b.z/40)}`]??={n,tint,ms:[]}
      for(let i=0;i<nx;i++) for(let y=0;y<ny;y++) for(let z=0;z<nz;z++){
        const o=new THREE.Vector3(((i+.5)/nx-.5)*L,0,((z+.5)/nz-.5)*T).applyQuaternion(q)
        g.ms.push(new THREE.Matrix4().compose(new THREE.Vector3(b.x+o.x,b.y0+y*h/ny,b.z+o.z),q,new THREE.Vector3(L/nx,h/ny,T/nz)))
      }
    })
    return Object.entries(out)
  },[level])
  return <>
    {groups.map(([key,{n,tint,ms}])=><instancedMesh key={key+ms.length+level.boxes.length} args={[(kit as Record<string,{geo:THREE.BufferGeometry;mat:THREE.Material}>)[n].geo,(kit as Record<string,{geo:THREE.BufferGeometry;mat:THREE.Material}>)[n].mat,ms.length]} castShadow={!n.startsWith('floor_tile')} receiveShadow
      ref={r=>{ if(r){ ms.forEach((m,i)=>{ r.setMatrixAt(i,m); r.setColorAt(i,new THREE.Color(tint)) }); r.instanceMatrix.needsUpdate=true; r.computeBoundingSphere() } }}/>)}
    {level.boxes.filter(b=>b.m==='roof'||(b.m==='glow'&&Math.max(b.w,b.d)>1)).map((b,i)=><mesh key={i} position={[b.x,(b.y0+b.y1)/2,b.z]}>
      {b.m==='roof'?<><coneGeometry args={[b.w/1.5,b.y1-b.y0,8]}/><meshLambertMaterial color="#4c4660" flatShading/></>:<><boxGeometry args={[b.w,b.y1-b.y0,b.d]}/><meshBasicMaterial color="#ffc766"/></>}</mesh>)}
  </>
}
// A few real lights move to the lamps nearest the player.
export function Lights({level,at}:{level:Level;at:THREE.Vector3}){
  const pool=useRef<THREE.PointLight[]>([]), sun=useRef<THREE.DirectionalLight>(null!)
  useFrame(()=>{
    [...level.lamps].sort((a,b)=>Math.hypot(a[0]-at.x,a[2]-at.z)-Math.hypot(b[0]-at.x,b[2]-at.z)).slice(0,6).forEach((p,i)=>pool.current[i]?.position.set(...p))
    sun.current.position.set(at.x+14,32,at.z+9); sun.current.target.position.copy(at); sun.current.target.updateMatrixWorld()
  })
  return <>
    <color attach="background" args={['#3c4866']}/><fog attach="fog" args={['#3c4866',25,95]}/>
    <hemisphereLight args={['#a3b4da','#4a3b32',1.5]}/>
    <directionalLight ref={sun} color="#ffd2a6" intensity={1.8} castShadow shadow-mapSize={[1024,1024]} shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={30} shadow-camera-bottom={-30} shadow-camera-far={80}/>
    {[0,1,2,3,4,5].map(i=><pointLight key={i} ref={l=>{if(l) pool.current[i]=l}} color="#ffae52" intensity={28} distance={17} decay={1.4}/>)}
  </>
}
