# PLAN TÉCNICO — Patrón común de catálogos: global en lectura, ajuste por notaría y publicación revisada

> Estado: **⏸ aparcado** (Carles, 3-dic-2026: dirección buena, sin demanda ahora). **Reescrito el 11-dic-2026**
> contra el código, a petición de Carles: el plan de 1-oct suponía que DocFilling era una app aparte y que hacía
> falta una pieza genérica en `sharedlib`. Hoy DocFilling es el paquete `docfilling-core` embebido en Redactor,
> LegiFirma y Pólizas, y ya resolvió el patrón a su manera. Lo que queda con sentido es llevar a los **árboles de
> Consultor** el modelo que ya funciona en DocFilling y en la Biblioteca, y juntar las bandejas de revisión.
> Repo dueño del plan: `mycolegal-shared` (el código, en consultor, platform y admin).
>
> Versión anterior (1-oct-2026): en la historia de git de este fichero (`git log -- PLAN_TECNICO_PATRON_CATALOGOS.md`).
> Al terminar: marcar ✅ y `git mv` a `_archived/`.

> **Estado (verificado contra el código local el 22-dic-2026): ⏸ APARCADO**, sin código. **Propuesta: moverlo a
> `parked/`** (necesita OK de Carles).
> **Repos:** consultor, platform, admin · **Sesión responsable:** ninguna mientras esté aparcado · **Siguiente
> acción:** al retomarlo, F0 (medir los árboles en PROD).
> **Leyenda:** ✅ hecho y verificado · 🟡 hecho en código, despliegue sin confirmar · ⏳ en curso · ⬜ pendiente ·
> ⏸ aparcado · ❌ descartado. `[x]` = hecho; `(evidencia: …)` = dónde se comprobó.

## Fases y tareas

El detalle de cada fase está en el §4.

### F0 · Medir y decidir — ⏸
### F1 · Árboles globales resueltos en lectura — ⏸
### F2 · Publicar árboles con revisión — ⏸
### F3 · Carga de árboles entre entornos por clave — ⏸
### F4 · Admin › «Publicaciones de clientes»: una sola bandeja — ⏸

---

## 1. Qué ha cambiado desde el 1-oct

El plan original proponía un paquete `sharedlib/catalogos/` con un `CatalogAdapter`, tablas genéricas
`catalog_publicaciones`/`catalog_elevaciones` y un sobre único de import/export. Nada de eso existe, y casi
todo lo que resolvía ya está resuelto de otra forma:

| Catálogo | Global | Ajuste por notaría | Publicación por notarías | Import/export | Situación |
|---|---|---|---|---|---|
| **DocFilling** (esquemas y párrafos) | BD, `orgId IS NULL` (`docfilling_esquema`, `docfilling_parrafo`); fuente Drive `_PROD` | fila de la org con `sourceId/sourceVersion/autoUpdate/linkBroken`, **resuelta en lectura** (`redactor/src/lib/catalogo/index.ts` `efectivos`). Hecho para párrafos; esquemas pendiente (Redactor UI F3 + Plantillas F8) | no | `cargar-biblioteca*.{mts,sh}` (dry-run, upsert por clave, huella) | **Es el patrón**, ya hecho sin pieza común |
| **Derecho de uso DocFilling** | — | — | — | — | Hecho con packs de billing (`billing_bundle_docfilling`, `org_docfilling_pack`, `derechoDocfilling`) |
| **Biblioteca: publicaciones de pago** (Consultor) | `resoluciones.orgId = NULL` | — | **sí**: la notaría pide, el SuperAdmin revisa (`pubEstado` PENDIENTE→PUBLICADA/RECHAZADA/RETIRADA), aviso en campana, compra con créditos | `cargar-publicacion.mts` | Hecho el 9/10-dic; revisión **dentro de Consultor** |
| **Biblioteca: documentos propuestos** | `orgId = NULL` | adoptar = copia privada | `propuestaPublica` + adoptar; elevación `publicar-general.ts` | — | Hecho, flujo propio |
| **Requisitos** (golden) | git `consultor/content/req-docs` → `legal_act_documents_global` | `legal_act_document_overrides` (`oculto`, `globalId`, `desfasado*`) | propuestas al golden (`golden_propuesta`, revisión en **Admin › propuestas-catalogo**) | `cargar-golden.ts` | Hecho (C7 del plan viejo) |
| **Datos globales** (notarios, registradores, bancos…) | tablas globales | — | no | Admin: CRUD + «Descargar Excel» + import por catálogo desde `reference-data/` | Suficiente; no gana nada con un sobre común |
| **Árboles de diagnóstico** (Consultor) | **no hay**: `myconsultor_trees.orgId` es NOT NULL | **copia física en cada org** (`distributeTree`, `cloneTrees` del alta) | **sin revisión**: `canPublishTrees` publica y propaga al momento | `arboles.sh export/import` (bundle portable) | **El único que sigue en push** |
| **Actos per-org** (`legal_acts`) | — | 91 copias del mismo catálogo (26-sep) | — | — | Es el paso 6 de `platform/PLAN_TECNICO_CATALOGOS_GLOBALES.md` (aparcado); **no es de este plan** |

