# @mycolegal-app/requisitos-core

## 0.3.32 — vigencia de las reglas y fechas en GT/GTE/LT/LTE (23-dic-2026)

La Ley 6/2026 del suelo de la Comunitat Valenciana entra en vigor el 15-ene-2027 y Catálogo quiere cargarla ya (Carles).
La `vigencia: {desde, hasta}` del catálogo era solo informativa. Ahora:
- **Vigencia.** Una regla con `vigenteDesde`/`vigenteHasta` (días incluidos; columnas que ya existían en
  `legal_act_documents_global` y que `cargar-golden` de Consultor rellena desde esta versión) no se sirve fuera de ellos:
  sale en `diagnostico.descartadasPorVigencia`.
- **Fecha de referencia.** La de `ACTO.FECHA_AUTORIZACION` si se conoce (ISO o «15/01/2027»); si no,
  `opciones.fechaReferencia`; si no, hoy. Va en `diagnostico.fechaReferencia` y `fechaReferenciaOrigen`
  (`autorizacion` | `opcion` | `hoy`).
- **Sin fechas, rige siempre.** También con un repositorio anterior que no las lea: no cambia nada hasta que el catálogo
  las cargue.
- **Fechas en GT/GTE/LT/LTE.** Dos fechas se comparan como fechas (antes, `Number()` de una fecha ISO daba NaN y la
  condición nunca se cumplía). Una fecha contra algo que no lo es: no se sabe (UNKNOWN). Los números, como siempre.
- Nuevos exports: `aFechaIso`, `reglaVigente`, `FACT_FECHA_AUTORIZACION`. Tests en `tests/vigencia.test.ts`.

## 0.3.31 — 17-dic-2026

El TIPO de un interviniente deducido del NIF (B → SL, catálogo 1.3.25) lo ven los datos del acto que se derivan después
(Catálogo, RDL 29/2026 en TEST: una S.L. compradora salía «Todos los adquirentes son personas físicas» si MycoBot no contestaba
SUJETO.TIPO). En `derivarConDudas`, al derivar SUJETO.TIPO de un interviniente se pone también su `tipo`, que es de donde
lo leen las condiciones (`leer`), con la misma regla que al cerrar: si no traía tipo, o traía uno más general. Y se derivan
primero los datos de interviniente y después los del acto, sin depender del orden de las filas (`requisitos-repo` de
sharedlib las ordena además por ámbito). `tests/derivados-por-sujeto.test.ts`, «TIPO deducido del NIF → dato del acto».

## 0.3.30 — 16-dic-2026

Arreglo de la 0.3.29: en la rama «sin candidatos» (no hay interviniente ni bien del ámbito), el valor propio del dato se
lee de las presunciones SIN anotarlo en `presumidos`. Antes la traza `porPresuncion` marcaba como presumido un dato que no
decidió nada (efecto colateral visto por Catálogo en la regresión del 1.3.46). `tests/referencia-dato.test.ts`, «traza de
presunciones sin candidatos».

## 0.3.29 — comparar con OTRO dato × factor (15-dic-2026)

RDL 29/2026, art. 1 (el precio de una adquisición no baja del 70 % del valor de tasación de mercado). El `valor` de una
condición puede ser una referencia a otro dato: `{ "fact": "ACTO.PRECIO", "op": "GTE", "valor": { "fact":
"OBJETO.VALOR_TASACION_MERCADO", "factor": 0.7 } }` (factor 1 si no viene; `dato` vale como `fact`). Genérico: GT, GTE, LT,
LTE, EQ (al céntimo) y NE, en números (también «250.000,50»). El otro dato se lee del acto, del mismo bien o interviniente si
es de su ámbito, o del bien/interviniente del acto (el fijado, si lo hay). Si falta cualquiera de los dos, la condición no se
sabe y se pregunta lo que falta: nunca un «cumple» por defecto. Varios bienes con valores distintos: no se sabe. Va en
`valor` para pasar tal cual por la carga del catálogo y `requisitos-repo` de sharedlib. `tests/referencia-dato.test.ts`.

## 0.3.24 — 25-nov-2026

