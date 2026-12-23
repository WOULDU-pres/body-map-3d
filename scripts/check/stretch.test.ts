// 실행: node --test scripts/check/stretch.test.ts
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import type { ModelMeta, Side, StretchId, Vec3 } from '../../src/types.ts'
import {
  applyStretchDeform, createStretchUniforms, deformNormal, deformPoint, updateStretch,
} from '../../src/scene/stretchDeform.ts'

const metaUrl = new URL('../../public/models/meta.json', import.meta.url)
const meta: ModelMeta = existsSync(metaUrl)
  ? JSON.parse(readFileSync(metaUrl, 'utf8'))
  : { pivotLow: [0, 0, 0], pivotHigh: [0, 0.115, 0.02], bounds: { min: [-0.25, -0.32, -0.15], max: [0.25, 0.3, 0.15] }, samples: {} }

const [hx, hy, hz] = meta.pivotHigh
const DEG = 180 / Math.PI
const FRAME = 1 / 60

function run(stretch: StretchId | null, side: Side, seconds: number, u = createStretchUniforms(meta), playing = true) {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) updateStretch(u, stretch, side, playing, FRAME)
  return u
}
const held = (stretch: StretchId, side: Side = 'R') => run(stretch, side, 3.5)
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const flat = (u: ReturnType<typeof createStretchUniforms>) => u.uNeckJoint.value.flatMap((v) => v.toArray())
const near = (v: number, want: number, tol: number, name: string) =>
  assert.ok(Math.abs(v - want) <= tol, `${name}: ${v.toFixed(4)}, 기대 ${want} ± ${tol}`)

const headTop: Vec3 = [hx, hy + 0.12, hz]
/** 머리에 붙은 방향이 변형 뒤 향하는 곳 */
const headDir = (u: ReturnType<typeof createStretchUniforms>, d: Vec3) => deformNormal(headTop, d, u)

test('옆으로 기울이기: R이 늘어나면 머리가 왼쪽(+x)으로 약 35도', () => {
  for (const [side, sign] of [['R', 1], ['L', -1]] as const) {
    const u = held('side_bend', side)
    const up = headDir(u, [0, 1, 0])
    near(Math.atan2(up[0], up[1]) * DEG, 35 * sign, 1, '기울기')
    assert.ok((deformPoint(headTop, u)[0] - headTop[0]) * sign > 0.05)
  }
})

test('대각선 숙이기: R이 늘어나면 왼쪽으로 약 40도 돌리고 약 35도 숙임', () => {
  for (const [side, sign] of [['R', 1], ['L', -1]] as const) {
    const u = held('diagonal_nod', side)
    const nose = headDir(u, [0, 0, 1])
    near(Math.atan2(nose[0], nose[2]) * DEG, 40 * sign, 1, '돌리기')
    near(Math.asin(-nose[1]) * DEG, 35, 1, '숙이기')
  }
})

test('턱 당기기: 뒤로 약 2cm, 약 6도 숙임, 좌우 이동 없음', () => {
  const u = held('chin_tuck')
  const nose = headDir(u, [0, 0, 1])
  near(Math.asin(-nose[1]) * DEG, 6, 0.5, '숙이기')
  const up = headDir(u, [0, 1, 0])
  const top = deformPoint(headTop, u)
  const base = top.map((v, i) => v - up[i] * 0.12)
  near(base[2] - hz, -0.02, 0.001, '앞뒤 이동')
  near(base[1] - hy, 0, 0.005, '높이 변화')
  near(top[0], headTop[0], 0.001, '좌우 이동')
})

test('길이 보존: 목 중심선 길이 3% 이내, 머리는 강체', () => {
  for (const id of ['side_bend', 'diagonal_nod', 'chin_tuck'] as const) {
    const u = held(id)
    let len = 0
    let prev = deformPoint(meta.pivotLow, u)
    const rest = dist(meta.pivotLow, meta.pivotHigh)
    for (let i = 1; i <= 200; i++) {
      const p = deformPoint([hx * i / 200, hy * i / 200, hz * i / 200], u)
      len += dist(prev, p)
      prev = p
    }
    near(len / rest, 1, 0.03, `${id} 중심선 비율`)
    const head: Vec3[] = [headTop, [hx + 0.07, hy + 0.06, hz], [hx, hy + 0.04, hz + 0.1], [hx, hy + 0.06, hz - 0.08], [0, 0.045, 0.1]]
    for (const a of head) for (const b of head)
      near(dist(deformPoint(a, u), deformPoint(b, u)), dist(a, b), 1e-6, `${id} 머리`)
  }
})

