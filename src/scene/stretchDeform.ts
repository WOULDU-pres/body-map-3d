import * as THREE from 'three'
import type { ModelMeta, Side, StretchId, Vec3 } from '../types'

/**
 * 리깅 없이 목을 굽히는 정점 변형.
 * C7(pivotLow)과 머리뼈 아래(pivotHigh)를 잇는 선에 관절 7개를 두고, 위쪽 관절부터 차례로 회전을 누적한다.
 * 점마다 목을 따라 올라간 정도 s(몸통 0 이하, 머리 1 이상)를 구해 각 관절의 회전을 얼마나 받을지 정한다.
 * GLSL과 TypeScript가 같은 수식과 같은 상수를 쓴다.
 */

const JOINTS = 7
const RAD = Math.PI / 180

/**
 * 길이 단위는 m, pivotLow 기준. 몸통 경계(bottom)와 머리 경계(top)를 앞뒤 위치 z와 좌우 위치 x에 따라 따로 정한다.
 * 턱은 pivotHigh보다 5cm 넘게 낮고 빗장뼈는 C7보다 4cm쯤 낮아서, 앞쪽에서는 두 경계를 모두 내린다.
 */
const SHAPE = {
  topOffset: 0,
  /** 앞쪽에서 머리 경계를 내리는 양과 구간(z) */
  jawDrop: 0.063,
  jawFrom: -0.022,
  jawTo: 0.062,
  bottomOffset: -0.008,
  /** 앞쪽에서 몸통 경계를 내리는 양과 구간(z) */
  throatDrop: 0.028,
  throatFrom: -0.02,
  throatTo: 0.05,
  /** 이 반폭 바깥은 어깨로 보고 몸통 경계를 올린다. */
  neckHalfWidth: 0.05,
  sideSoft: 0.02,
  sideSlope: 1.2,
  /** 어깨 쪽 경계가 올라가는 한계(두 경계 사이 거리에 대한 비율) */
  sideCap: 0.65,
  /** 관절 하나의 움직임이 퍼지는 반폭(s 단위) */
  blend: 0.17,
} as const

// 아래(C7)부터 위(C1)까지의 회전 배분. 각각 합이 1이다.
const BEND_SHARE = [0.13, 0.15, 0.16, 0.16, 0.15, 0.13, 0.12]
const FLEX_SHARE = [0.15, 0.16, 0.16, 0.15, 0.14, 0.11, 0.13]
const YAW_SHARE = [0.09, 0.11, 0.12, 0.14, 0.17, 0.22, 0.15]
// 턱 당기기: 아래 목뼈는 뒤로 젖히고 위 목뼈는 그만큼 숙인다. 이동의 일부는 목뼈끼리 미끄러지는 것으로 나눈다.
const TUCK_BACK = [0.3, 0.3, 0.25, 0.15, 0, 0, 0]
const TUCK_NOD = [0, 0, 0.08, 0.17, 0.25, 0.25, 0.25]
const TUCK_TRAVEL = 0.02
const TUCK_SLIDE = 0.015

const TIME = { go: 2, hold: 3, back: 2, rest: 1 } as const
const CYCLE = TIME.go + TIME.hold + TIME.back + TIME.rest
/** 동작이 바뀔 때 이전 자세가 사라지는 빠르기(1/s) */
const SETTLE = 4.5

/** 관절 7개의 회전 벡터(라디안, xyz)와, 관절마다 똑같이 미끄러지는 이동(m, xyz) */
type Pose = Float64Array
const POSE_SIZE = JOINTS * 3 + 3

interface StretchState {
  id: number
  poses: Record<StretchId, Pose>
  key: string | null
  target: Pose | null
  time: number
  current: Pose
  velocity: Pose
  offset: Pose
  offsetVelocity: Pose
  settleWhilePaused: boolean
}

