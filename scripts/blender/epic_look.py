# Aspecto "épico" de las piezas, inspirado en la presentación original del modelo (AlexEsfell, CC BY 4.0):
# laca brillante con vetas verticales, degradado de oscuro (base) a claro (cabeza),
# reflejos de un cielo en degradado y contraluz del color de cada reino.
# Lo usan render_pieces.py (en segundo plano) y la escena de Blender abierta (exec de este archivo).
import bpy


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h, mul=1.0):
    h = h.lstrip("#")
    return tuple(min(1.0, srgb_to_linear(int(h[i:i + 2], 16) / 255) * mul) for i in (0, 2, 4)) + (1.0,)


def _new_material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    return m, nt


def body_material(name, hexc):
    """Laca de color con degradado vertical y vetas como de pincel/metal cepillado."""
    m, nt = _new_material(name)
    N, L = nt.nodes, nt.links
    out = N.new("ShaderNodeOutputMaterial"); out.location = (900, 0)
    bsdf = N.new("ShaderNodeBsdfPrincipled"); bsdf.location = (600, 0)
    tc = N.new("ShaderNodeTexCoord"); tc.location = (-1000, 0)

    # Degradado por altura (coordenadas Generated: 0 abajo, 1 arriba de cada pieza).
    sep = N.new("ShaderNodeSeparateXYZ"); sep.location = (-800, 200)
    grad = N.new("ShaderNodeValToRGB"); grad.location = (-600, 250)
    e = grad.color_ramp.elements
    # Sin negros empastados: a 40 px en el tablero la base tiene que seguir leyéndose.
    e[0].position, e[0].color = 0.0, hex_rgba(hexc, 0.2)
    e[1].position, e[1].color = 0.5, hex_rgba(hexc, 0.78)
    top = e.new(1.0); top.color = hex_rgba(hexc, 1.35)
    L.new(tc.outputs["Generated"], sep.inputs[0]); L.new(sep.outputs["Z"], grad.inputs[0])

    # Vetas verticales: ruido estirado en Z.
    mp = N.new("ShaderNodeMapping"); mp.location = (-800, -150)
    mp.inputs["Scale"].default_value = (14.0, 14.0, 0.8)
    noise = N.new("ShaderNodeTexNoise"); noise.location = (-600, -150)
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 10.0
    noise.inputs["Roughness"].default_value = 0.65
    L.new(tc.outputs["Object"], mp.inputs[0]); L.new(mp.outputs[0], noise.inputs["Vector"])
    streak = N.new("ShaderNodeValToRGB"); streak.location = (-380, -150)
    s = streak.color_ramp.elements
    s[0].position, s[0].color = 0.35, (0.55, 0.55, 0.55, 1)
    s[1].position, s[1].color = 0.7, (1.25, 1.25, 1.25, 1)
    L.new(noise.outputs["Fac"], streak.inputs[0])

    mix = N.new("ShaderNodeMix"); mix.location = (-100, 150)
    mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.85
    L.new(grad.outputs["Color"], mix.inputs["A"]); L.new(streak.outputs["Color"], mix.inputs["B"])
    L.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    # Rugosidad variable con las vetas: reflejos rotos como en el original.
    rough = N.new("ShaderNodeMapRange"); rough.location = (-100, -200)
    rough.inputs["To Min"].default_value = 0.25
    rough.inputs["To Max"].default_value = 0.45
    L.new(noise.outputs["Fac"], rough.inputs["Value"]); L.new(rough.outputs["Result"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = 0.3
    bsdf.inputs["Coat Weight"].default_value = 0.9
    bsdf.inputs["Coat Roughness"].default_value = 0.03
    bsdf.inputs["Specular IOR Level"].default_value = 0.7
    L.new(bsdf.outputs[0], out.inputs[0])
    return m


def base_material(name="Peana_plata"):
    """Peana de metal plateado oscuro con borde claro, como en el original."""
    m, nt = _new_material(name)
    N, L = nt.nodes, nt.links
    out = N.new("ShaderNodeOutputMaterial"); out.location = (500, 0)
    bsdf = N.new("ShaderNodeBsdfPrincipled"); bsdf.location = (250, 0)
    tc = N.new("ShaderNodeTexCoord"); tc.location = (-400, 0)
    sep = N.new("ShaderNodeSeparateXYZ"); sep.location = (-200, 0)
    ramp = N.new("ShaderNodeValToRGB"); ramp.location = (0, 0)
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, hex_rgba("#16181f")
    e[1].position, e[1].color = 0.75, hex_rgba("#c9cdd8")
    L.new(tc.outputs["Generated"], sep.inputs[0]); L.new(sep.outputs["Z"], ramp.inputs[0])
    L.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.22
    L.new(bsdf.outputs[0], out.inputs[0])
    return m


def world_gradient(sc, name="Cielo_degradado", strength=1.0):
    """Cielo oscuro abajo y claro arriba: da los reflejos largos de las piezas."""
    w = bpy.data.worlds.get(name) or bpy.data.worlds.new(name)
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    nt.nodes.clear()
    N, L = nt.nodes, nt.links
    out = N.new("ShaderNodeOutputWorld"); out.location = (600, 0)
    bg = N.new("ShaderNodeBackground"); bg.location = (400, 0)
    bg.inputs["Strength"].default_value = strength
    tc = N.new("ShaderNodeTexCoord"); tc.location = (-300, 0)
    sep = N.new("ShaderNodeSeparateXYZ"); sep.location = (-100, 0)
    ramp = N.new("ShaderNodeValToRGB"); ramp.location = (100, 0)
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.45, (0.004, 0.005, 0.009, 1)
    e[1].position, e[1].color = 0.9, (0.75, 0.78, 0.9, 1)
    L.new(tc.outputs["Generated"], sep.inputs[0]); L.new(sep.outputs["Z"], ramp.inputs[0])
    L.new(ramp.outputs["Color"], bg.inputs["Color"]); L.new(bg.outputs[0], out.inputs[0])
    sc.world = w
    return w


def lights(sc, rim_hex="#f3c969"):
    """Clave cálida, relleno frío y dos contraluces fuertes (uno del color del reino)."""
    from mathutils import Vector
    made = []

    def light(name, energy, loc, size, color):
        d = bpy.data.lights.new(name, "AREA")
        d.energy, d.size, d.color = energy, size, color
        o = bpy.data.objects.new(name, d)
        o.location = loc
        sc.collection.objects.link(o)
        o.rotation_euler = (Vector((0, 0, 0.12)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        made.append(o)
        return o

    light("Clave", 120, (-1.3, -1.6, 1.8), 1.0, (1.0, 0.93, 0.85))
    light("Relleno", 35, (1.6, -1.2, 0.5), 2.5, (0.7, 0.8, 1.0))
    light("Contraluz_izq", 160, (-0.9, 1.4, 0.9), 0.6, hex_rgba(rim_hex)[:3])
    light("Contraluz_der", 120, (1.1, 1.2, 0.7), 0.6, (1.0, 0.95, 0.9))
    return made


def _emissive(name, rgba, strength):
    m, nt = _new_material(name)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs[0].default_value = rgba
    em.inputs[1].default_value = strength
    nt.links.new(em.outputs[0], out.inputs[0])
    return m


def _plane(sc, name, w, h, loc, rot, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    o.location, o.rotation_euler = loc, rot
    o.visible_camera = False  # solo se ve en los reflejos
    o.visible_shadow = False
    sc.collection.objects.link(o)
    return o


def softboxes(sc, glow_hex):
    """Franjas emisivas largas y finas (las franjas de reflejo de la captura original)
    y un suelo emisivo del color del reino que se refleja en la parte baja de la laca."""
    import math
    white = _emissive("Softbox", (1.0, 0.97, 0.92, 1), 9.0)
    made = [
        _plane(sc, "Softbox_izq", 0.12, 2.2, (-1.0, -0.6, 0.6), (0, math.radians(70), math.radians(-30)), white),
        _plane(sc, "Softbox_der", 0.08, 2.2, (1.0, -0.4, 0.7), (0, math.radians(-70), math.radians(25)), white),
        _plane(sc, "Softbox_alto", 2.0, 0.1, (0.0, -0.3, 1.6), (math.radians(10), 0, 0), white),
    ]
    glow = _emissive("Suelo_reino", hex_rgba(glow_hex, 0.9), 1.6)
    made.append(_plane(sc, "Suelo_reino", 4.0, 4.0, (0, 0, -0.002), (0, 0, 0), glow))
    return made


def color_management(sc):
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - High Contrast"
