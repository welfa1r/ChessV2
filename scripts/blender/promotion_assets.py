# Recursos de la coronación "premium" (arte propio) → public/models/promotion.glb
#
#   Circulo : plano 2×2 con un círculo rúnico de coronación (textura generada aquí, blanco + alfa; el juego lo tiñe).
#   Cinta   : cinta helicoidal (3 vueltas) con textura de energía en vetas, para envolver la pieza mientras se transforma.
#   Corona  : corona de oro (aro + 8 puntas con perlas) que baja sobre la nueva pieza y estalla en chispas.
#
# Funciona en el Blender abierto (crea la escena "Chess2_Coronacion" para verla) o en segundo plano:
#   blender -b --factory-startup --python scripts/blender/promotion_assets.py -- public/models/promotion.glb
import bpy, bmesh, math, os, sys, random
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else globals()["OUT"]
random.seed(9)
rng = np.random.default_rng(9)

# ---------------------------------------------------------------- texturas
def segs_mask(xx, yy, segs, width):
    """Máscara suave de una lista de segmentos (x0,y0,x1,y1) en coordenadas -1..1."""
    m = np.zeros_like(xx)
    for x0, y0, x1, y1 in segs:
        dx, dy = x1 - x0, y1 - y0
        l2 = dx * dx + dy * dy + 1e-9
        t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / l2, 0, 1)
        d = np.hypot(xx - (x0 + t * dx), yy - (y0 + t * dy))
        m = np.maximum(m, np.clip(1 - d / width, 0, 1))
    return m


def rune_texture(size=1024):
    lin = np.linspace(-1, 1, size, dtype=np.float32)
    xx, yy = np.meshgrid(lin, -lin)
    r = np.hypot(xx, yy)
    a = np.arctan2(yy, xx)
    ring = lambda R, w: np.clip(1 - np.abs(r - R) / w, 0, 1)
    m = np.maximum.reduce([ring(0.96, 0.012), ring(0.90, 0.006), ring(0.62, 0.008), ring(0.56, 0.004), ring(0.22, 0.01)])
    # marcas de reloj entre 0.90 y 0.96
    tick = (np.abs(((a / (2 * np.pi) * 96) % 1) - 0.5) > 0.44) & (r > 0.905) & (r < 0.955)
    m = np.maximum(m, tick.astype(np.float32) * 0.85)
    # runas: 32 glifos de trazos rectos en la banda 0.66–0.86
    segs = []
    shapes = [
        [(0, -1, 0, 1), (0, 0, 0.6, 0.6)],
        [(-0.5, -1, 0.5, 1), (0.5, -1, -0.5, 1)],
        [(0, -1, 0, 1), (-0.6, 0.4, 0.6, 0.4)],
        [(-0.5, 1, 0.5, 1), (0.5, 1, 0, -1), (0, -1, -0.5, 1)],
        [(0, -1, 0, 1), (0, 1, 0.6, 0.3), (0, 0.2, 0.6, -0.5)],
        [(-0.6, -1, -0.6, 1), (0.6, -1, 0.6, 1), (-0.6, 0, 0.6, 0)],
        [(0, -1, 0, 1), (-0.6, -0.2, 0, 0.5), (0.6, -0.2, 0, 0.5)],
        [(-0.6, 1, 0.6, 1), (0, 1, 0, -1), (-0.6, -1, 0.6, -1)],
    ]
    for i in range(32):
        ang = 2 * math.pi * i / 32 + math.pi / 32
        c, s = math.cos(ang), math.sin(ang)
        cx, cy = 0.76 * c, 0.76 * s
        sc = 0.045
        for (x0, y0, x1, y1) in random.choice(shapes):
            # glifo orientado hacia el centro: "arriba" del glifo = radial
            def T(x, y):
                return cx + (x * -s + y * c) * sc, cy + (x * c + y * s) * sc
            segs.append((*T(x0, y0), *T(x1, y1)))
    # estrella de 8 puntas (dos cuadrados) y corona estilizada en el centro
    for k in range(2):
        pts = [(0.56 * math.cos(math.pi / 4 * j * 2 + k * math.pi / 4), 0.56 * math.sin(math.pi / 4 * j * 2 + k * math.pi / 4)) for j in range(4)]
        segs += [(*pts[j], *pts[(j + 1) % 4]) for j in range(4)]
    crown = [(-0.14, -0.06, 0.14, -0.06), (-0.14, -0.06, -0.16, 0.08), (-0.16, 0.08, -0.07, 0.0), (-0.07, 0.0, 0, 0.12),
             (0, 0.12, 0.07, 0.0), (0.07, 0.0, 0.16, 0.08), (0.16, 0.08, 0.14, -0.06)]
    segs += crown
    m = np.maximum(m, segs_mask(xx, yy, segs, 0.007))
    # halo suave dentro del anillo exterior
    halo = np.clip(1 - np.abs(r - 0.93) / 0.08, 0, 1) ** 2 * 0.25
    alpha = np.clip(np.maximum(m, halo), 0, 1) * (r < 0.99)
    # Blanco premultiplicado: el color también lleva la forma (al sumar luz, el negro no se ve aunque se pierda el alfa).
    img = np.ones((size, size, 4), dtype=np.float32)
    img[..., 0] = img[..., 1] = img[..., 2] = alpha
    img[..., 3] = alpha
    return img[::-1]  # Blender guarda las filas de abajo arriba


