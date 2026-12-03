# Prepara el efecto "Megumin explosion | VFX test 1" de oxterium (CC BY 4.0, Sketchfab) para el juego:
# texturas a 512 px en WebP y misma animación (200 fotogramas a 24 fps: círculo mágico que se carga,
# columna de explosión y disipación). Sale public/models/explosion.glb (~0,6 MB en vez de 5 MB).
#
# blender -b --factory-startup --python scripts/blender/export_explosion.py -- origen.glb public/models/explosion.glb
import bpy, sys, os

SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for img in bpy.data.images:
    if img.size[0] > 512:
        img.scale(512, 512)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_animations=True,
    export_image_format="WEBP",
    export_image_quality=85,
    export_yup=True,
)
print("EXPORTED", OUT, os.path.getsize(OUT))
