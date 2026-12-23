"""BodyParts3D 4.0 OBJ에서 public/models/body.glb 와 meta.json 을 만든다.
실행: blender --background --python scripts/build_model.py
준비: data/raw 의 zip 두 개를 data/work/isa, data/work/partof 에 푼다(unzip -j).
원본 좌표: mm, z 위, 앞쪽 -y, 인체의 왼쪽 +x. 출력: m, y 위, 앞쪽 +z, 원점 C7 몸통 중심."""
import bpy, bmesh, json, os, struct
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = f'{ROOT}/data/work'
OUT = f'{ROOT}/public/models'
CUT_Y = -0.32                       # 몸통 자르는 높이(출력 좌표)
ARM_P = np.array([200., 0., 1104.])  # 왼팔 절단면이 지나는 점(원본 mm)
ARM_N = np.array([.17, 0., -.985])   # 왼팔 절단면 방향(손끝 쪽)

def ids(tree, name):
    out = []
    for l in open(f'{ROOT}/data/raw/{tree}_element_parts.txt'):
        a = l.rstrip('\n').split('\t')
        if len(a) > 2 and a[1] == name: out.append((tree, a[2]))
    assert out, name
    return out

def weld(v, f, tol=.01):
    _, i, inv = np.unique(np.round(v / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    f = inv.ravel()[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return compact(v[i], f)

def compact(v, f):
    u, inv = np.unique(f, return_inverse=True)
    return v[u], inv.reshape(-1, 3)

def load(tree, fj):
    v, f = [], []
    for l in open(f'{W}/{tree}/{fj}.obj'):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('f '):
            q = [int(t.split('/')[0]) - 1 for t in l.split()[1:]]
            for k in range(1, len(q) - 1): f.append([q[0], q[k], q[k + 1]])
    return weld(np.array(v), np.array(f))

def comps(v, f):
    p = np.arange(len(v))
    while True:                      # 최소 번호 전파
        m = p[f].min(1); q = p.copy()
        for k in range(3): np.minimum.at(q, f[:, k], m)
        q = q[q]
        if (q == p).all(): return p
        p = q

def loop_subdiv(v, f):
    n = len(v)
    e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
    opp = np.concatenate([f[:, 2], f[:, 0], f[:, 1]])
    ue, inv, cnt = np.unique(e, axis=0, return_inverse=True, return_counts=True); inv = inv.ravel()
    so = np.zeros((len(ue), 3)); np.add.at(so, inv, v[opp])
    mid = (v[ue[:, 0]] + v[ue[:, 1]]) / 2
    inn = cnt == 2
    ev = mid.copy(); ev[inn] = mid[inn] * .75 + so[inn] / 8
    s = np.zeros((n, 3)); deg = np.zeros(n)
    for a, b in ((0, 1), (1, 0)):
        np.add.at(s, ue[:, a], v[ue[:, b]]); np.add.at(deg, ue[:, a], 1)
    deg = np.maximum(deg, 1)
    beta = np.where(deg == 3, 3 / 16, 3 / (8 * deg))[:, None]
    nv = v * (1 - deg[:, None] * beta) + s * beta
    be = ue[~inn]; bs = np.zeros((n, 3)); bd = np.zeros(n)
    for a, b in ((0, 1), (1, 0)):
        np.add.at(bs, be[:, a], v[be[:, b]]); np.add.at(bd, be[:, a], 1)
    g = bd == 2; nv[g] = v[g] * .75 + bs[g] / 8
    o = (bd > 0) & ~g; nv[o] = v[o]
    m = len(f); x, y, z = (n + inv[k * m:(k + 1) * m] for k in range(3))
    nf = np.vstack([np.c_[f[:, 0], x, z], np.c_[f[:, 1], y, x], np.c_[f[:, 2], z, y], np.c_[x, y, z]])
    return np.vstack([nv, ev]), nf

def to_bm(v, f):
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in v.tolist()]
    for t in f.tolist():
        try: bm.faces.new([vs[i] for i in t])
        except ValueError: pass
    return bm

def from_bm(bm):
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    v = np.array([p.co[:] for p in bm.verts], dtype=float)
    f = np.array([[p.index for p in t.verts] for t in bm.faces], dtype=int)
    bm.free(); return v, f

def cut(bm, co, no, cap, keep=None):
    """no 방향 바깥을 잘라 낸다. keep(중심 배열)->bool 이면 그 조각은 남긴다."""
    g = list(bm.verts) + list(bm.edges) + list(bm.faces)
    r = bmesh.ops.bisect_plane(bm, geom=g, plane_co=co, plane_no=no, dist=1e-4)
    line = {e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)}
    co, no = Vector(co), Vector(no)
    todo = {f for f in bm.faces if (f.calc_center_median() - co).dot(no) > 0}
    kill = []
    while todo:                      # 절단선을 넘지 않고 이어진 조각 단위
        st = [todo.pop()]; isl = [st[0]]
        while st:
            for e in st.pop().edges:
                if e in line: continue
                for q in e.link_faces:
                    if q in todo: todo.discard(q); st.append(q); isl.append(q)
        c = np.mean([f.calc_center_median()[:] for f in isl], axis=0)
        if keep is None or not keep(c): kill += isl
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    if cap:
        es = [e for e in line if e.is_valid and e.is_boundary]
        if es: bmesh.ops.holes_fill(bm, edges=es, sides=0)

def clip(v, f, cap, origin):
    bm = to_bm(v, f)
    z = origin[2] + CUT_Y * 1000
    for s in (1, -1):
        m = np.array([s, 1, 1])
        if (v[:, 0] * s).max() > 150 and v[:, 2].min() < 1120:
            cut(bm, ARM_P * m, ARM_N * m, cap, keep=lambda c, s=s: c[0] * s < 151)
    if v[:, 2].min() < z: cut(bm, (0, 0, z), (0, 0, -1), cap)
    return from_bm(bm)

def orient(v, f):
    bm = to_bm(v, f); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return from_bm(bm)

def decimate(v, f, n):
    if len(f) <= n: return v, f
    me = bpy.data.meshes.new('t'); me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = n / len(f)
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    bm = bmesh.new(); bm.from_mesh(ev.to_mesh()); r = from_bm(bm)
    bpy.data.objects.remove(ob); return r

def drop_small(v, f, frac=.02):
    c = comps(v, f)[f[:, 0]]; u, n = np.unique(c, return_counts=True)
    return compact(v, f[np.isin(c, u[n >= n.max() * frac])])

def merge(ms):
    vs, fs, n = [], [], 0
    for v, f in ms: vs.append(v); fs.append(f + n); n += len(v)
    return np.vstack(vs), np.vstack(fs)

def normals(v, f):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v)
    for k in range(3): np.add.at(n, f[:, k], fn)
    l = np.linalg.norm(n, axis=1); n[l < 1e-12] = (0, 1, 0)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]

