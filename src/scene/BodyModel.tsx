import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { STRETCHES } from '../data/stretches'
import type { ModelMeta, MuscleId, MuscleKey } from '../types'
import { useStore } from '../store'
import type { BodyPointer } from './CameraRig'
import { prefersReducedMotion } from './motion'
import { PaintSurface, type SurfaceHit } from './paint'
import { applyStretchDeform, createStretchUniforms, updateStretch, type StretchUniforms } from './stretchDeform'

const MODEL_URL = `${import.meta.env.BASE_URL}models/body.glb`
const TOP_MUSCLES = 5

/** 깊은 층부터 그려서 반투명한 겉근육 아래로 속근육이 비치게 한다 */
const LAYER: Record<MuscleId, number> = {
  semispinalis_capitis: 1, scalenes: 1, splenius_capitis: 2, levator_scapulae: 2, supraspinatus: 2,
  rhomboids: 3, infraspinatus: 3, sternocleidomastoid: 4, deltoid: 4, pectoralis_major: 4, trapezius: 5,
}

/** 겉근육이 실제로 덮는 속근육 */
const COVERED_BY: Partial<Record<MuscleId, MuscleId[]>> = {
  trapezius: ['levator_scapulae', 'splenius_capitis', 'semispinalis_capitis', 'rhomboids', 'supraspinatus', 'infraspinatus', 'scalenes'],
  splenius_capitis: ['semispinalis_capitis'],
  sternocleidomastoid: ['scalenes', 'levator_scapulae', 'splenius_capitis'],
  deltoid: ['supraspinatus', 'infraspinatus'],
}
const covers = (a: MuscleId, b: MuscleId) => COVERED_BY[a]?.includes(b) ?? false

const MUSCLE_CALM = new THREE.Color('#cfa497')
const MUSCLE_TOP = new THREE.Color('#cf5a45')
const MUSCLE_SELECTED = new THREE.Color('#b8211f')
const HOVER_GLOW = new THREE.Color('#ff9a70')

interface Fade { uFadeLow: { value: number }; uFadeHigh: { value: number } }
type Uniforms = Record<string, { value: unknown }>

/** 우리 셰이더 수정을 넣은 다음 굽힘을 적용한다. 순서가 바뀌면 굽힘이 사라진다 */
function patchMaterial(
  material: THREE.Material, stretch: StretchUniforms, key: string, uniforms: Uniforms,
  edit: (shader: { vertexShader: string; fragmentShader: string }) => void,
) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    edit(shader)
  }
  material.customProgramCacheKey = () => key
  applyStretchDeform(material, stretch)
}

const FADE_VERTEX = /* glsl */ `varying vec3 vRest;`
const FADE_FRAGMENT = /* glsl */ `
varying vec3 vRest;
uniform float uFadeLow;
uniform float uFadeHigh;
float bottomFade() {
  // 팔은 몸통보다 위에서 비스듬히 잘려 있어 바깥쪽일수록 일찍 옅어지게 한다
  float x = abs(vRest.x);
  float arm = smoothstep(0.145, 0.165, x) * (0.042 + max(0.0, x - 0.16) * 0.16);
  return smoothstep(uFadeLow + arm, uFadeHigh + arm, vRest.y);
}
`

