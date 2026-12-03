import bpy, sys
argv = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=argv[0])
for o in bpy.data.objects:
    d = o.dimensions
    mats = [m.name for m in getattr(o.data, "materials", [])] if o.data else []
    print("OBJ", o.name, o.type, "parent=", o.parent.name if o.parent else None,
          "loc=(%.2f,%.2f,%.2f)" % tuple(o.matrix_world.translation),
          "dim=(%.3f,%.3f,%.3f)" % tuple(d),
          "verts=", len(o.data.vertices) if o.type == "MESH" else 0, "mats=", mats)
