"""The landing page's film: Flone's mark, three hanging columns, built out of cards.

  blender -b -P scene.py -- <shot> <first> <last> <width> <height> <samples> <outdir>

Written for Blender 5.3 (Cycles, on the CPU; `--gpu` for OptiX). It writes one
multilayer EXR per frame, and `grade.py` turns those into pictures. `src/app/_landing`
was made with

  landscape 0 107 1920 1080 20     hero-wide
  portrait  0 107  864 1536 20     hero-tall
  closing   0   0 2400 1350 40     closing

at 24 frames a second. The hero's still is frame 0 of its film, so one takes over
from the other without a jump. `card_at` is what the bars in `hero.tsx` follow.
"""
import math, random, sys
import bpy
from mathutils import Euler, Vector

SHOT, FIRST, LAST, W, H, SPP, OUT = sys.argv[sys.argv.index('--') + 1:]
FIRST, LAST, W, H, SPP = (int(v) for v in (FIRST, LAST, W, H, SPP))
FPS = 24

CARD = Vector((4.2, 0.42, 1.5))          # width, depth, height
STEP = CARD.z + 0.16                     # one slot of a column
COLUMNS = [(2.4, 2.3), (7.7, 2.3 + 2 * STEP), (13.0, 2.3 + 4 * STEP)]  # x, lowest slot
WHITE, BLUE, GREEN = (0.847,) * 3, (0.084, 0.392, 1.0), (0.122, 0.527, 0.171)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(7)


def ease(t, a, b):
    k = min(1.0, max(0.0, (t - a) / (b - a)))
    return k * k * k * (k * (k * 6 - 15) + 10)


def card_at(t):
    """Where the lit card is, and its colour, `t` seconds in."""
    slots = [Vector((x, -0.75, z + CARD.z / 2)) for x, z in COLUMNS]
    a, b = ease(t, 0.55, 2.05), ease(t, 2.45, 3.95)
    p = slots[0].lerp(slots[1], a) + (slots[2] - slots[1]) * b
    lift = math.sin(math.pi * a) + math.sin(math.pi * b)
    p.y -= 1.5 * lift
    turn = 0.10 * (math.sin(2 * math.pi * a) + math.sin(2 * math.pi * b))
    c1, c2 = ease(t, 1.25, 2.05), ease(t, 3.15, 3.95)
    colour = [w + (u - w) * c1 for w, u in zip(WHITE, BLUE)]
    colour = [w + (u - w) * c2 for w, u in zip(colour, GREEN)]
    return p, turn, colour


def material(name, **inputs):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes['Principled BSDF']
    for key, value in inputs.items():
        shader.inputs[key.replace('_', ' ')].default_value = value
    return m, m.node_tree, shader


