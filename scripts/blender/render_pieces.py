# Renderiza las piezas de chess.glb como sprites con fondo transparente, una por
# tipo y color de jugador, para usarlas en el tablero (public/pieces/<color>-<tipo>.webp).
#
# blender -b --factory-startup --python scripts/blender/render_pieces.py -- chess.glb public/pieces [solo_tipo]
import bpy, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = argv[0], argv[1]
ONLY = argv[2] if len(argv) > 2 else None

# Pieza del GLB que usamos para cada tipo (ejército de la fila y=-0.43, identificado con contact_sheet.py).
PIECES = {
    "K": "pCylinder1",   # rey: la de la espada
    "Q": "pCylinder15",  # dama: la de la corona almenada
    "R": "pCylinder29",
    "B": "pCylinder27",
    "N": "pCylinder28",
    "P": "pCylinder36",
}
# Mismos colores que PLAYER_COLORS en lib/chess4.ts.
COLORS = {"red": "#d64545", "blue": "#3b6fd6", "yellow": "#d6b21f", "green": "#2f9e5a"}
SIZE = 256
ORTHO = 0.31  # misma escala para todas las piezas: se conservan las alturas relativas


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h, mul=1.0):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) * mul for i in (0, 2, 4)) + (1.0,)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
sc = bpy.context.scene

# --- Materiales ---
def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes["Principled BSDF"]

felt, fb = principled("gold_base")  # peana dorada, común a los cuatro reinos
fb.inputs["Base Color"].default_value = hex_rgba("#c29a5b")
fb.inputs["Metallic"].default_value = 1.0
fb.inputs["Roughness"].default_value = 0.3

body_mats = {}
for cname, hx in COLORS.items():
    m, b = principled("body_" + cname)
    b.inputs["Base Color"].default_value = hex_rgba(hx)
    b.inputs["Roughness"].default_value = 0.32
    b.inputs["Coat Weight"].default_value = 0.6
    b.inputs["Coat Roughness"].default_value = 0.08
    body_mats[cname] = m

# --- Separar las piezas elegidas y llevarlas al origen ---
groups = {}
for t, empty_name in PIECES.items():
    empty = bpy.data.objects[empty_name]
    meshes = [c for c in empty.children if c.type == "MESH"]
    # Centro real de la base (el origen del empty no siempre coincide con la pieza).
    base = min(meshes, key=lambda c: c.dimensions.z)
    pts = [base.matrix_world @ Vector(v) for v in base.bound_box]
    origin = Vector((sum(p.x for p in pts) / 8, sum(p.y for p in pts) / 8, 0))
    minz = min((c.matrix_world @ Vector(v)).z for c in meshes for v in c.bound_box)
    groups[t] = (meshes, origin, minz)

for o in bpy.data.objects:
    if o.type == "MESH":
        o.hide_render = True

# --- Cámara: vista 3/4 un poco elevada, como se mira un tablero ---
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = ORTHO
sc.camera = cam
AZ, EL, DIST = math.radians(-28), math.radians(16), 3.0


def aim_camera(target):
    direction = Vector((math.sin(AZ) * math.cos(EL), -math.cos(AZ) * math.cos(EL), math.sin(EL)))
    cam.location = target + direction * DIST
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()


# --- Luces: clave cálida, relleno frío y contraluz dorado para el brillo épico ---
def light(name, kind, energy, loc, size=1.0, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = color
    if kind == "AREA":
        d.size = size
    o = bpy.data.objects.new(name, d)
    o.location = loc
    sc.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 0.12)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o

light("key", "AREA", 60, (-1.2, -1.6, 1.6), 1.2, (1.0, 0.92, 0.8))
light("fill", "AREA", 18, (1.6, -1.0, 0.6), 2.0, (0.75, 0.82, 1.0))
light("rim", "AREA", 90, (0.6, 1.4, 1.0), 0.8, (1.0, 0.85, 0.55))

sc.world = bpy.data.worlds.new("w")
sc.world.color = (0.02, 0.025, 0.04)
sc.render.engine = "BLENDER_EEVEE"
sc.eevee.taa_render_samples = 64
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = SIZE
sc.render.image_settings.file_format = "WEBP"
sc.render.image_settings.color_mode = "RGBA"
sc.render.image_settings.quality = 88
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"

for t, (meshes, origin, minz) in groups.items():
    if ONLY and t != ONLY:
        continue
    for m in meshes:
        m.hide_render = False
    # Centrar: base de la pieza abajo del encuadre con un pequeño margen.
    target = Vector((origin.x, origin.y, minz + ORTHO / 2 - 0.02))
    aim_camera(target)
    for cname, mat in body_mats.items():
        for m in meshes:
            is_base = m.dimensions.z < 0.03
            m.data.materials.clear()
            m.data.materials.append(felt if is_base else mat)
        sc.render.filepath = f"{OUT}/{cname}-{t}.webp"
        bpy.ops.render.render(write_still=True)
        print("RENDERED", sc.render.filepath)
    for m in meshes:
        m.hide_render = True