def outer_skin(v, f):
    """두께 2mm인 이중 표면에서, 바깥으로 광선이 빠져나가는 면만 남긴다."""
    t = BVHTree.FromPolygons(v.tolist(), f.tolist())
    i = np.where(v[f][:, :, 2].max(1) > 1000)[0]
    a, b, c = (v[f[i, k]] for k in range(3))
    n = np.cross(b - a, c - a); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; m = (a + b + c) / 3
    R = np.random.default_rng(1).normal(size=(40, 3)); R /= np.linalg.norm(R, axis=1)[:, None]
    fr = np.zeros(len(i))
    for j in range(len(i)):
        o = Vector(m[j] + n[j] * .02)
        fr[j] = np.mean([t.ray_cast(o, Vector(x))[0] is None for x in R * np.sign(R @ n[j])[:, None]])
    # 겨드랑이처럼 깊은 곳은 이웃 면의 평균으로 판정한다
    F = f[i]
    for _ in range(3):
        s = np.zeros(len(v)); w = np.zeros(len(v))
        for k in range(3): np.add.at(s, F[:, k], fr); np.add.at(w, F[:, k], 1)
        fr = fr * .5 + (s / np.maximum(w, 1))[F].mean(1) * .5
    good = F[fr > .1]
    cc = comps(v, good)[good[:, 0]]; u, k = np.unique(cc, return_counts=True)
    print('skin outer islands', sorted(k.tolist())[::-1][:6])
    return compact(v, good[cc == u[k.argmax()]])

