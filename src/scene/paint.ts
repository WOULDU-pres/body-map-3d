import * as THREE from 'three'
import { CONTAINED, INTERSECTED, MeshBVH, NOT_INTERSECTED } from 'three-mesh-bvh'
import type { PaintSample, Vec3 } from '../types'

const MAX_UNDO = 40
const MAX_SAMPLES = 1500
/** 이 값보다 옅은 정점은 칠하지 않은 것으로 본다 */
const PAINTED = 0.06

export interface SurfaceHit { point: THREE.Vector3; normal: THREE.Vector3 }

interface Patch { index: Uint32Array; before: Float32Array }

/** 피부 geometry에 정점 속성 `paint`(0~1)를 두고 획 단위로 칠한다 */
export class PaintSurface {
  readonly bvh: MeshBVH
  readonly attribute: THREE.BufferAttribute
  private readonly values: Float32Array
  private readonly position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
  private readonly normal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
  private readonly index: THREE.BufferAttribute
  private readonly area: Float32Array

  /** 이번 획에서 정점마다 가장 진하게 닿은 정도 */
  private readonly mask: Float32Array
  private readonly before: Float32Array
  private touched: number[] = []
  private readonly stamp: Uint32Array
  private stampId = 0
  private readonly history: Patch[] = []
  private readonly sphere = new THREE.Sphere()
  stroking = false

  constructor(geometry: THREE.BufferGeometry) {
    this.position = geometry.getAttribute('position')
    this.normal = geometry.getAttribute('normal')
    const count = this.position.count
    this.values = new Float32Array(count)
    this.attribute = new THREE.BufferAttribute(this.values, 1)
    this.attribute.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('paint', this.attribute)
    this.bvh = new MeshBVH(geometry)
    this.index = geometry.getIndex()!
    this.mask = new Float32Array(count)
    this.before = new Float32Array(count)
    this.stamp = new Uint32Array(count)
    this.area = this.vertexAreas()
  }

  raycast(ray: THREE.Ray): SurfaceHit | null {
    const hit = this.bvh.raycastFirst(ray, THREE.FrontSide)
    if (!hit?.face) return null
    return { point: hit.point, normal: hit.face.normal.clone() }
  }

  begin() {
    this.stroking = true
    this.touched = []
  }

  /** target은 칠할 값(지우기는 0). 가장자리는 부드럽게 줄어든다 */
  dab(hit: SurfaceHit, radius: number, target: number) {
    const { index, position, normal, stamp, mask, before, values } = this
    const id = ++this.stampId
    const { x: cx, y: cy, z: cz } = hit.point
    const { x: nx, y: ny, z: nz } = hit.normal
    const sphere = this.sphere.set(hit.point, radius)
    let changed = false

    const visit = (v: number) => {
      if (stamp[v] === id) return
      stamp[v] = id
      const d = Math.hypot(position.getX(v) - cx, position.getY(v) - cy, position.getZ(v) - cz)
      if (d >= radius) return
      // 귀나 턱처럼 얇은 곳에서 반대쪽 면까지 칠해지지 않게 한다
      if (normal.getX(v) * nx + normal.getY(v) * ny + normal.getZ(v) * nz < -0.25) return
      const t = THREE.MathUtils.clamp((1 - d / radius) / 0.75, 0, 1)
      const strength = t * t * (3 - 2 * t)
      if (strength <= mask[v]) return
      if (mask[v] === 0) {
        before[v] = values[v]
        this.touched.push(v)
      }
      mask[v] = strength
      // 진하게 칠할 때는 같은 자리를 다시 칠해도 가장자리가 번지지 않게 하고, 옅게 하거나 지울 때는 섞는다
      values[v] = target >= before[v]
        ? Math.max(before[v], target * strength)
        : before[v] + (target - before[v]) * strength
      changed = true
    }

    this.bvh.shapecast({
      intersectsBounds: (box) => {
        if (!sphere.intersectsBox(box)) return NOT_INTERSECTED
        return sphere.containsPoint(box.min) && sphere.containsPoint(box.max) ? CONTAINED : INTERSECTED
      },
      intersectsRange: (offset, count) => {
        for (let i = offset * 3, end = (offset + count) * 3; i < end; i++) visit(index.getX(i))
        return false
      },
    })
    if (changed) this.attribute.needsUpdate = true
  }

