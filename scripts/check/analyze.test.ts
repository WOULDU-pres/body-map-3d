// 실행: node --test scripts/check/analyze.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { analyze } from '../../src/lib/analyze.ts'
import { SPOTS, spotPoint } from '../../src/data/spots.ts'
import type { ModelMeta, PaintSample, Vec3 } from '../../src/types.ts'

/** z = depth 평면에 놓인 n x n 판 */
function plate(cx: number, cy: number, z: number, size: number, n = 14): Vec3[] {
  const at = (i: number) => (i / (n - 1) - 0.5) * size
  return Array.from({ length: n * n }, (_, i): Vec3 => [cx + at(i % n), cy + at(Math.floor(i / n)), z])
}
const paint = (points: Vec3[], w = 1): PaintSample[] => points.map((p) => ({ p, w }))
const base = { pivotLow: [0, 0, 0] as Vec3, pivotHigh: [0, 0.1, 0] as Vec3,
  bounds: { min: [-0.3, -0.3, -0.2] as Vec3, max: [0.3, 0.3, 0.2] as Vec3 } }
const both = (name: string, x: number, y: number, z: number, size: number) => ({
  [`${name}_L`]: plate(x, y, z, size), [`${name}_R`]: plate(-x, y, z, size),
})
// 피부는 z = 0. 등세모근 1cm, 마름근 2cm 깊이. 어깨세모근은 멀리 있다.
const synthetic: ModelMeta = { ...base, samples: {
  ...both('trapezius', 0.08, 0, 0.01, 0.14),
  ...both('rhomboids', 0.08, 0, 0.02, 0.06),
  ...both('deltoid', 0.25, 0, 0.01, 0.06),
} }

test('빈 입력과 강도 0은 빈 배열', () => {
  assert.deepEqual(analyze([], synthetic), [])
  assert.deepEqual(analyze(paint([[0.08, 0, 0]], 0), synthetic), [])
  assert.deepEqual(analyze(paint([[0.08, 0, 0]]), { ...synthetic, samples: {} }), [])
})

test('근육에서 먼 곳은 빈 배열', () => {
  assert.deepEqual(analyze(paint([[0.08, 0.3, 0]]), synthetic), [])
})

test('좌우를 구분하고 양쪽을 칠하면 양쪽이 나온다', () => {
  const l = analyze(paint(plate(0.08, 0, 0, 0.04)), synthetic)
  const r = analyze(paint(plate(-0.08, 0, 0, 0.04)), synthetic)
  assert.ok(l.length > 0 && l.every((m) => m.side === 'L' && m.key === `${m.id}_L`))
  assert.ok(r.length > 0 && r.every((m) => m.side === 'R'))
  const two = analyze(paint([...plate(0.08, 0, 0, 0.04), ...plate(-0.08, 0, 0, 0.04)]), synthetic)
  assert.deepEqual(new Set(two.map((m) => m.side)), new Set(['L', 'R']))
})

test('얕은 근육이 먼저, 깊은 근육도 함께 나온다', () => {
  const r = analyze(paint(plate(0.08, 0, 0, 0.04)), synthetic)
  assert.deepEqual(r.map((m) => m.id), ['trapezius', 'rhomboids'])
  assert.equal(r[0].score, 1)
  assert.ok(r[1].score < 1)
})

test('같은 깊이의 근육은 크기가 달라도 점수가 비슷하다', () => {
  const meta: ModelMeta = { ...base, samples: {
    trapezius_L: plate(0.10, 0, 0.01, 0.20), scalenes_L: plate(0.10, 0, 0.01, 0.04) } }
  const r = analyze(paint(plate(0.10, 0, 0, 0.03)), meta)
  assert.equal(r.length, 2)
  assert.ok(r[1].score > 0.8, JSON.stringify(r))
})

function perf(meta: ModelMeta) {
  const { min, max } = meta.bounds
  const samples = Array.from({ length: 5000 }, (_, i): PaintSample => ({
    p: [0, 1, 2].map((k) => min[k] + (max[k] - min[k]) * ((i * [0.7548, 0.5698, 0.3287][k]) % 1)) as Vec3, w: 1 }))
  const times = Array.from({ length: 9 }, () => {
    const t = performance.now(); analyze(samples, meta); return performance.now() - t
  })
  const median = [...times].sort((a, b) => a - b)[4]
  return { first: times[0], median }
}

