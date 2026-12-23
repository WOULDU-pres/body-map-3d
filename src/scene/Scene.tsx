import { Suspense, useMemo, useRef } from 'react'
import { Canvas, useLoader } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'
import type { ModelMeta } from '../types'
import { BodyModel } from './BodyModel'
import { CameraRig, type BodyPointer } from './CameraRig'

const META_URL = `${import.meta.env.BASE_URL}models/meta.json`

export function Scene() {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: 26, near: 0.05, far: 12, position: [0, 0, -2] }}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1 }}
    >
      <Suspense fallback={null}>
        <Stage />
      </Suspense>
    </Canvas>
  )
}

function Stage() {
  const text = useLoader(THREE.FileLoader, META_URL) as string
  const meta = useMemo(() => JSON.parse(text) as ModelMeta, [text])
  const pointer = useRef<BodyPointer | null>(null)
  return (
    <>
      {/* 파일을 내려받지 않고 면 광원으로 만든 환경광 */}
      <Environment frames={1} resolution={128} environmentIntensity={0.5}>
        <color attach="background" args={['#cfcac4']} />
        <Lightformer form="rect" intensity={3} color="#fffaf3" position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#ffffff" position={[-5, 1.5, 0]} rotation-y={Math.PI / 2} scale={[5, 4, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#ffffff" position={[5, 1.5, 0]} rotation-y={-Math.PI / 2} scale={[5, 4, 1]} />
      </Environment>
      <BodyModel meta={meta} pointer={pointer} />
      <CameraRig meta={meta} pointer={pointer} />
    </>
  )
}

export default Scene
