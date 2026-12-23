// 실행: node scripts/check/stretch-export.ts <출력 폴더>
// body.glb의 정점을 deformPoint로 변형해 자세별 바이너리로 내보내고, 메시별 변형 수치를 출력한다.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { StretchId, Vec3 } from '../../src/types.ts'
import { createStretchUniforms, deformPoint, updateStretch } from '../../src/scene/stretchDeform.ts'

const root = new URL('../../', import.meta.url).pathname
const out = process.argv[2]
mkdirSync(out, { recursive: true })
const glb = readFileSync(`${root}public/models/body.glb`)
const jsonLen = glb.readUInt32LE(12)
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString())
const bin = glb.subarray(28 + jsonLen)
const meta = JSON.parse(readFileSync(`${root}public/models/meta.json`, 'utf8'))
console.log('pivotHigh', meta.pivotHigh)

const SIZE: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }
function read(index: number): number[] {
  const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView]
  const n = a.type === 'VEC3' ? 3 : 1, size = SIZE[a.componentType], stride = v.byteStride ?? n * size
  const res: number[] = []
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
    const o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * stride + k * size
    res.push(a.componentType === 5126 ? bin.readFloatLE(o) : bin.readUIntLE(o, size))
  }
  return res
}
const poses: (StretchId | 'neutral')[] = ['neutral', 'side_bend', 'diagonal_nod', 'chin_tuck']
const uniforms = poses.map((id) => {
  const u = createStretchUniforms(meta)
  if (id !== 'neutral') for (let i = 0; i < 210; i++) updateStretch(u, id, 'R', true, 1 / 60)
  return u
})
const index: { name: string; verts: number; tris: number }[] = []
for (const node of gltf.nodes) {
  if (node.mesh === undefined) continue
  const prim = gltf.meshes[node.mesh].primitives[0]
  const pos = read(prim.attributes.POSITION), idx = read(prim.indices)
  writeFileSync(`${out}/${node.name}.idx`, Buffer.from(new Uint32Array(idx).buffer))
  const stats: string[] = []
  poses.forEach((id, k) => {
    const moved = new Float32Array(pos.length)
    for (let i = 0; i < pos.length; i += 3) moved.set(deformPoint([pos[i], pos[i + 1], pos[i + 2]] as Vec3, uniforms[k]), i)
    writeFileSync(`${out}/${node.name}.${id}.pos`, Buffer.from(moved.buffer))
    if (k === 0) return
    const ratio: number[] = []
    let flipped = 0
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = idx[t + e] * 3, b = idx[t + (e + 1) % 3] * 3
      const l0 = Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2])
      if (l0 < 1e-5) continue
      const r = Math.hypot(moved[a] - moved[b], moved[a + 1] - moved[b + 1], moved[a + 2] - moved[b + 2]) / l0
      ratio.push(r)
      if (r < 0.3) flipped++
    }
    ratio.sort((a, b) => a - b)
    const q = (v: number) => ratio[Math.floor(v * (ratio.length - 1))].toFixed(2)
    stats.push(`${id} ${q(0)}/${q(0.01)}/${q(0.99)}/${q(1)}${flipped ? ` 0.3배 미만 ${flipped}` : ''}`)
  })
  index.push({ name: node.name, verts: pos.length / 3, tris: idx.length / 3 })
  console.log(node.name.padEnd(24), stats.join(' | '))
}
writeFileSync(`${out}/index.json`, JSON.stringify({ poses, meshes: index }))
