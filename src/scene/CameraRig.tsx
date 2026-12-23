import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { ModelMeta, Vec3 } from '../types'
import { useStore, type CameraPreset } from '../store'
import { prefersReducedMotion } from './motion'

/** BodyModel이 구현한다. 좌표는 모두 clientX, clientY */
export interface BodyPointer {
  /** 피부 위에서 획을 시작했으면 true. false면 카메라가 드래그를 쓴다 */
  strokeStart(x: number, y: number): boolean
  strokeMove(x: number, y: number): void
  strokeEnd(cancel: boolean): void
  hover(x: number, y: number): void
  leave(): void
  click(x: number, y: number): void
}

const AZIMUTH: Record<CameraPreset, number> = {
  front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2,
}
const DEFAULT_PHI = THREE.MathUtils.degToRad(82)
const MIN_PHI = THREE.MathUtils.degToRad(30)
const MAX_PHI = THREE.MathUtils.degToRad(98)
const MIN_ZOOM = 0.34
const MAX_ZOOM = 1.25
const CLICK_PX = 6
/** 정한 방향에서 이만큼(라디안) 벗어나면 시점 버튼의 선택 표시를 푼다 */
const TURNED = 0.07
/** 두 번째 손가락이 이 시간 안에 닿으면 확대하려던 것으로 보고 획을 취소한다 */
const PINCH_GRACE_MS = 260

interface Pose { theta: number; phi: number; zoom: number; target: THREE.Vector3 }