Una regla POR_SUJETO / POR_OBJETO que no se cumple para NINGUNO de los suyos (su papel y su tipo) no aplica: se descarta,
aunque la evaluación de conjunto («basta que uno») se cumpla con otra persona. Sin `scopeRol`, la condición es de la persona
de la instancia (convención del catálogo, 0701.md §3): en la donación a un nieto menor, 0701-R07 (autorización judicial de un
menor) salía firme y sin instancias, pedida a la donante de 1948. Sin nadie de su papel todavía, sigue como estaba.
`tests/instancias-por-sujeto.test.ts`.

## 0.3.18 (sin publicar) — una prueba tiene que probar (19-nov-2026)

- GEN-2026-0034 (TEST, compraventa de vivienda en Sabadell con datos ficticios): el DNI de la compradora salía cumplido
  con el NIF del vendedor de la nota simple, y la consulta del Geoportal con la referencia catastral sola.
- El prompt exige que la evidencia AFIRME lo que pide el requisito (nombrar la finca, la referencia o el acto no prueba
  nada) y, en los requisitos por interviniente, una prueba por persona con su `rol`.
- `Prueba.rol` (opcional, contra el vocabulario de roles) y `RequisitoAEvaluar.porInterviniente` (los papeles a los
  que se pide; entra en la huella sólo si viene).
- `citaSoloIdentificador`: una cita que es sólo un código o un número se descarta como PRUEBA (sigue valiendo como cita
  de un dato).

## 0.3.17 — existeSi también sin intervinientes (14-nov-2026)

- Una condición sobre un dato de persona sin intervinientes con datos (Redactor al empezar) también mira `existeSi`:
  si no se sabe, se pregunta el dato del que depende; si lo presumido dice que no existe, NO_APLICA. En la 2.ª pasada del
  garaje las cuatro tarjetas del régimen salían antes que las del estado civil.

## 0.3.16 — cuándo existe un dato, en el catálogo (14-nov-2026)

- `existencias?()` en el puerto (OPCIONAL) y `existePara`: un dato con `existeSi` en el catálogo (`atributo_defs_global`,
  `[{ fact, op, valor }]` sobre otros datos de la misma persona o bien) sólo existe si se cumplen. Si no, es NO_APLICA
  **aunque tenga respuesta** (se aparta, no se borra); si aún no se sabe, se pregunta el dato del que depende, con su
  papel y su interviniente, y el dependiente espera (garaje de Sabadell en LOCAL: a dos solteros se les preguntó el
  régimen antes que el estado civil). Para preguntarlo hace falta su `def`; sin ella, se pregunta el dependiente.
- Fuera la tabla `DEPENDE_DE` del motor (y su gemela de Redactor): sin `existencias()` el régimen de un soltero vuelve a
  ser desconocido, no NO_APLICA. El catálogo lo declara.
- `evaluar` gana un último parámetro opcional, `existencias`.

## 0.3.14 — un dato que se pregunta por otro (7-nov-2026)

- `preguntasPor?()` en el puerto (OPCIONAL): un dato con `preguntaPor` en el catálogo (1.1.64) no se pregunta él,
  sino el otro, del mismo interviniente o bien y con su rótulo y su tipo: la antigüedad de la obra, por su año
  de terminación (el oficial sabe el año, no los años). También en `faltan`. Sin el método, como en 0.3.13.

## 0.3.13 — un derivado en duda pregunta lo que falta en su tramo (7-nov-2026)

- Si un tramo para porque falta un dato, se pregunta ESE dato (la autopromoción del declarante, la antigüedad
  del bien), con su papel y su interviniente o bien, y no el dato derivado (Catálogo, `vocabulario/README.md`).
  Lo contestado del derivado sigue mandando. Hace falta que el repositorio sirva cómo preguntar cada dato
  (`DerivadoDef.tramos[].si[].def`, opcional); sin él, se pregunta el derivado, como en 0.3.12.

## 0.3.12 — datos derivados (7-nov-2026)

- **`derivar` y `derivarHechos`**: un dato que el catálogo DERIVA de otros (`atributo_defs_global.deriva`,
  catálogo 1.1.63) se evalúa aquí, con las condiciones de siempre (`evaluar`). Tramos en orden: el primero
  TRUE da el valor, FALSE pasa al siguiente, NULL para. Lo contestado manda; lo derivado pesa más que el caso.
  Primer uso: la situación del seguro decenal de la obra nueva (0405), que antes calculaba Redactor en código.