def energy_texture(w=128, h=1024):
    u = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    edge = np.clip(np.sin(np.pi * u), 0, 1) ** 1.5  # más fuerte en el centro de la cinta
    streaks = np.zeros((h, w), dtype=np.float32)
    for _ in range(14):
        c = rng.uniform(0.15, 0.85); f = rng.uniform(2, 7); ph = rng.uniform(0, 6.28)
        streaks += np.exp(-((u - c - 0.04 * np.sin(v * f * 6.28 + ph)) / 0.03) ** 2) * rng.uniform(0.3, 1)
    fade = np.clip(v * 6, 0, 1) * np.clip((1 - v) * 3, 0, 1)  # punta inferior suave, cola larga arriba
    a = np.clip((0.25 * edge + streaks * 0.5) * edge * fade, 0, 1)
    img = np.ones((h, w, 4), dtype=np.float32)
    img[..., 0] = img[..., 1] = img[..., 2] = a
    img[..., 3] = a
    return img


def to_image(name, arr):
    h, w = arr.shape[:2]
    im = bpy.data.images.get(name)
    if im:
        bpy.data.images.remove(im)
    im = bpy.data.images.new(name, w, h, alpha=True)
    im.pixels.foreach_set(arr.ravel())
    im.pack()
    return im


# ---------------------------------------------------------------- escena
old = bpy.data.scenes.get("Chess2_Coronacion")
if old:
    for o in list(old.objects):
        if len(o.users_scene) == 1:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(old)
if bpy.app.background:
    sc = bpy.context.scene  # en segundo plano basta la escena vacía de fábrica
else:
    sc = bpy.data.scenes.new("Chess2_Coronacion")
    bpy.context.window.scene = sc
# Exportar solo en segundo plano: seleccionar objetos de otra escena en un Blender abierto lo ha llegado a cerrar.
EXPORT = bpy.app.background


