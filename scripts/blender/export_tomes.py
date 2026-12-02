# Prepara "Book Set" de Daemon (CC BY 4.0, Sketchfab) para el tablero 3D: cuatro tomos (Knight, Warlock,
# Arcanist, Blacksmith) con su hechizo animado, uno por reino. Texturas a 512 px en WebP.
# Además renderiza una vista previa para revisarla (regla: mirar el resultado tras cada paso).
#
# blender -b --factory-startup --python scripts/blender/export_tomes.py -- origen.glb public/models/tomes.glb [preview.png]
import bpy, sys, os, math
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = args[:2]
PREVIEW = args[2] if len(args) > 2 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for img in bpy.data.images:
    if img.size[0] > 512:
        img.scale(512, 512)

info = {o.name: [round(v, 2) for v in o.dimensions] for o in sc.objects if o.type == "MESH"}
print("MESHES", info)
act = [a for a in bpy.data.actions]
print("ACTIONS", [(a.name, tuple(a.frame_range)) for a in act])

if PREVIEW:
    mins = Vector((1e9,) * 3); maxs = Vector((-1e9,) * 3)
    for o in sc.objects:
        if o.type == "MESH":
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c)
                mins = Vector(map(min, mins, w)); maxs = Vector(map(max, maxs, w))
    center = (mins + maxs) / 2
    size = (maxs - mins).length
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.location = center + Vector((0, -size * 1.1, size * 0.55))
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3
    sun.rotation_euler = (math.radians(50), 0, math.radians(30)); sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("w"); w.color = (0.02, 0.02, 0.03); sc.world = w
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    if act:
        sc.frame_set(int(sum(act[0].frame_range) / 2))
    sc.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_animations=True,
                          export_image_format="WEBP", export_image_quality=85, export_yup=True)
print("EXPORTED", OUT, os.path.getsize(OUT))
