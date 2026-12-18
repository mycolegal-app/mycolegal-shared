# @mycolegal-app/docfilling-core

## 0.1.66 — 18-dic-2026

**IUI: XSD v01.23 del CTN (sep-2026)** junto al IU2007 (mismo namespace):
- `serializarIui(modelo, { esquema: 'v01.23' })`: raíz `DOC_NOT` (un documento por fichero), sin `GEN_DAT`; con `'IU2007'` (por defecto) todo sigue igual.
- `RUTAS_CTN_V0123` (994 rutas, `src/iui/rutas-ctn-v0123.ts`): trae `OPE/PRESTAMO_GARANTIA_REAL_HIPOT` (TIN, TAE, tipo, índices, moneda, plazo, sistema de amortización, carencia, bonificaciones y comisiones) y `ARRENDADO` en las fincas. Con IU2007 esas rutas no existen: se descartan y se avisa.
- `esquemaIuiPara(fechaAutorizacion, desde, hoy)`: la versión que toca por la fecha de autorización.
- `scripts/generar-rutas-ctn.py` admite salida, constante y versión. XSD de prueba en `tests/fixtures/iui-xsd-v0123/` (validados con xmllint).

## 0.1.65 — 4-dic-2026

Memoria, sin cambios en lo que se devuelve (investigación con Rendimiento del heap de Redactor):
- `ESTRUCTURAS` (la estructura de cada condición, hasta 50.000) guarda copias planas de la expresión y sus átomos (`textoPropio`, `compose/texto-propio.ts`). Eran trozos de la plantilla («sliced strings» de V8): cada plantilla que aportaba una condición nueva quedaba retenida entera, 7-14 MB con un esquema expandido.
- `ASIGNACIONES` (el texto preparado para `asignacionesEnOrden`, 8 entradas) se limita también por bytes, 48 MB: cada entrada guarda el texto y su versión sin directivas, y ocho esquemas expandidos pasaban de 100 MB sin que nada los contara.
- `tests` de retención con gc a mano: `NODE_OPTIONS=--expose-gc npx vitest run texto-propio`.

## 0.1.63 — 26-nov-2026

- **`:HUMAN_INPUT(desc|op1,op2)`**: como `:INPUT(…)`, pero el dato lo da SIEMPRE una persona (encargo de Carles vía Redactor). `{{DECLARE X:HUMAN_INPUT(…):[ayuda]}}` no imprime nada, igual que `DECLARE X:INPUT`, y `{{X:HUMAN_INPUT(…)}}` en el texto se imprime como un INPUT. En el esquema, `quien = 'persona'` y `soloPersona: true` (manda aunque la primera aparición del campo sea una referencia); la IA no la contesta, no la propone ni la lee de los documentos: lo aplica quien consume el esquema. El parser lo lee como `:INPUT(` y marca `ParsedField.soloPersona`, así que el validador (E050, divergencias, auditoría de condiciones), la cobertura y el compositor lo tratan como un INPUT. Caso: `ACCION_REGISTRO` («Acción en el Registro», `VAR_EXP_C_DIRECTOR`), que MycoBot contestaba «No desea» al leer un encargo de Notaría. `tests/human-input.test.ts`.

## 0.1.62 — 25-nov-2026

- `{{ABORT: texto}}` es el nombre de lo que antes era `{{BLOQUEO: texto}}` (Carles): misma semántica (dentro de un IF, infranqueable, `bloqueos` vivos al componer, nunca se imprime). `{{BLOQUEO: …}}` se sigue aceptando igual, con el aviso **W929** («nombre antiguo»), mientras la biblioteca no esté migrada en los tres entornos; luego se quitará. E929 y W928 hablan ya de ABORT. `RE_ABORT` (= `RE_BLOQUEO`). `tests/bloqueos.test.ts`.
- Memoria (Rendimiento: el principal de Redactor LOCAL murió por OOM con techo de 752 MB): `memoPorTexto` se limita por BYTES (80 MB estimados, 4 bytes por carácter de texto) y `PREPARADOS` por bytes también (32 MB, contando la plantilla, que es la clave) además de las 16 entradas. Con textos de 8,4 MB: lo retenido tras soltarlos, de 58 a 24 MB; las lecturas repetidas, de 1.807 a 1.687 ms. La clave sigue siendo el texto: una huella costaba 17 ms por llamada sobre 8,6 MB frente a 2,7 ms del `Map` por texto.

