# Anillo de invocación estilo "summon" (inspirado en Master Duel, arte propio).
# Renderiza N fotogramas transparentes vistos desde arriba y los guarda en outdir/ring_###.png
import bpy, bmesh, math, sys, random
argv = sys.argv[sys.argv.index("--") + 1:]
outdir, N, RES = argv[0], int(argv[1]), int(argv[2])
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 16
sc.cycles.use_denoising = False
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = RES
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'

cam = bpy.data.objects.new("CAM_Top", bpy.data.cameras.new("CAM_Top"))
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 3.2
cam.location = (0, 0, 5); sc.collection.objects.link(cam); sc.camera = cam

def hexrgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def mat(name, hexc, strength=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*hexrgb(hexc), 1); em.inputs[1].default_value = strength
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader'); mix.name = "MIX"
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m

def obj_from_bm(name, bm, m, z):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); o.location.z = z
    me.materials.append(m); sc.collection.objects.link(o); return o

def annulus(name, rin, rout, m, z, seg=128):
    bm = bmesh.new()
    a = [bm.verts.new((rin*math.cos(2*math.pi*i/seg), rin*math.sin(2*math.pi*i/seg), 0)) for i in range(seg)]
    b = [bm.verts.new((rout*math.cos(2*math.pi*i/seg), rout*math.sin(2*math.pi*i/seg), 0)) for i in range(seg)]
    for i in range(seg):
        j = (i + 1) % seg; bm.faces.new((a[i], a[j], b[j], b[i]))
    return obj_from_bm(name, bm, m, z)

def spikes(name, n, m, z):
    bm = bmesh.new()
    for i in range(n):
        ang = 2*math.pi*i/n + random.uniform(-0.05, 0.05)
        r0, r1, w = 0.78, random.uniform(1.15, 1.45), random.uniform(0.018, 0.035)
        p = lambda r, da: bm.verts.new((r*math.cos(ang+da), r*math.sin(ang+da), 0))
        bm.faces.new((p(r0, -w/r0*1.0), p(r1, 0), p(r0, w/r0*1.0)))
    return obj_from_bm(name, bm, m, z)

# Capas (de abajo arriba). Colores de la referencia ANIMACIONES_YGO_VFX.md
M_disk = mat("MAT_Disk", "#D6573F", 1.6)
M_disk2 = mat("MAT_DiskCore", "#F06251", 2.0)
M_halo = mat("MAT_Halo", "#F2886D", 2.2)
M_cream = mat("MAT_Cream", "#FDF0DB", 3.0)
M_spike = mat("MAT_Spike", "#FDF0DB", 2.5)
disk = annulus("VFX_Disk", 0.0, 0.92, M_disk, 0.0)
core = annulus("VFX_DiskCore", 0.0, 0.55, M_disk2, 0.01)
halos = [annulus(f"VFX_Halo{i}", 0.9 + i*0.07, 0.97 + i*0.07, M_halo, 0.02) for i in range(5)]
ring1 = annulus("VFX_RingOuter", 0.95, 1.03, M_cream, 0.04)
ring2 = annulus("VFX_RingInner", 0.66, 0.70, M_cream, 0.04)
spk = spikes("VFX_Spikes", 30, M_spike, 0.03)
halo_alpha = [0.55, 0.38, 0.24, 0.13, 0.06]

def set_alpha(m, a):
    m.node_tree.nodes["MIX"].inputs[0].default_value = max(0.0, min(1.0, a))

def ease_out(x): return 1 - (1 - x) ** 3

# Tiempo local 0..1 = 1.05s..1.65s de la referencia: pico a 0.25 (1.20s), luego crece 25% y se apaga.
for f in range(N):
    t = f / (N - 1)
    if t < 0.25:
        k = ease_out(t / 0.25); s = 0.15 + 0.85 * k * 1.04; fade = 1.0
    else:
        k = (t - 0.25) / 0.75; s = 1.04 + 0.21 * ease_out(k); fade = (1 - k) ** 1.6
    for o in [disk, core, ring1, ring2, spk] + halos:
        o.scale = (s, s, 1)
    spk.rotation_euler.z = t * 0.35
    ring2.scale = (s * (0.9 + 0.15 * t), s * (0.9 + 0.15 * t), 1)
    set_alpha(M_disk, 0.55 * fade * (1 - 0.5 * t))
    set_alpha(M_disk2, 0.7 * fade * (1 - t))
    set_alpha(M_cream, fade)
    set_alpha(M_spike, fade * (1.0 if t < 0.6 else (1 - (t - 0.6) / 0.4)))
    for o, a in zip(halos, halo_alpha):
        pass
    set_alpha(M_halo, 0.35 * fade)
    sc.render.filepath = f"{outdir}/ring_{f:03d}.png"
    bpy.ops.render.render(write_still=True)
    print("frame", f)
