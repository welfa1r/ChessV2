"""Hornea en Blender las texturas del tablero 3D (todo procedural, sin imágenes externas).

Salida en public/textures/board/:
  marble_light.webp  mármol marfil con vetas grises y doradas (casillas claras)
  marble_dark.webp   nogal/obsidiana con vetas doradas (casillas oscuras)
  wood_frame.webp    madera lacada del marco, con filigrana dorada en el canal alfa (brilla con el turno)
  sigil.webp         sello rúnico del trono central (blanco sobre transparente, se tiñe en el juego)

Cada textura de casillas cubre el tablero entero (14x14), así cada casilla tiene su propio trozo de veta.

Uso:  blender -b -P scripts/blender/bake_board_textures.py -- [carpeta_salida] [tamaño]
      (o con el módulo bpy de Python:  python scripts/blender/bake_board_textures.py)
"""

import math
import os
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.abspath(argv[0]) if argv else os.path.join(ROOT, "public", "textures", "board")
SIZE = int(argv[1]) if len(argv) > 1 else 1024
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 1
    sc.cycles.bake_type = "EMIT"
    return sc


def plane_with(mat):
    bpy.ops.mesh.primitive_plane_add(size=2)
    ob = bpy.context.active_object
    ob.data.materials.append(mat)
    return ob