- `resolverRequisitos` aplica lo derivado como supuesto y lo devuelve en `Resultado.derivados` (opcional).
- El puerto gana `derivados?()`, OPCIONAL: sin él no se deriva nada, como hasta ahora.

## Sin publicar (próxima: 0.3.3)

- **Escenarios base en el paquete** (`escenarioPara`, `escenariosDelActo`, `presuncionesDe`, y las
  piezas puras `elegirEscenario`, `componerTransversales`, `aplicarAjustes`). Hasta ahora el motor
  sólo sabía APLICAR presunciones; elegir el escenario y heredar las presunciones transversales
  (GLOBAL < familia < subfamilia < escenario < notaría) existía sólo en Consultor, y el Redactor
  llamaba al motor sin ninguna: en una compraventa, **69 preguntas en vez de 4** (más las 7 que el
  caso pregunta siempre). Subido tal cual: **472 de 472** combinaciones acto × comunidad dan el
  mismo escenario que Consultor en LOCAL. Nuevo: elegir **por esquema DocFilling**
  (`{ esquema }`, `como: 'POR_ESQUEMA'`), que es lo que sabe el Redactor.
- **El puerto gana tres métodos OPCIONALES**: `escenariosDeActo`, `presuncionesTransversales` y
  `ajustesDePresuncion`. Un repositorio que no los tenga sigue funcionando y el acto va sin
  escenario, como hasta ahora: no rompe a nadie. El adaptador de `sharedlib` los implementa si el
  cliente Prisma de la app tiene los modelos (`actoEscenarioBase`, `presuncionTransversalGlobal`,
  `actoPresuncionOverride`).

## 0.3.2 — 8-oct-2026

- **Datos que se deducen del rol** (`DEDUCIDO_DEL_ROL`). `SUJETO.DISPONE_DE_SUS_BIENES` ya no
  hay que preguntarlo cuando el interviniente tiene rol: lo que cuelga de DISPONENTE (vendedor,
  donante…) dispone y lo que cuelga de ADQUIRENTE no. No se puede presumir —una presunción vale
  igual para todos los intervinientes y callaba la autorización judicial cuando vende un menor—;
  el catálogo lo prohíbe desde las presunciones transversales del 8-oct. Un rol fuera de las dos
  ramas o un interviniente sin rol sigue en duda; un dato del expediente manda siempre, y lo
  deducido manda sobre una presunción. Sin cambios en el puerto ni en quien llama.
- **La específica desplaza a la general sólo si la cubre.** La precedencia por especificidad
  comparaba la coordenada (documento, comunidad y ejes `cond*`) sin mirar condiciones, roles ni
  objetos, y una regla del acto más estrecha se llevaba por delante un requisito transversal:
  el título previo entre comuneros solteros (0507), el poder del donante (0701, GLOBAL-R04). Ahora
  desplaza sólo si tiene las mismas condiciones o ninguna, roles y tipos de bien que abarcan los
  de la otra (el tipo base del acto no estrecha). Si no, salen las dos. Medido sobre el catálogo
  del 8-oct en LOCAL: 8 actos recuperan reglas (0501, 0504, 0505, 0507, 0515, 0701, 1103, 1104),
  ninguno pierde ninguna; 17 casos de oro en verde.
  ⚠️ **Al publicar**, la instantánea de `consultor/scripts/regresion-catalogo` cambia en esos 8
  actos: cargar en LOCAL, revisar el informe y aceptarla (`--aceptar`) antes de subir el catálogo.

## 0.3.1 — 8-oct-2026

- **Evaluador: lectura de datos aparte.** Antes de evaluar el cumplimiento, una sola llamada
  lee los datos que le faltan al motor, por su nombre y con sus opciones; el motor decide con
  ellos. Pedidos requisito a requisito, el modelo repetía el tipo del vendedor diez veces y se
  saltaba el medio de pago. Medido en un trabajo real: preguntas pendientes 51 → 41, datos
  leídos 14 → 38, 126 s → 65 s. Cada «puede aplicar» dice además qué datos le faltan.
