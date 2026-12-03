# Miniatura de .glb soltos, no mesmo estilo da prévia do blender-montar-glb.py (workbench, 420 x 320, mesma câmera).
# Usada depois do corrigir-medidas-glb.mjs, para a miniatura mostrar o 3D corrigido.
# blender.exe -b -P blender-previa-glb.py -- <pasta com os .glb> [nome ...]   ->  <pasta>/<nome>.png
# Sem nomes, faz de todos os .glb da pasta (inclusive os -original, para comparar).
import os
import sys
import traceback

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blender_camera import fotografar  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
pasta, so = args[0], set(args[1:])

for arquivo in sorted(os.listdir(pasta)):
    nome = arquivo[:-4]
    if not arquivo.endswith(".glb") or (so and nome not in so):
        continue
    try:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(pasta, arquivo))
        fotografar(os.path.join(pasta, nome + ".png"))
        print(f"OK {nome}", flush=True)
    except Exception:
        print(f"ERRO {nome}\n{traceback.format_exc()}", flush=True)