def boundary_loops(v, f):
    e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
    ue, c = np.unique(e, axis=0, return_counts=True); b = ue[c == 1]
    if not len(b): return []
    p = comps(v, np.c_[b, b[:, 0]])
    return [(len(np.unique(b[p[b[:, 0]] == r])), v[np.unique(b[p[b[:, 0]] == r])].mean(0).round(1).tolist()) for r in np.unique(p[b])]

def depth(x):
    """피부 바깥쪽이 양수인 거리(mm)"""
    p, n, _, d = SKIN.find_nearest(Vector(x)); return (Vector(x) - p).dot(n)

def push_in(v, gap):
    """피부 밖으로 나온 정점을 피부 안쪽 gap(mm)까지 옮긴다."""
    v = v.copy(); k = 0; worst = 0
    for i, x in enumerate(v):
        p, n, _, d = SKIN.find_nearest(Vector(x)); s = (Vector(x) - p).dot(n)
        if s > -gap and d < 15: v[i] = p - n * gap; k += 1; worst = max(worst, s)
    if k: print('  pushed', k, 'of', len(v), 'max outside mm', round(worst, 1))
    return v

def fill_eyes(v, f):
    """눈구멍을 살짝 볼록한 면으로 막는다."""
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    key = {tuple(x) for x in e.tolist()}; nxt = {b: a for a, b in key if (b, a) not in key}
    vs, fs = [v], [f]; n = len(v)
    while nxt:
        a = next(iter(nxt)); loop = [a]; b = nxt.pop(a)
        while b != a: loop.append(b); b = nxt.pop(b)
        L = v[loop]
        if L[:, 2].mean() < 1450: continue
        c = L.mean(0); prev = np.array(loop); m = len(loop)
        for s in (.8, .6, .4, .2):
            q = c + (L - c) * s; q[:, 1] -= 4 * (1 - s * s)
            cur = np.arange(n, n + m); n += m; vs.append(q)
            r = np.roll(prev, -1); t = np.roll(cur, -1)
            fs += [np.c_[prev, r, cur], np.c_[r, t, cur]]; prev = cur
        vs.append((c - [0, 4, 0])[None]); fs.append(np.c_[prev, np.roll(prev, -1), np.full(m, n)]); n += 1
    v, f = np.vstack(vs), np.vstack(fs); k = sum(len(x) for x in vs[:1])
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    for _ in range(40):              # 새로 만든 정점만 편다
        s = np.zeros_like(v); w = np.zeros(len(v))
        for a, b in ((0, 1), (1, 0)): np.add.at(s, e[:, a], v[e[:, b]]); np.add.at(w, e[:, a], 1)
        d = s / np.maximum(w, 1)[:, None] - v; d[:, 1] *= .1; v[k:] += .5 * d[k:]
    return v, f