  /** at에서 가장 가까운 피부를 한 획으로 칠한다 */
  paintAt(at: Vec3, radius: number, target: number): boolean {
    this.cancel()
    const near = this.bvh.closestPointToPoint(new THREE.Vector3(...at))
    if (!near) return false
    const [a, b, c] = [0, 1, 2].map((k) =>
      new THREE.Vector3().fromBufferAttribute(this.position, this.index.getX(near.faceIndex * 3 + k)))
    this.begin()
    this.dab({ point: near.point, normal: new THREE.Triangle(a, b, c).getNormal(new THREE.Vector3()) }, radius, target)
    return this.end()
  }

  /** 획을 마치고 바뀐 정점이 있었는지 돌려준다 */
  end(): boolean {
    if (!this.stroking) return false
    this.stroking = false
    // 같은 색을 덧칠한 획은 되돌리기에 남기지 않는다
    const moved = this.touched.filter((v) => Math.abs(this.values[v] - this.before[v]) > 1e-3)
    const changed = moved.length > 0
    if (changed) {
      const index = Uint32Array.from(moved)
      this.remember({ index, before: Float32Array.from(index, (v) => this.before[v]) })
    }
    this.resetMask()
    return changed
  }

  /** 두 번째 손가락이 닿았을 때처럼 진행 중인 획을 없던 일로 한다 */
  cancel() {
    if (!this.stroking) return
    this.stroking = false
    for (const v of this.touched) this.values[v] = this.before[v]
    this.resetMask()
    this.attribute.needsUpdate = true
  }

  get undoCount() { return this.history.length }

  /** 긋는 중이면 그 획만 취소하고, 이미 마친 획은 그대로 둔다 */
  undo(): boolean {
    if (this.stroking) {
      this.cancel()
      return false
    }
    const patch = this.history.pop()
    if (!patch) return false
    patch.index.forEach((v, i) => { this.values[v] = patch.before[i] })
    this.attribute.needsUpdate = true
    return true
  }

  /** 모두 지우기도 되돌릴 수 있게 기록한다 */
  clear(): boolean {
    this.cancel()
    const painted: number[] = []
    for (let v = 0; v < this.values.length; v++) if (this.values[v] > 0) painted.push(v)
    if (!painted.length) return false
    const index = Uint32Array.from(painted)
    this.remember({ index, before: Float32Array.from(index, (v) => this.values[v]) })
    this.values.fill(0)
    this.attribute.needsUpdate = true
    return true
  }

  /** 정점이 촘촘한 곳에 몰리지 않게 면적을 기준으로 고르게 뽑는다 */
  samples(): PaintSample[] {
    const painted: number[] = []
    let total = 0
    for (let v = 0; v < this.values.length; v++) {
      if (this.values[v] < PAINTED) continue
      painted.push(v)
      total += this.area[v]
    }
    const pick = (v: number): PaintSample => ({
      p: [this.position.getX(v), this.position.getY(v), this.position.getZ(v)],
      w: Math.min(1, this.values[v]),
    })
    if (painted.length <= MAX_SAMPLES || total <= 0) return painted.slice(0, MAX_SAMPLES).map(pick)
    const step = total / MAX_SAMPLES
    const out: PaintSample[] = []
    let sum = 0
    let next = step / 2
    for (const v of painted) {
      sum += this.area[v]
      if (sum < next) continue
      out.push(pick(v))
      while (next <= sum) next += step
    }
    return out
  }

  private remember(patch: Patch) {
    this.history.push(patch)
    if (this.history.length > MAX_UNDO) this.history.shift()
  }

  private resetMask() {
    for (const v of this.touched) this.mask[v] = 0
    this.touched = []
  }

  private vertexAreas() {
    const { index, position } = this
    const area = new Float32Array(position.count)
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    for (let i = 0; i < index.count; i += 3) {
      const ia = index.getX(i)
      const ib = index.getX(i + 1)
      const ic = index.getX(i + 2)
      a.fromBufferAttribute(position, ia)
      b.fromBufferAttribute(position, ib).sub(a)
      c.fromBufferAttribute(position, ic).sub(a)
      const third = b.cross(c).length() / 6
      area[ia] += third
      area[ib] += third
      area[ic] += third
    }
    return area
  }
}