## 0.1.61 — 25-nov-2026

- `:REQ(X@*~N)`: la N-ésima persona (N ≥ 2) del papel que dé el bloque. El cónyuge 2 de «Los cónyuges» sin fijar el papel: `COMP_CONYUGE2_TELEFONO:REQ(SUJETO.TELEFONO@*~2)` vale para VENDEDOR~2, para el segundo representante del mismo menor y para TESTADOR~2. Lo resuelve quien compone (Redactor, por el sufijo del campo). `ordinalDeComodin(rol)`. No avisa W909. `@*~1`, `@*~0` y `@PAPEL~N` siguen mal formados (E906). `tests/req-doc.test.ts`.
- Sin W056 por el identificador neutro de una herramienta (`__SYS_COMPUTE_…`) en un IF.

## 0.1.57 — 22-nov-2026

Formatos `ordinal_f` y `ordinal_m`: el número de una inscripción, una planta, un piso, abreviado. «1» → «1.ª» / «1.º»; en catalán «1a» y «1r, 2n, 3r, 4t, 5è». Lo que ya viene abreviado («1ª», «1.ª») se normaliza; lo que no es un número sale tal cual, con aviso. Can Marcet (0405): la nota simple dice «Inscripción: 1» y la escritura decía «inscripción 1.». `tests/formatos.test.ts`.

## 0.1.54 — 15-nov-2026

Rendimiento, sin cambios en lo que se devuelve:
- `parseFields` analiza cada directiva DISTINTA una vez y entrega copias propias con su posición (`offset`, `line`, `col`). Un esquema expandido repite los mismos párrafos: la compraventa 0501 tiene 29.684 directivas y 5.563 distintas. En 316 textos reales (256 esquemas expandidos y 60 podados), mismo resultado; `parseFields` p50 de 50 a 27 ms y `esquemaDeCampos` −23 %. `tests/parse-repetidas.test.ts`.
- `defectosDeCampos(plantilla)`: `nombre` y `porDefecto` de los campos que lo tienen, como en `esquemaDeCampos(plantilla).campos` y en el mismo orden, sin el resto del esquema. Para Redactor, que los pide sobre el texto podado de cada respuesta: idéntico en 2.888 respuestas simuladas sobre tareas reales, de 60 a 39 ms. Calcula las listas sin la caché por texto (`listasSinGuardar`), para que un texto de una sola vez no ocupe el sitio de los expandidos. `tests/defectos-de-campos.test.ts`.

## 0.1.53 — 15-nov-2026

Rendimiento, sin cambios en lo que se devuelve: `constantesFijas`, `extractDeclareFixedValues`, `listasDeLaPlantilla`, `marcarListasParaSonda` y `valoresDeSchema` sólo dependen del texto y se guardan por texto (`compose/memo-texto.ts`: una caché común, los 4 textos más recientes de 20.000 caracteres o más). Lo entregado es siempre una copia (las listas, hasta el fondo): quien llama puede modificarlo sin estropear la llamada siguiente. Redactor recalcula los campos con cada respuesta sobre el mismo esquema expandido y las repetía varias veces por respuesta: en 123 tareas reales, la respuesta siguiente pasa de 416 a 271 ms de media con el resultado idéntico. `tests/memo-texto.test.ts`.

## 0.1.52 — 13-nov-2026

Marcas de duda (0.1.51), sin ruido y sin mover el texto: una rama que no escribe nada no se marca, y la marca va por dentro de los blancos de los bordes de la rama, así que con las marcas quitadas la salida es la misma carácter a carácter. En un testamento CAT sin confirmar, de 86 marcas a las que escriben algo.

