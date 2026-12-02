# Exporta las 6 piezas de chess.glb a un GLB ligero para el tablero 3D de la web
# (public/models/pieces.glb). Un objeto por tipo (K, Q, R, B, N, P), centrado en su base,
# con dos materiales: "body" (se tiñe con el color de cada jugador en el juego) y "base" (peana).
#
# blender -b --factory-startup --python scripts/blender/export_pieces_glb.py -- chess.glb public/models/pieces.glb
import bpy, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = argv[0], argv[1]
PIECES = {"K": "pCylinder1", "Q": "pCylinder15", "R": "pCylinder29", "B": "pCylinder27", "N": "pCylinder28", "P": "pCylinder36"}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
body = bpy.data.materials.new("body")
base = bpy.data.materials.new("base")

keep = []
for t, name in PIECES.items():
    empty = bpy.data.objects[name]
    meshes = [c for c in empty.children if c.type == "MESH"]
    basem = min(meshes, key=lambda c: c.dimensions.z)
    copies = []
    for m in meshes:
        c = m.copy(); c.data = m.data.copy(); bpy.context.scene.collection.objects.link(c)
        c.parent = None; c.matrix_world = m.matrix_world.copy()
        c.data.materials.clear(); c.data.materials.append(base if m == basem else body)
        for p in c.data.polygons: p.material_index = 0
        copies.append(c)
    bpy.ops.object.select_all(action="DESELECT")
    for c in copies: c.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = t
    ws = [o.matrix_world @ Vector(v) for v in o.bound_box]
    bpts = [Vector(v) for v in basem.bound_box]
    cx = sum((basem.matrix_world @ p).x for p in bpts) / 8
    cy = sum((basem.matrix_world @ p).y for p in bpts) / 8
    minz = min(p.z for p in ws)
    for v in o.data.vertices:
        v.co.x -= cx; v.co.y -= cy; v.co.z -= minz
    # limpieza ligera
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_auto_smooth(angle=0.6) if hasattr(bpy.ops.object, "shade_auto_smooth") else None
    o.location = (0, 0, 0)
    keep.append(o)
    print(t, "tris", sum(len(p.vertices) - 2 for p in o.data.polygons), "h", max(p.z for p in ws) - minz, "w", o.dimensions.x)

for ob in list(bpy.data.objects):
    if ob not in keep: bpy.data.objects.remove(ob, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True, export_yup=True, export_texcoords=False, export_materials="EXPORT")
