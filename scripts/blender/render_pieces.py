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


# Materiales, cielo, luces y franjas de reflejo compartidos con la escena de Blender abierta.
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import epic_look as look

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
sc = bpy.context.scene

# --- Materiales: laca con degradado y vetas, peana oscura con filo plateado ---
felt = look.base_material()
body_mats = {cname: look.body_material("Laca_" + cname, hx) for cname, hx in COLORS.items()}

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


# --- Luz y reflejos como la presentación original: cielo en degradado, clave cálida,
# contraluz del color del reino + contraluz blanco, franjas emisivas y suelo del color del reino ---
look.world_gradient(sc)
rims = look.lights(sc)
look.softboxes(sc, "#d64545")
rim_color = bpy.data.objects["Contraluz_izq"].data
glow_emission = bpy.data.materials["Suelo_reino"].node_tree.nodes["Emission"]
look.color_management(sc)
sc.eevee.use_raytracing = True
sc.render.engine = "BLENDER_EEVEE"
sc.eevee.taa_render_samples = 64
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = SIZE
sc.render.image_settings.file_format = "WEBP"
sc.render.image_settings.color_mode = "RGBA"
sc.render.image_settings.quality = 88

for t, (meshes, origin, minz) in groups.items():
    if ONLY and t != ONLY:
        continue
    for m in meshes:
        m.hide_render = False
    # Centrar: base de la pieza abajo del encuadre con un pequeño margen.
    target = Vector((origin.x, origin.y, minz + ORTHO / 2 - 0.02))
    aim_camera(target)
    for cname, mat in body_mats.items():
        rim_color.color = look.hex_rgba(COLORS[cname])[:3]
        glow_emission.inputs[0].default_value = look.hex_rgba(COLORS[cname], 0.9)
        for m in meshes:
            is_base = m.dimensions.z < 0.03
            m.data.materials.clear()
            m.data.materials.append(felt if is_base else mat)
        sc.render.filepath = f"{OUT}/{cname}-{t}.webp"
        bpy.ops.render.render(write_still=True)
        print("RENDERED", sc.render.filepath)
    for m in meshes:
        m.hide_render = True