export interface StretchUniforms {
  uNeckLow: THREE.IUniform<THREE.Vector3>
  uNeckAxis: THREE.IUniform<THREE.Vector3>
  uNeckJoint: THREE.IUniform<THREE.Vector3[]>
  uNeckSlide: THREE.IUniform<THREE.Vector3>
  /** CPU에서만 쓰는 재생 상태 */
  state: StretchState
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** 관절의 s 값. 맨 아래 관절은 s=0에서, 맨 위 관절은 s=1에서 영향이 끝난다. */
const jointAt = (i: number) => SHAPE.blend + ((1 - 2 * SHAPE.blend) * i) / (JOINTS - 1)
/** 관절 중심이 pivotLow에서 pivotHigh까지의 선에서 차지하는 비율 */
const jointOnAxis = (i: number, ay: number) =>
  (SHAPE.bottomOffset + (ay + SHAPE.topOffset - SHAPE.bottomOffset) * jointAt(i)) / ay

/** 목을 따라 올라간 정도. 몸통은 0 이하, 머리는 1 이상. */
function neckParam(x: number, y: number, z: number, ay: number): number {
  const top = ay + SHAPE.topOffset - SHAPE.jawDrop * smooth(SHAPE.jawFrom, SHAPE.jawTo, z)
  const bottom = SHAPE.bottomOffset - SHAPE.throatDrop * smooth(SHAPE.throatFrom, SHAPE.throatTo, z)
  const d = Math.abs(x) - SHAPE.neckHalfWidth
  const side = 0.5 * (d + Math.sqrt(d * d + SHAPE.sideSoft * SHAPE.sideSoft))
  const cap = SHAPE.sideCap * (top - bottom)
  const low = bottom + cap * (1 - Math.exp((-SHAPE.sideSlope * side) / cap))
  return (y - low) / (top - low)
}

/** 회전 벡터 r*w로 v를 돌린다. */
function rotate(v: Vec3, rx: number, ry: number, rz: number, w: number): Vec3 {
  const len = Math.hypot(rx, ry, rz)
  if (len * w < 1e-7) return v
  const nx = rx / len, ny = ry / len, nz = rz / len
  const c = Math.cos(len * w), s = Math.sin(len * w)
  const k = (nx * v[0] + ny * v[1] + nz * v[2]) * (1 - c)
  return [
    v[0] * c + (ny * v[2] - nz * v[1]) * s + nx * k,
    v[1] * c + (nz * v[0] - nx * v[2]) * s + ny * k,
    v[2] * c + (nx * v[1] - ny * v[0]) * s + nz * k,
  ]
}

function deformWith(p: Vec3, n: Vec3, low: Vec3, axis: Vec3, joint: (i: number) => Vec3, slide: Vec3): { p: Vec3; n: Vec3 } {
  let q: Vec3 = [p[0] - low[0], p[1] - low[1], p[2] - low[2]]
  let m = n
  const s = neckParam(q[0], q[1], q[2], axis[1])
  for (let i = JOINTS - 1; i >= 0; i--) {
    const f = jointAt(i)
    const w = smooth(f - SHAPE.blend, f + SHAPE.blend, s)
    if (w <= 0) continue
    const r = joint(i)
    const g = jointOnAxis(i, axis[1])
    const c: Vec3 = [axis[0] * g, axis[1] * g, axis[2] * g]
    const t = rotate([q[0] - c[0], q[1] - c[1], q[2] - c[2]], r[0], r[1], r[2], w)
    q = [t[0] + c[0] + slide[0] * w, t[1] + c[1] + slide[1] * w, t[2] + c[2] + slide[2] * w]
    m = rotate(m, r[0], r[1], r[2], w)
  }
  return { p: [q[0] + low[0], q[1] + low[1], q[2] + low[2]], n: m }
}

function deformBoth(p: Vec3, n: Vec3, u: StretchUniforms) {
  return deformWith(p, n, u.uNeckLow.value.toArray() as Vec3, u.uNeckAxis.value.toArray() as Vec3,
    (i) => u.uNeckJoint.value[i].toArray() as Vec3, u.uNeckSlide.value.toArray() as Vec3)
}

/** 셰이더와 같은 수식으로 점 하나를 변형한다. */
export function deformPoint(p: Vec3, uniforms: StretchUniforms): Vec3 {
  return deformBoth(p, [0, 1, 0], uniforms).p
}

/** 셰이더와 같은 수식으로 normal을 돌린다. p는 변형 전 위치. */
export function deformNormal(p: Vec3, n: Vec3, uniforms: StretchUniforms): Vec3 {
  return deformBoth(p, n, uniforms).n
}

function makePose(fill: (i: number) => Vec3, slideZ = 0): Pose {
  const out = new Float64Array(POSE_SIZE)
  out[POSE_SIZE - 1] = slideZ
  for (let i = 0; i < JOINTS; i++) out.set(fill(i), i * 3)
  return out
}

/** 오른쪽(R)이 늘어나는 자세를 만든다. L은 재생할 때 좌우를 뒤집는다. */
function buildPoses(axis: Vec3): Record<StretchId, Pose> {
  const zero: Vec3 = [0, 0, 0]
  const at = (pose: Pose) => (i: number): Vec3 => [pose[i * 3], pose[i * 3 + 1], pose[i * 3 + 2]]
  // 머리에 붙은 방향과 pivotHigh의 이동을 구한다. 머리는 모든 관절을 끝까지 받는다.
  const headDir = (pose: Pose, dir: Vec3): Vec3 => {
    let v = dir
    for (let i = JOINTS - 1; i >= 0; i--) v = rotate(v, ...at(pose)(i), 1)
    return v
  }
  const headTop = (pose: Pose): Vec3 => {
    const above: Vec3 = [axis[0], axis[1] + 1, axis[2]]
    const moved = deformWith(above, [0, 1, 0], zero, axis, at(pose), at(pose)(JOINTS)).p
    const up = headDir(pose, [0, 1, 0])
    return [moved[0] - up[0], moved[1] - up[1], moved[2] - up[2]]
  }

  const side_bend = makePose((i) => [0, 0, -35 * RAD * BEND_SHARE[i]])

  // 관절마다 돌리기와 숙이기가 섞이므로, 코가 향하는 각도가 목표가 되도록 총량을 맞춘다.
  const wantYaw = 40 * RAD, wantPitch = 35 * RAD
  let yaw = wantYaw, pitch = wantPitch
  const nod = () => makePose((i) => [pitch * FLEX_SHARE[i], yaw * YAW_SHARE[i], 0])
  for (let k = 0; k < 30; k++) {
    const f = headDir(nod(), [0, 0, 1])
    yaw += wantYaw - Math.atan2(f[0], f[2])
    pitch += wantPitch - Math.asin(Math.min(1, Math.max(-1, -f[1])))
  }

  // 머리 이동이 뒤로 2cm가 되는 젖힘 각도를 찾는다.
  const tuck = (a: number) => makePose((i) => [(a + 6 * RAD) * TUCK_NOD[i] - a * TUCK_BACK[i], 0, 0], -TUCK_SLIDE / JOINTS)
  let lo = 0, hi = 45 * RAD
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2
    if (axis[2] - headTop(tuck(mid))[2] < TUCK_TRAVEL) lo = mid
    else hi = mid
  }
  return { side_bend, diagonal_nod: nod(), chin_tuck: tuck((lo + hi) / 2) }
}

