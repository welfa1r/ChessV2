# Efectos para las cinemáticas encadenadas (arte propio). Genera tiras de fotogramas en blanco
# con transparencia; el CSS las usa como máscara y las tiñe con el color de cada jugador.
#
#   public/fx/rays-sheet.webp    rayos radiales que salen del centro (16 fotogramas)
#   public/fx/shards-sheet.webp  esquirlas que saltan y caen (16 fotogramas)
#   public/fx/cracks-sheet.webp  grietas que crecen desde el centro (10 fotogramas)
#
# Se puede ejecutar dentro de un Blender abierto (crea las escenas VFX_* y deja la última a la vista)
# o en segundo plano:
#   blender -b --factory-startup --python scripts/blender/render_vfx.py -- public/fx
import bpy, bmesh, math, random, os, sys, tempfile
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else globals().get("VFX_OUT", "public/fx")


def emissive(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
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
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs[0].default_value = (1, 1, 1, 1)
    em.inputs[1].default_value = 1.0
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader"); mix.name = "MIX"
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m


def new_scene(name, res):
    old = bpy.data.scenes.get(name)
    if old:
        bpy.data.scenes.remove(old)
    sc = bpy.data.scenes.new(name)
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    w = bpy.data.worlds.new(name + "_mundo"); w.color = (0, 0, 0); sc.world = w
    cam = bpy.data.objects.new(name + "_cam", bpy.data.cameras.new(name + "_cam"))
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.0
    cam.location = (0, 0, 5); sc.collection.objects.link(cam); sc.camera = cam
    if not bpy.app.background:
        bpy.context.window.scene = sc
    return sc


def mesh_obj(sc, name, mat):
    me = bpy.data.meshes.new(name)
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    return o


def set_mesh(o, build):
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def set_alpha(mat, a):
    mat.node_tree.nodes["MIX"].inputs[0].default_value = max(0.0, min(1.0, a))


def quad(bm, a, b, wa, wb):
    """Franja de a a b con anchos wa (en a) y wb (en b)."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    l = math.hypot(dx, dy) or 1e-6
    nx, ny = -dy / l, dx / l
    v = [bm.verts.new((a[0] + nx * wa, a[1] + ny * wa, 0)), bm.verts.new((b[0] + nx * wb, b[1] + ny * wb, 0)),
         bm.verts.new((b[0] - nx * wb, b[1] - ny * wb, 0)), bm.verts.new((a[0] - nx * wa, a[1] - ny * wa, 0))]
    bm.faces.new(v)


def render_strip(sc, frames, update, path):
    """Renderiza cada fotograma con update(f, t) y los junta en una tira horizontal .webp."""
    res = sc.render.resolution_x
    tmp = tempfile.mkdtemp()
    strip = np.zeros((res, res * frames, 4), dtype=np.float32)
    for f in range(frames):
        t = f / (frames - 1)
        update(f, t)
        sc.render.filepath = os.path.join(tmp, f"f{f:03d}.png")
        with bpy.context.temp_override(scene=sc):
            bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(sc.render.filepath)
        px = np.array(img.pixels[:], dtype=np.float32).reshape(res, res, 4)
        strip[:, f * res:(f + 1) * res] = px
        bpy.data.images.remove(img)
    out = bpy.data.images.new(os.path.basename(path), res * frames, res, alpha=True)
    out.pixels.foreach_set(strip.ravel())
    out.filepath_raw = path
    out.file_format = "WEBP"
    sc.render.image_settings.file_format = "WEBP"
    sc.render.image_settings.quality = 82
    out.save_render(path, scene=sc)
    bpy.data.images.remove(out)
    print("SHEET", path, frames, "fotogramas")


# ---------- Rayos radiales (líneas de velocidad del estallido) ----------
def rays(path, frames=16, res=384, n=46):
    random.seed(11)
    sc = new_scene("VFX_Rayos", res)
    mat = emissive("VFX_Rayos_mat")
    o = mesh_obj(sc, "Rayos", mat)
    spec = [(2 * math.pi * i / n + random.uniform(-0.06, 0.06), random.uniform(0.35, 0.75),
             random.uniform(0.006, 0.016), random.uniform(0.0, 0.25)) for i in range(n)]

    def update(f, t):
        def build(bm):
            for ang, length, w, delay in spec:
                k = max(0.0, min(1.0, (t - delay * 0.5) / (1 - delay * 0.5)))
                if k <= 0:
                    continue
                head = 0.18 + 0.85 * (1 - (1 - k) ** 2)          # sale rápido y frena
                tail = max(0.16, head - length * (1 - k) ** 0.7)  # la cola se recoge al final
                if head - tail < 0.01:
                    continue
                c, s = math.cos(ang), math.sin(ang)
                quad(bm, (c * tail, s * tail), (c * head, s * head), w * 0.25, w * (1 - 0.5 * k))
        set_mesh(o, build)
        set_alpha(mat, 1.0 if t < 0.55 else (1 - (t - 0.55) / 0.45) ** 1.3)

    render_strip(sc, frames, update, path)


# ---------- Esquirlas que saltan desde la pieza y caen ----------
def shards(path, frames=16, res=320, n=34):
    random.seed(5)
    sc = new_scene("VFX_Esquirlas", res)
    mat = emissive("VFX_Esquirlas_mat")
    o = mesh_obj(sc, "Esquirlas", mat)
    spec = []
    for _ in range(n):
        ang = random.uniform(0, 2 * math.pi)
        spec.append(dict(x=random.uniform(-0.12, 0.12), y=random.uniform(-0.25, 0.2),
                         vx=math.cos(ang) * random.uniform(0.6, 1.3), vy=math.sin(ang) * random.uniform(0.6, 1.3) + 0.35,
                         size=random.uniform(0.03, 0.085), rot=random.uniform(0, 6.3), spin=random.uniform(-9, 9),
                         shape=[(random.uniform(0.6, 1.0), a) for a in (0, 2.1 + random.uniform(-0.4, 0.4), 4.2 + random.uniform(-0.4, 0.4))]))

    def update(f, t):
        def build(bm):
            for s in spec:
                x = s["x"] + s["vx"] * t * 0.75
                y = s["y"] + s["vy"] * t * 0.75 - 0.9 * t * t        # gravedad
                size = s["size"] * (1 - 0.6 * t)
                r = s["rot"] + s["spin"] * t
                vs = [bm.verts.new((x + math.cos(r + a) * size * k, y + math.sin(r + a) * size * k, 0)) for k, a in s["shape"]]
                bm.faces.new(vs)
        set_mesh(o, build)
        set_alpha(mat, 1.0 if t < 0.5 else (1 - (t - 0.5) / 0.5))

    render_strip(sc, frames, update, path)


# ---------- Grietas que crecen desde el centro ----------
def cracks(path, frames=10, res=320):
    random.seed(3)
    sc = new_scene("VFX_Grietas", res)
    mat = emissive("VFX_Grietas_mat")
    o = mesh_obj(sc, "Grietas", mat)
    segs = []  # (a, b, ancho, orden 0..1)

    def branch(p, ang, length, width, order, depth):
        steps = 6
        for i in range(steps):
            ang += random.uniform(-0.45, 0.45)
            q = (p[0] + math.cos(ang) * length / steps, p[1] + math.sin(ang) * length / steps)
            segs.append((p, q, width * (1 - i / steps * 0.6), order + i / steps * (1 - order) * 0.8))
            if depth < 2 and random.random() < 0.3:
                branch(q, ang + random.choice((-1, 1)) * random.uniform(0.5, 1.0), length * 0.45, width * 0.6,
                       order + i / steps * 0.5, depth + 1)
            p = q

    for i in range(7):
        branch((0, 0), 2 * math.pi * i / 7 + random.uniform(-0.3, 0.3), random.uniform(0.55, 0.85), 0.018, 0.0, 0)

    def update(f, t):
        reveal = 0.08 + 0.92 * t
        def build(bm):
            for a, b, w, order in segs:
                if order <= reveal:
                    quad(bm, a, b, w, w * 0.8)
        set_mesh(o, build)
        set_alpha(mat, 1.0)

    render_strip(sc, frames, update, path)


os.makedirs(OUT, exist_ok=True)
rays(os.path.join(OUT, "rays-sheet.webp"))
shards(os.path.join(OUT, "shards-sheet.webp"))
cracks(os.path.join(OUT, "cracks-sheet.webp"))
