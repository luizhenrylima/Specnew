# Sombreamento suave nos .glb: as faces vinham todas chapadas (use_smooth = False), então estofados, cilindros e
# tampos redondos mostravam os polígonos. Aqui as faces vizinhas com menos de ANGULO graus entre si ficam suaves;
# quinas vivas (caixas, bordas de tampo, pés retos) continuam marcadas. Geometria, UV, materiais e nomes não mudam.
#
# blender.exe -b -P blender-suavizar-glb.py -- <entrada.glb> <saida.glb> [previa.png]
#   previa.png: imagem no estilo das miniaturas (workbench, 420 x 320), para conferir
import math
import os
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blender_camera import fotografar  # noqa: E402

ANGULO = float(os.environ.get("ANGULO", "35"))

args = sys.argv[sys.argv.index("--") + 1:]
entrada, saida = args[0], args[1]
png = args[2] if len(args) > 2 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=entrada)
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    # o glTF chapado repete cada vértice por face: junta os coincidentes (UV e material ficam por face)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(me)
    bm.free()
    if hasattr(me, "free_normals_split"):
        me.free_normals_split()
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(ANGULO))

bpy.ops.export_scene.gltf(filepath=saida, export_format="GLB", export_yup=True, export_image_format="AUTO",
                          export_normals=True, export_apply=True)

if png:
    fotografar(png)
print("OK", saida, flush=True)