Conclusión: **no se hace pieza genérica**. Cada catálogo tiene su forma, y los dos que ya resolvieron el patrón
(DocFilling y la Biblioteca) lo hicieron con unas pocas columnas y una función de resolución, sin necesitar un
adaptador común. La «pieza común» pasa a ser **una convención** (§2) y el trabajo pendiente se concentra en los
árboles (F1–F3) y en una bandeja única de Admin (F4).

## 2. La convención (la que ya siguen DocFilling y la Biblioteca)

1. **Lo global es una fila con `orgId = NULL`** y se resuelve **en lectura**: `efectivo(org, clave)` = la fila de la
   org si existe, si no la global. Nada se copia por adelantado.
2. **El ajuste de una notaría es una fila suya** con `sourceId` (la global), `sourceVersion`, `autoUpdate` y
   `linkBroken`. Editar rompe el vínculo; «volver al catálogo» borra la fila de la org. Si el global cambia, la
   notaría ve el aviso (`originalCambio`, como `redactor/src/lib/catalogo/revision.ts`).
3. **Publicar desde una notaría es una solicitud**: la fila queda privada (`orgId` = autora) en estado pendiente;
   el SuperAdmin aprueba (pasa a `orgId = NULL`, conservando la autoría) o rechaza con motivo; la autora recibe el
   aviso en la campana. Retirar oculta sin quitar lo ya adoptado o comprado. Es el flujo de
   `consultor/src/lib/resoluciones/publicaciones-autor.ts`.
4. **El derecho de uso**, cuando hay cobro, se comprueba **en la resolución**, no en la UI (packs de DocFilling,
   compras de la Biblioteca).
5. **La carga entre entornos** es por clave estable, con huella y dry-run por defecto (como `cargar-biblioteca` y
   `cargar-golden`), nunca un insert anónimo que rompa vínculos.

## 3. Por qué los árboles (medido en PROD el 1-oct-2026; volver a medir en F0)

| | |
|---|---|
| Árboles activos | 1.288 · maestros publicados 13 · copias vinculadas 1.238 (0 rotas, 0 desactualizadas) |
| Nodos | 37.121 → **372 en los maestros**, **36.101 en copias** (~97×) |
| Recorridos | 544, de ellos **367 sobre copias** |

Nadie ha ajustado nunca una copia (0 `linkBroken`): la duplicación no compra nada. Además, `distributeTree` y el
alta deduplican **por título**, y cada árbol nuevo de Micó exige `publish` + `distribute` + relink a mano
(skill `consultor-arboles`).

---

## 4. Detalle de las fases

### F0 · Medir y decidir (1 j) ⏸

- [ ] **F0.1** Volver a medir en PROD (solo SELECT): árboles, copias, `linkBroken`, nodos, recorridos sobre copias,
      y si alguna org ha editado ya una copia.
- [ ] **F0.2** Decidir con los datos la recogida de copias (F1.4): **(a)** la copia se queda como puntero sin nodos
      (el histórico de recorridos no se toca, reversible) o **(b)** remapear los recorridos al global y borrar la
      copia. Recomendación: (a).
- [ ] **F0.3** Decidir qué maestros de Micó pasan a globales (lo esperable: los 13 publicados).

### F1 · Árboles globales resueltos en lectura (6–8 j) ⏸

- [ ] **F1.1** Migración en platform: `myconsultor_trees.orgId` admite NULL (global) + índice parcial de clave
      estable por `(orgId IS NULL, clave)`; los nodos y preguntas cuelgan del árbol como hoy. Idempotente
      (`migration-idempotency.py --check`).
- [ ] **F1.2** `efectivos(orgId)` en `consultor/src/lib/myconsultor/` siguiendo `redactor/src/lib/catalogo/index.ts`:
      lista globales + ajustes de la org, con estado «Del catálogo» / «Ajustado» / «Propio».
