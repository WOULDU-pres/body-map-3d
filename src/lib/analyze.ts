import type { ModelMeta, MuscleId, MuscleKey, PaintSample, RankedMuscle, Side, Vec3 } from '../types'

/** 칠한 점을 묶는 격자의 시작 크기(m). 칸이 MAX_CELLS보다 많으면 크기를 늘린다. */
const CELL = 0.005
const MAX_CELLS = 500
/** 가장 가까운 근육보다 이만큼(m) 더 깊으면 가중치가 exp(-0.5)로 줄어든다. */
const DEPTH_SIGMA = 0.014
/** 피부에서 근육까지의 절대 거리에 대한 감쇠(m). 얼굴처럼 근육이 먼 곳을 걸러낸다. */
const REACH_SIGMA = 0.022
/** 정중선에서 이만큼(m) 벗어나면 반대쪽 근육의 가중치가 exp(-0.5)로 줄어든다. */
const MIDLINE_SIGMA = 0.007
/**
 * 피부를 따라 옆으로 벗어난 거리는 SIDEWAYS배로 센다. 어깨뼈 부위는 근육이 피부 바로 아래 4.5cm에 있고
 * 관자놀이와 턱은 3~5cm 옆에 있어서, 거리만으로는 둘을 나눌 수 없다.
 */
const SIDEWAYS = 2
/** 이보다 먼(m) 근육은 칠한 곳 아래에 있다고 보지 않는다. */
const MAX_REACH = 0.048
/** 피부 방향을 알 수 없을 만큼 작게 칠했을 때의 상한(m) */
const MAX_REACH_FLAT = 0.03
/** 피부 방향을 구할 때 보는 이웃 칸의 반경(m) */
const NORMAL_RADIUS = 0.015
/** 주변 COVER_RADIUS(m) 안에 칠한 곳 중 아래에 근육이 있는 비율이 이보다 낮은 칸은 뺀다. */
const MIN_COVER = 0.5
const COVER_RADIUS = 0.04
/** 최고점 대비 이보다 낮은 근육은 버린다. */
const MIN_SCORE = 0.15
const MAX_RESULTS = 5
/** 실제 근육 표면에서 잰 (표본까지 거리 제곱의 평균 / 표본 간격 제곱). 11개 근육 모두 0.24~0.29. */
const GAP_RATIO = 0.27

interface Target {
  key: MuscleKey
  id: MuscleId
  side: Side
  xyz: Float64Array
  /** 표본 간격 때문에 거리가 실제보다 크게 나오는 양의 제곱 */
  gap2: number
}

const cache = new WeakMap<ModelMeta, Target[]>()

function nearest2(xyz: Float64Array, x: number, y: number, z: number, skip = -1): number {
  let best = Infinity
  for (let i = 0; i < xyz.length; i += 3) {
    if (i === skip) continue
    const dx = xyz[i] - x, dy = xyz[i + 1] - y, dz = xyz[i + 2] - z
    const d = dx * dx + dy * dy + dz * dz
    if (d < best) best = d
  }
  return best
}

/** 피부에 수직인 방향 n을 기준으로, 옆으로 벗어난 만큼을 더 멀게 센 최근접 거리의 제곱 */
function nearestBelow2(xyz: Float64Array, [x, y, z]: Vec3, [nx, ny, nz]: Vec3): number {
  const side2 = SIDEWAYS * SIDEWAYS
  let best = Infinity
  for (let i = 0; i < xyz.length; i += 3) {
    const dx = xyz[i] - x, dy = xyz[i + 1] - y, dz = xyz[i + 2] - z
    const depth = dx * nx + dy * ny + dz * nz
    const d = side2 * (dx * dx + dy * dy + dz * dz) - (side2 - 1) * depth * depth
    if (d < best) best = d
  }
  return best
}

