# Gira imagens 90 graus (texturas de madeira com o veio deitado; o visualizador espera o veio em pé).
# blender.exe -b -P blender-girar.py -- "entrada|saida.jpg" ...
import sys

import bpy
import numpy as np

for par in sys.argv[sys.argv.index("--") + 1:]:
    entrada, saida = par.split("|")
    im = bpy.data.images.load(entrada)
    w, h = im.size
    p = np.rot90(np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)).copy()
    out = bpy.data.images.new("girada", p.shape[1], p.shape[0], alpha=False)
    out.pixels = p.ravel()
    out.filepath_raw = saida
    out.file_format = "JPEG"
    out.save()
    print("GIRADO", saida, flush=True)
