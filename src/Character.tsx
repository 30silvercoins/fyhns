import { useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Agent } from './game'

const URLS=['Knight','Barbarian','Mage','Rogue'].map(n=>`/models/${n}.glb`)
useLoader.preload(GLTFLoader,URLS)
export function Character({agent:a,self,first}:{agent:Agent;self:boolean;first:()=>boolean}){
  const gltf=useLoader(GLTFLoader,URLS)[a.id], root=useRef<THREE.Group>(null!), cur=useRef('')
  const {model,mixer,acts,size}=useMemo(()=>{
    const model=clone(gltf.scene)
    model.traverse(o=>{ if(/Sword|Shield|Wand|Staff|Spellbook|Axe|Mug|Crossbow|Knife|Throwable/.test(o.name)) o.visible=false; o.castShadow=true; o.frustumCulled=false })
    const mixer=new THREE.AnimationMixer(model)
    const acts=Object.fromEntries(gltf.animations.map(c=>[c.name,mixer.clipAction(c)]))
    return {model,mixer,acts,size:1.85/new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3()).y}
  },[gltf])
  useFrame((_,dt)=>{
    const g=root.current, sp=Math.hypot(a.vx,a.vz)
    const name=a.tag>0?'Interact':!a.ground?'Jump_Idle':sp>4.8?'Running_A':sp>.4?'Walking_A':'Idle'
    if(name!==cur.current){ acts[cur.current]?.fadeOut(.15); acts[name]?.reset().fadeIn(.15).play(); cur.current=name }
    mixer.update(dt*(name==='Walking_A'?Math.max(.7,sp/2.5):1))
    g.visible=!a.caught&&!(self&&first()); g.position.set(a.x,a.y,a.z); g.rotation.y=a.yaw+Math.PI
    g.scale.set(size,size*(a.crouch?.62:1),size)
  })
  return <group ref={root}><primitive object={model}/></group>
}