/** 이웃 칸들이 이루는 면에 수직인 방향. 면을 이루지 못하면 null */
function normalAt(cells: PaintSample[], at: Vec3, radius: number): Vec3 | null {
  const near = cells.filter(({ p }) => (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2 + (p[2] - at[2]) ** 2 < radius * radius)
  if (near.length < 6) return null
  const mean = [0, 1, 2].map((k) => near.reduce((a, { p }) => a + p[k], 0) / near.length)
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0
  for (const { p } of near) {
    const x = p[0] - mean[0], y = p[1] - mean[1], z = p[2] - mean[2]
    xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z
  }
  // 공분산 행렬의 수반행렬에서 가장 긴 열이 가장 얇은 방향에 가깝다.
  const columns: Vec3[] = [
    [yy * zz - yz * yz, xz * yz - xy * zz, xy * yz - xz * yy],
    [xz * yz - xy * zz, xx * zz - xz * xz, xy * xz - yz * xx],
    [xy * yz - xz * yy, xy * xz - yz * xx, xx * yy - xy * xy],
  ]
  const best = columns.reduce((a, b) => (Math.hypot(...b) > Math.hypot(...a) ? b : a))
  const length = Math.hypot(...best)
  if (length < 0.02 * (xx + yy + zz) ** 2) return null // 점들이 한 줄로 놓임
  return [best[0] / length, best[1] / length, best[2] / length]
}

function targetsOf(meta: ModelMeta): Target[] {
  const hit = cache.get(meta)
  if (hit) return hit
  const targets: Target[] = []
  for (const [key, points] of Object.entries(meta.samples)) {
    const match = /^(.+)_([LR])$/.exec(key)
    if (!match || points.length === 0) continue
    const xyz = Float64Array.from(points.flat())
    // 큰 근육은 표본이 성겨서 최근접 거리가 커진다. 이웃 간격의 중앙값으로 보정한다.
    const gaps: number[] = []
    for (let i = 0; i < xyz.length; i += 3) gaps.push(nearest2(xyz, xyz[i], xyz[i + 1], xyz[i + 2], i))
    gaps.sort((a, b) => a - b)
    const median = gaps[gaps.length >> 1]
    const gap2 = Number.isFinite(median) ? median * GAP_RATIO : 0
    targets.push({ key: key as MuscleKey, id: match[1] as MuscleId, side: match[2] as Side, xyz, gap2 })
  }
  cache.set(meta, targets)
  return targets
}

/** 정점이 빽빽한 곳이 더 세게 반영되지 않도록 같은 칸의 점을 하나로 묶는다. */
function gridCells(samples: PaintSample[]): { cells: PaintSample[]; size: number } {
  for (let size = CELL; ; size *= 1.4) {
    const cells = new Map<number, [number, number, number, number, number]>()
    for (const { p, w } of samples) {
      if (!(w > 0)) continue
      const key = (Math.floor(p[0] / size) + 1024) * 4194304
        + (Math.floor(p[1] / size) + 1024) * 2048 + Math.floor(p[2] / size) + 1024
      const c = cells.get(key)
      if (c) { c[0] += p[0] * w; c[1] += p[1] * w; c[2] += p[2] * w; c[3] += w; c[4]++ }
      else cells.set(key, [p[0] * w, p[1] * w, p[2] * w, w, 1])
      if (cells.size > MAX_CELLS) break
    }
    if (cells.size > MAX_CELLS) continue
    return { size, cells: Array.from(cells.values(), ([x, y, z, w, n]) => ({ p: [x / w, y / w, z / w] as Vec3, w: w / n })) }
  }
}

/** 칠한 곳 아래에 있는 근육을 가까운 순으로 매긴다. 최고점은 1이다. */
export function analyze(samples: PaintSample[], meta: ModelMeta): RankedMuscle[] {
  if (samples.length === 0) return []
  const targets = targetsOf(meta)
  const { cells, size } = gridCells(samples)
  if (targets.length === 0 || cells.length === 0) return []

  const count = targets.length
  const radius = Math.max(NORMAL_RADIUS, 2.5 * size)
  /** 칸마다 근육별 점수. 아래에 근육이 없는 칸은 null */
  const scores = cells.map(({ p, w }): Float64Array | null => {
    const normal = normalAt(cells, p, radius)
    const limit = normal ? MAX_REACH : MAX_REACH_FLAT
    const dist = targets.map((t) => Math.sqrt(Math.max(0, normal
      ? nearestBelow2(t.xyz, p, normal) - SIDEWAYS * SIDEWAYS * t.gap2
      : nearest2(t.xyz, p[0], p[1], p[2]) - t.gap2)))
    const min = Math.min(...dist)
    if (min > limit) return null
    const reach = w * Math.exp(-0.5 * (min / REACH_SIGMA) ** 2)
    const across = Math.exp(-0.5 * (p[0] / MIDLINE_SIGMA) ** 2)
    return Float64Array.from(dist, (d, i) => {
      if (d > limit) return 0
      const opposite = targets[i].side === 'L' ? p[0] < 0 : p[0] > 0
      return reach * (opposite ? across : 1) * Math.exp(-0.5 * ((d - min) / DEPTH_SIGMA) ** 2)
    })
  })

  const sums = new Float64Array(count)
  cells.forEach(({ p }, c) => {
    const own = scores[c]
    if (!own) return
    let total = 0, covered = 0
    cells.forEach(({ p: q, w }, k) => {
      if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 > COVER_RADIUS * COVER_RADIUS) return
      total += w
      if (scores[k]) covered += w
    })
    if (covered < MIN_COVER * total) return
    for (let i = 0; i < count; i++) sums[i] += own[i]
  })

  const top = Math.max(...sums)
  if (!(top > 0)) return []
  return targets
    .map(({ key, id, side }, i) => ({ key, id, side, score: sums[i] / top }))
    .filter((r) => r.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
}