test('몸통과 어깨 고정', () => {
  const body: Vec3[] = [[0, -0.05, -0.05], [0.12, -0.02, -0.03], [-0.12, -0.02, -0.03], [0.18, -0.03, 0], [0, -0.1, 0.08], [0.02, -0.04, 0.06], [0.2, -0.2, 0]]
  for (const id of ['side_bend', 'diagonal_nod', 'chin_tuck'] as const) {
    const u = held(id)
    for (const p of body) near(dist(deformPoint(p, u), p), 0, 1e-6, `${id} ${p}`)
  }
})

test('중립에서 변화 없음, null이면 중립으로 돌아감', () => {
  const neutral = createStretchUniforms(meta)
  near(dist(deformPoint(headTop, neutral), headTop), 0, 1e-12, '중립')
  const u = held('diagonal_nod')
  run(null, 'R', 5, u, false)
  near(dist(deformPoint(headTop, u), headTop), 0, 1e-5, '복귀')
})

test('연속성: 이웃한 점과 이웃한 프레임이 튀지 않음', () => {
  for (const id of ['side_bend', 'diagonal_nod', 'chin_tuck'] as const) {
    const u = held(id)
    for (let x = -0.2; x <= 0.2; x += 0.02) for (let z = -0.1; z <= 0.12; z += 0.02)
      for (let y = -0.1; y < 0.25; y += 0.002) {
        const d = dist(deformPoint([x, y, z], u), deformPoint([x, y + 1e-5, z], u))
        assert.ok(d < 1e-4, `${id} ${x},${y},${z}: ${d / 1e-5}배`)
      }
  }
  const u = createStretchUniforms(meta)
  let prev = deformPoint(headTop, u)
  let speed = 0
  const plan: [StretchId | null, Side, number][] = [
    ['side_bend', 'R', 1.2], ['side_bend', 'L', 3], ['diagonal_nod', 'R', 9.3], ['chin_tuck', 'R', 1], ['chin_tuck', 'L', 2], [null, 'R', 2],
  ]
  for (const [id, side, sec] of plan) for (let i = 0; i < sec / FRAME; i++) {
    updateStretch(u, id, side, true, FRAME)
    const p = deformPoint(headTop, u)
    const now = dist(p, prev)
    assert.ok(now < 0.008, `한 프레임 이동 ${now}`)
    assert.ok(Math.abs(now - speed) < 0.0012, `속도 변화 ${now - speed}`)
    prev = p
    speed = now
  }
})

test('반복과 멈춤: 8초 주기, 멈추면 그대로, 멈춘 채 바꾸면 새 자세로 이어짐', () => {
  const u = run('side_bend', 'R', 7.5)
  near(Math.max(...flat(u).map(Math.abs)), 0, 1e-3, '쉼')
  run('side_bend', 'R', 3, u)
  const up = headDir(u, [0, 1, 0])
  near(Math.atan2(up[0], up[1]) * DEG, 35, 1, '다음 주기 유지')

  const v = run('side_bend', 'R', 1.1)
  const frozen = flat(v)
  run('side_bend', 'R', 2, v, false)
  assert.deepEqual(flat(v), frozen)
  updateStretch(v, 'side_bend', 'L', false, FRAME)
  assert.ok(Math.max(...flat(v).map((a, i) => Math.abs(a - frozen[i]))) < 0.01)
  run('side_bend', 'L', 4, v, false)
  const other = headDir(v, [0, 1, 0])
  near(Math.atan2(other[0], other[1]) * DEG, -35, 1, '멈춘 채 반대쪽')
})

test('재질 연결: 앞선 onBeforeCompile과 cache key 유지, 청크 처리', () => {
  const kinds = { standard: THREE.MeshStandardMaterial, physical: THREE.MeshPhysicalMaterial, basic: THREE.MeshBasicMaterial, depth: THREE.MeshDepthMaterial }
  for (const [name, Kind] of Object.entries(kinds)) {
    const lib = THREE.ShaderLib[name as 'standard' | 'physical' | 'basic' | 'depth']
    const m = new Kind()
    m.onBeforeCompile = (s) => { s.vertexShader = `// paint\n${s.vertexShader}` }
    const paintKey = m.customProgramCacheKey()
    const u = createStretchUniforms(meta)
    applyStretchDeform(m, u)
    applyStretchDeform(m, u)
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }
    m.onBeforeCompile(shader as never, null as never)
    assert.ok(shader.vertexShader.startsWith('// paint'), name)
    assert.equal(shader.vertexShader.match(/neckDeform\(transformed/g)?.length, 1, name)
    assert.equal(shader.vertexShader.match(/void neckDeform/g)?.length, 1, name)
    assert.equal(shader.uniforms.uNeckJoint, u.uNeckJoint)
    assert.ok(m.customProgramCacheKey().startsWith(paintKey), name)
  }
})
