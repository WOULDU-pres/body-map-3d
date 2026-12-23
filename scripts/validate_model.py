"""GLB와 meta.json이 모델 규격에 맞는지 측정값을 출력한다. 실행: python3 scripts/validate_model.py"""
import json, os, struct
import numpy as np
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/public/models'
b = open(f'{R}/body.glb', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); o = 28 + n
assert struct.unpack('<I', b[8:12])[0] == len(b)
def A(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; k = {'VEC3': 3, 'SCALAR': 1}[a['type']]
    return np.frombuffer(b, {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']], a['count'] * k, o + v['byteOffset']).reshape(-1, k)
for nd in g['nodes']:
    assert set(nd) == {'name', 'mesh'}
    p = g['meshes'][nd['mesh']]['primitives'][0]; v = A(p['attributes']['POSITION']).astype(float); N = A(p['attributes']['NORMAL']); f = A(p['indices']).reshape(-1, 3).astype(int)
    assert np.isfinite(v).all() and np.isfinite(N).all() and f.max() < len(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); vol = (v[f[:, 0]] * c).sum() / 6e-3
    e = np.linalg.norm(v[f[:, 0]] - v[f[:, 1]], axis=1) * 1e3; de = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    _, dup = np.unique(de, axis=0, return_counts=True); _, ec = np.unique(np.sort(de, 1), axis=0, return_counts=True)
    ln = np.linalg.norm(N, axis=1)
    print(f"{nd['name']:26} v={len(v):6} f={len(f):6} vol={vol:7.3f}L edge50/95/max={np.percentile(e,50):.1f}/{np.percentile(e,95):.1f}/{e.max():.1f}mm open={(ec==1).sum()} flipped={(dup>1).sum()} |n|={ln.min():.2f}-{ln.max():.2f}")
m = json.load(open(f'{R}/meta.json')); print({k: m[k] for k in ('pivotLow', 'pivotHigh', 'bounds')}, len(m['samples']), {len(x) for x in m['samples'].values()}, len(b))
