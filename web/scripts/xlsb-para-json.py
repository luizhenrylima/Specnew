# Lê um .xlsb (Excel binário) sem bibliotecas externas (zip + registros BIFF12) e grava todas as abas como listas
# de linhas em JSON, no mesmo formato do xlsx-para-json.py (células mescladas repetem o valor nas cobertas).
# python.exe -I xlsb-para-json.py <arquivo.xlsb> <saida.json>
# A saída traz a planilha inteira: se a tabela tiver preços, grave-a fora do projeto e extraia só os dados técnicos.
import json
import struct
import sys
import zipfile
import xml.etree.ElementTree as ET

arq, saida = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(arq)


def registros(dados):
    """Gera (tipo, conteúdo) de cada registro BIFF12."""
    i, n = 0, len(dados)
    while i < n:
        b = dados[i]; i += 1
        tipo = b & 0x7F
        if b & 0x80:
            b = dados[i]; i += 1
            tipo |= (b & 0x7F) << 7
        tam, desl = 0, 0
        for _ in range(4):
            b = dados[i]; i += 1
            tam |= (b & 0x7F) << desl
            desl += 7
            if not b & 0x80:
                break
        yield tipo, dados[i:i + tam]
        i += tam


def texto_largo(buf, pos):
    """XLWideString: nº de caracteres (4 bytes) + UTF-16LE. Devolve (texto, próxima posição)."""
    (cch,) = struct.unpack_from("<I", buf, pos)
    pos += 4
    return buf[pos:pos + cch * 2].decode("utf-16-le", "replace"), pos + cch * 2


def rk(v):
    x100, inteiro = v & 1, v & 2
    if inteiro:
        num = (v if v < 0x80000000 else v - 0x100000000) >> 2
    else:
        (num,) = struct.unpack("<d", struct.pack("<Q", (v & 0xFFFFFFFC) << 32))
    return num / 100 if x100 else num


def numero(x):
    return int(x) if isinstance(x, float) and x.is_integer() else x


# textos compartilhados
compart = []
if "xl/sharedStrings.bin" in z.namelist():
    for tipo, c in registros(z.read("xl/sharedStrings.bin")):
        if tipo == 19:  # BrtSSTItem: 1 byte de flags + texto
            compart.append(texto_largo(c, 1)[0])

# abas: BrtBundleSh (156) no workbook.bin -> rId -> arquivo da aba
NSR = "{http://schemas.openxmlformats.org/package/2006/relationships}"
alvo = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.bin.rels")).iter(NSR + "Relationship")}
abas = []
for tipo, c in registros(z.read("xl/workbook.bin")):
    if tipo == 156:
        rid, pos = texto_largo(c, 8)
        nome, _ = texto_largo(c, pos)
        abas.append((nome, "xl/" + alvo[rid].lstrip("/").replace("xl/", "")))

resultado = {}
for nome, caminho in abas:
    linhas, mescladas, linha = {}, [], 0
    for tipo, c in registros(z.read(caminho)):
        if tipo == 0:  # BrtRowHdr
            (linha,) = struct.unpack_from("<I", c, 0)
            continue
        if tipo == 176:  # BrtMergeCell
            mescladas.append(struct.unpack_from("<IIII", c, 0))
            continue
        if not 2 <= tipo <= 11:
            continue
        (col,) = struct.unpack_from("<I", c, 0)
        if tipo == 2:
            val = rk(struct.unpack_from("<I", c, 8)[0])
        elif tipo in (5, 9):
            val = struct.unpack_from("<d", c, 8)[0]
        elif tipo in (6, 8):
            val = texto_largo(c, 8)[0]
        elif tipo == 7:
            val = compart[struct.unpack_from("<I", c, 8)[0]]
        elif tipo in (4, 10):
            val = bool(c[8])
        else:  # erro
            continue
        val = val.strip() if isinstance(val, str) else numero(val)
        if val not in (None, ""):
            linhas.setdefault(linha, {})[col] = val
    for r0, r1, c0, c1 in mescladas:
        val = linhas.get(r0, {}).get(c0)
        if val is None:
            continue
        for rr in range(r0, r1 + 1):
            for cc in range(c0, c1 + 1):
                linhas.setdefault(rr, {}).setdefault(cc, val)
    if not linhas:
        resultado[nome] = []
        continue
    nmax = max(max(l) for l in linhas.values()) + 1
    resultado[nome] = [[linhas[r].get(cc) for cc in range(nmax)] for r in sorted(linhas)]
json.dump(resultado, open(saida, "w", encoding="utf-8"), ensure_ascii=False)
for k, v in resultado.items():
    print(f"ABA {k}: {len(v)} linhas")
