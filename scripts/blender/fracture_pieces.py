# Pre-fractura de las piezas para las capturas del tablero 3D (public/models/shards.glb).
# Sigue la skill physics-sim (arjun988/blender-skills), "Destruction Pipeline":
#   1. Pre-cortar esquirlas (fractura por celdas de Voronoi, sólidas y cerradas)
#   2. Escala aplicada, número de esquirlas acotado (MUST NOT: "unbounded shard counts")
#   3. Para juego: la física se hace en el motor (aquí three.js), no en Blender
# Cada esquirla es un objeto <tipo>_<nn> con su centro como origen y tres materiales:
# "body" (laca del jugador), "base" (peana) e "inner" (cara de corte: brilla al romperse).
#
# blender -b --factory-startup --python scripts/blender/fracture_pieces.py -- public/models/pieces.glb public/models/shards.glb
import bpy, bmesh, sys, random
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = argv[0], argv[1]
CELLS = {"Q": 26, "K": 22, "R": 20, "B": 16, "N": 16, "P": 10}
random.seed(42)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
inner = bpy.data.materials.new("inner")
keep = []

for t, n in CELLS.items():
    src = bpy.data.objects.get(t)
    if src is None:
        continue
    # La pieza puede venir como objeto con hijos (una primitiva por material): unirla.
    meshes = [o for o in [src] + list(src.children_recursive) if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    piece = bpy.context.view_layer.objects.active
    piece.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mats = [s.material for s in piece.material_slots]
    piece.data.materials.append(inner)
    inner_idx = len(piece.data.materials) - 1

    bb = [Vector(v) for v in piece.bound_box]
    lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    # Semillas repartidas por el volumen, más densas arriba (la corona se hace añicos)
    seeds = []
    for _ in range(n):
        u = random.random() ** 0.8
        seeds.append(Vector((lo.x + random.random() * (hi.x - lo.x), lo.y + random.random() * (hi.y - lo.y), lo.z + (1 - u) * (hi.z - lo.z))))

    for i, s in enumerate(seeds):
        bm = bmesh.new()
        bm.from_mesh(piece.data)
        for j, o in enumerate(seeds):
            if i == j:
                continue
            mid = (s + o) / 2
            nrm = (o - s).normalized()
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=mid, plane_no=nrm, clear_outer=True)
            # tapar el corte: cara "inner"
            cut_edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
            if cut_edges:
                try:
                    f = bmesh.ops.edgeloop_fill(bm, edges=cut_edges)
                    for face in f.get("faces", []):
                        face.material_index = inner_idx
                except Exception:
                    pass
        if len(bm.faces) < 4:
            bm.free()
            continue
        me = bpy.data.meshes.new(f"{t}_{i:02d}")
        bm.to_mesh(me)
        bm.free()
        for m in piece.data.materials:
            me.materials.append(m)
        ob = bpy.data.objects.new(f"{t}_{i:02d}", me)
        bpy.context.scene.collection.objects.link(ob)
        # origen en el centro de la esquirla (para que gire sobre sí misma)
        c = sum((v.co for v in me.vertices), Vector()) / max(1, len(me.vertices))
        for v in me.vertices:
            v.co -= c
        ob.location = c
        keep.append(ob)
    print(t, "esquirlas", sum(1 for o in keep if o.name.startswith(t + "_")))

for ob in list(bpy.data.objects):
    if ob not in keep:
        bpy.data.objects.remove(ob, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True, export_yup=True, export_texcoords=False, export_materials="EXPORT")