def box(name, size, mat, bevel=0.0):
    x, y, z = size[0] / 2, size[1] / 2, size[2] / 2
    v = [(i, j, k) for i in (-x, x) for j in (-y, y) for k in (-z, z)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(v, [], f)
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    if bevel:
        mod = ob.modifiers.new('Bevel', 'BEVEL')
        mod.width, mod.segments = bevel, 3
    return ob


# --- Cards: dark cast metal, a little uneven so light has something to catch.
steel, tree, shader = material('card', Base_Color=(0.05, 0.05, 0.052, 1), Metallic=0.35, Roughness=0.42)
coord = tree.nodes.new('ShaderNodeTexCoord')
noise = tree.nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = 2.4, 9
ramp = tree.nodes.new('ShaderNodeMapRange')
ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 0.30, 0.58
bump = tree.nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.10, 0.05
tree.links.new(coord.outputs['Object'], noise.inputs['Vector'])
tree.links.new(noise.outputs[0], ramp.inputs['Value'])
tree.links.new(ramp.outputs[0], shader.inputs['Roughness'])
tree.links.new(noise.outputs[0], bump.inputs['Height'])
tree.links.new(bump.outputs[0], shader.inputs['Normal'])

proto = box('card', CARD, steel, bevel=0.035)
proto.hide_render = True
cable_mesh = box('cable', (0.022, 0.022, 0.2), steel)
cable_mesh.hide_render = True


mark, _, _ = material('mark', Base_Color=(0.30, 0.30, 0.31, 1), Metallic=0.6, Roughness=0.35)
ink, _, _ = material('ink', Base_Color=(0.01, 0.01, 0.01, 1), Roughness=0.6)


def lettering(parent, mat, title, sub):
    """An issue at a glance: a status dot, a title and a line under it."""
    left = -CARD.x / 2 + 0.34
    rows = [(left + 0.09, 0.30, 0.19, 0.19), (left + 0.40 + title / 2, 0.30, title, 0.13), (left + sub / 2, -0.33, sub, 0.09)]
    for x, z, w, h in rows:
        ob = box('mark', (w, 0.02, h), mat, bevel=0.008)
        ob.parent = parent
        ob.location = (x, -CARD.y / 2 - 0.006, z)


def column(x, y, bottom, top=34.0, near=False):
    z = bottom
    while z < top:
        ob = proto.copy()
        ob.hide_render = False
        ob.location = (x + random.uniform(-0.02, 0.02), y + random.uniform(-0.09, 0.09), z + CARD.z / 2)
        ob.rotation_euler = (0, 0, math.radians(random.uniform(-1.6, 1.6)))
        scene.collection.objects.link(ob)
        if near:
            lettering(ob, mark, random.uniform(1.3, 2.4), random.uniform(0.7, 1.6))
        for side in (-1, 1):
            rope = cable_mesh.copy()
            rope.hide_render = False
            rope.location = (x + side * CARD.x * 0.36, y, z + CARD.z + 0.08)
            scene.collection.objects.link(rope)
        z += STEP


# The mark itself starts one slot up: the lowest slot is where the lit card goes.
for x, bottom in COLUMNS:
    column(x, 0, bottom + STEP, near=True)
near = bpy.data.collections.new('near')  # what the edge lights are allowed to touch
for ob in scene.collection.objects:
    near.objects.link(ob)
# And a hall of others behind it, further and fainter.
for row, y in enumerate((17, 34, 54, 78)):
    for i in range(-7, 9):
        if random.random() < 0.80:
            column(i * 6.6 + (3.1 if row % 2 else 0.4), y, 2.0 + random.choice((0, 2, 3, 5, 6, 8)) * STEP, 60)

# --- Water.
water, tree, shader = material('water', Base_Color=(0.002, 0.002, 0.0025, 1), Roughness=0.045, IOR=1.33)
coord = tree.nodes.new('ShaderNodeTexCoord')
scale = tree.nodes.new('ShaderNodeMapping')
scale.inputs['Scale'].default_value = (0.55, 1.0, 1.0)
waves = tree.nodes.new('ShaderNodeTexNoise')
waves.noise_dimensions = '4D'
waves.inputs['Scale'].default_value, waves.inputs['Detail'].default_value = 1.1, 4
waves.inputs['Roughness'].default_value = 0.45
bump = tree.nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.60, 0.26
tree.links.new(coord.outputs['Object'], scale.inputs['Vector'])
tree.links.new(scale.outputs[0], waves.inputs['Vector'])
tree.links.new(waves.outputs[0], bump.inputs['Height'])
tree.links.new(bump.outputs[0], shader.inputs['Normal'])
sea = box('water', (600, 600, 0.02), water)

# --- A walkway, one person on it, and the agent beside them.
stone, _, _ = material('stone', Base_Color=(0.03, 0.03, 0.03, 1), Roughness=0.7)
PERSON = Vector((7.5, -10.0, 0.16)) if SHOT != 'portrait' else Vector((9.2, -12.0, 0.16))
walk = box('walkway', (60, 1.3, 0.3), stone, bevel=0.02)
walk.location = (PERSON.x - 1.6 + 30, PERSON.y, 0.01)
near.objects.link(walk)

cloth, _, _ = material('cloth', Base_Color=(0.02, 0.02, 0.021, 1), Roughness=0.85)


def loft(rings):
    """A closed skin through ellipses: (z, x, y, half-width, half-depth)."""
    n, v, f = 20, [], []
    for z, cx, cy, rx, ry in rings:
        v += [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    for r in range(len(rings) - 1):
        f += [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for i in range(n)]
    f += [tuple(reversed(range(n))), tuple((len(rings) - 1) * n + i for i in range(n))]
    return v, f


def arm(side):
    """Shoulder to pocket, elbow out."""
    return [(0.84, side * 0.165, -0.07, .040, .045), (0.92, side * 0.215, -0.05, .040, .045), (1.02, side * 0.262, -0.02, .042, .046),
            (1.10, side * 0.268, 0.0, .044, .050), (1.24, side * 0.235, 0.01, .050, .056), (1.38, side * 0.185, 0, .055, .062), (1.44, side * 0.145, 0, .045, .052)]


parts = [
    # Two legs, a jacket, a neck, a head tipped back to look up, two arms.
    [(0.00, -0.125, 0.05, .050, .135), (0.06, -0.125, 0.0, .048, .085), (0.12, -0.122, -0.01, .052, .060), (0.46, -0.108, 0, .062, .070), (0.86, -0.082, 0, .088, .098)],
    [(0.00, 0.120, -0.03, .050, .135), (0.06, 0.120, -0.07, .048, .085), (0.12, 0.118, -0.07, .052, .060), (0.46, 0.104, -0.04, .062, .070), (0.86, 0.082, 0, .088, .098)],
    [(0.74, 0, 0, .186, .132), (0.80, 0, 0, .192, .138), (1.00, 0, 0, .170, .122), (1.20, 0, 0, .182, .124),
     (1.35, 0, 0, .204, .118), (1.43, 0, 0, .172, .100), (1.48, 0, 0, .108, .086), (1.525, 0, 0, .076, .078)],
    [(1.44, 0, 0, .056, .060), (1.56, 0, -0.012, .052, .058)],
    [(1.515, 0, 0.01, .044, .052), (1.545, 0, 0.0, .068, .080), (1.60, 0, -0.012, .082, .096), (1.66, 0, -0.026, .089, .106),
     (1.71, 0, -0.038, .085, .100), (1.75, 0, -0.048, .066, .078), (1.778, 0, -0.054, .034, .040)],
    arm(-1), arm(1),
]
verts, faces = [], []
for rings in parts:
    v, f = loft(rings)
    faces += [tuple(i + len(verts) for i in face) for face in f]
    verts += v
mesh = bpy.data.meshes.new('person')
mesh.from_pydata(verts, [], faces)
mesh.materials.append(cloth)
person = bpy.data.objects.new('person', mesh)
person.location, person.rotation_euler = PERSON, (0, 0, math.radians(-14))
scene.collection.objects.link(person)
near.objects.link(person)
fuse = person.modifiers.new('Fuse', 'REMESH')
fuse.mode, fuse.voxel_size, fuse.use_smooth_shade = 'VOXEL', 0.011, True
soft = person.modifiers.new('Soft', 'SMOOTH')
soft.factor, soft.iterations = 0.5, 6


def emitter(name, seen, mirrored, cast):
    """How bright it looks, how bright its reflections look, and what it lights with."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out, em = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeEmission')
    path = t.nodes.new('ShaderNodeLightPath')
    glossy, camera_ray = t.nodes.new('ShaderNodeMapRange'), t.nodes.new('ShaderNodeMapRange')
    glossy.inputs['To Min'].default_value, glossy.inputs['To Max'].default_value = cast, mirrored
    camera_ray.inputs['To Max'].default_value = seen
    t.links.new(path.outputs['Is Glossy Ray'], glossy.inputs['Value'])
    t.links.new(path.outputs['Is Camera Ray'], camera_ray.inputs['Value'])
    t.links.new(glossy.outputs[0], camera_ray.inputs['To Min'])
    t.links.new(camera_ray.outputs[0], em.inputs['Strength'])
    t.links.new(em.outputs[0], out.inputs['Surface'])
    return m, em


glow, glow_node = emitter('lit card', 0.80, 2.6, 60.0)
lit = box('lit card', CARD, glow, bevel=0.035)
lettering(lit, ink, 2.2, 1.3)
wt = glow.node_tree
where, spread, fall = wt.nodes.new('ShaderNodeTexCoord'), wt.nodes.new('ShaderNodeMapping'), wt.nodes.new('ShaderNodeVectorMath')
spread.inputs['Scale'].default_value = (1 / CARD.x, 0, 1 / CARD.z)
fall.operation = 'LENGTH'
level, tint = wt.nodes.new('ShaderNodeMapRange'), wt.nodes.new('ShaderNodeVectorMath')
level.interpolation_type = 'SMOOTHSTEP'
level.inputs['From Max'].default_value, level.inputs['To Min'].default_value, level.inputs['To Max'].default_value = 0.72, 1.16, 0.70
tint.operation = 'SCALE'
wt.links.new(where.outputs['Object'], spread.inputs['Vector'])
wt.links.new(spread.outputs[0], fall.inputs[0])
wt.links.new(fall.outputs['Value'], level.inputs['Value'])
wt.links.new(level.outputs[0], tint.inputs['Scale'])
wt.links.new(tint.outputs[0], glow_node.inputs['Color'])
glow_colour = tint.inputs[0]
spark, spark_node = emitter('agent', 0.95, 3.0, 14.0)
spark_node.inputs['Color'].default_value = (*WHITE, 1)
agent = box('agent', (0.17, 0.17, 0.17), spark, bevel=0.012)

# --- Light from the far end of the hall, enough to draw edges with.
def area(name, loc, target, size, power, only=None):
    data = bpy.data.lights.new(name, 'AREA')
    data.shape, data.size, data.size_y, data.energy = 'RECTANGLE', size[0], size[1], power
    ob = bpy.data.objects.new(name, data)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    ob.visible_camera = ob.visible_glossy = False
    ob.light_linking.receiver_collection = only
    scene.collection.objects.link(ob)


area('far', (-30, 120, 30), (0, 0, 8), (120, 40), 26000)
area('edge', (-26, -2.6, 12), (8, 0, 9), (3, 16), 26000, near)
area('behind', (24, 10, 20), (6, 0, 8), (5, 14), 9000, near)
area('rim', (PERSON.x - 3.5, PERSON.y + 5, 5.5), PERSON + Vector((0, 0, 1)), (1.5, 1.5), 260, near)
world = bpy.data.worlds.new('world')
scene.world = world
world.use_nodes = True
# The hall ends in haze, lightest at the waterline. `grade.py` adds the same haze
# in front of things; this is the part the water gets to reflect.
wt = world.node_tree
where, split = wt.nodes.new('ShaderNodeTexCoord'), wt.nodes.new('ShaderNodeSeparateXYZ')
fade = wt.nodes.new('ShaderNodeMapRange')
fade.interpolation_type = 'SMOOTHERSTEP'
fade.inputs['From Min'].default_value, fade.inputs['From Max'].default_value = 0.0, 0.26
fade.inputs['To Min'].default_value, fade.inputs['To Max'].default_value = 0.022, 0.0004
wt.links.new(where.outputs['Generated'], split.inputs[0])
wt.links.new(split.outputs['Z'], fade.inputs['Value'])
wt.links.new(fade.outputs[0], wt.nodes['Background'].inputs['Strength'])
wt.nodes['Background'].inputs['Color'].default_value = (0.93, 0.97, 1.06, 1)

# --- Camera: level, with the lens shifted, so the columns stay plumb.
data = bpy.data.cameras.new('camera')
camera = bpy.data.objects.new('camera', data)
scene.collection.objects.link(camera)
scene.camera = camera
data.sensor_fit, data.sensor_width, data.clip_end = 'HORIZONTAL', 36, 900


def aim(t):
    push = ease(t, -1.0, 5.6)
    if SHOT == 'landscape':
        camera.location, data.lens = (0, -27.0 + 0.9 * push, 1.5), 28
        camera.rotation_euler, data.shift_y = (math.pi / 2, 0, 0), 0.085
    elif SHOT == 'portrait':
        camera.location, data.lens = (7.7, -31.0 + 0.9 * push, 1.5), 62
        camera.rotation_euler, data.shift_y = (math.pi / 2, 0, 0), 0.22
    else:
        camera.location, data.lens = (6.2, -8.4, 1.0), 19
        camera.rotation_euler = (math.radians(90 + 34), 0, math.radians(-14))


r = scene.render
r.engine = 'CYCLES'
r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = W, H, 100, FPS
r.image_settings.media_type = 'MULTI_LAYER_IMAGE'
r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
r.image_settings.color_depth, r.image_settings.exr_codec = '16', 'ZIP'
layer = scene.view_layers[0]
layer.use_pass_z = True
c = scene.cycles
c.samples, c.use_adaptive_sampling, c.adaptive_threshold = SPP, True, 0.02
c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 6, 2, 4, 0
c.sample_clamp_indirect, c.caustics_reflective = 4.0, False
if '--gpu' in sys.argv:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    c.device = 'GPU'
else:
    r.threads_mode, r.threads = 'FIXED', 24
r.use_persistent_data = True

for frame in range(FIRST, LAST + 1):
    t = 4.5 if SHOT == 'closing' else frame / FPS
    p, turn, colour = card_at(t)
    lit.location, lit.rotation_euler = p, Euler((0, 0, turn))
    glow_colour.default_value = colour
    agent.location = PERSON + Vector((0.62, -0.1, 1.62 + 0.035 * math.sin(t * 2.0)))
    agent.rotation_euler = Euler((0.35, 0.2, 0.6 + 0.30 * t))
    waves.inputs['W'].default_value = 0.16 * t
    aim(t)
    r.filepath = f'{OUT}/{frame:04d}.exr'
    bpy.ops.render.render(write_still=True)
