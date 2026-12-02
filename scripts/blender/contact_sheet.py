# Vista rápida de un ejército del GLB para identificar cada pieza.
# blender -b --factory-startup --python contact_sheet.py -- chess.glb salida.png
import bpy, sys, math

argv = sys.argv[sys.argv.index("--") + 1:]
glb, out = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
sc = bpy.context.scene
for o in bpy.data.objects:
    if o.type != "MESH":
        continue
    x, y = o.matrix_world.translation.x, o.matrix_world.translation.y
    show = abs(y + 0.43) < 0.03 or (abs(y + 0.31) < 0.03 and abs(x + 0.45) < 0.03)
    o.hide_render = not show
    if show:
        print("SHOW %s x=%.2f y=%.2f h=%.3f mat=%s" % (o.name, x, y, o.dimensions.z, o.data.materials[0].name))
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.1
cam.location = (0, -3, 0.25)
cam.rotation_euler = (math.radians(90), 0, 0)
sc.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 4
sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
sc.collection.objects.link(sun)
sc.world = bpy.data.worlds.new("w")
sc.world.color = (0.3, 0.3, 0.3)
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x, sc.render.resolution_y = 1400, 500
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