let nextId = 1

export function createStretchUniforms(meta: ModelMeta): StretchUniforms {
  const axis: Vec3 = [
    meta.pivotHigh[0] - meta.pivotLow[0],
    meta.pivotHigh[1] - meta.pivotLow[1],
    meta.pivotHigh[2] - meta.pivotLow[2],
  ]
  const empty = () => new Float64Array(POSE_SIZE)
  return {
    uNeckLow: { value: new THREE.Vector3(...meta.pivotLow) },
    uNeckAxis: { value: new THREE.Vector3(...axis) },
    uNeckJoint: { value: Array.from({ length: JOINTS }, () => new THREE.Vector3()) },
    uNeckSlide: { value: new THREE.Vector3() },
    state: {
      id: nextId++, poses: buildPoses(axis), key: null, target: null, time: 0,
      current: empty(), velocity: empty(), offset: empty(), offsetVelocity: empty(), settleWhilePaused: false,
    },
  }
}

const f = (v: number) => {
  const s = String(v)
  return /[.e]/.test(s) ? s : `${s}.0`
}

const GLSL_COMMON = /* glsl */ `
uniform vec3 uNeckLow;
uniform vec3 uNeckAxis;
uniform vec3 uNeckJoint[${JOINTS}];
uniform vec3 uNeckSlide;
vec3 neckRotate(vec3 v, vec3 r, float w) {
  float len = length(r);
  if (len * w < 1e-7) return v;
  vec3 n = r / len;
  float c = cos(len * w);
  return v * c + cross(n, v) * sin(len * w) + n * dot(n, v) * (1.0 - c);
}
void neckDeform(inout vec3 p, inout vec3 n) {
  vec3 q = p - uNeckLow;
  float top = uNeckAxis.y + ${f(SHAPE.topOffset)} - ${f(SHAPE.jawDrop)} * smoothstep(${f(SHAPE.jawFrom)}, ${f(SHAPE.jawTo)}, q.z);
  float bottom = ${f(SHAPE.bottomOffset)} - ${f(SHAPE.throatDrop)} * smoothstep(${f(SHAPE.throatFrom)}, ${f(SHAPE.throatTo)}, q.z);
  float d = abs(q.x) - ${f(SHAPE.neckHalfWidth)};
  float side = 0.5 * (d + sqrt(d * d + ${f(SHAPE.sideSoft)} * ${f(SHAPE.sideSoft)}));
  float cap = ${f(SHAPE.sideCap)} * (top - bottom);
  float low = bottom + cap * (1.0 - exp(-${f(SHAPE.sideSlope)} * side / cap));
  float s = (q.y - low) / (top - low);
  float span = uNeckAxis.y + ${f(SHAPE.topOffset)} - (${f(SHAPE.bottomOffset)});
  for (int i = ${JOINTS - 1}; i >= 0; i--) {
    float at = ${f(SHAPE.blend)} + ${f(1 - 2 * SHAPE.blend)} * float(i) / ${f(JOINTS - 1)};
    float w = smoothstep(at - ${f(SHAPE.blend)}, at + ${f(SHAPE.blend)}, s);
    vec3 c = uNeckAxis * ((${f(SHAPE.bottomOffset)} + span * at) / uNeckAxis.y);
    q = neckRotate(q - c, uNeckJoint[i], w) + c + uNeckSlide * w;
    n = neckRotate(n, uNeckJoint[i], w);
  }
  p = q + uNeckLow;
}
`

