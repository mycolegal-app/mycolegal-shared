# PLAN TÉCNICO — Plantillas de documento con el motor DocFilling en Legifirma y Pólizas

> Estado: **F0–F7 cerradas (F2 descartada); queda F8, el editor en Redactor (añadida 11-dic-2026). Plan activo.** Corte de lanzamiento (F5+F6) en PROD el 27-nov (legifirma e25bb12, polizas 18f64f3, platform d04effb; e2e TEST 211/0 y 22/0). Micó ya tenía en Config ciudad, colegio y notario firmante: nada que copiar. 27-nov, tarde, en LOCAL: editor CodeMirror (ui 3.2.82), regla común del notario firmante (sharedlib 0.12.50, `server/notarios-firmantes`; Redactor la adopta en su código) y siembra sin `*-config` ni `archivo-personas` (platform 8fece60); TEST/PROD con OK de Carles. Revisado 3-dic-2026: F0, F1, F3, F5, F6 y F7 hechas (F1 y F3 con el diseño cambiado: tabla `documento_membrete`); F2 y F4 a medias porque Redactor conserva sus piezas (predefinidos, almacén, `docfilling-lang`) · Fecha: 16-nov-2026 (rev. 2), 27-nov (código y LOCAL)
> (`sharedlib` + `ui`); consumidoras: `mycolegal-legifirma` y `mycolegal-polizas`; toca también `mycolegal-platform`
> (esquema compartido) y `mycolegal-redactor` (piezas que se suben a shared).
>
> Hoy las plantillas de documento de estas dos apps sólo sustituyen `{{clave}}`, sin condiciones ni formatos, y salen
> en PDF desde un HTML. Este plan las pasa a **sintaxis DocFilling compuesta con `docfilling-core`** y **sólo produce
> `.docx`, fusionado con el Word de la notaría** (membrete, logo, fuentes, cabecera y pie), como Redactor. Les da además
> un **editor común** que la notaría usa desde cada app, sobre la tabla `document_templates` que ya comparten.
>
> Cuando llegue al 100 % → mover a `completed/`.
>
> **Estado (verificado contra el código local el 22-dic-2026):** F0, F1 y F3–F7 ✅; F2 ❌ (descartada el 3-dic). F8
> ⬜. **Las casillas `[ ]` de F1–F7 en el §4 son históricas**: la fase se cerró con el diseño cambiado o por decisión
> de Carles.
> F8 es el mismo trabajo que la F3 de `mycolegal-redactor/PLAN_TECNICO_REDACTOR.md` («Editor para las notarías»),
> donde están las tareas. El ajuste por org de párrafos existe (`redactor/src/lib/catalogo/parrafos.ts`), pero no hay
> escritura de esquemas de organización (no existe `src/app/api/libreria/esquema`).
> **Propuesta:** mover este plan a `completed/` y seguir el editor solo en el plan de Redactor. Necesita el OK de
> Carles.
> **Repos:** shared, legifirma, polizas, platform, redactor · **Sesión responsable:** Redactor (F8) · **Siguiente
> acción:** decidir el cierre.
> **Leyenda:** ✅ hecho y verificado · 🟡 hecho en código, despliegue sin confirmar · ⏳ en curso · ⬜ pendiente ·
> ⏸ aparcado · ❌ descartado. `[x]` = hecho; `(evidencia: …)` = dónde se comprobó.

## Fases y tareas

El detalle y las casillas históricas están en el §4.

### F0 · Medir — ✅
### F1 · `sharedlib` — ✅
### F2 · Redactor sobre las piezas subidas — ❌ (Carles, 3-dic)
### F3 · Esquema compartido — ✅ (con otro diseño: tabla `documento_membrete`)
### F4 · Modo DocFilling del editor en `ui` — ✅ (con lo hecho; mover `docfilling-lang` a `ui` ❌)
### F5 · LegiFirma — ✅ (PROD 27-nov)
### F6 · Pólizas — ✅ (PROD 27-nov)
### F7 · Pruebas y despliegue — ✅
### F8 · Editor de párrafos y esquemas en Redactor — ⬜ (tareas en `PLAN_TECNICO_REDACTOR.md`, F3)
- [ ] F8.1 Decisiones de alcance con Carles: capa propia, quién edita e historial.
- [ ] F8.2 Ejecutar la F3 del plan de Redactor.

---

## 1. Por qué

### 1.1 Lo que hay