export function CameraRig({ meta, pointer }: { meta: ModelMeta; pointer: React.RefObject<BodyPointer | null> }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const el = useThree((s) => s.gl.domElement)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  const lights = useRef<THREE.Group>(null)

  const box = useMemo(
    () => new THREE.Box3(new THREE.Vector3(...meta.bounds.min), new THREE.Vector3(...meta.bounds.max)),
    [meta],
  )
  const center = useMemo(() => box.getCenter(new THREE.Vector3()), [box])

  const fit = useMemo(() => {
    const extent = box.getSize(new THREE.Vector3())
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const aspect = size.width / Math.max(1, size.height)
    const tall = extent.y / 2 / tan
    const wide = Math.max(extent.x, extent.z) / 2 / (tan * aspect)
    return Math.max(tall, wide) * 1.08 + extent.z * 0.3
  }, [box, camera, size.width, size.height])

  const rig = useMemo(() => {
    const theta = AZIMUTH[useStore.getState().camera.preset]
    const make = (): Pose => ({ theta, phi: DEFAULT_PHI, zoom: 1, target: center.clone() })
    return { goal: make(), now: make(), fit }
    // fit은 아래 effect가 갱신한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center])

  useEffect(() => { rig.fit = fit; invalidate() }, [rig, fit, invalidate])

  useEffect(() => useStore.subscribe((s, prev) => {
    if (s.camera === prev.camera) return
    const { goal, now } = rig
    const want = AZIMUTH[s.camera.preset]
    // 가까운 방향으로 돈다
    goal.theta = now.theta + THREE.MathUtils.euclideanModulo(want - now.theta + Math.PI, Math.PI * 2) - Math.PI
    goal.phi = DEFAULT_PHI
    goal.zoom = 1
    goal.target.copy(center)
    if (s.turned) s.set({ turned: false })
    invalidate()
  }), [rig, center, invalidate])

  useEffect(() => {
    const { goal, now } = rig
    const pointers = new Map<number, { x: number; y: number }>()
    let gesture: 'none' | 'paint' | 'rotate' | 'pinch' = 'none'
    let start = { x: 0, y: 0, t: 0, moved: false, button: 0 }
    let last = { x: 0, y: 0, d: 0 }

    const rotate = (dx: number, dy: number) => {
      const speed = 5.2 / Math.max(320, Math.min(el.clientWidth, el.clientHeight * 1.3))
      goal.theta -= dx * speed
      goal.phi = THREE.MathUtils.clamp(goal.phi - dy * speed, MIN_PHI, MAX_PHI)
      const s = useStore.getState()
      const off = THREE.MathUtils.euclideanModulo(goal.theta - AZIMUTH[s.camera.preset] + Math.PI, Math.PI * 2) - Math.PI
      const turned = Math.abs(off) > TURNED || Math.abs(goal.phi - DEFAULT_PHI) > TURNED
      if (turned !== s.turned) s.set({ turned })
      invalidate()
    }

    const right = new THREE.Vector3()
    const up = new THREE.Vector3()
    /** 포인터 아래 지점이 제자리에 있게 확대한다 */
    const zoomAt = (x: number, y: number, factor: number) => {
      const old = goal.zoom
      goal.zoom = THREE.MathUtils.clamp(old * factor, MIN_ZOOM, MAX_ZOOM)
      if (goal.zoom >= 1) {
        goal.target.copy(center)
      } else {
        const rect = el.getBoundingClientRect()
        const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * rig.fit * (old - goal.zoom)
        const nx = ((x - rect.left) / rect.width) * 2 - 1
        const ny = 1 - ((y - rect.top) / rect.height) * 2
        right.setFromMatrixColumn(camera.matrixWorld, 0)
        up.setFromMatrixColumn(camera.matrixWorld, 1)
        goal.target.addScaledVector(right, nx * half * camera.aspect).addScaledVector(up, ny * half)
        // 축소할수록 가운데로 돌아온다
        if (factor > 1) goal.target.lerp(center, Math.min(1, (goal.zoom - old) / Math.max(1e-4, 1 - old)))
        box.clampPoint(goal.target, goal.target)
      }
      invalidate()
    }

    const pair = () => {
      const [a, b] = [...pointers.values()]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }
    }

    const down = (e: PointerEvent) => {
      if (pointers.size >= 2) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      try { el.setPointerCapture(e.pointerId) } catch { /* 합성 이벤트 */ }
      if (pointers.size === 2) {
        if (gesture === 'paint') pointer.current?.strokeEnd(performance.now() - start.t < PINCH_GRACE_MS)
        gesture = 'pinch'
        start.moved = true
        last = pair()
        return
      }
      start = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, button: e.button }
      last = { x: e.clientX, y: e.clientY, d: 0 }
      const painting = e.button === 0 && !e.shiftKey && pointer.current?.strokeStart(e.clientX, e.clientY)
      gesture = painting ? 'paint' : 'rotate'
      if (gesture === 'rotate') {
        pointer.current?.leave()
        el.style.cursor = 'grabbing'
      }
    }

    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId)
      if (!p) {
        if (e.pointerType !== 'touch' && !pointers.size) pointer.current?.hover(e.clientX, e.clientY)
        return
      }
      p.x = e.clientX
      p.y = e.clientY
      if (gesture === 'pinch' && pointers.size === 2) {
        const next = pair()
        rotate(next.x - last.x, next.y - last.y)
        if (last.d > 0 && next.d > 0) zoomAt(next.x, next.y, last.d / next.d)
        last = next
        return
      }
      if (gesture === 'paint') {
        pointer.current?.strokeMove(e.clientX, e.clientY)
        return
      }
      if (gesture !== 'rotate') return
      if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_PX) start.moved = true
      if (start.moved) rotate(e.clientX - last.x, e.clientY - last.y)
      last = { x: e.clientX, y: e.clientY, d: 0 }
    }

    const finish = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return
      const cancelled = e.type === 'pointercancel'
      if (gesture === 'paint') pointer.current?.strokeEnd(cancelled)
      else if (gesture === 'rotate' && !start.moved && !cancelled && start.button === 0) {
        pointer.current?.click(e.clientX, e.clientY)
      }
      // 두 손가락 중 하나만 뗐을 때 남은 손가락이 칠하거나 돌리지 않게 한다
      gesture = 'none'
      if (e.pointerType === 'touch') pointer.current?.leave()
      else pointer.current?.hover(e.clientX, e.clientY)
    }

    const out = () => { if (!pointers.size) pointer.current?.leave() }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      zoomAt(e.clientX, e.clientY, Math.exp(THREE.MathUtils.clamp(px, -120, 120) * (e.ctrlKey ? 0.008 : 0.0016)))
    }
    const menu = (e: Event) => e.preventDefault()

    el.style.touchAction = 'none'
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', finish)
    el.addEventListener('pointercancel', finish)
    el.addEventListener('pointerleave', out)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', menu)
    now.phi = goal.phi
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', finish)
      el.removeEventListener('pointercancel', finish)
      el.removeEventListener('pointerleave', out)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('contextmenu', menu)
    }
  }, [rig, el, camera, center, box, pointer, invalidate])

  useFrame((_, delta) => {
    const { goal, now } = rig
    const k = prefersReducedMotion() ? 1 : 1 - Math.exp(-Math.min(delta, 0.05) * 9)
    now.theta += (goal.theta - now.theta) * k
    now.phi += (goal.phi - now.phi) * k
    now.zoom += (goal.zoom - now.zoom) * k
    now.target.lerp(goal.target, k)
    const rest = Math.abs(goal.theta - now.theta) + Math.abs(goal.phi - now.phi)
      + Math.abs(goal.zoom - now.zoom) + now.target.distanceTo(goal.target)
    if (rest > 2e-4) invalidate()

    camera.position.setFromSphericalCoords(rig.fit * now.zoom, now.phi, now.theta).add(now.target)
    camera.lookAt(now.target)
    camera.updateMatrixWorld()
    // 어느 쪽에서 봐도 같은 느낌이 나게 조명이 카메라를 따라 돈다
    if (lights.current) lights.current.rotation.y = now.theta
  }, -1)

  useEffect(() => {
    if (!import.meta.env.DEV) return
    const v = new THREE.Vector3()
    const api = {
      camera,
      project(p: Vec3): [number, number] {
        const rect = el.getBoundingClientRect()
        v.set(...p).project(camera)
        return [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height]
      },
    }
    const w = window as Window & { __body?: typeof api }
    w.__body = api
    return () => { if (w.__body === api) delete w.__body }
  }, [camera, el])

  return (
    <group ref={lights}>
      <directionalLight position={[-1.5, 1.6, 1.3]} intensity={2.3} color="#fff6ec" />
      <directionalLight position={[1.8, 0.3, 0.9]} intensity={0.5} color="#dfe9f5" />
      <directionalLight position={[0.9, 1.1, -1.8]} intensity={1.3} color="#ffffff" />
    </group>
  )
}