function addBottomFade(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', `${FADE_VERTEX}\nvoid main() {\n  vRest = position;`)
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${FADE_FRAGMENT}\nvoid main() {`)
    .replace('#include <opaque_fragment>', 'diffuseColor.a *= bottomFade();\n#include <opaque_fragment>')
}

function createSkinMaterial(stretch: StretchUniforms, fade: Fade) {
  const uniforms = {
    ...fade,
    uSee: { value: 0 },
    uCursor: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCursorOn: { value: 0 },
    uCursorErase: { value: 0 },
  }
  const material = new THREE.MeshPhysicalMaterial({
    color: '#e4cfbf', roughness: 0.58, metalness: 0, transparent: true,
    sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffe6d8'), specularIntensity: 0.55,
  })
  patchMaterial(material, stretch, 'skin', uniforms, (shader) => {
    addBottomFade(shader)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float paint;\nvarying float vPaint;\nvoid main() {\n  vPaint = paint;')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `
varying float vPaint;
uniform float uSee;
uniform vec4 uCursor;
uniform float uCursorOn;
uniform float uCursorErase;
vec3 paintRamp(float v) {
  vec3 low = vec3(0.95, 0.40, 0.17);
  vec3 mid = vec3(0.80, 0.115, 0.055);
  vec3 high = vec3(0.36, 0.006, 0.018);
  return v < 0.66 ? mix(low, mid, smoothstep(0.30, 0.66, v)) : mix(mid, high, smoothstep(0.66, 1.0, v));
}
void main() {`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  float paintMask = smoothstep(0.02, 0.26, vPaint);
  diffuseColor.rgb = mix(diffuseColor.rgb, paintRamp(vPaint), paintMask * 0.94);`)
      .replace('#include <opaque_fragment>', /* glsl */ `
  // 그늘을 회색으로 떨어뜨리지 않고 따뜻한 색으로 눌러, 큰 굴곡만 부드럽게 남긴다
  float albedoLum = max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004);
  float lit = dot(totalDiffuse, vec3(0.2126, 0.7152, 0.0722)) / albedoLum;
  vec3 shade = mix(vec3(0.62, 0.40, 0.32), vec3(1.05, 1.02, 0.98), smoothstep(0.05, 1.0, lit));
  outgoingLight = diffuseColor.rgb * shade + totalSpecular * 0.6;
  float facing = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
  float rim = pow(1.0 - facing, 2.4);
  float ghost = 0.07 + 0.5 * rim + 0.30 * paintMask * (1.0 - rim);
  diffuseColor.a *= mix(1.0, ghost, uSee);
  if (uCursorOn > 0.0) {
    float d = distance(vRest, uCursor.xyz) - uCursor.w;
    float px = max(fwidth(d), 1e-6);
    float ring = 1.0 - smoothstep(0.7, 1.7, abs(d) / px);
    float halo = 1.0 - smoothstep(1.6, 3.4, abs(d) / px);
    float inside = 1.0 - smoothstep(-0.5, 0.5, d / px);
    outgoingLight = mix(outgoingLight, vec3(1.0), (halo * 0.75 + inside * 0.10) * uCursorOn);
    outgoingLight = mix(outgoingLight, mix(vec3(0.42, 0.03, 0.03), vec3(0.06, 0.09, 0.12), uCursorErase), ring * uCursorOn);
  }
  #include <opaque_fragment>`)
  })
  return { material, uniforms }
}

function createTissueMaterial(stretch: StretchUniforms, fade: Fade, color: THREE.ColorRepresentation, roughness: number) {
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, transparent: true })
  patchMaterial(material, stretch, 'tissue', { ...fade }, addBottomFade)
  return material
}

interface MusclePart {
  key: MuscleKey; id: MuscleId; mesh: THREE.Mesh; material: THREE.MeshStandardMaterial
  bvh: MeshBVH | null; color: THREE.Color; opacity: number; glow: number
}

/** 위치는 원본과 함께 쓰고 index와 normal은 새로 만든다. 단순화로 생긴 잔굴곡은 normal을 평균해 줄인다 */
function createSkinGeometry(source: THREE.BufferGeometry) {
  const position = source.getAttribute('position')
  const index = source.getIndex()!.clone()
  const count = position.count
  let current = new Float32Array(count * 3)
  const normal = source.getAttribute('normal')
  for (let v = 0; v < count; v++) current.set([normal.getX(v), normal.getY(v), normal.getZ(v)], v * 3)
  const ids = index.array
  for (let pass = 0; pass < 10; pass++) {
    const sum = current.slice()
    for (let i = 0; i < ids.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const to = ids[i + k] * 3
        const from = ids[i + ((k + 1) % 3)] * 3
        sum[to] += current[from]
        sum[to + 1] += current[from + 1]
        sum[to + 2] += current[from + 2]
      }
    }
    for (let v = 0; v < count; v++) {
      const at = v * 3
      // 얼굴과 귀는 이목구비가 뭉개지지 않게 두 번만 평균한다
      const face = position.getY(v) > 0.06 && position.getZ(v) > -0.03
      if (face && pass >= 2) {
        sum[at] = current[at]; sum[at + 1] = current[at + 1]; sum[at + 2] = current[at + 2]
        continue
      }
      const length = Math.hypot(sum[at], sum[at + 1], sum[at + 2]) || 1
      sum[at] /= length; sum[at + 1] /= length; sum[at + 2] /= length
    }
    current = sum
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', new THREE.BufferAttribute(current, 3))
  geometry.setIndex(index)
  return geometry
}

