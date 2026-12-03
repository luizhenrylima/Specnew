# Câmera das miniaturas (workbench, 420 x 320), usada por blender-montar-glb.py, blender-previa-glb.py e
# blender-suavizar-glb.py. Mesma direção e distância de sempre (diagonal da caixa x 1,25); só afasta mais quando
# algum ponto do móvel sairia da imagem (mesas compridas, peças altas e estreitas), deixando uma folga na borda.
import bpy
import numpy as np
from mathutils import Vector

LARGURA, ALTURA, LENTE, SENSOR = 420, 320, 45, 36
DIRECAO = Vector((1.1, -1.7, 0.8)).normalized()
FOLGA = 0.95  # o ponto mais afastado fica a no máximo 95% da meia-largura/meia-altura da imagem
MAX_PONTOS = 300_000


def pontos(obs):
    lista = []
    for o in obs:
        n = len(o.data.vertices)
        if not n:
            continue
        co = np.empty(n * 3, dtype=np.float64)
        o.data.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        m = np.array(o.matrix_world)
        lista.append(co @ m[:3, :3].T + m[:3, 3])
    p = np.concatenate(lista)
    return p[:: max(1, len(p) // MAX_PONTOS)] if len(p) > MAX_PONTOS else p


def distancia(p):
    lo, hi = p.min(0), p.max(0)
    centro, tam = (lo + hi) / 2, float(np.linalg.norm(hi - lo))
    frente = -DIRECAO
    direita = frente.cross(Vector((0, 0, 1))).normalized()
    cima = direita.cross(frente).normalized()
    tx = SENSOR / 2 / LENTE  # o sensor vale para o lado maior (largura)
    ty = tx * ALTURA / LARGURA
    v = p - centro
    perto = v @ np.array(DIRECAO)  # quanto o ponto está à frente do centro, na direção da câmera
    precisa = np.maximum(perto + np.abs(v @ np.array(direita)) / (tx * FOLGA), perto + np.abs(v @ np.array(cima)) / (ty * FOLGA))
    return Vector(centro), max(tam * 1.25, float(precisa.max()))


def fotografar(saida):
    cena = bpy.context.scene
    cena.render.engine = "BLENDER_WORKBENCH"
    cena.display.shading.light = "STUDIO"
    cena.display.shading.color_type = "TEXTURE"
    cena.render.resolution_x, cena.render.resolution_y = LARGURA, ALTURA
    cena.view_settings.view_transform = "Standard"
    centro, d = distancia(pontos([o for o in cena.objects if o.type == "MESH"]))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cena.collection.objects.link(cam)
    cena.camera = cam
    cam.location = centro + DIRECAO * d
    cam.rotation_euler = (centro - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = LENTE
    cam.data.sensor_width = SENSOR
    cam.data.clip_end = max(100.0, d * 4)
    cena.render.filepath = saida
    bpy.ops.render.render(write_still=True)
