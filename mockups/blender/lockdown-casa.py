# Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M
#
# LOCKDOWN — casa 3D "graybox" (pilota): spaccato dollhouse a 10 stanze.
# Scaffold style-agnostico: definisce la MAPPA reale in 3D (le stanze vere del gioco),
# camera three-quarter, luci morbide da serata, export GLB per Three.js.
# Lo stile/materiali/arredi veri arrivano coi mockup di Codex: qui c'è la struttura.
#
# Si esegue dentro Blender (via MCP: execute_blender_code, oppure incollato nel Text Editor).

import bpy
import math

# ─── reset scena ──────────────────────────────────────────────────────────────
def reset_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights, bpy.data.curves):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)

# ─── 10 stanze reali del gioco: (nome, piano 0/1, colonna, colore accento RGB) ──
ROOMS = [
    ("CUCINA",            0, 0, (0.95, 0.55, 0.20)),  # arancio caldo
    ("SALONE",            0, 1, (0.85, 0.20, 0.35)),  # rosso
    ("PALESTRA",          0, 2, (0.20, 0.80, 0.85)),  # ciano neon
    ("GABINETTO",         0, 3, (0.55, 0.80, 0.35)),  # verde acido
    ("UFFICIO",           0, 4, (0.35, 0.45, 0.80)),  # blu
    ("BIBLIOTECA",        1, 0, (0.70, 0.55, 0.35)),  # legno
    ("STUDIO",            1, 1, (0.60, 0.65, 0.70)),  # grigio-acciaio
    ("CINEMA",            1, 2, (0.30, 0.20, 0.45)),  # viola buio
    ("BALCONE",           1, 3, (0.15, 0.25, 0.45)),  # notte
    ("10 SFUMATURE",      1, 4, (0.80, 0.10, 0.30)),  # rosso passione
]

ROOM_W, ROOM_D, ROOM_H = 4.0, 4.0, 2.6   # larghezza, profondità, altezza stanza (m)
WALL = 0.12                               # spessore muri/divisori
FLOOR_GAP = 0.25                          # stacco visivo tra i due piani

def mat(name, rgb, rough=0.6, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if emit > 0:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    return m

def box(name, size, loc, material):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0] / 2.0, size[1] / 2.0, size[2] / 2.0)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(material)
    return o

def add_label(text, loc, rgb):
    bpy.ops.object.text_add(location=loc)
    t = bpy.context.active_object
    t.data.body = text
    t.data.align_x = "CENTER"
    t.data.size = 0.5
    t.data.extrude = 0.02
    t.rotation_euler = (math.radians(90), 0, 0)   # in piedi, verso la camera
    t.data.materials.append(mat(f"lbl_{text}", rgb, rough=0.3, emit=2.0))
    return t

# ─── costruzione ────────────────────────────────────────────────────────────────
reset_scene()

floor_mat = mat("pavimento", (0.12, 0.12, 0.14), rough=0.8)
wall_mat  = mat("muro", (0.9, 0.9, 0.92), rough=0.7)

n_cols = 5
total_w = n_cols * ROOM_W
for (name, floor, col, rgb) in ROOMS:
    x = col * ROOM_W - total_w / 2 + ROOM_W / 2
    z0 = floor * (ROOM_H + FLOOR_GAP)
    accent = mat(f"acc_{name}", rgb, rough=0.5, emit=0.0)
    # pavimento stanza (accento tenue)
    box(f"floor_{name}", (ROOM_W - WALL, ROOM_D - WALL, WALL), (x, 0, z0 + WALL / 2), accent)
    # parete di fondo (cutaway: niente parete frontale, si vede dentro)
    box(f"back_{name}", (ROOM_W - WALL, WALL, ROOM_H), (x, ROOM_D / 2 - WALL / 2, z0 + ROOM_H / 2), wall_mat)
    # divisori laterali bassi
    box(f"sideL_{name}", (WALL, ROOM_D - WALL, ROOM_H * 0.9), (x - ROOM_W / 2 + WALL / 2, 0, z0 + ROOM_H * 0.45), wall_mat)
    # etichetta nome stanza, luminosa, verso la camera
    add_label(name, (x, -ROOM_D / 2 + 0.3, z0 + ROOM_H * 0.5), rgb)

# divisore destro dell'ultima colonna + base generale
box("base", (total_w + 1.0, ROOM_D + 1.0, WALL), (0, 0, -WALL), floor_mat)

# ─── camera three-quarter ────────────────────────────────────────────────────────
bpy.ops.object.camera_add(location=(total_w * 0.75, -total_w * 0.85, ROOM_H * 2.4))
cam = bpy.context.active_object
cam.rotation_euler = (math.radians(62), 0, math.radians(38))
bpy.context.scene.camera = cam

# ─── luci: key + fill + ambient caldo ────────────────────────────────────────────
bpy.ops.object.light_add(type="AREA", location=(total_w * 0.4, -total_w * 0.6, ROOM_H * 3.5))
key = bpy.context.active_object; key.data.energy = 1800; key.data.size = 8
bpy.ops.object.light_add(type="AREA", location=(-total_w * 0.5, -total_w * 0.3, ROOM_H * 2.0))
fill = bpy.context.active_object; fill.data.energy = 600; fill.data.size = 10
world = bpy.context.scene.world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.03, 0.03, 0.05, 1.0)
bg.inputs["Strength"].default_value = 0.4

# render settings leggeri
scene = bpy.context.scene
try:
    scene.render.engine = "BLENDER_EEVEE_NEXT"
except TypeError:
    scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080

# ─── export GLB per Three.js ─────────────────────────────────────────────────────
import os
out = os.path.join(os.path.expanduser("~"), "Documents", "GitHub", "IDEAgame", "mockups", "blender", "lockdown-casa.glb")
try:
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=False)
    print("GLB esportato:", out)
except Exception as e:
    print("export GLB saltato:", e)

print("Casa Lockdown graybox creata:", len(ROOMS), "stanze.")