## 0.1.51 — 13-nov-2026

Lo que nadie ha confirmado (Carles): `composeWithDiagnostics(plantilla, valores, idioma, { dudoso })`. `dudoso(campo)` dice si un campo está sin contestar (`"sin"`) o lleva un valor por defecto o supuesto (`"defecto"`); la rama elegida por cada IF cuyo RESULTADO depende de esos campos (lógica de tres valores de `condicionTriestado`: en `A AND B` con `A` falso, `B` no decide) sale envuelta en `⟬?nivel:CAMPOS⟭ … ⟬/⟭`, vacía si la rama no escribe nada. Una constante de la plantilla (`DECLARE X = v`) y lo que fija un SET vivo no son dudosos; un `DECLARE_UNDEF` aplicado sobre un campo vacío pasa de «sin» a «defecto». Sin `dudoso` la salida no cambia en nada. `MARCA_DUDA`, `quitarMarcasDeDuda`. `tests/dudas.test.ts`.

`ES_TESTAMENTO` pasa a los nombres retirados (`E927`, remite a `SCHEMA:GROUP == "TESTAMENTO"`). En `_PROD` sólo queda en comentarios; `ES_TESTAMENTO_MANCOMUNADO_…` y similares no se ven afectados.

## 0.1.50 — 12-nov-2026

Directiva `{{BLOQUEO: texto}}` (Carles, dictamen P30 de Javier): lo que impide dar la escritura por buena. Va dentro de un IF (`{{IF HUELLA_DENTRO_SUELO_REAL == "No"}}{{BLOQUEO: …}}{{ENDIF}}`) y no se imprime nunca. `composeWithDiagnostics` devuelve `bloqueos: string[]`, los VIVOS —los de las ramas que el caso recorre, sin repetir aunque los abra un FOR EACH varias veces—: los marca antes de resolver IF y FOR EACH y recoge las marcas que sobreviven, como la cobertura de ramas. La línea del bloqueo desaparece entera, igual que con su IF muerto. No es un campo (`FieldType.BLOQUEO`; ni `esquemaDeCampos` ni las listas lo cuentan) ni lo renombra el sufijo de un INCLUDE. Validador: `E929` sin texto; `W928` fuera de todo IF en un esquema (bloquearía siempre; en un párrafo no se avisa, su INCLUDE puede estar dentro de un IF). `bloqueosDeclarados`, `marcarBloqueos`, `bloqueosVivos`, `quitarMarcasDeBloqueo`. Sin ningún BLOQUEO en `_PROD`, los 254 esquemas dan los mismos diagnósticos que con la 0.1.49. `tests/bloqueos.test.ts`.

## 0.1.49 — 12-nov-2026

El sufijo de un `{{INCLUDE … FIELDS:_X}}` ya no renombra lo que cuelga de la variable de un `FOR EACH` abierto (`ITEM.NOMBRE`, `ITEM.DOMICILIO.CALLE`, la variable se llame como se llame), ni en un campo suelto ni dentro de un `IF`: son subcampos del elemento, declarados en el `DECLARE ARRAY LISTA(NOMBRE)`. Sólo la lista lleva el sufijo; la de un bucle anidado que cuelga del elemento (`IN ITEM.HIJOS`) no, como antes. Permuta 0503 (aviso de Catálogo): `{{ITEM.NOMBRE}}` pasaba a `{{ITEM.NOMBRE_PERMUTANTE_1}}`, 4 `E090` y los nombres de los adquirentes jóvenes de Murcia en blanco. En los 254 esquemas de `_PROD` sólo cambia la 0503 (−4 `E090`). `tests/expand-includes.test.ts`.

## 0.1.48 — 12-nov-2026

Republicación de la 0.1.47, sin cambios.

## 0.1.47 — 12-nov-2026