function buildBody(scene: THREE.Object3D, meta: ModelMeta) {
  const stretch = createStretchUniforms(meta)
  const low = meta.bounds.min[1]
  const fade: Fade = { uFadeLow: { value: low + 0.012 }, uFadeHigh: { value: low + 0.11 } }
  const root = new THREE.Group()
  const muscles: MusclePart[] = []
  const bones: THREE.Mesh[] = []
  const materials: THREE.Material[] = []
  let skinGeometry: THREE.BufferGeometry | null = null

  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const geometry = node.geometry as THREE.BufferGeometry
    // glTF에서 primitive가 여럿이면 이름이 부모에 붙는다
    const name = node.name in LAYER || node.name ? node.name : node.parent?.name ?? ''
    if (name === 'skin') {
      skinGeometry = geometry
      return
    }
    if (name.startsWith('bones_')) {
      const material = createTissueMaterial(stretch, fade, '#efe7d8', 0.72)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.renderOrder = -1
      materials.push(material)
      bones.push(mesh)
      root.add(mesh)
      return
    }
    const id = name.replace(/_[LR]$/, '') as MuscleId
    if (!(id in LAYER)) return
    const material = createTissueMaterial(stretch, fade, MUSCLE_CALM, 0.55)
    const mesh = new THREE.Mesh(geometry, material)
    materials.push(material)
    muscles.push({ key: name as MuscleKey, id, mesh, material, bvh: null, color: MUSCLE_CALM.clone(), opacity: 1, glow: 0 })
    root.add(mesh)
  })
  if (!skinGeometry) throw new Error('body.glb에 skin이 없습니다')

  // 원본 geometry는 캐시에 남아 여러 번 쓰인다. StrictMode에서 두 번 실행돼도
  // 서로의 paint 속성과 index를 덮어쓰지 않게 따로 만든다
  const skinShape = createSkinGeometry(skinGeometry)
  const surface = new PaintSurface(skinShape)
  // 피부의 앞면 깊이만 먼저 써서, 반투명해져도 뒤쪽 면이 겹쳐 보이지 않게 한다
  const depthMaterial = new THREE.MeshLambertMaterial({
    colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  })
  applyStretchDeform(depthMaterial, stretch)
  const depth = new THREE.Mesh(skinShape, depthMaterial)
  depth.renderOrder = 10
  const skin = createSkinMaterial(stretch, fade)
  const skinMesh = new THREE.Mesh(skinShape, skin.material)
  skinMesh.renderOrder = 11
  materials.push(depthMaterial, skin.material)
  root.add(depth, skinMesh)
  // 굽힌 자세가 원래 경계 상자를 벗어나도 사라지지 않게 한다
  root.traverse((o) => { o.frustumCulled = false })
  return { root, stretch, surface, skin, muscles, bones, materials }
}

