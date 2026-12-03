# Miniatura de cada produto (420 x 320, fundo transparente) a partir do GLB publicado.
# blender.exe -b -P blender-miniaturas.py -- <pasta com os .glb> <pasta de saída> [slug ...]
#
# A câmera fica sempre na mesma direção; a distância e o centro se ajustam para a peça caber inteira, com folga.
import math
import os
import sys
import traceback

import bpy
import numpy as np
from mathutils import Vector

W, H = 420, 320
LENTE, SENSOR = 45, 36
OCUPA = 0.86  # quanto da imagem a peça ocupa

args = sys.argv[sys.argv.index("--") + 1:]
entrada, saida, so = args[0], args[1], set(args[2:])
os.makedirs(saida, exist_ok=True)


def enquadrar(cam, pts):
    P = np.array(pts, dtype=np.float64)
    tam = float(np.linalg.norm(P.max(0) - P.min(0)))
    d = Vector((1.1, -1.7, 0.8)).normalized()
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    R = np.array(cam.rotation_euler.to_matrix())  # colunas: direita, cima, trás
    alvo, dist = (P.max(0) + P.min(0)) / 2, tam * 1.3
    fx = LENTE / (SENSOR / 2)
    fy = fx * W / H
    for _ in range(40):
        L = (P - (alvo + np.array(d) * dist)) @ R
        u, v = -L[:, 0] / L[:, 2] * fx, -L[:, 1] / L[:, 2] * fy  # -1 a 1 na imagem
        alvo = alvo + R[:, 0] * (u.max() + u.min()) / 2 * dist / fx + R[:, 1] * (v.max() + v.min()) / 2 * dist / fy
        dist *= max(u.max() - u.min(), v.max() - v.min()) / 2 / OCUPA
    cam.location = Vector(alvo + np.array(d) * dist)
    cam.data.lens, cam.data.sensor_width, cam.data.sensor_fit = LENTE, SENSOR, "HORIZONTAL"
    cam.data.clip_start, cam.data.clip_end = tam / 1000, tam * 20


def sol(cena, direcao, energia):
    d = bpy.data.lights.new("sol", "SUN")
    d.energy, d.angle = energia, math.radians(25)
    o = bpy.data.objects.new("sol", d)
    o.rotation_euler = (-Vector(direcao)).to_track_quat("-Z", "Y").to_euler()
    cena.collection.objects.link(o)


for arq in sorted(os.listdir(entrada)):
    slug = arq[:-4]
    if not arq.endswith(".glb") or (so and slug not in so):
        continue
    try:
        bpy.ops.wm.read_homefile(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(entrada, arq))
        cena = bpy.context.scene
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ v.co for o in cena.objects if o.type == "MESH" for v in o.data.vertices]
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        cena.collection.objects.link(cam)
        cena.camera = cam
        enquadrar(cam, pts)

        cena.render.engine = "CYCLES"
        cena.cycles.device = "CPU"
        cena.cycles.samples = 48
        cena.cycles.use_denoising = True
        cena.cycles.max_bounces = 6
        cena.cycles.transparent_max_bounces = 12
        cena.world = bpy.data.worlds.new("mundo")
        cena.world.use_nodes = True
        fundo = cena.world.node_tree.nodes["Background"]
        fundo.inputs[0].default_value, fundo.inputs[1].default_value = (1, 1, 1, 1), 0.5
        sol(cena, (0.7, -0.5, 1.0), 1.35)
        sol(cena, (-0.9, -0.4, 0.5), 0.35)

        cena.render.resolution_x, cena.render.resolution_y = W, H
        cena.render.film_transparent = True
        cena.render.image_settings.file_format = "PNG"
        cena.render.image_settings.color_mode = "RGBA"
        cena.view_settings.view_transform = "Standard"
        cena.render.filepath = os.path.join(saida, slug + ".png")
        bpy.ops.render.render(write_still=True)
        print(f"OK {slug}", flush=True)
    except Exception:
        print(f"ERRO {slug}\n{traceback.format_exc()}", flush=True)