Nombres RETIRADOS (Carles): `TIPO_ACTO`, `ACTO_JURIDICO`, `ES_TRANSMISION_GRATUITA`, `ES_MORTIS_CAUSA` y `ES_ACTO_SUCESORIO` no pueden declararse (`DECLARE`, `DECLARE_UNDEF`), asignarse (`SET`), compararse en un `IF` ni imprimirse: error `E927`, que remite a `SCHEMA:ACT`, `FAMILY`, `VARIANT` o `GROUP`. `nombresRetiradosEn(texto)` y `NOMBRES_RETIRADOS` para la carga de la biblioteca, que rechaza el fichero. Ninguno en `_PROD` ni en `_DEV`. `tests/schema-meta.test.ts`.

## 0.1.46 — 12-nov-2026

Metadatos del esquema `{{SCHEMA:CLAVE=valor}}` (`src/syntax/schema-meta.ts`): el esquema declara su acto (`ACT=1103 ALIAS …`), familia (`FAMILY=F11 ALIAS …`), variante, grupos e idioma, y esquemas y párrafos lo leen en un `IF` (`==`, `!=`, `IN`, `NOT IN`; `ACT`/`FAMILY` casan por código o alias, `GROUP` por pertenencia) o impreso (`{{SCHEMA:ACT}}`). Siempre el valor del esquema raíz; son constantes que ningún dato del caso pisa. Viajan en los valores con claves reservadas (`SCHEMA:ACT`…, más la marca `SCHEMA:`): `compose`, `composeForPreview`, `resolverDeclarados` y `processConditionals` las ponen solas; quien evalúa por su cuenta (`condicionTriestado`, Redactor) las toma de `valoresDeSchema(texto)`. No son campos (`esquemaDeCampos`, `camposSoloCondicionales`) ni las renombra el sufijo de un INCLUDE. **Sin compatibilidad** (Carles): `{{SCHEMA_ACT:…}}` y `{{LANG=…}}` quedan RETIRADAS, no dan valor a nada (`idiomaDePlantilla` sólo lee `SCHEMA:LANG`) y son error `E926`; al componer se siguen omitiendo. La biblioteca nueva se carga en cada entorno justo después de desplegar este motor. `cambiarIdiomaDePlantilla` reescribe el idioma al traducir; `metadatosDeEsquema` devuelve además `schema`. Validador: `E920`–`E926` (clave desconocida, declarado en párrafo con `tipo: 'parrafo'`, repetido, mal formado, comparación imposible, `DECLARE`/`SET` sobre `SCHEMA:`, forma retirada). `tests/schema-meta.test.ts`, `tests/manual.test.ts`.

## 0.1.45 — 11-nov-2026

Formato de salida `#words_f`: el número en letra para delante de un nombre femenino («una», «veintiuna», «treinta y una», «doscientas»; en catalán «una», «dues», «vint-i-una», «vint-i-dues», «dues-centes»). Los miles concuerdan («doscientas mil», «dues mil»); los millones no, que «millón» es masculino. Con `#words` y `#words_m` la hora del otorgamiento del testamento catalán salía «les dos hores», «les vint-i-un hores» (`PARR_PRELIMINARES`, aviso de Catálogo). `tests/formatos.test.ts`, `tests/manual.test.ts`.

## 0.1.44 — 11-nov-2026

Rendimiento, sin cambio de resultado (comparado con la 0.1.43 en los 237 esquemas de `_PROD`: expansión, `esquemaDeCampos` y `compose` idénticos, salvo la normalización NFC de abajo).

