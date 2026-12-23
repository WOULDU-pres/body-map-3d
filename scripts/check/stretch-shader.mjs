// 실행: node scripts/check/stretch-shader.mjs
// headless Chromium에서 재질별 셰이더를 컴파일하고, 그려진 위치를 deformPoint 값과 비교한다.
import { execFile } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { stripTypeScriptTypes } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

const root = new URL('../../', import.meta.url).pathname
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>
<pre id="out">pending</pre><script type="module">
import * as THREE from 'three'
import { applyStretchDeform, createStretchUniforms, deformPoint, updateStretch } from '/src/scene/stretchDeform.ts'
const lines = []
try {
  const meta = { pivotLow: [0,0,0], pivotHigh: [0,0.115,0.02], bounds: {min:[0,0,0],max:[0,0,0]}, samples: {} }
  const r = new THREE.WebGLRenderer(); r.setSize(8, 8)
  r.debug.onShaderError = (gl, p, vs, fs) => lines.push('SHADER ERROR ' + gl.getShaderInfoLog(vs) + gl.getShaderInfoLog(fs))
  const N = 512, H = 0.3
  const rt = new THREE.WebGLRenderTarget(N, N)
  const cam = new THREE.OrthographicCamera(-H, H, H, -H, 0.01, 4); cam.position.z = 2
  const env = new THREE.Texture()
  const kinds = {
    standard: () => new THREE.MeshStandardMaterial({ emissive: 0xffffff }),
    physical: () => new THREE.MeshPhysicalMaterial({ emissive: 0xffffff, clearcoat: 1, transmission: 0 }),
    basic: () => new THREE.MeshBasicMaterial({ vertexColors: false }),
    depth: () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }),
  }
  let worst = 0
  for (const [name, make] of Object.entries(kinds)) for (const id of ['side_bend','diagonal_nod','chin_tuck'])
    for (const c of [[0,0.2,0.1],[0.03,0.06,0.02],[-0.04,0.05,-0.03],[0.15,-0.05,0]]) {
      const u = createStretchUniforms(meta)
      for (let i = 0; i < 210; i++) updateStretch(u, id, 'R', true, 1/60)
      const m = make(); let called = 0
      m.onBeforeCompile = () => { called++ }
      applyStretchDeform(m, u)
      const g = new THREE.SphereGeometry(0.006, 16, 12); g.translate(...c)
      const s = new THREE.Scene(); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; s.add(mesh, new THREE.DirectionalLight())
      r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(s, cam)
      const px = new Uint8Array(N*N*4); r.readRenderTargetPixels(rt, 0, 0, N, N, px)
      let sx = 0, sy = 0, n = 0
      for (let i = 0; i < N*N; i++) if (px[i*4] + px[i*4+1] + px[i*4+2] + px[i*4+3] > 0) { sx += i % N; sy += Math.floor(i / N); n++ }
      const want = deformPoint(c, u)
      const e = n ? Math.hypot(((sx/n + .5)/N*2-1)*H - want[0], ((sy/n + .5)/N*2-1)*H - want[1]) : 9
      worst = Math.max(worst, e)
      if (e > 0.002 || !called) lines.push('FAIL ' + name + ' ' + id + ' ' + c + ' 오차 ' + e + ' 픽셀 ' + n)
    }
  lines.push('최대 위치 오차 ' + (worst * 1000).toFixed(2) + ' mm, 실패 ' + lines.length + '건')
} catch (e) { lines.push('ERROR ' + e.stack) }
document.getElementById('out').textContent = lines.join('\\n') + '\\nDONE'
</script>`

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  if (path === '/') return res.setHeader('content-type', 'text/html; charset=utf-8').end(page)
  const file = join(root, path)
  if (!existsSync(file)) return res.writeHead(404).end()
  const text = readFileSync(file, 'utf8')
  res.setHeader('content-type', 'text/javascript').end(path.endsWith('.ts') ? stripTypeScriptTypes(text) : text)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const cache = join(homedir(), 'Library/Caches/ms-playwright')
const shell = existsSync(cache) && readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell')).map((d) => join(cache, d))
  .flatMap((d) => readdirSync(d).map((s) => join(d, s))).flatMap((d) => ['chrome-headless-shell', 'headless_shell'].map((n) => join(d, n))).find(existsSync)
const bin = process.env.CHROME_BIN || shell || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
execFile(bin, ['--headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--virtual-time-budget=60000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`],
  { timeout: 110000 }, (err, out) => {
    const text = out.match(/<pre id="out">([\s\S]*?)<\/pre>/)?.[1] ?? String(err)
    console.log(text)
    server.close()
    process.exit(/실패 0건\nDONE/.test(text) ? 0 : 1)
  })