test('표본 5천 개, 근육 22개를 30ms 안에 계산한다', (t) => {
  const samples = Object.fromEntries(Array.from({ length: 22 }, (_, i) =>
    [`m${i >> 1}_${i % 2 ? 'R' : 'L'}`, plate(0.02 * i - 0.2, 0, 0.01, 0.1)]))
  const { first, median } = perf({ ...base, samples })
  t.diagnostic(`첫 실행 ${first.toFixed(1)}ms, 중앙값 ${median.toFixed(1)}ms`)
  assert.ok(median < 30)
})

const file = (name: string) => new URL(`../../public/models/${name}`, import.meta.url)
const hasModel = existsSync(file('meta.json')) && existsSync(file('body.glb'))

/** body.glb의 피부 정점 또는 normal */
function readSkin(attribute: 'POSITION' | 'NORMAL'): Vec3[] {
  const b = readFileSync(file('body.glb'))
  const jsonLength = b.readUInt32LE(12)
  const g = JSON.parse(b.toString('utf8', 20, 20 + jsonLength))
  const node = g.nodes.find((n: { name: string }) => n.name === 'skin')
  const a = g.accessors[g.meshes[node.mesh].primitives[0].attributes[attribute]]
  const v = g.bufferViews[a.bufferView]
  const start = 28 + jsonLength + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const stride = v.byteStride ?? 12
  return Array.from({ length: a.count }, (_, i): Vec3 =>
    [0, 4, 8].map((k) => b.readFloatLE(start + i * stride + k)) as Vec3)
}