- **`parseFields` y `esquemaDeCampos` ya no tardan de 6 a 45 s la segunda vez.** La caché del índice de líneas de `offsetToLineCol` se quedaba con la cadena vieja, y `===` entre dos cadenas iguales que no son el mismo objeto compara el contenido entero: cada nueva generación del mismo esquema volvía a comparar los megas una vez por campo. 2.ª llamada: 0507 6,1 s → 0,16 s; 1103 23,7 s → 0,27 s; permuta 0503 44,8 s → 0,38 s. Ahora `parseFields` calcula su índice por llamada y la caché se queda con la cadena más reciente. `tests/offset-linea.test.ts`.
- **`expandirIncludes`, ~2× más rápido:** no analiza los párrafos sin `INCLUDE` y monta el texto una sola vez en vez de rehacerlo en cada sustitución (permuta 257 → 154 ms).
- **`expandirIncludes` normaliza a NFC cada párrafo**, no sólo la entrada. Dos párrafos de `_PROD` llevaban una interrogación griega (U+037E) por «;», y el texto expandido del 0507 y de la 0501 en PH dejaba de estar en NFC.

## 0.1.39 — 9-nov-2026

`{{DECLARE_UNDEF X=v}}`: un valor de respaldo, que sólo da valor a X si nadie se lo ha dado antes en el orden del documento expandido (0405, ACT-253: el `FALSE` de respaldo de tres párrafos pisaba el `TRUE` de la cabecera del esquema). Una declaración en una rama que no se toma no cuenta, un dato del caso no se pisa y un `DECLARE` posterior sigue ganando. Lo resuelve `resolverDeclarados(texto, campos)`, que usan `compose` y `composeForPreview`; `extractDeclareFixedValues` incluye el respaldo cuando nada lo fija antes, sin mirar ramas ni datos (las constantes que nadie pregunta). El parser lo lee como un `DECLARE` con `declareSoloSiIndefinido`; validador: `E050` cuenta aparte los respaldos, `E908` (`DECLARE_UNDEF ARRAY`) y `W914` (sin valor fijo). Además, el valor sin comillas de un `DECLARE` acaba en la primera `}`: `{{DECLARE X=TRUE}}{{ENDIF}}` daba «TRUE}}{{ENDIF» (ninguno en `_PROD`). `tests/declare-undef.test.ts`, `tests/manual.test.ts`.

## 0.1.36 — 4-nov-2026

`expandirIncludes(…, { marcarLengua })`: lo que sale de una sección en la lengua pedida va entre `LENGUA_APROBADA_INICIO` y `LENGUA_APROBADA_FIN`, para que quien traduce el resto se lo salte.

## 0.1.35 — 4-nov-2026

Secciones por lengua en un mismo fichero: `{{LANG-SECTION xx}}` … `{{LANG-END}}` (`src/syntax/lang-section.ts`). `expandirIncludes` las resuelve fichero a fichero con `opciones.idioma` (por defecto `es`) y cuenta en `sinSeccion` los bloques sin esa lengua; `auditarSeccionesDeLengua` comprueba que todas tengan la misma estructura. Las marcas no son campos, y un texto que llegue sin expandir sale en una sola lengua. Un fichero sin secciones no cambia. `tests/lang-section.test.ts`.

## 0.1.34 — 4-nov-2026

Formato de salida `#words_m`: el número en letra apocopado, para delante de un nombre masculino («un minuto», «veintiún minutos», «treinta y un días»; en catalán «vint-i-un»). Con `#words` las horas y los minutos del otorgamiento salían «uno minutos» (testamento catalán del informe de Javier). `tests/formatos.test.ts`.

## 0.1.17 — 7-oct-2026

`expandirIncludes` ignora los `{{INCLUDE}}` de las líneas `//`: ni los expande ni los cuenta como `faltantes`. `stripDirectives` ya borraba esas líneas al componer, así que el documento no cambia; lo que cambia es el grafo de la biblioteca, que avisaba de «faltan» por una inclusión retirada a propósito (la reducción aragonesa por inundaciones, caducada en 2015). `tests/include-comentado.test.ts`.

## 0.1.15 — 6-oct-2026

`processExitIncludes` quita también los **cierres** de INCLUDE huérfanos (`INC_END` sin su `INC_BEGIN`, cuando el INCLUDE abre dentro de un IF descartado y cierra fuera). Quedaban en la salida con sus `\x00` y hacían inválido el XML del `.docx`: la donación 0701 compuesta sin datos salía corrupta (ni Word ni LibreOffice la abrían). `tests/inc-end-huerfano.test.ts`.

## 0.1.14 — 6-oct-2026

`offsetToLineCol` deja de ser cuadrática: índice de inicios de línea (cacheado para el último texto) y búsqueda binaria. `parseFields` la llama una vez por campo y recontaba los `\n` desde el principio en cada llamada: con la compraventa 0501 expandida (2,7 MB, 1.341 campos) eran **7,4 s de los 7,6 s de `esquemaDeCampos`**, con el proceso de Redactor bloqueado mientras tanto. Mismo resultado, fijado por `tests/offset-linea.test.ts`.

## 0.1.1 — 3-oct-2026

Misma corrección que `ai-core@0.1.2`: el `exports` de los 7 subpaths sólo declaraba `import`, y un consumidor que resolviera por `require` fallaba con «No "exports" main defined». Añadida la condición `default`. No cambia nada del motor.

## 0.1.0 — 2-oct-2026

Arranque del paquete (F1 del plan `mycolegal-docfilling/PLAN_TECNICO_DOCFILLING_CORE.md`).

- Capa de **sintaxis** (`src/syntax/`: `constants`, `parser`, `validator`) y **composición**
  (`src/compose/engine.ts`) traídas de `DocFilling/docfilling-editor`, donde `scripts/gen-ts.py` las genera
  desde el paquete Python `docfilling-syntax`. 3.601 líneas.
- `includesDe()` — los INCLUDE de primer nivel de una plantilla, para la caché del catálogo.
- **139 casos de paridad** (82 de composición + 57 de validación) traídos del Python y verdes.
- Verificado además contra el **biblioteca real**: 1.727 markdown de producción del Drive `_PROD`.

- **Tres comprobaciones del validador que el generador no emite**, portadas a mano en
  `src/syntax/checks-pendientes.ts` y enchufadas por la envoltura `src/syntax/validate.ts` (para que
  regenerar no se las lleve): `checkDeclareArraySyntax` (E070/E071/W070/W071), `checkForEachBalance`
  (E060/E061/W082) y `checkSetDirectives` (E110/W110). Con ellas, el validador TS coincide con el Python
  en **1.722 de 1.727** ficheros reales; las 5 restantes son un error de posiciones del Python que no se
  replica a propósito.
- **`expandirIncludes`** — expansión recursiva sobre el puerto `ParrafoRepository`, con tope de
  profundidad, **detección de ciclos**, propagación de `FIELDS:_sfx`, reporte de `faltantes`/`usados` y
  **centinelas de EXIT_INCLUDE** (que en el Python sólo pone el editor, de modo que la directiva
  funcionaba al previsualizar y no al generar).
- **Dos arreglos de codificación** que la biblioteca real destapó: `\w` de JavaScript es ASCII y truncaba los
  nombres con tilde o Ñ (`PARR_LEY_CATALUÑA` → `PARR_LEY_CATALU`), y los ficheros del Drive llegan en
  **NFD** mientras las plantillas escriben en NFC, así que no se encontraban. Normalización a NFC en la
  frontera y clase Unicode en `INCLUDE_PATTERN`.

- **`esquemaDeCampos`** (F1.5) — port de `field_schema._parse` del SaaS: por campo, `quien` lo rellena
  (`ia`/`persona`/`solo`), tipo, etiqueta legible, opciones, instrucción, valor por defecto, arrays con
  subcampos, `soloCondicional` y ruta IUI; más los `includes` y las acciones humanas. Con él,
  `camposSoloCondicionales` e `instruccionesDeCampo`, portados de `filler.py` y **verificados contra el Python
  sobre los 1.727 ficheros reales con cero divergencias**.

Pendiente en el paquete (ver el plan): el mapa IUI con `MAP_IUI` (F1.6), el humanizador de etiquetas (F1.7),
`extractTemplateLang` y los ajustes de campo del `SettingsProvider`.