- [ ] **F1.3** «Ajustar» crea la fila de la org (copia con vínculo) y «Volver al catálogo» la borra.
- [ ] **F1.4** Recogida: elevar los maestros (F0.3) a `orgId = NULL` y tratar las copias según F0.2. Backup de
      Cloud SQL antes; verificar con `runsql` que los recorridos siguen resolviendo y que el número de nodos cae.
- [ ] **F1.5** Retirar `distributeTree` (ruta inter y botón), el bundle `consultor-trees` del alta (`cloneTrees` en
      `platform/src/lib/catalog-seed/`) y actualizar la skill `consultor-arboles` (deja de hacer falta distribuir y
      relinkar).
- [ ] **F1.6** Los recorridos (`myconsultor_tree_recorridos`) y las badges funcionan igual sobre un árbol global.

### F2 · Publicar árboles con revisión (3 j) ⏸

- [ ] **F2.1** Cualquier org con permiso puede **pedir** publicar un árbol suyo, con el mismo flujo de estados que
      las publicaciones de la Biblioteca (pendiente / publicado / rechazado / retirado, motivo, avisos en campana).
- [ ] **F2.2** Al aprobar, el árbol pasa a global (`orgId = NULL`) conservando autoría; republicar sube versión y
      llega a todas en lectura.
- [ ] **F2.3** Retirar `canPublishTrees` (y su interruptor en Admin); se mantiene `canEditTrees` mientras el «modo
      consulta» siga siendo una prestación.

### F3 · Árboles: carga entre entornos por clave (1–2 j) ⏸

- [ ] **F3.1** `arboles.sh import` hace upsert por clave estable sobre el global (no maestro nuevo + relink), con
      dry-run por defecto, como `cargar-biblioteca`.

### F4 · Admin › «Publicaciones de clientes»: una bandeja (3 j) ⏸

Hoy hay tres bandejas en tres sitios: propuestas al golden (Admin › propuestas-catalogo), publicaciones de pago
(dentro de Consultor) y, tras F2, árboles.

- [ ] **F4.1** Una página en Admin que reúna las solicitudes pendientes de todas (proxy a los endpoints de cada app),
      con aprobar / rechazar con motivo y enlace al detalle. Las tablas y la lógica se quedan en cada catálogo.
- [ ] **F4.2** Decidir si la revisión de publicaciones de pago se queda también en Consultor o solo en Admin.
- [ ] **F4.3** Un único aviso en campana a SuperAdmins al entrar cualquier solicitud.

---

## 5. Riesgos

| # | Riesgo | Mitigación |
|---|---|---|
| R1 | La recogida de copias rompe el histórico de recorridos | F0.2 opción (a), backup y `runsql` antes/después |
| R2 | Árboles propios con el mismo título que un global se toman por copias | Inventario previo por `sourceTreeId`, no por título |
| R3 | La skill y los scripts de Catálogo siguen distribuyendo tras F1 | F1.5 actualiza la skill en el mismo paso |

## 6. Orden

```
F0 ─► F1 ─► F2 ─► F4
        └─► F3
```

Esfuerzo ≈ **14–17 jornadas** (antes 22–26: la pieza genérica, el sobre común y DocFilling salen del plan).

## 7. Fuera de alcance (y dónde vive)

- **DocFilling**: ya sigue la convención. El ajuste de esquemas y el editor para notarías son F3 de
  `mycolegal-redactor/PLAN_TECNICO_REDACTOR.md` y F8 de `PLAN_TECNICO_PLANTILLAS_DOCFILLING_APPS.md`. Los packs
  y el derecho de uso, en billing.
- **Pieza genérica en `sharedlib`** (`CatalogAdapter`, `catalog_publicaciones`, sobre común de import/export):
  descartada el 11-dic-2026. Si un tercer catálogo necesitara lo mismo, se extrae entonces desde los dos casos
  reales.
- **`legal_acts` y demás catálogos per-org de Notaría**: paso 6 de `platform/PLAN_TECNICO_CATALOGOS_GLOBALES.md`.
- **Requisitos**: el maestro sigue siendo git; ya tienen ajuste por org y propuestas al golden.
- **Datos globales**: se quedan con su CRUD, Excel e importadores.
- **Alta de organización**: el clonado desde MycoLegal.base sigue para los catálogos que se clonan; los árboles
  dejan de clonarse (F1.5).