- **Pregunta de tipo: los tipos pedidos y «Ninguno de estos»** (`TIPO_NINGUNO =
  'NINGUNO_DE_ESTOS'`), decisión de Carles. Sustituye a ofrecer los tipos hermanos (0.3.0), que
  llenaba el panel de opciones que ninguna regla pide. «Ninguno» no está en la jerarquía, así
  que el motor lo trata como un tipo conocido distinto de los pedidos y descarta esas reglas.

## 0.3.0 — 8-oct-2026

**Un solo motor.** Consultor deja su copia (`consultor/src/lib/requisitos/motor.ts`, que ya
discrepaba) y usa este paquete; lo que sólo tenía la copia sube aquí:

- **Reglas transversales** (`TODOS`, `FAMILIA`, `SUBFAMILIA`) con **precedencia por
  especificidad**: dos reglas que piden lo mismo bajo las mismas condiciones → gana la más
  específica (acto > subfamilia > familia > todos). Hasta ahora Redactor no veía ni una.
- Ejes **causa** (`ACTO.CAUSA`) y **medio de pago** (`ACTO.MEDIO_PAGO`, operador `INCLUYE`
  sobre listas), combinados con AND con las condiciones.
- **Presunción exacta** de tipos: un tipo presumido por el escenario es el caso ordinario y
  lo excepcional se presume falso.
- `ambito` en cada requisito; `transversales` y `desplazadasPorEspecificidad` en el diagnóstico.

⚠️ **Rompe el puerto**: `ReglaGolden` gana `ambito`, `condObjeto`, `condSujeto`,
`condMedioPago`, `condCausa` y `evidenciaGrupoCodigo`, y `reglasDeActo` debe devolver también
las transversales cuando `soloGolden`. El adaptador de `sharedlib` (`requisitos-repo.ts`) ya lo
hace, y `actosConGolden` pasa a leer `goldenSirve` del acto. Requiere `sharedlib` con el
adaptador nuevo.

Medido: Consultor con este paquete da **exactamente** lo mismo que con su copia en 2.471 casos
(353 actos × 3 CCAA × 2 juegos de hechos, más la matriz con ajustes por organización).

## 0.1.0 — 3-oct-2026

El motor de requisitos notariales, sacado de Consultor a `mycolegal-shared` para
que **DocFilling** lo pueda usar sin montar medio Consultor. Es una **copia, no un
traslado**: Consultor sigue con el suyo y se migra después, cuando este paquete
haya demostrado que aguanta un segundo consumidor (D40).

**Lo que el paquete compra, y es la razón de existir: el motor es probable sin
base de datos por primera vez.** La versión de Consultor sólo se podía ejercitar
con un `PrismaClient` real contra el golden sembrado —su `motor.test.ts` son 378
líneas de integración con `console.log`—, así que una regla nueva no se podía
probar sin sembrar la base. Aquí las filas se escriben a mano: **22 pruebas
unitarias, 165 ms.**

Y han pagado de inmediato. Tres creencias mías sobre el contrato eran falsas, y
las tres las cazó el motor al escribir los tests contra él:

- los hechos de ámbito OBJETO **no viven en una bolsa plana**, sino dentro de
  cada objeto (`objetos[].hechos`), que es lo que permite «este piso sí tiene
  cédula y aquel no»;
- el bloque intermedio se llama **`condicionados`**, y
- `condicionada` por tipo de objeto es **relativo al acto**: `VIVIENDA` sólo
  acota porque otra regla del mismo acto pide `INMUEBLE`. Así el tipo base del
  acto se deduce y no hace falta tenerlo en la base de datos.

## Forma del paquete

`src/puerto.ts` declara `RepositorioRequisitos`: cuatro métodos
(`reglasDeActo`, `tiposDeObjeto`, `tiposDeSujeto`, `actosConGolden`) y las filas
campo a campo, incluidos **los dos órdenes que son parte del dato** —los
fundamentos por `orden`, los documentos del grupo de evidencia por `prioridad`—.
Es un puerto **estructural**: cero referencias a `@prisma/client`, así que el
adaptador decide la consulta, los `include` y el filtro de capa.

**`whereCapa` y `whereCapaActo` NO se han portado**, a propósito: devuelven
`Prisma.…WhereInput` y por tanto pertenecen al adaptador. El motor sólo necesita
el booleano, y lo pide con `decidirCapa(repo, acto, capa)`.
