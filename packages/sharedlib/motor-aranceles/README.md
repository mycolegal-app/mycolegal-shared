# @mycolegal-app/sharedlib/motor-aranceles

El motor único de minutación de MycoLegal. Calcula minutas del Arancel de los Notarios (RD 1426/1989) y de pólizas
(Decreto de 15-12-1950) con lo que dice el catálogo universal. **Aquí no hay ninguna cifra**: las cifras, los criterios
por acto, los especiales, los costes y las opciones de cada notaría son datos del catálogo
(`vocabulario/arancel_*.md` → `catalogos/arancel.json` → tablas `arancel_*_global`).

```ts
import { cargarCatalogoArancel, conceptosDelActo, calcularMinuta } from '@mycolegal-app/sharedlib/motor-aranceles';

const cat = await cargarCatalogoArancel(prisma);          // lee siempre: una carga del catálogo surte efecto sin desplegar
const e = conceptosDelActo(cat!, {
  codigo: '0501',
  fecha: '2026-11-28',
  hechos: { bases: { precio: 200000 }, foliosMatriz: 9, copias: [{ tipo: 'autorizada', folios: 9 }] },
}, politicaDeLaNotaria);
const minuta = calcularMinuta(cat!, {
  fecha: '2026-11-28',
  conceptos: e.conceptos,
  especiales: e.especiales,
  costes: [{ codigo: 'SELLO' }],
  retiene: clienteRetiene,
});
// minuta.lineas[i].traza → versión de cifras, fila del acto, especial y conmutador aplicados
```

## Capas

| Capa | Dónde vive |
|---|---|
| La ley (cifras por régimen y fecha) | catálogo: `VersionCifras` |
| El criterio por acto | catálogo: `FilaActo` |
| La política de la notaría | catálogo define el `Conmutador` (opciones, por defecto, doctrina); la notaría elige en su configuración (`Politica`) |
| Los hechos del caso | la app o MycoBot (`Hechos`, o `ConceptoMinuta` directos) |
| El mecanismo | este paquete |

## Redondeo

Seis decimales en cada operación (al alza desde 5) y al céntimo sólo la suma de cada bloque: arancel, suplidos y
costes. El impuesto y la retención, sobre las sumas ya redondeadas.

## Pruebas

`npm test`. `tests/catalogo-boe.ts` trae las cifras del RD 1426/1989 copiadas del texto consolidado del BOE; los
resultados esperados de `tests/motor.test.ts` están calculados aparte con decimales exactos.