export function BodyModel({ meta, pointer }: { meta: ModelMeta; pointer: React.RefObject<BodyPointer | null> }) {
  const gltf = useGLTF(MODEL_URL, false, false)
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  const body = useMemo(() => buildBody(gltf.scene, meta), [gltf, meta])
  const live = useMemo(() => ({ hovered: null as MuscleKey | null, settleUntil: 0 }), [])

  useEffect(() => {
    let alive = true
    // 근육이 처음 보일 때 끊기지 않게 셰이더를 미리 만든다
    gl.compileAsync(scene, camera).catch(() => undefined).then(() => {
      if (!alive) return
      invalidate()
      requestAnimationFrame(() => { if (alive) useStore.getState().set({ modelReady: true }) })
    })
    return () => { alive = false }
  }, [body, gl, scene, camera, invalidate])

  useEffect(() => useStore.subscribe((s, prev) => {
    const { surface } = body
    const sync = () => s.set({ samples: surface.samples(), undoCount: surface.undoCount })
    if (s.undoNonce !== prev.undoNonce && surface.undo()) sync()
    if (s.clearNonce !== prev.clearNonce && (surface.clear() || s.samples.length)) sync()
    if (s.spot && s.spot !== prev.spot && surface.paintAt(s.spot.at, s.spot.radius, s.spot.level / 3)) sync()
    if (s.mode !== prev.mode) {
      live.hovered = null
      body.skin.uniforms.uCursorOn.value = 0
      gl.domElement.style.cursor = ''
    }
    if (s.mode !== prev.mode || s.stretch !== prev.stretch || s.playing !== prev.playing || s.stretchSide !== prev.stretchSide) {
      live.settleUntil = performance.now() + 3000
    }
    if (s.brush !== prev.brush) body.skin.uniforms.uCursor.value.w = s.brush
    invalidate()
  }), [body, gl, invalidate, live])

  useEffect(() => {
    const el = gl.domElement
    const { surface, skin, muscles } = body
    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const last = { x: 0, y: 0, hit: null as SurfaceHit | null }

    const aim = (x: number, y: number) => {
      const rect = el.getBoundingClientRect()
      ndc.set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2)
      raycaster.setFromCamera(ndc, camera)
      return raycaster.ray
    }
    const skinAt = (x: number, y: number) => surface.raycast(aim(x, y))

    const showCursor = (hit: SurfaceHit | null) => {
      const s = useStore.getState()
      const on = hit ? 1 : 0
      if (!hit && !skin.uniforms.uCursorOn.value) return
      skin.uniforms.uCursorOn.value = on
      skin.uniforms.uCursorErase.value = s.erasing ? 1 : 0
      if (hit) skin.uniforms.uCursor.value.set(hit.point.x, hit.point.y, hit.point.z, s.brush)
      invalidate()
    }

    const dab = (hit: SurfaceHit) => {
      const s = useStore.getState()
      surface.dab(hit, s.brush, s.erasing ? 0 : s.level / 3)
    }

    const musclesAt = (x: number, y: number): MuscleKey[] => {
      const ray = aim(x, y)
      const hits: { key: MuscleKey; distance: number }[] = []
      for (const m of muscles) {
        // 이미 GPU에 올라간 index를 바꾸지 않게 indirect로 만든다
        m.bvh ??= new MeshBVH(m.mesh.geometry, { indirect: true })
        const hit = m.bvh.raycastFirst(ray, THREE.DoubleSide)
        if (hit) hits.push({ key: m.key, distance: hit.distance })
      }
      return hits.sort((a, b) => a.distance - b.distance).map((h) => h.key)
    }

    const setHovered = (key: MuscleKey | null) => {
      if (live.hovered === key) return
      live.hovered = key
      invalidate()
    }

    pointer.current = {
      strokeStart(x, y) {
        if (useStore.getState().mode !== 'paint') return false
        const hit = skinAt(x, y)
        if (!hit) return false
        surface.begin()
        dab(hit)
        Object.assign(last, { x, y, hit })
        showCursor(hit)
        return true
      },
      strokeMove(x, y) {
        if (!surface.stroking) return
        const end = skinAt(x, y)
        const { brush } = useStore.getState()
        // 화면에서 이은 선을 따라 다시 raycast해서 굴곡진 곳도 빈틈없이 칠한다
        const pixels = Math.hypot(x - last.x, y - last.y)
        const world = end && last.hit ? end.point.distanceTo(last.hit.point) : Infinity
        const steps = Math.min(48, Math.ceil(Math.min(world / (brush * 0.3), pixels / 4)))
        for (let i = 1; i < steps; i++) {
          const hit = skinAt(last.x + ((x - last.x) * i) / steps, last.y + ((y - last.y) * i) / steps)
          if (hit) dab(hit)
        }
        if (end) dab(end)
        Object.assign(last, { x, y, hit: end })
        showCursor(end)
        invalidate()
      },
      strokeEnd(cancel) {
        if (cancel) surface.cancel()
        else if (surface.end()) useStore.getState().set({ samples: surface.samples(), undoCount: surface.undoCount })
        invalidate()
      },
      hover(x, y) {
        const { mode } = useStore.getState()
        if (mode === 'paint') {
          const hit = skinAt(x, y)
          showCursor(hit)
          el.style.cursor = hit ? 'crosshair' : 'grab'
        } else if (mode === 'muscle') {
          const key = musclesAt(x, y)[0] ?? null
          setHovered(key)
          el.style.cursor = key ? 'pointer' : 'grab'
        } else {
          el.style.cursor = 'grab'
        }
      },
      leave() {
        showCursor(null)
        setHovered(null)
      },
      click(x, y) {
        const s = useStore.getState()
        if (s.mode !== 'muscle') return
        const keys = musclesAt(x, y)
        if (!keys.length) return
        // 선택한 근육을 다시 누르면 그 아래 근육으로 넘어간다
        const at = s.selected ? keys.indexOf(s.selected) : -1
        s.set({ selected: keys[(at + 1) % keys.length] })
      },
    }
    return () => { pointer.current = null }
  }, [body, camera, gl, invalidate, live, pointer])

  useFrame((_, delta) => {
    const s = useStore.getState()
    const dt = Math.min(delta, 0.05)
    const ease = prefersReducedMotion() ? 1 : 1 - Math.exp(-dt * 6)
    let moving = false
    const approach = (from: number, to: number) => {
      if (Math.abs(to - from) < 0.004) return to
      moving = true
      return from + (to - from) * ease
    }

    const stretching = s.mode === 'stretch' && s.stretch !== null
    updateStretch(body.stretch, stretching ? s.stretch : null, s.stretchSide, stretching && s.playing, dt)
    if ((stretching && s.playing) || performance.now() < live.settleUntil) moving = true

    const see = body.skin.uniforms.uSee
    see.value = approach(see.value, s.mode === 'paint' ? 0 : 1)
    const inside = see.value > 0.001
    for (const bone of body.bones) bone.visible = inside

    const ranked = s.ranked.slice(0, TOP_MUSCLES)
    const best = ranked[0]?.score || 1
    const plan = stretching && s.stretch ? STRETCHES[s.stretch] : null
    const selected = s.mode === 'muscle' ? s.selected : null
    const selectedId = selected?.slice(0, -2) as MuscleId | undefined

    for (const m of body.muscles) {
      m.mesh.visible = inside
      if (!inside) continue
      const side = m.key.slice(-1)
      let heat = 0
      let opacity = 1
      let chosen = false
      if (plan) {
        chosen = plan.targets.includes(m.id) && (!plan.sided || side === s.stretchSide)
        // 같이 늘어나는 속근육이 있으면 겉근육을 살짝 비치게 한다
        const hidden = plan.targets.filter((id) => covers(m.id, id)).length
        const sameSide = !plan.sided || side === s.stretchSide
        if (chosen) opacity = hidden > 1 ? 0.34 : hidden ? 0.62 : 1
        else opacity = hidden && sameSide ? 0.1 : 0.36
      } else if (s.mode === 'muscle') {
        const hit = ranked.find((r) => r.key === m.key)
        chosen = m.key === selected
        heat = hit ? 0.25 + 0.75 * (hit.score / best) : 0
        const deeperHit = ranked.some((o) => o.side === side && covers(m.id, o.id))
        if (chosen) {
          opacity = deeperHit ? 0.88 : 1
        } else if (selectedId) {
          // 상위 근육은 점수만큼 색을 남기되, 선택한 근육을 덮으면 거의 투명하게 한다
          const hides = covers(m.id, selectedId) && side === selected?.slice(-1)
          opacity = hides ? (hit ? 0.16 : 0.08) : hit ? 0.8 : 0.36
        } else if (ranked.length) {
          opacity = hit ? (deeperHit ? 0.6 : 1) : deeperHit ? 0.16 : 0.4
        }
      }
      target.copy(MUSCLE_CALM).lerp(MUSCLE_TOP, heat)
      if (chosen) target.copy(MUSCLE_SELECTED)
      m.color.lerp(target, ease)
      if (Math.abs(m.color.r - target.r) + Math.abs(m.color.g - target.g) + Math.abs(m.color.b - target.b) > 0.006) moving = true
      m.opacity = approach(m.opacity, opacity)
      m.glow = approach(m.glow, live.hovered === m.key ? 1 : 0)
      m.material.color.copy(m.color)
      m.material.opacity = m.opacity
      m.material.emissive.copy(HOVER_GLOW)
      m.material.emissiveIntensity = m.glow * 0.22
      // 불투명한 근육을 먼저, 반투명한 근육은 깊은 층부터 그린다
      m.mesh.renderOrder = m.opacity > 0.97 ? 0 : LAYER[m.id]
    }
    if (moving) invalidate()
  })

  return <primitive object={body.root} dispose={null} />
}

const target = new THREE.Color()

useGLTF.preload(MODEL_URL, false, false)