test('실제 모델', { skip: !hasModel && 'public/models가 아직 없음' }, async (t) => {
  const meta: ModelMeta = JSON.parse(readFileSync(file('meta.json'), 'utf8'))
  const skin = readSkin('POSITION')
  const normals = readSkin('NORMAL')
  const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const patch = (c: Vec3, radius = 0.02) => paint(skin.filter((p) => distance(p, c) < radius))
  /** 가리킨 점에서 가장 가까운 피부를 중심으로 반경 2cm를 칠한다. */
  const brush = (at: Vec3) => {
    const c = skin.reduce((a, b) => (distance(b, at) < distance(a, at) ? b : a))
    return analyze(patch(c), meta)
  }
  // [부위, 왼쪽 좌표, 1위, 함께 나와야 하는 근육]
  const spots: [string, Vec3, string, string[]][] = [
    ['어깨 위', [0.09, 0.02, -0.03], 'trapezius', ['levator_scapulae']],
    ['목 뒤', [0.025, 0.06, -0.07], 'trapezius', ['splenius_capitis', 'semispinalis_capitis']],
    ['목 옆', [0.055, 0.05, 0], 'sternocleidomastoid', ['scalenes', 'levator_scapulae']],
    ['목 앞옆', [0.04, 0.03, 0.05], 'sternocleidomastoid', []],
    ['어깨뼈 안쪽', [0.05, -0.09, -0.11], 'trapezius', ['rhomboids']],
    ['어깨뼈 위', [0.12, -0.02, -0.05], 'trapezius', ['supraspinatus']],
    ['어깨뼈 아래쪽', [0.11, -0.13, -0.1], 'infraspinatus', ['trapezius']],
    ['어깨 바깥', [0.22, -0.09, -0.01], 'deltoid', []],
    ['가슴', [0.09, -0.13, 0.12], 'pectoralis_major', []],
  ]
  for (const side of ['L', 'R'] as const) for (const [name, [x, y, z], first, also] of spots) {
    await t.test(`${name} ${side}`, () => {
      const r = brush([side === 'L' ? x : -x, y, z])
      const shown = JSON.stringify(r.map((m) => [m.key, +m.score.toFixed(2)]))
      assert.equal(r[0]?.id, first, shown)
      for (const id of also) assert.ok(r.some((m) => m.id === id), `${id} 없음: ${shown}`)
      assert.ok(r.every((m) => m.side === side), shown)
      assert.ok(r.length <= 5)
    })
  }
  const empty: [string, Vec3][] = [['귀 위', [0.08, 0.17, -0.01]], ['관자놀이', [0.075, 0.15, 0]],
    ['턱 옆', [0.055, 0.09, 0.06]], ['얼굴', [0.03, 0.17, 0.09]], ['정수리', [0, 0.27, 0]],
    ['등 아래쪽', [-0.08, -0.245, -0.1]]]
  for (const [name, [x, y, z]] of empty) await t.test(`${name}: 빈 배열`, () => {
    for (const at of [[x, y, z], [-x, y, z]] as Vec3[]) {
      assert.deepEqual(brush(at).map((m) => [m.key, +m.score.toFixed(2)]), [])
    }
  })
  await t.test('근육이 없는 곳을 함께 칠해도 어깨 결과가 유지된다', () => {
    const face = patch([0.031, 0.165, 0.097], 0.04)
    const shoulder = patch([0.088, 0.016, -0.031])
    assert.ok(face.length > shoulder.length)
    assert.deepEqual(analyze([...shoulder, ...face], meta).map((m) => m.key), analyze(shoulder, meta).map((m) => m.key))
  })
  await t.test('예시로 보여 주는 부위는 양쪽 모두 결과가 있다', () => {
    for (const spot of SPOTS) for (const side of ['L', 'R'] as const) {
      const r = brush(spotPoint(spot, side))
      assert.ok(r.length > 0 && r[0].side === side, `${spot.id} ${side}: ${JSON.stringify(r)}`)
    }
  })
  await t.test('피부 전체에서 1위 근육이 칠한 곳 아래에 있다', (s) => {
    let shown = 0, over30 = 0, over50 = 0, sideways = 0
    const where: string[] = []
    for (let i = 0; i < skin.length; i += 60) {
      const c = skin[i], n = normals[i]
      const r = analyze(paint(skin.filter((p) => distance(p, c) < 0.02)), meta)
      if (!r[0]) continue
      shown++
      const q = meta.samples[r[0].key].reduce((a, b) => (distance(b, c) < distance(a, c) ? b : a))
      const d = distance(q, c)
      const depth = (c[0] - q[0]) * n[0] + (c[1] - q[1]) * n[1] + (c[2] - q[2]) * n[2]
      if (d > 0.03) over30++
      if (d > 0.05) over50++
      // 3cm보다 멀면서 깊이보다 옆으로 더 벗어난 경우
      if (d > 0.03 && depth < d * Math.SQRT1_2) {
        sideways++
        where.push(`${r[0].key} ${Math.round(d * 1000)}mm @${c.map((v) => v.toFixed(2))}`)
      }
    }
    s.diagnostic(`결과 있음 ${shown}, 3cm 초과 ${over30}, 5cm 초과 ${over50}, 3cm 초과이면서 옆 방향 ${sideways}`)
    s.diagnostic(where.slice(0, 30).join(' | '))
    assert.ok(shown > 300)
    assert.ok(over50 <= shown * 0.01 && sideways <= shown * 0.03)
  })
  await t.test('근육 표본에서 1cm 옮긴 점', () => {
    const shift = (key: string, keep: (p: Vec3) => boolean, d: Vec3) => {
      const points = meta.samples[key].filter(keep)
      assert.ok(points.length > 3, `${key} 표본 ${points.length}개`)
      return analyze(paint(points.map((p): Vec3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]])), meta)
    }
    assert.equal(shift('trapezius_L', (p) => p[1] > -0.02 && p[0] > 0.06, [0, 0.007, -0.007])[0].key, 'trapezius_L')
    assert.equal(shift('trapezius_R', (p) => p[1] > -0.02 && p[0] < -0.06, [0, 0.007, -0.007])[0].key, 'trapezius_R')
    assert.equal(shift('sternocleidomastoid_L', (p) => p[1] > 0, [0.01, 0, 0])[0].key, 'sternocleidomastoid_L')
    assert.equal(shift('infraspinatus_L', () => true, [0, 0, -0.01])[0].key, 'infraspinatus_L')
    assert.equal(shift('deltoid_L', (p) => p[0] > 0.18, [0.01, 0, 0])[0].key, 'deltoid_L')
  })
  await t.test('5천 개 30ms', (s) => {
    const { first, median } = perf(meta)
    s.diagnostic(`첫 실행 ${first.toFixed(1)}ms, 중앙값 ${median.toFixed(1)}ms`)
    assert.ok(median < 30)
  })
})