def unlit(name, img):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    try:
        m.surface_render_method = "BLENDED"
    except Exception:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img
    em = nt.nodes.new("ShaderNodeEmission"); em.inputs[1].default_value = 2.0
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tex.outputs["Color"], em.inputs[0])
    nt.links.new(tex.outputs["Alpha"], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m


def obj(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    return o


rune = to_image("tex_runas", rune_texture())
energy = to_image("tex_energia", energy_texture())

# Círculo rúnico (plano en el suelo, Z arriba en Blender)
bm = bmesh.new()
uv = bm.loops.layers.uv.new()
vs = [bm.verts.new(p) for p in [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)]]
f = bm.faces.new(vs)
for loop, (u, v) in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
    loop[uv].uv = (u, v)
circle = obj("Circulo", bm, unlit("mat_runas", rune))

# Cinta helicoidal: 3 vueltas, sube 3 unidades y se estrecha
bm = bmesh.new()
uv = bm.loops.layers.uv.new()
N, turns, H = 180, 3.0, 3.0
rows = []
for i in range(N + 1):
    t = i / N
    ang = t * turns * 2 * math.pi
    R = 0.62 - 0.25 * t
    w = 0.09 * (1 - 0.6 * t)
    z = t * H
    c, s = math.cos(ang), math.sin(ang)
    rows.append((bm.verts.new((c * R, s * R, z - w)), bm.verts.new((c * R, s * R, z + w)), t))
for i in range(N):
    a0, a1, t0 = rows[i]; b0, b1, t1 = rows[i + 1]
    f = bm.faces.new((a0, b0, b1, a1))
    for loop, (u, v) in zip(f.loops, [(0, t0), (0, t1), (1, t1), (1, t0)]):
        loop[uv].uv = (u, v)
ribbon = obj("Cinta", bm, unlit("mat_energia", energy))

# Corona de oro
gold = bpy.data.materials.new("oro_corona")
try:
    gold.use_nodes = True
except Exception:
    pass
b = next(n for n in gold.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
b.inputs["Base Color"].default_value = (1.0, 0.72, 0.28, 1)
b.inputs["Metallic"].default_value = 1.0
b.inputs["Roughness"].default_value = 0.22
b.inputs["Coat Weight"].default_value = 0.5
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=False, segments=48, radius1=0.42, radius2=0.46, depth=0.16)
bmesh.ops.translate(bm, vec=(0, 0, 0.08), verts=bm.verts)
inner = bmesh.ops.create_cone(bm, cap_ends=False, segments=48, radius1=0.38, radius2=0.42, depth=0.16)
bmesh.ops.translate(bm, vec=(0, 0, 0.08), verts=inner["verts"])
bmesh.ops.reverse_faces(bm, faces=list({f for v in inner["verts"] for f in v.link_faces}))
for k in range(8):
    ang = 2 * math.pi * k / 8
    c, s = math.cos(ang), math.sin(ang)
    spike = bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=0.07, radius2=0.0, depth=0.24)
    bmesh.ops.translate(bm, vec=(c * 0.44, s * 0.44, 0.16 + 0.12), verts=spike["verts"])
    pearl = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.035)
    bmesh.ops.translate(bm, vec=(c * 0.44, s * 0.44, 0.42), verts=pearl["verts"])
crown = obj("Corona", bm, gold)
for p in crown.data.polygons:
    p.use_smooth = True

# Colocación solo para verlo en el visor (se exporta cada objeto en su origen)
circle.location = (0, 0, 0.01)
ribbon.location = (0, 0, 0)
crown.location = (0, 0, 2.2)
if not bpy.app.background:
    cam = bpy.data.objects.new("CAM_Coronacion", bpy.data.cameras.new("CAM_Coronacion"))
    sc.collection.objects.link(cam)
    cam.location = (3.2, -4.2, 3.2)
    from mathutils import Vector
    cam.rotation_euler = (Vector((0, 0, 1.1)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    w = bpy.data.worlds.new("Noche_Coronacion"); w.color = (0.01, 0.012, 0.02); sc.world = w
    sc.render.engine = "BLENDER_EEVEE"

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
locs = {o: o.location.copy() for o in (circle, ribbon, crown)}
for o in locs:
    o.location = (0, 0, 0)
if EXPORT:
  for o in sc.objects:
    o.select_set(o in locs)
  bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True,
                              export_image_format="WEBP", export_image_quality=90, export_animations=False)
  print("EXPORTED", OUT, os.path.getsize(OUT))
for o, l in locs.items():
    o.location = l