def tidy(v, f):
    """remesh가 남긴 겹친 삼각형과 접힌 면을 지우고 그 자리를 다시 메운다. 자르기 전 메시에 쓴다."""
    keep_open = lambda e: all(p.co.z < 1010 for p in e.verts)     # 원래 열려 있던 아래쪽 경계
    bm = to_bm(v, f)
    for it in range(12):
        fins = [t for t in bm.faces if any(len(e.link_faces) > 2 for e in t.edges) and any(e.is_boundary for e in t.edges)]
        bmesh.ops.delete(bm, geom=fins, context='FACES')
        bm.normal_update(); bad = set()
        for e in bm.edges:
            if len(e.link_faces) > 2 or (len(e.link_faces) == 2 and (not e.is_contiguous or e.link_faces[0].normal.dot(e.link_faces[1].normal) < -.2)): bad.update(e.verts)
        bmesh.ops.delete(bm, geom=list({t for x in bad for t in x.link_faces}), context='FACES')
        bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
        bmesh.ops.delete(bm, geom=[x for x in bm.verts if not x.link_faces], context='VERTS')
        es = [e for e in bm.edges if e.is_boundary and not keep_open(e)]
        print('tidy', it, 'fins', len(fins), 'bad verts', len(bad), 'open', len(es))
        if not fins and not bad and not es: break
        if it % 3 == 2:              # 메워지지 않는 구멍은 주변 면까지 지우고 다시 메운다
            bmesh.ops.delete(bm, geom=list({t for e in es for x in e.verts for t in x.link_faces}), context='FACES')
            bmesh.ops.delete(bm, geom=[x for x in bm.verts if not x.link_faces], context='VERTS')
            es = [e for e in bm.edges if e.is_boundary and not keep_open(e)]
        new = bmesh.ops.holes_fill(bm, edges=es, sides=0)['faces']
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ring = {x for t in new for x in t.verts}
        bmesh.ops.triangulate(bm, faces=new)
        bmesh.ops.smooth_vert(bm, verts=[x for x in ring if not x.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    v, f = from_bm(bm)
    top = v[f].mean(1)[:, 2].argmax(); q = v[f[top]]
    return v, (f if np.cross(q[1] - q[0], q[2] - q[0])[2] > 0 else f[:, ::-1])

def remesh(v, f, L, iters=5):
    """얼굴을 뺀 곳의 정점 간격을 L(mm)로 고르게 만든다. 나누기, 합치기, 뒤집기, 펴기를 반복한다."""
    ref = BVHTree.FromPolygons(v.tolist(), f.tolist()); bm = to_bm(v, f)
    face = lambda c: c.z > 1430 and c.y < -105
    eye = lambda c: 1506 < c.z < 1531 and 12 < abs(c.x) < 50 and c.y < -140   # 눈은 손대지 않는다
    for it in range(iters):
        es = [e for e in bm.edges if not eye(e.verts[0].co) and e.calc_length() > L * (4 / 3 if not face(e.verts[0].co) else 1.2)]
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1)
        bmesh.ops.triangulate(bm, faces=[t for t in bm.faces if len(t.verts) > 3])
        bm.normal_update(); used, tm = set(), {}
        for e in sorted((e for e in bm.edges if e.calc_length() < L * (.75 if not face(e.verts[0].co) else .4)), key=lambda e: e.calc_length()):
            a, b = e.verts
            if a in used or b in used or a.is_boundary or b.is_boundary or eye(a.co) or eye(b.co): continue
            na = {x.other_vert(a) for x in a.link_edges}; nb = {x.other_vert(b) for x in b.link_edges}
            if len(na & nb) != 2 or len(na) + len(nb) > 14: continue
            mid = (a.co + b.co) / 2; ok = True             # 합쳐서 뒤집히는 면이 있으면 건너뛴다
            for x in (a, b):
                for t in x.link_faces:
                    if a in t.verts and b in t.verts: continue
                    q = [mid if y is x else y.co for y in t.verts]; nn = (q[1] - q[0]).cross(q[2] - q[0])
                    if nn.length < 1e-6 or nn.normalized().dot(t.normal) < .5: ok = False
            if not ok: continue
            b.co = mid; tm[a] = b; used |= na | nb
        bmesh.ops.weld_verts(bm, targetmap=tm)
        bm.normal_update()
        for _ in range(2):
            for e in list(bm.edges):
                if len(e.link_faces) != 2 or eye(e.verts[0].co): continue
                p, q = (next(x for x in t.verts if x not in e.verts) for t in e.link_faces); a, b = e.verts
                if (a.co - p.co).angle(b.co - p.co, 0) + (a.co - q.co).angle(b.co - q.co, 0) <= 3.1916: continue
                if e.link_faces[0].normal.dot(e.link_faces[1].normal) < .9 or bm.edges.get((p, q)): continue
                bmesh.utils.edge_rotate(e, True)
        bm.normal_update(); new = {}
        for x in bm.verts:
            if x.is_boundary or eye(x.co): continue
            g = sum((y.other_vert(x).co for y in x.link_edges), Vector()) / len(x.link_edges) - x.co
            new[x] = ref.find_nearest(x.co + (.25 if face(x.co) else .6) * (g - x.normal * g.dot(x.normal)))[0]
        for x, c in new.items(): x.co = c
        print('remesh', it, len(bm.verts), len(bm.faces), len(es), len(tm))
    return from_bm(bm)

# 기준점 --------------------------------------------------------------
disks = {fj: load(t, fj)[0] for t, fj in ids('isa', 'intervertebral disk of cervical vertebra')}
hi, lo = disks['FJ3220'], disks['FJ3221']      # C7 위, 아래 추간판
c7 = (hi.min(0) + hi.max(0) + lo.min(0) + lo.max(0)) / 4; c7[0] = 0
atlas = load('isa', 'FJ3176')[0]; occ = load('isa', 'FJ3309')[0]
near = []
for s in (1, -1):                              # 좌우 후두과와 C1 관절면의 최근접 구간
    A = atlas[(atlas[:, 0] * s > 8)]; O = occ[(occ[:, 0] * s > 8) & (occ[:, 2] < 1495)]
    d = np.linalg.norm(A[:, None] - O[None], axis=2); j = d.argmin(1); k = d.min(1); g = np.argsort(k)[:25]
    print('C0-C1', s, 'gap mm', k[g].min().round(2), k[g].max().round(2)); near.append((A[g] + O[j[g]]).mean(0) / 2)
c0 = np.mean(near, axis=0); c0[0] = 0
def world(v): d = (v - c7) / 1000; return np.c_[d[:, 0], d[:, 2], -d[:, 1]]

# 부위 ----------------------------------------------------------------
MUS = {
 'trapezius': ['descending part of {} trapezius', 'transverse part of {} trapezius', 'ascending part of {} trapezius'],
 'levator_scapulae': ['{} levator scapulae'], 'sternocleidomastoid': ['{} sternocleidomastoid'],
 'splenius_capitis': ['{} splenius capitis'], 'semispinalis_capitis': ['{} semispinalis capitis'],
 'scalenes': ['{} scalenus anterior', '{} scalenus medius', '{} scalenus posterior'],
 'rhomboids': ['{} rhomboid major', '{} rhomboid minor'],
 'supraspinatus': ['{} supraspinatus'], 'infraspinatus': ['{} infraspinatus muscle'],
 'deltoid': ['clavicular part of {} deltoid', 'acromial part of {} deltoid', 'spinal part of {} deltoid'],
 'pectoralis_major': ['clavicular part of {} pectoralis major', 'sternocostal part of {} pectoralis major', 'abdominal part of {} pectoralis major'],
}
nodes = {}
v, f = outer_skin(*load('isa', 'FJ2810'))
print('skin boundary before clip', boundary_loops(v, f))
v, f = tidy(*remesh(*loop_subdiv(*fill_eyes(v, f)), 3.7))
SKIN = (BVHTree.FromPolygons(v.tolist(), f.tolist()))   # 자르기 전 피부. 안팎 판정에 쓴다
ear = loop_subdiv(*orient(*load('isa', 'FJ2811')))      # 귀는 원본에서 따로 떨어져 있다
c = ear[0][ear[1]].mean(1); out = np.array([depth(x) > -.3 for x in c])
ear = drop_small(*compact(ear[0], ear[1][out]), .1)
print('ear faces', len(ear[1]))
v, f = drop_small(*weld(*clip(v, f, False, c7), .01))
print('skin boundary', boundary_loops(v, f))
nodes['skin'] = merge([(v, f), ear])

def part(refs, target, side=0):
    ms = []
    for t, fj in dict((b, (a, b)) for a, b in refs).values():
        v, f = load(t, fj)
        if side:                                # 반대쪽에 떨어져 있는 조각 제거
            c = comps(v, f)
            fc = c[f[:, 0]]; good = [r for r in np.unique(fc) if v[c == r][:, 0].mean() * side > 0]
            bad = (~np.isin(fc, good)).sum()
            if bad: print(fj, 'wrong side faces removed', bad)
            v, f = compact(v, f[np.isin(fc, good)]); v, f = drop_small(v, f)
        v, f = orient(v, f)
        if side and len(f) < 3000: v, f = loop_subdiv(v, f)
        if v[:, 2].min() < c7[2] + CUT_Y * 1000 or abs(v[:, 0]).max() > 150: v, f = clip(v, f, True, c7)
        if len(f): ms.append((v, f))
    v, f = merge(ms)
    v, f = decimate(v, f, target)
    return push_in(v, 1.2 if side else 2.5), f

for m, names in MUS.items():
    for S, w, s in (('L', 'left', 1), ('R', 'right', -1)):
        nodes[f'{m}_{S}'] = part([x for n in names for x in ids('isa', n.format(w))], 11000, s)
skull = [x for x in ids('partof', 'skull') if int(x[1][2:]) > 2700]   # 안구 부품 제외
nodes['bones_head'] = part(skull + ids('isa', 'mandible') + ids('isa', 'tooth'), 40000)
nodes['bones_cervical'] = part(ids('isa', 'cervical vertebra') + ids('isa', 'intervertebral disk of cervical vertebra'), 20000)
tv = [x for k in 'first second third fourth fifth sixth seventh eighth ninth tenth'.split() for x in ids('isa', f'{k} thoracic vertebra')]
td = [x for x in ids('isa', 'intervertebral disk of thoracic vertebra')]
tors = tv + td + ids('isa', 'rib') + ids('isa', 'costal cartilage') + ids('partof', 'sternum')
for w in ('left', 'right'): tors += [x for b in ('clavicle', 'scapula', 'humerus') for x in ids('isa', f'{w} {b}')]
nodes['bones_torso'] = part(tors, 46000)

# 저장 ----------------------------------------------------------------
blob = bytearray(); views, accs, meshes, gn = [], [], [], []
def acc(a, comp, typ, target, mm=False):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target}); blob.extend(a.tobytes())
    d = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': typ}
    if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
    accs.append(d); return len(accs) - 1