def bake(build, name, size=SIZE, alpha=False):
    reset()
    mat = build()
    ob = plane_with(mat)
    img = bpy.data.images.new(name, size, size, alpha=alpha, float_buffer=False)
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    mat.node_tree.nodes.active = tex
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="EMIT", margin=0)
    path = os.path.join(OUT, name + ".png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    print("ok", path)
    return path


def new_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(emit.outputs[0], out.inputs[0])
    return m, nt, emit


def ramp(nt, stops):
    r = nt.nodes.new("ShaderNodeValToRGB")
    els = r.color_ramp.elements
    while len(els) > len(stops):
        els.remove(els[-1])
    while len(els) < len(stops):
        els.new(0.5)
    for el, (pos, col) in zip(els, stops):
        el.position = pos
        el.color = (*col, 1.0)
    return r


def coord(nt, scale):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
    return mp


def marble(name, base_stops, vein_col, gold_amt, scale, seed):
    """Mármol: textura de ondas deformada con ruido → vetas finas, más un segundo juego dorado."""
    m, nt, emit = new_mat(name)
    mp = coord(nt, (scale, scale, scale))
    mp.inputs["Location"].default_value = (seed, seed * 0.7, 0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.2
    noise.inputs["Detail"].default_value = 12
    noise.inputs["Roughness"].default_value = 0.62
    nt.links.new(mp.outputs[0], noise.inputs["Vector"])
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "DIAGONAL"
    wave.inputs["Scale"].default_value = 1.6
    wave.inputs["Distortion"].default_value = 9.0
    wave.inputs["Detail"].default_value = 6
    wave.inputs["Detail Roughness"].default_value = 0.7
    mix_vec = nt.nodes.new("ShaderNodeMix")
    mix_vec.data_type = "VECTOR"
    mix_vec.inputs["Factor"].default_value = 0.35
    nt.links.new(mp.outputs[0], mix_vec.inputs[4])
    nt.links.new(noise.outputs["Color"], mix_vec.inputs[5])
    nt.links.new(mix_vec.outputs[1], wave.inputs["Vector"])
    # vetas: la parte alta de las ondas, estrecha
    veins = ramp(nt, [(0.0, (0, 0, 0)), (0.86, (0, 0, 0)), (0.93, (1, 1, 1)), (1.0, (1, 1, 1))])
    nt.links.new(wave.outputs["Fac"], veins.inputs[0])
    # nubes de fondo
    clouds = ramp(nt, base_stops)
    nt.links.new(noise.outputs["Fac"], clouds.inputs[0])
    mix1 = nt.nodes.new("ShaderNodeMix")
    mix1.data_type = "RGBA"
    mix1.inputs[7].default_value = (*vein_col, 1)
    nt.links.new(veins.outputs[0], mix1.inputs[0])
    nt.links.new(clouds.outputs[0], mix1.inputs[6])
    # segundo juego de vetas, doradas y más raras
    wave2 = nt.nodes.new("ShaderNodeTexWave")
    wave2.wave_type = "RINGS"
    wave2.inputs["Scale"].default_value = 0.9
    wave2.inputs["Distortion"].default_value = 14
    wave2.inputs["Detail"].default_value = 4
    nt.links.new(mix_vec.outputs[1], wave2.inputs["Vector"])
    gveins = ramp(nt, [(0.0, (0, 0, 0)), (0.94, (0, 0, 0)), (0.975, (1, 1, 1)), (1.0, (0, 0, 0))])
    nt.links.new(wave2.outputs["Fac"], gveins.inputs[0])
    gmul = nt.nodes.new("ShaderNodeMath")
    gmul.operation = "MULTIPLY"
    gmul.inputs[1].default_value = gold_amt
    nt.links.new(gveins.outputs[0], gmul.inputs[0])
    mix2 = nt.nodes.new("ShaderNodeMix")
    mix2.data_type = "RGBA"
    mix2.inputs[7].default_value = (0.95, 0.72, 0.28, 1)
    nt.links.new(gmul.outputs[0], mix2.inputs[0])
    nt.links.new(mix1.outputs[2], mix2.inputs[6])
    nt.links.new(mix2.outputs[2], emit.inputs["Color"])
    return m


def wood_frame():
    """Madera lacada con veta alargada; en alfa, una filigrana de rombos y líneas (la parte que brilla)."""
    m, nt, emit = new_mat("wood")
    mp = coord(nt, (1, 1, 1))
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(mp.outputs[0], sep.inputs[0])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3
    noise.inputs["Detail"].default_value = 8
    stretch = nt.nodes.new("ShaderNodeMapping")
    stretch.inputs["Scale"].default_value = (1, 18, 1)
    nt.links.new(mp.outputs[0], stretch.inputs[0])
    nt.links.new(stretch.outputs[0], noise.inputs["Vector"])
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "X"
    wave.inputs["Scale"].default_value = 9
    wave.inputs["Distortion"].default_value = 6
    wave.inputs["Detail"].default_value = 5
    mixv = nt.nodes.new("ShaderNodeMix")
    mixv.data_type = "VECTOR"
    mixv.inputs["Factor"].default_value = 0.25
    nt.links.new(mp.outputs[0], mixv.inputs[4])
    nt.links.new(noise.outputs["Color"], mixv.inputs[5])
    nt.links.new(mixv.outputs[1], wave.inputs["Vector"])
    grain = ramp(nt, [(0.0, (0.07, 0.028, 0.012)), (0.45, (0.16, 0.07, 0.03)), (0.75, (0.24, 0.11, 0.045)), (1.0, (0.12, 0.05, 0.02))])
    nt.links.new(wave.outputs["Fac"], grain.inputs[0])
    nt.links.new(grain.outputs[0], emit.inputs["Color"])
    return m


def filigree():
    """Máscara de filigrana (blanco = oro que brilla): rombos encadenados y dos filetes."""
    m, nt, emit = new_mat("filigree")
    mp = coord(nt, (1, 1, 1))
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(mp.outputs[0], sep.inputs[0])

    def math(op, a=None, b=None, va=None, vb=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        if a is not None:
            nt.links.new(a, n.inputs[0])
        elif va is not None:
            n.inputs[0].default_value = va
        if b is not None:
            nt.links.new(b, n.inputs[1])
        elif vb is not None:
            n.inputs[1].default_value = vb
        return n.outputs[0]

    x, y = sep.outputs[0], sep.outputs[1]
    # rombos: |frac(x*16)-0.5| + |y-0.5|*2 cerca de 0.45
    fx = math("ABSOLUTE", math("SUBTRACT", math("FRACT", math("MULTIPLY", x, vb=16)), vb=0.5))
    fy = math("ABSOLUTE", math("SUBTRACT", y, vb=0.5))
    d = math("ADD", fx, math("MULTIPLY", fy, vb=1.6))
    diamond = math("SUBTRACT", va=1, b=math("MINIMUM", va=1, b=math("MULTIPLY", math("ABSOLUTE", math("SUBTRACT", d, vb=0.42)), vb=28)))
    # filetes arriba y abajo
    lines = math("SUBTRACT", va=1, b=math("MINIMUM", va=1, b=math("MULTIPLY", math("ABSOLUTE", math("SUBTRACT", fy, vb=0.43)), vb=60)))
    total = math("MAXIMUM", diamond, lines)
    nt.links.new(total, emit.inputs["Strength"])
    emit.inputs["Color"].default_value = (1, 1, 1, 1)
    return m


def sigil():
    """Sello del trono: anillos, estrella de 8 puntas, marcas y cuatro coronas (los cuatro reinos)."""
    m, nt, emit = new_mat("sigil")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Location"].default_value = (-0.5, -0.5, 0)
    nt.links.new(tc.outputs["UV"], mp.inputs[0])
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(mp.outputs[0], sep.inputs[0])

    def M(op, a=None, b=None, va=None, vb=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        if a is not None:
            nt.links.new(a, n.inputs[0])
        elif va is not None:
            n.inputs[0].default_value = va
        if b is not None:
            nt.links.new(b, n.inputs[1])
        elif vb is not None:
            n.inputs[1].default_value = vb
        return n.outputs[0]

    x, y = sep.outputs[0], sep.outputs[1]
    r = M("SQRT", M("ADD", M("MULTIPLY", x, x), M("MULTIPLY", y, y)))
    ang = M("ARCTAN2", y, x)

    def ring(rad, w):
        return M("SUBTRACT", va=1, b=M("MINIMUM", va=1, b=M("DIVIDE", M("ABSOLUTE", M("SUBTRACT", r, vb=rad)), vb=w)))

    def band(lo, hi):
        return M("MULTIPLY", M("GREATER_THAN", r, vb=lo), M("LESS_THAN", r, vb=hi))

    rings = M("MAXIMUM", M("MAXIMUM", ring(0.48, 0.006), ring(0.455, 0.003)), M("MAXIMUM", ring(0.36, 0.004), ring(0.2, 0.004)))
    # marcas radiales (72) entre 0.455 y 0.48
    ticks = M("MULTIPLY", band(0.458, 0.478), M("LESS_THAN", M("ABSOLUTE", M("SUBTRACT", M("FRACT", M("MULTIPLY", ang, vb=72 / (2 * math.pi))), vb=0.5)), vb=0.12))
    # estrella de 8 puntas: r < 0.36 * (0.55 + 0.45*|cos(4a)|^4) → contorno
    k = M("POWER", M("ABSOLUTE", M("COSINE", M("MULTIPLY", ang, vb=4))), vb=6)
    star_r = M("MULTIPLY", M("ADD", M("MULTIPLY", k, vb=0.6), vb=0.4), vb=0.355)
    star = M("SUBTRACT", va=1, b=M("MINIMUM", va=1, b=M("DIVIDE", M("ABSOLUTE", M("SUBTRACT", r, b=star_r)), vb=0.005)))
    # runas: segmentos en el anillo 0.37-0.44 con patrón pseudoaleatorio
    seg = M("FLOOR", M("MULTIPLY", ang, vb=48 / (2 * math.pi)))
    rnd = M("FRACT", M("MULTIPLY", M("SINE", M("MULTIPLY", seg, vb=12.9898)), vb=43758.5453))
    fa = M("FRACT", M("MULTIPLY", ang, vb=48 / (2 * math.pi)))
    rr = M("DIVIDE", M("SUBTRACT", r, vb=0.375), vb=0.06)  # 0..1 dentro de la banda
    glyph_v = M("LESS_THAN", M("ABSOLUTE", M("SUBTRACT", fa, M("ADD", M("MULTIPLY", rnd, vb=0.5), vb=0.25))), vb=0.07)
    glyph_h = M("LESS_THAN", M("ABSOLUTE", M("SUBTRACT", rr, M("FRACT", M("MULTIPLY", rnd, vb=7.0)))), vb=0.08)
    glyph = M("MULTIPLY", band(0.375, 0.435), M("MAXIMUM", glyph_v, M("MULTIPLY", glyph_h, M("GREATER_THAN", fa, vb=0.18))))
    gap = M("LESS_THAN", fa, vb=0.85)
    glyph = M("MULTIPLY", glyph, gap)
    total = M("MAXIMUM", M("MAXIMUM", rings, ticks), M("MAXIMUM", star, glyph))
    total = M("MINIMUM", total, vb=1)
    nt.links.new(total, emit.inputs["Strength"])
    emit.inputs["Color"].default_value = (1, 1, 1, 1)
    return m


paths = []
paths.append(bake(lambda: marble("light", [(0.0, (0.80, 0.74, 0.62)), (0.5, (0.90, 0.86, 0.76)), (1.0, (0.97, 0.94, 0.88))], (0.48, 0.45, 0.42), 0.8, 3.5, 1.3), "marble_light"))
paths.append(bake(lambda: marble("dark", [(0.0, (0.10, 0.05, 0.03)), (0.55, (0.20, 0.10, 0.05)), (1.0, (0.28, 0.14, 0.07))], (0.05, 0.025, 0.015), 1.0, 3.0, 7.1), "marble_dark"))
paths.append(bake(wood_frame, "wood_frame"))
paths.append(bake(filigree, "filigree", size=1024))
paths.append(bake(sigil, "sigil", size=1024))
print("DONE", OUT)