const applied = new WeakMap<THREE.Material, { uniforms: StretchUniforms }>()

/**
 * 재질에 목 변형을 추가한다. 먼저 등록된 onBeforeCompile이 있으면 그것을 실행한 뒤 이어서 고친다.
 * 이 함수보다 나중에 onBeforeCompile을 새로 대입하면 변형이 사라지므로, 다른 셰이더 수정 다음에 부른다.
 */
export function applyStretchDeform(material: THREE.Material, uniforms: StretchUniforms): void {
  const existing = applied.get(material)
  if (existing) {
    if (existing.uniforms !== uniforms) {
      existing.uniforms = uniforms
      material.needsUpdate = true
    }
    return
  }
  const ref = { uniforms }
  applied.set(material, ref)

  const prevCompile = material.onBeforeCompile
  const prevKey = material.customProgramCacheKey
  // 기본 cache key는 this.onBeforeCompile의 소스라서, 바꿔 끼우기 전의 함수로 직접 만든다.
  const hasOwnKey = prevKey !== THREE.Material.prototype.customProgramCacheKey

  material.onBeforeCompile = function (shader, renderer) {
    prevCompile.call(material, shader, renderer)
    const { uNeckLow, uNeckAxis, uNeckJoint, uNeckSlide } = ref.uniforms
    Object.assign(shader.uniforms, { uNeckLow, uNeckAxis, uNeckJoint, uNeckSlide })
    // beginnormal_vertex는 재질에 따라 없거나 #if 안에 있다. 위치 변형은 normal 변수에 기대지 않는다.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL_COMMON}`)
      .replace('#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\n{ vec3 neckP = position; neckDeform(neckP, objectNormal); }')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\n{ vec3 neckN = vec3(0.0, 1.0, 0.0); neckDeform(transformed, neckN); }')
  }
  material.customProgramCacheKey = function () {
    const before = hasOwnKey ? prevKey.call(material) : prevCompile.toString()
    return `${before}|neck-stretch:${ref.uniforms.state.id}`
  }
  material.needsUpdate = true
}

