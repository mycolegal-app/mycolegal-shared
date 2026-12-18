#!/usr/bin/env python3
"""Regenera `src/iui/rutas-ctn.ts` desde el índice del XSD del CTN que mantiene el catálogo.

    python3 scripts/generar-rutas-ctn.py ../../../mycolegal-consultor/content/req-docs/iui/rutas.json
    python3 scripts/generar-rutas-ctn.py <rutas.json de la v01.23> rutas-ctn-v0123.ts RUTAS_CTN_V0123 v01.23

Argumentos opcionales: fichero de salida (en src/iui/), nombre de la constante y etiqueta de la versión. Conviven
dos versiones del XSD del CTN: IU2007 (raíz DOCS_NOT) y la v01.23 de sep-2026 (raíz DOC_NOT, un documento por
fichero). Ver modelo.ts, `EsquemaIui`.

El índice (`iui/rutas.json`, de `iui/indice_xsd.py`) se genera desde los XSD IU2007. Aquí se copia
sin la documentación: el serializador sólo necesita el orden, la cardinalidad, las elecciones, los
códigos admitidos y el tipo base. Plan REQ_CATALOGO_IUI, F5.1.
"""
import json
import sys
from pathlib import Path

origen = Path(sys.argv[1])
fichero = sys.argv[2] if len(sys.argv) > 2 else 'rutas-ctn.ts'
constante = sys.argv[3] if len(sys.argv) > 3 else 'RUTAS_CTN'
etiqueta = sys.argv[4] if len(sys.argv) > 4 else None
d = json.loads(origen.read_text())
salida = {}
for ruta, v in d['rutas'].items():
    e = {'p': v['pos'], 'n': v.get('min', 0)}
    if v.get('max') is not None:
        e['x'] = v['max']
    if v.get('hoja'):
        e['h'] = 1
        if v.get('base'):
            e['b'] = v['base']
        if v.get('enumeracion'):
            e['e'] = v['enumeracion']
        if v.get('restricciones'):
            e['r'] = v['restricciones']
    if v.get('eleccion'):
        e['c'] = v['eleccion']
    salida[ruta] = e
destino = Path(__file__).resolve().parent.parent / 'src' / 'iui' / fichero
importar = constante != 'RUTAS_CTN'
destino.write_text(
    '// GENERADO por scripts/generar-rutas-ctn.py desde el índice del XSD del CTN del catálogo\n'
    f"// (iui/rutas.json, versión {etiqueta or d.get('version')}, raíz {d.get('raiz', 'DOCS_NOT')}). No editar a mano.\n"
    '//\n'
    '// p = posición entre hermanos (xs:sequence), n/x = mínimo/máximo, h = hoja, b = tipo base,\n'
    '// e = códigos admitidos, r = restricciones del tipo (length, pattern, totalDigits…), c = xs:choice.\n'
    + ("import type { RutaCtn } from './rutas-ctn';\n\n" if importar else
       'export interface RutaCtn { p: number; n: number; x?: number; h?: 1; b?: string; e?: string[]; r?: Record<string, string>; c?: string }\n\n')
    + f'export const {constante}: Record<string, RutaCtn> = {json.dumps(salida, ensure_ascii=False, separators=(",", ":"))};\n'
)
print(f'{len(salida)} rutas → {destino}')