| | Legifirma | Pólizas |
|---|---|---|
| Plantillas | `RECIBO_PROVISION`, `OFICIO_TRASLADO` | `INTERVENCION_POLIZA` (castellano y catalán, #653) |
| Catálogo | `legifirma/src/lib/printers/document-catalog.ts` | `polizas/src/lib/printers/document-catalog.ts` |
| Formato guardado | HTML a pelo (`bodyFormat = HTML`) | Markdown (`bodyFormat = MARKDOWN`, #622) |
| Editor | `DocumentTemplatesManager` de `ui` (TipTap + modo HTML), en *Admin → Plantillas → Documentos* | `MarkdownEditor` de `ui` (TipTap ↔ markdown), en *Mantenimientos → Intervención* |
| Datos de la notaría | claves `notaria_*` de su `Configuracion` | ídem, las suyas |
| Salida | PDF (recibo: descarga; oficio: en el navegador) + texto plano del oficio para SIGNO/SIC (#127) | PDF en el navegador + `.docx` desde el mismo HTML (#654) |
| Membrete | Un recuadro HTML con los datos de la organización | Una línea de pie |

**El PDF no lo usa nadie más.** Ni se envía por correo, ni se archiva, ni se firma. Las tres rutas lo devuelven al
navegador y ahí acaba (comprobado el 16-nov en `provision-recibo/route.ts`, `oficio/route.ts` y
`polizas/[id]/intervencion/route.ts`). Quitarlo no rompe ningún flujo.

### 1.2 Lo que se gana

1. **Las condiciones pasan al texto.** `buildOficioMacros` (`legifirma/src/lib/printers/oficio-traslado.ts:107`) calcula
   en código `docTrasladado`, `expedidaFirmada`, `dichoDoc` y `tipoNumeracion` sólo porque la plantilla no admite
   condiciones. Con el motor, la notaría lo ve y lo edita:
   `{{IF TIPO_DOC == 'POLIZA'}}el testimonio de la póliza{{ELSE}}la copia de la escritura{{ENDIF}}`.
2. **Formatos del motor** en lugar de valores ya formateados en el backend: `{{FECHA#date_long}}`, `{{IMPORTE#amount}}`
   y `{{X#words}}`, iguales en castellano y en catalán (`compose(…, locale)`).
3. **Listas.** Los `comparecientes` de Pólizas llegan hoy como un bloque de texto ya montado. Con `FOR EACH`
   la plantilla decide cómo se escribe cada uno (lista = JSON en el valor, convención F5.25 de Redactor).
4. **Membrete real.** El Word sale con el membrete de la notaría, y el diseño lo cambia la notaría en su propio Word,
   no nosotros en código.
5. **Validación con el motor de verdad** al guardar. Hoy una plantilla mal escrita sale mal y nadie se entera.
6. **Una sola sintaxis y unos solos datos de la notaría** en la flota, los mismos que en Redactor.

### 1.3 Comprobado el 16-nov (no es teoría)

- `compose()` resuelve un IF en línea con `ELSE`, `#amount` y `#date_long` sobre el texto real del oficio. Salida:
  «He trasladado a papel el testimonio de la póliza, número 1234. Importe: 50,00 euros.»
- **El `MarkdownEditor` actual no sirve para esta sintaxis**: el paso markdown → HTML → markdown (`marked` +
  `turndown`) devuelve `{{SOLICITANTE\_NOMBRE}}` e `{{IF TIPO\_DOC == "POLIZA"}}`, y convierte las líneas de
  `{{IF}}`/`{{ENDIF}}` en saltos forzados dentro del mismo párrafo. Rompería todas las plantillas **sin avisar**.
  Por eso este plan **no edita con TipTap**: edita texto plano.
- Un campo sin valor sale como **`[NO DISPONIBLE]`** (hoy, vacío). Ver D4.
- `validateText()` da **W056 «usado sin DECLARE explícito»** en cada campo. Aquí los campos los pone la app y nunca se
  declaran, así que ese aviso se filtra (§3.4).
- La fusión de platform (`platform/src/lib/docx/merge.ts`) **conserva tal cual** cabecera, pie, márgenes y tamaño de
  la plantilla (`<w:sectPr>`), **no rellena campos en la cabecera** y ya entiende `{{WORD_STYLE:X}}` y `{{PAGEBREAK}}`
  en el cuerpo. Sin plantilla, `/internal/docx` responde `400 missing_referencia` a propósito.
- La plantilla de respaldo de Redactor (`redactor/plantillas/PLANTILLA_REFERENCIA_NOTARIAL.docx`) es **de escritura**
  (papel timbrado, geometría de 54 caracteres por línea). **No sirve para un recibo o un oficio**, que son cartas.

---

## 2. Decisiones

| # | Decisión | Estado |
|---|---|---|
| **D1** ✅ | Alcance de la sintaxis | **Decidido (Carles, 16-nov).** Campos de la app, **campos predefinidos de la notaría** (`{{SYSTEM:NOMBRE_NOTARIO}}` y los demás, §3.6), `IF`/`ELSE`/`ENDIF`, formatos `#…`, `FOR EACH`, `{{ABORT: texto}}` (antes `BLOQUEO`, alias obsoleto desde core 0.1.62), y para el Word `{{WORD_STYLE:X}}` y `{{PAGEBREAK}}`. Fuera: `DECLARE`, `:INPUT`, `:REQ`, `INCLUDE` y biblioteca. No son esquemas de Redactor: no entran en el catálogo de atributos ni en la biblioteca |
| **D2** ✅ | Presentación | **Consecuencia de D6.** Ya no hay marco HTML ni CSS en el catálogo: la presentación es la del Word de la notaría. El cuerpo sólo lleva texto y, cuando haga falta, el nombre de un estilo de su plantilla. Desaparece el uso de `cssOverride` en las plantillas DocFilling |
| **D3** ✅ | Qué puede editar la notaría | **Decidido (Carles, 16-nov): todo el texto.** También la cláusula de protección de datos: va al final del cuerpo, con `{{WORD_STYLE:Texto legal}}` para que salga con la letra pequeña que la notaría defina en su Word. El diseño (cabecera, logo, pie, márgenes) lo edita en su propio Word |
| **D4** | Campo sin valor | Por defecto: **sale vacío**, como hoy. La generación avisa (las `warnings` de `composeWithDiagnostics`) y la vista previa lo marca. En un documento que se entrega al cliente, un `[NO DISPONIBLE]` es peor que un hueco |
| **D5** | Nombres de campo | Por defecto: convención DocFilling (`numeroRecibo` → `NUMERO_RECIBO`). Se hace ahora, con tres plantillas |
| **D6** ✅ | Membrete y formato de salida | **Decidido (Carles, 16-nov): fusión con el Word de la notaría, y SÓLO `.docx`. Se elimina la generación de PDF** en estas tres plantillas. No hace falta la F2.7 de `PLAN_TECNICO_CALIDAD_MOTOR` (Word → PDF en platform). La versión en texto plano del oficio para SIGNO/SIC (#127) se mantiene |
| **D7** | Archivo y Tramitación | Por defecto: **no entran**. También usan `DocumentTemplatesManager`; el componente gana un modo nuevo y ellas siguen igual, con su PDF |
| **D9** ✅ | Cuántos Word de membrete | **Decidido (Carles, 16-nov): uno por plantilla** de Legifirma o de Pólizas (§3.3). Sin Word común por app |
| **D8** | Plantilla sin Word subido | Por defecto: **plantilla de carta genérica** (A4, márgenes normales, estilos `Texto legal` y los de encabezado definidos) que viaja con `sharedlib`. El cuerpo por defecto de cada plantilla **empieza por los datos de la notaría** con campos `SYSTEM:`, para que sin membrete el documento no salga anónimo. **Nunca** se cae a la plantilla de escritura de Redactor |

**Consecuencia que hay que asumir (D6):** el recibo de provisión se entrega en mano. Hoy se descarga un PDF y se
imprime; ahora se descarga un Word, se abre y se imprime. Es un paso más en el mostrador.

---

## 3. Diseño

### 3.1 Formato nuevo en la tabla

`BodyFormat` (`sharedlib/document-render.ts:22`) pasa de `'HTML' | 'MARKDOWN'` a **`'HTML' | 'MARKDOWN' | 'DOCFILLING'`**.
La columna `bodyFormat` ya existe (#622) y es `VarChar(10)`: **no hay migración para esto**. Las filas `HTML` y
`MARKDOWN` que ya existan se tratan en F4/F5.

El editor y la generación leen el formato **de la fila guardada**, no del catálogo, para que una plantilla antigua no
se interprete con la sintaxis nueva.

### 3.2 Generación (servidor)

```
plantilla DOCFILLING + valores (de la actuación / póliza) + predefinidos de la notaría (§3.6)
  → escapar valores de DATO (no los de condición)               ← sharedlib
  → composeWithDiagnostics(plantilla, valores, locale)          ← docfilling-core
  → markdown final + warnings
  → elegir el Word de la notaría para ese documento (§3.3)      ← sharedlib
  → platform POST /internal/docx { markdown, referencia }       ← ya existe (camino de fusión, F2.6)
  → .docx  (y avisos: estilos que la plantilla no define)
```

- **Escapado.** Lo que hoy hace `escapeHtml`, que un nombre de cliente no pueda inyectar formato ni etiquetas, pasa a
  `escapeMarkdown`, que ya existe en `sharedlib`, **sólo en los campos de dato**. Los campos que aparecen en un `IF` o
  gobiernan un `FOR EACH` van tal cual: escaparlos cambiaría la comparación (`TIPO\_DOC`). Se distinguen con
  `parseFields`/`classifyField` del motor. Test obligatorio: un nombre `**Juan**_<b>x</b>` sale literal en el Word.
- **Texto plano del oficio (#127):** mismo markdown final, sin marcas. Ya no sale de un HTML.
- **Se borra** el camino HTML → PDF y HTML → `.docx` de estas tres plantillas: `renderPdf`/`renderDocx(html)`,
  `markdownToDocumentHtml` de Pólizas y el CSS por defecto. `/internal/pdf` sigue para las demás apps.

### 3.3 El Word de la notaría

Se reutiliza lo que ya tiene Redactor:

| Pieza | Hoy en | Se hace |
|---|---|---|
| Tabla `DocfillingPlantillaEstilo` | BD compartida `mycolegal_app` (canónica en platform) | Se amplía su **ámbito** (abajo). Migración en platform |
| Fichero `.docx` | Bucket de la Unidad de Red, `redactor/plantillas/<org>/<huella>.docx` (`redactor/src/lib/plantillas/almacen.ts`) | El almacén **sube a `sharedlib`**, con el prefijo como parámetro (`legifirma/…`, `polizas/…`) |
| Validación al subir | `platform/src/lib/docx/validar-plantilla.ts` | Sin cambios; se le pasan los estilos que usan estas plantillas (`Texto legal`…) |
| Elección por escalera | `redactor/src/lib/plantillas/index.ts` | La lógica sube a `sharedlib`; Redactor la usa desde ahí |

**Ámbito nuevo: un Word por plantilla (D9).** Hoy: `ESQUEMA → ACTO → FAMILIA → TODOS → referencia del repo`, todo de
escrituras. Se añade **un solo ámbito, `DOCUMENTO`**, con `ambitoCodigo` = `<app>:<eventKey>`
(`legifirma:RECIBO_PROVISION`, `legifirma:OFICIO_TRASLADO`, `polizas:INTERVENCION_POLIZA`). Cada plantilla tiene **su**
Word, como mucho uno activo. Si no lo hay, la **carta genérica (D8)**. **No hay Word común por app** y la escalera
**no mira `TODOS`**, que es la de escritura.

En Pólizas, castellano y catalán son la misma plantilla (`eventKey`) en dos filas de `idioma`, así que **comparten el
Word**: el membrete no cambia con la lengua del texto.

**Dónde se sube.** Junto al texto de cada plantilla, en la misma pantalla (§3.5), apartado *Membrete*: subir, ver la
validación (estilos que faltan) y sustituir o quitar. No hay que elegir a qué documento se aplica: es el de la plantilla
que se está editando.

### 3.4 Validación (servidor, al guardar)

`validarPlantillaDocumento(texto, camposDelCatalogo, predefinidos)` en `sharedlib`:

- `validateText()` del motor; **bloquean** los `error`. Los `warning` se muestran sin bloquear, y **W056 se filtra** (§1.3).
- Campo que **no está en el catálogo** de esa plantilla ni es un `SYSTEM:` conocido → error propio
  («`NOTARIO_NOMBRES` no existe; ¿quisiste decir `SYSTEM:NOMBRE_NOTARIO`?»).
- Directivas fuera de D1 (`DECLARE`, `INCLUDE`, `:INPUT`…) → error.
- `{{WORD_STYLE:X}}` con un estilo que la plantilla activa de la notaría no define → aviso (no bloquea: la fusión saca
  el párrafo con el estilo por defecto).

Misma regla que el editor de párrafos de Redactor: valida el motor, no una segunda gramática escrita a mano.

### 3.5 Editor común (`ui`)

**`DocumentTemplatesManager` gana un modo `DOCFILLING`**, que se activa cuando la fila es de ese formato. Cada app lo
sigue teniendo donde lo tiene, y Pólizas deja su `MarkdownEditor` para la diligencia.

- **Texto plano con CodeMirror** y el resaltado DocFilling. Se **sube a `ui`** lo que hay en Redactor
  (`src/components/codigo/docfilling-lang.ts`, `docfilling-theme.ts`) y **Redactor pasa a importarlo de `ui`**.
- **Carga diferida** (`dynamic import`) de CodeMirror: sólo pesa en el modo DocFilling.
- **Paleta con dos grupos:** *Datos del documento* (los `macros` del catálogo, con su ejemplo) y *Datos de la notaría*
  (los predefinidos, con su valor actual; si falta uno, se marca y se dice dónde configurarlo). Al pulsar uno se
  inserta; hay botones para insertar una condición y un estilo.
- **Diagnósticos en línea** al pulsar *Comprobar* y al guardar, con el arreglo (`fix`) que propone el motor.
- **Vista previa:** en la propia pantalla, el texto compuesto con los ejemplos (markdown → HTML, sólo para leer; los
  campos vacíos marcados), y un botón **«Descargar Word de prueba»** que hace la fusión real con el Word de la
  notaría. Sustituye al PDF de vista previa de hoy.
- **Apartado Membrete** (§3.3).
- **Restaurar el texto por defecto** (ya está).

Lo que **no** se hace: validación mientras se escribe, IA o esconder la sintaxis. Eso es el editor avanzado de Doku (F6
del plan de UI de Redactor); si llega, sustituye a este modo sin tocar el resto.

### 3.6 Campos predefinidos de la notaría (D1)

Los **mismos que Redactor**, con la misma sintaxis: `{{SYSTEM:NOMBRE_NOTARIO}}`, `POBLACION_NOTARIO`,
`COLEGIO_NOTARIAL`, `DIRECCION_NOTARIA`, `MUNICIPIO_NOTARIA`, `COMUNIDAD_AUTONOMA`. El motor ya entiende `SYSTEM:`.
El objetivo: que la notaría escriba sus datos una vez y le sirvan en las tres apps.

- **Una sola fuente.** Hoy los calcula `redactor/src/lib/generacion/predefinidos.ts` (`predefinidosDeOrg`): tabla
  `docfilling_campo_predefinido` (BD compartida), identidad de la organización en auth y notarios de `user_roles`.
  **Sube a `sharedlib`** con un puerto para Prisma (como `requisitos-core`) y **Redactor la usa desde ahí**. Si no,
  dos derivaciones de la dirección acabarían diciendo cosas distintas (#1074, 13-nov).
- **Nuevos:** `TELEFONO_NOTARIA`, `EMAIL_NOTARIA`, `WEB_NOTARIA`, derivados de la identidad. Los usa el recibo y
  quedan para Redactor.
- **Sustituyen** a las macros de la notaría de los catálogos (`notariaNombre`, `notariaDireccion`, `notarioColegio`…)
  y, con ellas, a las claves `notaria_*` de la `Configuracion` de cada app. **Al pasar a cada app** (F4/F5): si un
  predefinido está vacío y la app tiene su `notaria_*` relleno, se copia una vez al predefinido. Luego la clave de la
  app deja de leerse.
- **Notario que firma.** Si la actuación o la póliza ya dicen qué notario es (oficio, diligencia), **ese gana**: quién
  firma es propiedad del documento, no de la organización. El predefinido sólo se usa si el documento no lo dice.

### 3.7 Dependencias

- `sharedlib` depende de `docfilling-core` **sólo desde un subpath nuevo** (`@mycolegal-app/sharedlib/document-docfilling`),
  con `docfilling-core` como `peerDependency`. Las apps que no lo usan no lo cargan.
- Las dos consumidoras declaran `docfilling-core`, lo añaden a `transpilePackages` (hoy sólo Redactor) y su espejo de
  Prisma gana `DocfillingPlantillaEstilo` y `DocfillingCampoPredefinido`.
- Cableado de flota: `apps.json` `usesDocfillingCore` en las dos apps, y los sitios de la memoria *«paquete shared
  nuevo»*. El paquete ya existe; lo nuevo es que tenga **más consumidoras** (`CONSUMER_APPS`, lockfile de cada app).
- Configuración del bucket de plantillas (`PLANTILLAS_BUCKET` y GCS) en Legifirma y Pólizas, en los tres entornos, con
  su IAM (memoria *«secreto nuevo sin IAM rompe deploy»*).

---

## 4. Detalle de las fases

### F0 · Medir · *sin código* ✅
- [x] D1, D3, D6 y D9 decididas (16-nov).
- [ ] D4, D5, D7 y D8: valen los valores por defecto si Carles no dice otra cosa.
- [x] **Medido en PROD el 16-nov** (`runsql.sh`, sólo lectura, con consulta de control y comprobación de que las tablas
      existen):
      - **Plantillas guardadas: 0** de Legifirma y 0 de Pólizas. `document_templates` tiene una sola fila en PROD, de
        Tramitación (`actas:bmn:certificados`, Micó), fuera de alcance. **No hay nada que convertir**: todas las
        notarías usan el texto por defecto del catálogo.
      - **Word de membrete subidos: 0.** `docfilling_plantilla_estilo` está vacía; tampoco Redactor tiene ninguno en
        PROD. Al principio todas las plantillas saldrán con la carta genérica (D8) hasta que la notaría suba el suyo.
      - ⚠️ **Corregido el 27-nov:** la medición de abajo miró sólo `configuracion` (la común, que escribe Config ›
        Organización vía `notaria/api/inter/org-config` y que lee Pólizas). **Legifirma lee otra tabla,
        `legifirma_configuracion`**, que no se midió. Medida el 27-nov en PROD: **167 organizaciones** tienen allí
        `notaria_ciudad`, `notaria_notario_colegio` y `notaria_notario_nombre`, **todas vacías salvo Micó** (las tres
        rellenas). Y en la común, Micó **no** tiene `notaria_ciudad` ni `notaria_notario_colegio`. Consecuencia para F5:
        antes de que Legifirma deje de leer su tabla, copiar esos tres valores de Micó a la configuración común (o al
        predefinido); si no, Micó pierde datos que hoy sí le salen.
      - **Claves `notaria_*`: 0 en toda la tabla `configuracion`.** Las 49 organizaciones con datos tienen sólo
        claves `org.*` (`org.nombre_comercial`, `org.direccion`, `org.telefono`, `org.email_contacto`, `org.cif`).
        No hay nada que copiar a los predefinidos.
      - **Predefinidos:** sólo Micó, con `CCAA_NOTARIA` y `COLEGIO_NOTARIAL`. El resto los deriva Redactor al vuelo.
      - **Uso real, sólo Micó:** 1 recibo de provisión en total (9-sep); 23 traslados a papel con oficio (1 en los
        últimos 30 días); **214 pólizas (168 en 30 días)**. La diligencia es la plantilla que importa. No hay registro
        de cada documento generado, así que esto es lo que pudo generarse, no lo que se generó.
- [x] **Hallazgo: hoy los tres documentos salen con datos de la notaría vacíos en PROD**, porque leen `notaria_*` y nadie
      las ha rellenado:
      - Recibo: dirección, ciudad, teléfono, correo y web vacíos; la ciudad de la firma sale `____` (sólo el nombre
        viene de la organización).
      - Oficio: nombre del notario, colegio y población vacíos.
      - Diligencia: nombre del notario y colegio vacíos, y la ciudad de la firma `____`. Nombre y dirección de la notaría
        sí salen (`org.nombre_comercial`, `org.direccion`).
      Se resuelve dentro del plan (§3.6); **arreglo aparte descartado por Carles (16-nov)**.

### F1 · `sharedlib` · repo `shared` ✅

> Revisión 3-dic-2026: hecho en shared `b2996e2` (sharedlib 0.12.49: `packages/sharedlib/document-docfilling.ts` + test, `carta-generica.ts`, `document-templates.ts` con `bodyFormat: 'DOCFILLING'`) y `75408fd` (sharedlib 0.12.50, `server/notarios-firmantes.ts`). Las casillas de abajo no se marcaron en su día. El almacén del membrete no es la escalera de `DocfillingPlantillaEstilo` sino la tabla `documento_membrete` (desviación 1 de las Notas).
- [ ] `BodyFormat` + `'DOCFILLING'`.
- [ ] Subpath `document-docfilling`: `componerPlantillaDocFilling` (→ markdown + warnings), `validarPlantillaDocumento`,
      `textoPlano` (#127).
- [ ] Predefinidos de la notaría (§3.6) con su puerto Prisma, más los tres nuevos.
- [ ] Almacén y escalera de plantillas de estilo (§3.3), con el prefijo por app; carta genérica (D8) como recurso del
      paquete.
- [ ] Tests: condición, `ELSE`, `FOR EACH` con lista JSON, formatos en `es` y `ca`, campo vacío (D4), inyección,
      campo fuera de catálogo, `SYSTEM:` desconocido, directiva prohibida, W056 filtrado, escalera sin caer en `TODOS`.

### F2 · Redactor sobre las piezas subidas · repo `redactor` ⛔

> **3-dic-2026 (Carles): ⛔ descartada.** Redactor no se toca y sigue con su `predefinidos.ts`,
> almacén y escalera. Lo único que comparte, el notario firmante común (`notariosFirmantes`), ya está en uso.

> Revisión 3-dic-2026: solo la regla del notario firmante es común (`redactor/src/lib/generacion/predefinidos.ts:19` importa `sharedlib/server/notarios-firmantes`). `predefinidos.ts`, `plantillas/almacen.ts` y la escalera siguen en Redactor (desviación 3 de las Notas: «Redactor no se toca»).
- [ ] `predefinidos.ts`, `plantillas/almacen.ts` y la escalera pasan a importar de `sharedlib`. **Sin cambio de
      resultado**: comparar `predefinidosDeOrg` y la plantilla elegida antes y después en las organizaciones de LOCAL,
      y regenerar una escritura de referencia.

### F3 · Esquema compartido · repo `platform` ✅

> Revisión 3-dic-2026: resuelto con otro diseño — tabla `documento_membrete` (platform `672ec2b`, migración `20261127030000_documento_membrete`, idempotente en `d04effb`) en lugar del ámbito `DOCUMENTO` en `DocfillingPlantillaEstilo` (desviación 1 de las Notas).
- [ ] Ámbito `DOCUMENTO` en `DocfillingPlantillaEstilo` (D9), con un solo Word activo por `ambitoCodigo` (migración en el esquema canónico; ojo con la memoria
      *«migración platform sola: --force»*). Espejos de Prisma de Redactor, Legifirma y Pólizas al día.

### F4 · `ui`: modo DocFilling del editor · repo `shared` ✅

> **3-dic-2026 (Carles): ✅ con lo hecho.** Se descarta (⛔) mover `docfilling-lang`/`docfilling-theme`
> de Redactor a `ui`: Redactor sigue con los suyos y el editor de `ui` es el ligero ya entregado.

> Revisión 3-dic-2026: modo DocFilling hecho (`ui/components/shared/docfilling-template-editor.tsx`, `document-templates-manager.tsx`, ui 3.2.81 en `b2996e2`) y editor CodeMirror propio (`ui/components/shared/docfilling-code-editor.tsx`, `75408fd`). Falta la primera casilla: `docfilling-lang`/`docfilling-theme` siguen en `redactor/src/components/codigo/` y Redactor no importa de `ui` (el editor de `ui` es uno «ligero» distinto, a propósito).
- [ ] `docfilling-lang`/`docfilling-theme` a `ui`; Redactor importa de `ui`.
- [ ] Modo `DOCFILLING` de `DocumentTemplatesManager` (§3.5): editor, paleta en dos grupos, diagnósticos, vista previa
      en pantalla + Word de prueba, apartado Membrete.
- [ ] Contrato de la API documentado en el componente (`GET` devuelve `bodyFormat` y predefinidos; `PUT` puede
      devolver 422 con `diagnostics`; rutas de membrete).
- [ ] i18n (`ui.documentTemplates.*`) en los cuatro idiomas.

### F5 · Legifirma ✅

> Revisión 3-dic-2026: legifirma `e25bb12` (27-nov), en `main`. Rutas `api/admin/document-templates/{preview,[eventKey]/membrete}`, `actuaciones/[id]/provision-recibo` y `oficio`; `src/lib/config-seed.ts:10` retira las claves `notaria_*`.
- [ ] Rutas de plantillas (`api/admin/document-templates`, `[eventKey]`, `preview`) con F1; rutas de membrete.
- [ ] `RECIBO_PROVISION` y `OFICIO_TRASLADO` reescritas en DocFilling (D3, D5, D8). `buildOficioMacros` adelgaza:
      entrega `TIPO_DOC`, `ORDEN_FOLIOS` y la fecha en ISO; **desaparecen** las cuatro macros derivadas y `fechaLarga`.
- [ ] `provision-recibo` y `oficio` devuelven **`.docx`**; el oficio conserva `?format=texto`. Los botones y textos de
      la ficha de la actuación dicen «Word», y el manual (cuatro idiomas) se actualiza.
- [ ] ~~Copia `notaria_*` → predefinidos y conversión de filas guardadas~~: **no hace falta** (F0: 0 claves, 0 filas).
      Se retira la lectura de `notaria_*` y sus parámetros de Config.
- [ ] Generar el recibo y el oficio (escritura y póliza) con el Word de Micó y con la carta genérica, y abrirlos en Word
      (memoria *«.xlsx de script: abrir con Excel»*: vale igual para un `.docx`).

### F6 · Pólizas ✅

> Revisión 3-dic-2026: polizas `7646a39` (arreglo de partida) y `18f64f3` (27-nov), en `main`.
- [ ] **Partir de `polizas` 7646a39 (B&F, 27-nov, arreglo de PROD)** y conservar su comportamiento: vuelven los
      comparecientes (en el modelo viejo, `applyTemplateMacros(…, raw)` los sustituye sin escapar en la misma pasada;
      con DocFilling, la lista JSON + `FOR EACH` lo sustituye), `nombresDeActos` (nombre del acto del catálogo de Notaría,
      con el código de respaldo) y `422 NOTARIO_REQUERIDO` antes de componer si no hay notario firmante. Su test
      `apply-template-macros.test.ts` se mantiene mientras viva el camino `MARKDOWN`.
- [ ] Ruta de plantillas (`api/catalogs/document-templates`) con F1; rutas de membrete.
- [ ] `INTERVENCION_POLIZA` en DocFilling, castellano y catalán (una fila por `idioma`, como hoy; el idioma lo decide
      la tabla, no la declaración de lengua del motor). `comparecientes` → lista JSON +
      `{{FOR EACH ITEM IN COMPARECIENTES}}…{{ITEM.NOMBRE}}…{{ENDFOR}}`; varios acreedores igual (#1063).
- [ ] `polizas/[id]/intervencion` sólo `.docx`; fuera el PDF y `markdownToDocumentHtml`.
- [ ] ~~Conversión de filas `MARKDOWN` guardadas~~: **no hace falta en PROD** (F0: 0 filas). Antes de F7, mirar TEST y
      LOCAL por si hay filas de prueba, que se borran.
- [ ] Mantenimientos → Intervención pasa a `DocumentTemplatesManager` en modo DocFilling.

### F7 · Pruebas y despliegue ✅

> Revisión 3-dic-2026: el corte F5+F6 está en PROD el 27-nov según el `> Estado:` (e2e TEST 211/0 y 22/0); no verificable desde el código. Lo de la tarde del 27-nov (CodeMirror, `notarios-firmantes`, siembra `8fece60`) quedó en LOCAL con TEST/PROD pendientes del OK de Carles; no he podido comprobar si ya subió.
- [ ] e2e LOCAL sólo de los specs afectados: editar, error de validación visible, subir membrete, Word de prueba y
      generación del recibo, del oficio y de la diligencia (castellano y catalán).
- [ ] Publicar `sharedlib` y `ui` **a mano** si hay sesiones paralelas (`publish-package.sh ui` re-sincroniza las
      quince consumidoras).
- [ ] LOCAL (avisando antes a Lanzamiento). **TEST y PROD sólo con OK expreso de Carles.**

### F8 · Editor en Redactor: las notarías modifican y crean párrafos y esquemas

> Añadida el 11-dic-2026 por decisión de Carles, al repasar los planes. Hasta ahora el editor CodeMirror solo
> sirve para las plantillas de LegiFirma y Pólizas. Los párrafos y esquemas de la librería de Redactor se editan en
> el Drive y se cargan con el cargador de Catálogo; ninguna notaría puede tocarlos. El plan sigue activo por esta fase.

**Objetivo.** Que una notaría pueda, desde Redactor:
- modificar un párrafo o un esquema de la librería para su notaría;
- crear párrafos y esquemas nuevos;

con el mismo editor (`ui` · `docfilling-code-editor`, resaltado y validación DocFilling).

**Alcance previsto (por decidir con Carles antes de programar):**
- **Capa propia de la notaría sobre la librería común.** Lo que edite una notaría es una versión SUYA del párrafo o del
  esquema y tapa la común solo en su organización. La común no cambia: la sigue manteniendo y promocionando Catálogo.
  Habrá que decidir qué pasa cuando Catálogo cambia una pieza que la notaría ha personalizado: aviso, comparar o
  volver a la común.
- **Validación al guardar** con `docfilling-core`: compila el esquema con sus INCLUDE y rechaza los errores (IF/FOR
  sin cerrar, ELSEIF, referencias rotas), igual que el cargador. Los errores se ven en el editor.
- **Vista previa** del documento con datos de ejemplo antes de guardar.
- **Quién edita:** probablemente org_admin, o un permiso nuevo de Redactor («editar librería»). Por decidir.
- **Historial y vuelta atrás** por pieza: quién y cuándo, y poder restaurar la versión común.
- **Nuevos esquemas:** qué acto o actos cubren (metadatos `SCHEMA:`) y cómo aparecen en la elección de modelo.
- **Mezcla con el motor:** la caché y el compilado de esquemas tienen que distinguir la capa de cada notaría.

**Ya empezado en otro plan.** Es la F3 de `mycolegal-redactor/PLAN_TECNICO_REDACTOR.md` («Editor para las
notarías», antes F3 de `REDACTOR_UI`, fusionado el 12-dic): el ajuste de párrafo por org ya existe (`redactor/src/lib/catalogo/parrafos.ts`); faltan
el permiso `biblioteca:override`, montar el editor y la escritura de esquemas de organización (`PUT/DELETE
/api/libreria/esquema`). Esta F8 recoge el objetivo; el detalle de tareas vive allí. Sigue la convención de
`PLAN_TECNICO_PATRON_CATALOGOS.md` §2.

**Reparto.** El código de Redactor lo hace la sesión Redactor. Las piezas compartidas (editor y validación) van en
`ui` y `docfilling-core`. Catálogo opina sobre la frontera con la librería común.

**Despliegue.** LOCAL → TEST → PROD con OK expreso de Carles.

---

## 5. Riesgos

| Riesgo | Cómo se cubre |
|---|---|
| Un paso más en el mostrador para imprimir el recibo (Word en vez de PDF) | Asumido en D6 |
| La oficina ve `{{IF …}}` y se asusta | Pocas plantillas y se tocan poco. Paleta, botones de inserción, restaurar. El editor avanzado de Doku lo sustituiría sin cambiar el resto |
| Que un recibo salga con la geometría de escritura | La escalera de estas plantillas no mira `TODOS` (§3.3) + test |
| Romper Redactor al subir sus piezas a `sharedlib` | F2 compara antes/después y regenera una escritura de referencia |
| Romper una plantilla ya ajustada | F0 mide primero; el formato es por fila (§3.1) |
| Un nombre de cliente que inyecta formato | Escapado markdown de los campos de dato + test (§3.2) |
| Datos de la notaría distintos en cada app durante la transición | Copia única `notaria_*` → predefinidos, y la clave de la app deja de leerse |
| `docfilling-core` cambia a menudo (0.1.x) | `peerDependency` con versión fijada; los tests de F1 son la red |
| Peso de CodeMirror en `ui` | Carga diferida |
| Confundir estas plantillas con los esquemas de Redactor | D1: no tocan biblioteca, catálogo ni sesión de Catálogo |

---

## Notas

**16-nov — F0 hecha.** Resultado arriba (§4, F0). El plan se simplifica: sin plantillas guardadas que convertir ni claves
`notaria_*` que copiar, F5 y F6 pierden sus pasos de migración de datos. Lo que sale de la medición es un fallo **actual**,
independiente del plan: los tres documentos leen datos de la notaría de claves que no existen en PROD. Arreglo aparte
propuesto, sin esperar al plan: que lean lo que sí hay (`org.*` de la configuración y los predefinidos del notario y del
colegio) en `provision-recibo/route.ts`, `oficio-traslado.ts` y `polizas/[id]/intervencion/route.ts`. **Carles lo
descarta (16-nov): no se hace arreglo aparte; se resuelve dentro del plan (§3.6).**

**27-nov — Corte de lanzamiento implementado (Carles da la orden por la sesión «Lanzamiento comercial»).** Lo que hay:

- `sharedlib/document-docfilling.ts` (+ test, 0 fallos): componer, validar (W056/W071 filtrados; P001–P007 propios),
  datos de la notaría desde la `configuracion` COMÚN + `organizations` + notario firmante de `user_roles` (con su
  nombre del censo), lo que falta → 422 `FALTAN_DATOS_NOTARIA`, fusión con platform y `generarDocumento`.
  `carta-generica.ts` (generada con `tools/carta-generica/gen.py`, validada por platform). `document-templates.ts`
  gana `soloFormato` y `bodyFormat: 'DOCFILLING'`.
- `ui`: `DocFillingTemplateEditor` (texto plano, paleta en dos grupos, Comprobar, Word de prueba, membrete, idioma y
  solo lectura) y `DocumentTemplatesManager` lo monta con `bodyFormat: 'DOCFILLING'`. Textos en los 4 idiomas.
- platform: tabla `documento_membrete` (migración `20261127030000`) y fuera el paquete de siembra
  `legifirma-plantillas` (10.3 de lanzamiento: copiaba `document_templates` de Micó a cualquier alta).
- LegiFirma (F5) y Pólizas (F6): catálogos en DocFilling, rutas de generación sólo `.docx`, rutas de editor y de
  membrete, ficha de LegiFirma con botón que enseña el error en vez de abrir un JSON. LegiFirma deja de sembrar
  `notaria_*` en `legifirma_configuracion`.

**Desviaciones del diseño, y por qué:**

1. **El membrete va en una tabla propia con el fichero dentro** (`documento_membrete`, uno por organización + app +
   plantilla), no en `DocfillingPlantillaEstilo` + bucket. (a) Las apps tienen bucket propio y en LOCAL está vacío: no
   se habría podido probar con la notaría ZZ. (b) Añadir el ámbito `DOCUMENTO` al enum obligaba a tocar el espejo y la
   escalera de Redactor, que lee esa tabla entera: filas que no entiende. Así Redactor no se entera. Por SQL desde
   sharedlib: las apps no espejan el modelo.
2. **Editor en área de texto, sin CodeMirror**: el resaltado queda para después del lanzamiento (§3.4).
3. **Redactor no se toca**: los predefinidos se leen en sharedlib desde Config, con los mismos nombres `SYSTEM:`, pero
   Redactor sigue con su `predefinidos.ts` (su código es de la sesión Redactor). Diferencia conocida: Redactor toma el
   único usuario con rol NOTARIO; aquí sólo cuenta el **marcado como notario firmante** (regla #632/#633 de LegiFirma y
   Pólizas, y 10.2 de lanzamiento: avisar). Decidir si se igualan.
4. `FECHA` es un campo de sistema del motor: los de la app se llaman `FECHA_RECIBO`, `FECHA_OFICIO`, `FECHA_POLIZA`.
5. Un dato de la notaría por el que se pregunta en un IF (`{{IF SYSTEM:TELEFONO_NOTARIA}}…`) es opcional: no bloquea.

**Probado:** tests de sharedlib, LegiFirma (226) y Pólizas (155) en verde; tipos de las cinco piezas; y de punta a
punta contra LOCAL, sólo lectura, con la notaría ZZ: datos de Config leídos, los tres documentos fundidos por el
platform local con la carta genérica, sin avisos. A ZZ le falta el notario firmante (tiene un NOTARIO sin marcar): el
oficio y la diligencia piden marcarlo en Config › Notarios.

**Falta para LOCAL:** publicar `sharedlib` y `ui` (las apps se construyen con lo publicado), commitear LegiFirma y
Pólizas con su `package-lock` (dependencia nueva `docfilling-core`), migración de platform y avisar a Lanzamiento
antes de desplegar. **Antes de PROD:** copiar a la configuración común los `notaria_ciudad`/`notaria_notario_colegio`
de Micó y marcar su notario firmante (F0, corregido el 27-nov).

**27-nov, tarde — publicado y en LOCAL** (orden de Carles: «publica tú los dos paquetes y sigue»). sharedlib 0.12.49 y
ui 3.2.81 publicados por el workflow (push b2996e2). Commits: legifirma e25bb12, polizas 18f64f3, platform 672ec2b
+ 0ace714 (apps.json `usesDocfillingCore`). LOCAL: platform (migración `documento_membrete` aplicada), legifirma y
polizas desplegados. Prueba por HTTP como `zzpol-admin` en la notaría ZZ:

- Siembra repetida sin `force`: ya no ofrece `legifirma-plantillas`; ZZ queda con **0 filas** en `document_templates`
  (se borró antes su copia de «actas:bmn:certificados» de Tramitación de Micó). Con `force`, la siembra falla en la
  minutación (FK de `minutacion_escala_tramos`): ajeno a esto, y se deshace entero (transacción).
- Marcado «ZZ Admin Pólizas» como notario firmante (pedido por Lanzamiento para las capturas).
- Recibo, oficio y diligencia → 200 `.docx`, sin huecos, sin nada de Micó; la diligencia con sus dos comparecientes y
  el nombre del acto; el oficio en texto plano para SIGNO también.
- Editor: el listado trae `bodyFormat`, datos de la notaría (a ZZ le faltan teléfono, correo y CIF: opcionales) y
  membrete; guardar con errores → 422 `PLANTILLA_INVALIDA` con línea y columna.
- Membrete: subir un Word con cabecera → el recibo sale con esa cabecera y su tamaño de página; quitarlo → vuelve la
  carta genérica.
- No probado: la pantalla del editor en un navegador (la API sí). Lo verá Lanzamiento al hacer las capturas.