/** 한 주기 안에서 자세의 세기 0~1 */
function amplitude(time: number): number {
  const ease = (v: number) => v * v * v * (v * (v * 6 - 15) + 10)
  if (time < TIME.go) return ease(time / TIME.go)
  if (time < TIME.go + TIME.hold) return 1
  if (time < TIME.go + TIME.hold + TIME.back) return 1 - ease((time - TIME.go - TIME.hold) / TIME.back)
  return 0
}

export function updateStretch(
  uniforms: StretchUniforms, stretch: StretchId | null, side: Side, playing: boolean, dt: number,
): void {
  const st = uniforms.state
  // 탭을 떠났다 돌아왔을 때 한 번에 건너뛰지 않게 한다.
  const step = Math.min(Math.max(dt, 0), 0.1)
  const key = stretch === null ? null : stretch === 'chin_tuck' ? stretch : `${stretch}:${side}`

  if (key !== st.key) {
    st.key = key
    if (stretch === null) st.target = null
    else {
      const mirror = side === 'L' && stretch !== 'chin_tuck' ? -1 : 1
      st.target = st.poses[stretch].map((v, i) => (i % 3 === 0 ? v : v * mirror))
    }
    // 멈춘 상태에서 바꾸면 새 동작의 유지 자세를 보여 준다.
    st.time = playing ? 0 : TIME.go
    st.settleWhilePaused = !playing
    const a = amplitude(st.time)
    for (let i = 0; i < st.offset.length; i++) {
      st.offset[i] = st.current[i] - (st.target ? st.target[i] * a : 0)
      st.offsetVelocity[i] = st.velocity[i]
    }
  }

  if (playing) st.settleWhilePaused = false
  if (!playing && stretch !== null && !st.settleWhilePaused) {
    st.velocity.fill(0)
    return
  }
  if (step === 0) return
  if (playing) st.time = (st.time + step) % CYCLE

  // 이전 자세와의 차이를 임계 감쇠로 없앤다. 위치와 속도가 모두 이어진다.
  const a = amplitude(st.time)
  const decay = Math.exp(-SETTLE * step)
  for (let i = 0; i < st.offset.length; i++) {
    const k = st.offsetVelocity[i] + SETTLE * st.offset[i]
    st.offset[i] = (st.offset[i] + k * step) * decay
    st.offsetVelocity[i] = (st.offsetVelocity[i] - SETTLE * k * step) * decay
    const next = (st.target ? st.target[i] * a : 0) + st.offset[i]
    st.velocity[i] = (next - st.current[i]) / step
    st.current[i] = next
  }
  uniforms.uNeckSlide.value.fromArray(st.current, JOINTS * 3)
  uniforms.uNeckJoint.value.forEach((v, i) => v.fromArray(st.current, i * 3))
}