rng = np.random.default_rng(7); samples = {}; mn, mx = [], []
for name, (v, f) in nodes.items():
    p = world(v); n = normals(p, f).astype('<f4'); q = p.astype('<f4'); mn.append(p.min(0)); mx.append(p.max(0))
    small = len(q) < 65535
    pr = {'attributes': {'POSITION': acc(q, 5126, 'VEC3', 34962, True), 'NORMAL': acc(n, 5126, 'VEC3', 34962)},
          'indices': acc(f.astype('<u2' if small else '<u4').ravel(), 5123 if small else 5125, 'SCALAR', 34963), 'material': 0 if name == 'skin' else 2 if name[:5] == 'bones' else 1}
    meshes.append({'name': name, 'primitives': [pr]}); gn.append({'name': name, 'mesh': len(meshes) - 1})
    if name != 'skin' and name[:5] != 'bones':   # 면적 비례로 뽑은 뒤 고르게 200개
        ar = np.linalg.norm(np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]), axis=1)
        t = rng.choice(len(f), 2500, p=ar / ar.sum()); r = np.sqrt(rng.random((2500, 1))); u = rng.random((2500, 1))
        c = p[f[t, 0]] * (1 - r) + p[f[t, 1]] * r * (1 - u) + p[f[t, 2]] * r * u
        sel = [0]; dd = np.linalg.norm(c - c[0], axis=1)
        while len(sel) < 200: k = int(dd.argmax()); sel.append(k); dd = np.minimum(dd, np.linalg.norm(c - c[k], axis=1))
        samples[name] = c[sel].round(4).tolist()
    print(f'NODE {name} v={len(v)} f={len(f)}', p.min(0).round(3), p.max(0).round(3))
mat = lambda n, c: {'name': n, 'pbrMetallicRoughness': {'baseColorFactor': c + [1], 'metallicFactor': 0, 'roughnessFactor': .75}, 'doubleSided': True}
while len(blob) % 4: blob.append(0)
g = {'asset': {'version': '2.0', 'generator': 'body-map-3d build_model.py', 'copyright': 'BodyParts3D, (c) The Database Center for Life Science, CC BY 4.0. Extracted, clipped, simplified.'},
     'scene': 0, 'scenes': [{'nodes': list(range(len(gn)))}], 'nodes': gn, 'meshes': meshes, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
     'materials': [mat('skin', [.80, .62, .52]), mat('muscle', [.62, .20, .17]), mat('bone', [.87, .83, .72])]}
j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
os.makedirs(OUT, exist_ok=True)
with open(f'{OUT}/body.glb', 'wb') as h:
    h.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
meta = {'pivotLow': [0, 0, 0], 'pivotHigh': world(c0[None])[0].round(4).tolist(),
        'bounds': {'min': np.min(mn, axis=0).round(4).tolist(), 'max': np.max(mx, axis=0).round(4).tolist()}, 'samples': samples}
json.dump(meta, open(f'{OUT}/meta.json', 'w'), separators=(',', ':'))
print('C7 raw', c7, 'pivotHigh', meta['pivotHigh'], meta['bounds'], 'bytes', os.path.getsize(f'{OUT}/body.glb'))
