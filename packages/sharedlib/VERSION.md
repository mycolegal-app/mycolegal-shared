# mycolegal-sharedlib — Changelog

## 0.12.88 — motor de aranceles: los folios imputados a la financiación los pregunta el acto de financiación (2026-12-27)

- En 0.12.87 `foliosImputadosFinanciacion` sólo se leía arriba en los hechos del acto con `foliosMatriz` y ninguna app
  lo preguntaba ni lo mandaba. Ahora `hechosDeLaFila` lo añade a toda fila con `financiacion: true` (subrogación,
  novación): se declara como hecho NUMERO con pregunta y llega en `cantidades`, sin cambios en las apps.
- El acto de financiación da su línea del 7 con `foliosImputados` y la franquicia de la Ley 8/2012; `calcularMinuta`
  (`imputarFoliosFinanciacion`) los descuenta de la línea del 7 del acto que lleva los folios de la matriz en el mismo
  documento (`folios7`) y recuenta sus caras desde su franquicia. La forma de 0.12.87 (hecho arriba, mismo acto) sigue.
- Sin catálogos que lo usen, las minutas no cambian: 761 minutas del catálogo 1.3.67 iguales a 0.12.86. Tests 88/88.

## 0.12.87 — motor de aranceles: copia en papel aparte en CIRCE y folios imputados a la financiación (2026-12-27)

- `Especial.copiasPapelAparte`: con un especial «por todos los conceptos» (SL telemática), las copias autorizadas en
  papel se cobran por el 4.1 con `cobraAparte`; las electrónicas (CSV) siguen absorbidas. Efecto de regla
  `copiasPapelAparte` para que la notaría lo cambie con un conmutador (regla con condición `conmutador`). Exige que el
  especial absorba el número 4 (validación). Respuesta de Javier al Manual (27-dic).
- `Hechos.foliosImputadosFinanciacion`: de los folios de la matriz, los de la subrogación o novación. El número 7 del
  acto se cuenta sobre el resto (desde su 5.º) y los imputados van en otra línea del 7 con su franquicia
  (`FoliosFila.financiacionGratisHasta`, 50 por defecto: Ley 8/2012). Los suplidos por folio siguen contando todos.
- `FilaActo.financiacion`: si el documento (`grupo`) lleva un acto así y no se imputan folios, `calcularMinuta` avisa
  con la doctrina y cobra como antes (`avisosFoliosFinanciacion`).
- Sin catálogos que lo usen, las minutas no cambian: 750 minutas del catálogo 1.3.67 iguales a 0.12.86. Tests 86/86.

## 0.12.86 — motor de aranceles: una regla puede quitar o devolver los suplidos de todo documento (2026-12-27)

- Efecto de regla `sinSuplidos: true|false`: manda sobre `FilaActo.sinSuplidos` para el caso (acta de transparencia
  voluntaria en la fila 1650: sí lleva papel timbrado). Sólo en reglas; en un conmutador es un error de validación.
- `conceptosDelActo` marca cada concepto con `sinSuplidos` y `calcularMinuta` lo usa; si la app trae conceptos sin la
  marca, manda la de la fila como en 0.12.85. Sin catálogos que lo usen, las minutas no cambian. Tests 80/80 (Catálogo).

## 0.12.85 — motor de aranceles: cuatro fallos del cotejo con el Manual de minutación (2026-12-27)

- F3 · un adicional `opcional` con base 0 ya no se da (antes cobraba el mínimo: novación 1216 con aumento 0).
- F4 · `Especial.copiasIncluidas {autorizadas, simples}`: las copias que pasen de ahí se cobran por el 4.1/4.2 aunque el
  especial absorba «*» (VPO primera transmisión: una autorizada y dos simples). Línea con `cobraAparte`.
- F5 · `FilaActo.sinSuplidos` y `Especial.sinSuplidos`: si todas las filas de la minuta lo dicen, o rige un especial que
  lo dice, `calcularMinuta` deja a 0 los costes de todo documento (`siempre`/`siempreSi`) con `noCobrar` y el fundamento
  (acta 1650, subsanación por error de la notaría).
- F6 · efecto de regla `foliosAnadidos` (entero > 0): suma al número 7 y `calcularMinuta` lo suma a los costes de todo
  documento por FOLIO_MATRIZ (acuse unido al acta de remisión 1629). `ExpansionActo.foliosAnadidos`.
- Sin cambios en las apps: F5 y F6 los resuelve `calcularMinuta` con lo que ya le llega. Tests 79/79 (Catálogo, 27-dic).

## 0.12.84 — motor de aranceles: una tarifa nueva de un coste con el mismo código y otra fecha (2026-12-23)

- `validarCatalogo` daba «coste X: repetido» a dos filas con el mismo código aunque tuvieran distinto `vigenteDesde`.
  Ahora repetido = mismo código y misma fecha. En tiempo de ejecución el motor ya elegía la tarifa por fecha
  (`vigenteCoste`). Para las tarifas CTN de 2027 (vigentes desde el 1-1-2027, catálogo 1.3.59). Test en
  `motor-aranceles/tests/motor.test.ts` (Catálogo, 23-dic).

## 0.12.76 — admin/usuarios: si auth no aplica el rol de app, error y no 200 (2026-12-17)

- `concederTrasAlta` se exporta y devuelve el resultado. Si auth no aplica el rol elegido, las rutas de invitar y
  crear con contraseña responden `ROLE_NOT_APPLIED` (el 4xx de auth, o 502 si auth falla) y no escriben `user_roles`.
  Antes quedaba en un `console.warn` y la app decía GESTOR mientras auth decía USUARIO_NOTARIA (Mi gestoría, 17-dic).

## 0.12.75 — vertex: interceptor de IA grabada para los e2e (2026-12-14)

- `vertexRequest` consulta un interceptor (`registrarInterceptorIa`, guardado en `globalThis` porque Next copia
  sharedlib en cada chunk) en los POST con cuerpo que no son streaming ni `cachedContents`. En modo `grabada`
  devuelve la grabación, anota sus tokens y no pide credenciales. En `grabar` o `grabada` sin acierto, va a Vertex y
  graba. **Sin interceptor no cambia nada.** La lógica (y la instalación) está en `@mycolegal-app/ai-core/ia-grabada`.
- `modoIaGrabada()`: el modo de la petición en curso, para lo que el transporte no ve (streaming, cachés de contexto).

## 0.12.74 — db: un cliente Prisma por proceso también en producción y application_name por app (2026-12-14)

- `prisma` se guarda siempre en `globalThis` (antes solo fuera de producción). Next mete `db.ts` en cada chunk que lo
  usa (6–16 copias por app) y en producción cada copia creaba su propio cliente y su propio pool: `connection_limit`
  valía por copia, no por instancia. Hallazgo de la sesión Redactor (PLAN_TECNICO_PRISMA_7 · P2b).
- `urlConNombreDeApp(url, nombre?)`: añade `application_name` a la URL (`APP_NAME` o `K_SERVICE` de Cloud Run) para
  contar conexiones por app en `pg_stat_activity`. El cliente se crea con `datasourceUrl` = `DATABASE_URL` + ese nombre;
  sin nombre, igual que antes. Sin cambios de secretos.

## (sin publicar) — motor-aranceles: hechos del caso y reglas condicionales (2026-11-28)

Las reglas que el catálogo tenía sólo en las notas («si es vivienda, −25 %») pasan a poder ser datos:
- `DefHecho` (`hechos`, antes `bases`): IMPORTE, NUMERO, SI_NO, OPCION o LISTA_IMPORTES, con pregunta y descripción.
- `Condicion` (lista cerrada: igual, distinto, menorIgual, mayorIgual, todas, alguna, no) con lógica de tres valores:
  un hecho que falta hace la condición desconocida, la regla no se aplica y se avisa («falta saber…»).
- `FilaActo.reglas[]` (si → efecto sobre conceptos y adicionales); `ConceptoFila.si` y `ConceptoFila.porCada` (una
  base por cada elemento de una lista); `Efecto.reduccionAdicionalPct` (25 % + 25 % = 43,75 %).
- Las reglas van antes que los conmutadores: la opción de la notaría prevalece. Traza: `reglas` por línea y
  `ExpansionActo.reglas` con su resultado (APLICADA, NO_APLICA, FALTA_DATO).
- `hechosDeLaFila()` (lo que hay que preguntar) y `pistasEnNotas()` (para que el build no deje reglas en las notas).

## (sin publicar) — motor-aranceles: política de la notaría, opcionales y topes de grupo (2026-11-28)

- `cargarPolitica(db, orgId)`: la política de `org_politica_minutacion` (platform 4a1fd0c); sin fila o sin tabla, vacía.
- `ConceptoFila.opcional` (Nº 127): sin el hecho de su base o veces, el concepto se omite sin aviso.
- `Especial.minimoTotal` / `maximoTotal`: el tope «por todos los conceptos» de la suma del grupo, con una línea de ajuste
  (moratorias DANA y COVID). `sobre` casa también por prefijo («P» → P.LARGO).

## (sin publicar) — motor-aranceles: respuestas de Javier Nº 121, 125, 126 y 131 (2026-11-28)

- `Efecto.sinRebaja` (Nº 121): un conmutador puede quitar la rebaja del 5 %; el `aviso` de la opción elegida sale en
  los avisos de la minuta.
- `EncargoMinuta.descuentoAmbito` y `Politica.descuentoAmbito` (Nº 125): TODOS, SOLO_N2 o NINGUNO.
- Pólizas (Nº 126): un apartado POLIZAS que no es escala (P.MINIMO) pasa tal cual.
- `FoliosFila.copiasAbsorbidas` (Nº 131): las primeras N copias autorizadas no devengan.
- Un concepto guarda TODOS los conmutadores que lo decidieron (`conmutadores[]`, también en la traza).

## (sin publicar) — motor-aranceles: el motor único de minutación (2026-11-28)

`motor-aranceles` (nuevo, `@mycolegal-app/sharedlib/motor-aranceles`): F8.2 del plan de FacturaE. Un solo cálculo del
Arancel de los Notarios (RD 1426/1989, números 1 a 7) y del de pólizas (Decreto de 15-12-1950), con las cifras, los
criterios por acto, los especiales, los costes y los conmutadores del catálogo universal; aquí no hay ninguna cifra.
Importes exactos a seis decimales y al céntimo sólo la suma de cada bloque; traza por línea; lee también el formato del
catálogo anterior a la F8.1. Detalle en `motor-aranceles/README.md`; 32 pruebas (`npm run test:motor-aranceles`) con
las cifras del texto consolidado del BOE.

## 0.12.53 — idioma: «EU» cuenta como EUS (2026-11-27)

`server/language`: `pickLanguage('EU')` devuelve `EUS`. Era el código con que el perfil de auth guardaba el euskera, y sin
el alias ni la cookie `mc_lang` ni el JWT lo reconocían.

## 0.12.52 — org-entitlement: una respuesta sin booleano es un fallo (2026-11-27)

`orgHasApp`: si auth responde sin `data.active` booleano, decide `siFalla` y no se cachea. Con 'conceder' sólo un
`active:false` explícito niega el acceso (como hacía `orgTieneRedactor`).

## 0.12.51 — ¿la organización tiene la app? (2026-11-27)

`org-entitlement` (nuevo): `orgHasApp(orgId, slug, { siFalla, sinOrgReal?, ttlMs? })` e `isRealOrgId`. Pregunta a auth
(`/internal/orgs/:org/apps/:slug`, clave de servicio) por la ORGANIZACIÓN, no por los permisos del usuario. Si auth no
responde, decide `siFalla` ('conceder' para no tumbar un servicio, 'denegar' para no escribir en otra app). Unifica las
copias de consultor (`orgHasApp`) y redactor (`orgTieneRedactor`); la usan LegiFirma y Pólizas para el registro en FacturaE.

## 0.12.50 — quién firma: regla común a todas las apps (2026-11-27)

`server/notarios-firmantes` (nuevo): `notariosFirmantes`, `notarioFirmanteUnico`, `notarioFirmantePorId`,
`esNotarioFirmanteDeOrg` y `esCorreoNotarialOficial`. Firman los marcados en Config › Notarios; si no hay ninguno
marcado, el administrador (rol NOTARIO) con correo notarial oficial, el mismo criterio con que Notaría marca al notario
en el alta. Nunca el rol a secas, porque también lo llevan administración y soporte (#78). El nombre sale del censo:
la ficha vinculada o la única cuyo correo es el del usuario. `datosNotaria` (document-docfilling) usa esta regla.

## 0.12.49 — plantillas de documento en DocFilling (2026-11-27)

`document-docfilling` (subpath nuevo; `@mycolegal-app/docfilling-core` como peerDependency opcional): compone las
plantillas de LegiFirma y Pólizas con el motor, las valida, lee los datos de la notaría de la configuración común de
Config y del notario firmante, no genera si falta alguno (`FALTAN_DATOS_NOTARIA`) y funde el `.docx` en platform con el
Word de membrete de la plantilla (`documento_membrete`) o con la carta genérica (`carta-generica.ts`). En
`document-templates`, `soloFormato` y `bodyFormat: 'DOCFILLING'`. PLAN_TECNICO_PLANTILLAS_DOCFILLING_APPS.

## (siguiente) — cuándo existe un dato (2026-11-14)

`existencias()` lee `atributo_defs_global."existeSi"` por SQL, con cómo se pregunta cada dato de sus condiciones, para
`requisitos-core` 0.3.16. Sin la columna (entorno sin `atributo_existe_si`), nada.

## (siguiente) — preguntar un dato por otro (2026-11-07)

`preguntasPor()` lee `atributo_defs_global."preguntaPor"` por SQL, con cómo se pregunta el dato de destino,
para `requisitos-core` 0.3.14. Sin la columna (entorno sin `atributo_pregunta_por`), nada.

## 0.12.39 — los derivados llevan cómo preguntar cada dato de sus tramos (2026-11-07)

`derivados()` añade a cada condición de un tramo su `def` (rótulo, tipo, opciones, fuente) de
`atributo_defs_global`, para que `requisitos-core` 0.3.13 pregunte lo que falta en el tramo.

## 0.12.38 — el adaptador de requisitos sirve los datos derivados (2026-11-07)

`requisitos-repo.ts` implementa `derivados()` del puerto de `requisitos-core` 0.3.12: lee
`atributo_defs_global.deriva` por SQL (`$queryRawUnsafe`, opcional en `ClienteGolden`), porque los
espejos de las apps no llevan la columna. Sin el método en el cliente o sin la columna (entorno sin la
migración `atributo_deriva`), no se deriva nada.

## (siguiente) — el adaptador de requisitos sirve los escenarios base (2026-10-09)

`requisitos-repo.ts` implementa los tres métodos opcionales del puerto de `requisitos-core` 0.3.3:
`escenariosDeActo`, `presuncionesTransversales` y `ajustesDePresuncion`. Los modelos del cliente
(`actoEscenarioBase`, `presuncionTransversalGlobal`, `actoPresuncionOverride`) son OPCIONALES en
`ClienteGolden`: una app cuyo espejo de Prisma no los tenga sigue compilando y va sin escenario.
Para que el Redactor (o Notaría) los use, su espejo tiene que declarar esos modelos.

## (siguiente) — el adaptador de requisitos sirve las transversales (2026-10-08)

`requisitos-repo.ts` para `requisitos-core` 0.3.0: `reglasDeActo` devuelve también las reglas
transversales (`TODOS`, la `FAMILIA` y la `SUBFAMILIA` del acto) cuando sirve el catálogo
universal, y `actosConGolden` lee `legal_acts_global.goldenSirve` en vez de deducirlo contando
reglas. El cliente necesita ahora `legalActGlobal` (con `familiaCodigo`, `subfamiliaCodigo` y
`goldenSirve`). La peerDependency sube a `requisitos-core >=0.3.0`.

## 0.12.4 — la app contratada se comprueba al verificar el token (2026-09-29)

Type: **minor**

- `server/contratacion.ts` (nuevo): `exigirAppContratada(claims, appSlug)` rechaza
  el token cuando la organización no tiene contratada esa app. La lista viaja en
  el claim `apps`, que estampa `signAccessToken` de auth.
- `server/audiencia.ts` lo llama desde `exigirAudiencia`, que ya recibe el slug y
  ya está cableado en las catorce apps: la frontera llega a todas con sólo subir
  de versión, sin tocar el `auth.ts` de cada una.
- Es la otra mitad del problema que resolvió la audiencia. `JWT_SECRET` es el
  mismo en todo el ecosistema y lo único que impedía usar una app no contratada
  era el gate `OrgApp` del **login**: quien tenía sesión en una app entraba en
  cualquier otra cambiando la URL, porque ese gate no se volvía a mirar.
  Reportado el 28-sep-2026 (#898) por una usuaria que entró así en Tramitación
  durante horas, con la app sin contratar.
- Un token SIN el claim **pasa**, a propósito: mientras conviven tokens viejos
  (hasta 17 minutos, `inactividad + 2`) y nuevos, tratar la ausencia como
  denegación dejaría fuera a todo el mundo y haría del orden de despliegue un
  corte. Una lista VACÍA sí deniega — eso es una respuesta, no una ausencia.
- `superadmin` pasa siempre y `config`/`admin` están exentas, igual que en el
  gate del login: son consolas de plataforma y no se conceden como `OrgApp`.

## 0.11.3 — usuarios: reconciliar identidades muertas (2026-09-23)

Type: **patch**

- `server/admin/usuarios-routes.ts` desactiva ahora las filas `UserRole` locales
  cuya cuenta en auth ya no existe o está suspendida.
- El bucle de sincronización recorre los usuarios que devuelve auth, de modo que
  una fila local sin cuenta detrás no se visitaba nunca: ni se listaba en el
  panel ni se podía desactivar, y quedaba `active: true` indefinidamente. El
  catálogo de empleados (`server/catalogs/empleados-route.ts`) lista los
  `UserRole` activos sin consultar auth, así que esas identidades seguían
  saliendo en los filtros y selectores de responsable de Notaría, Pólizas,
  LegiFirma y Archivo (#716) — invisibles para el org_admin, que no tenía forma
  de quitarlas. En la notaría de Micó eran 24 de 54 (incidencia #862).
- La regla va en un solo sentido: una fila local puede estar inactiva con la
  cuenta activa (desactivada sólo para esa app, legítimo); lo contrario —activa
  en la app con la cuenta suspendida o inexistente— no lo es nunca.
- `invited` queda EXCLUIDO a propósito: es un estado sano y transitorio. En las
  notarías de Lorca, Fuertes Vidal, Barcelona y Madrid todas las filas que no
  estaban activas eran invitaciones pendientes; una regla más amplia las habría
  barrido.

## 0.11.2 — document-templates: plantillas de documento por organización (2026-09-22)

Type: **revision**

- Nuevo `document-templates.ts`: `listarPlantillas`, `resolverCuerpo`,
  `guardarPlantilla`, `buscarEntrada`, `macrosDesconocidas`, y los tipos
  `DocumentTemplateEntry` / `DocumentTemplateMacro`. Unifica lo que LegiFirma,
  Archivo y Pólizas tenían duplicado en sus rutas `document-templates` (cruzar
  el catálogo en código con los overrides de `document_templates`, validar,
  guardar y restaurar).
- El módulo devuelve HECHOS, no respuestas HTTP: las tres apps no responden lo
  mismo y las diferencias son deliberadas (LegiFirma y Archivo devuelven `body:
  null` sin override; Pólizas devuelve el texto vigente para poder traducir
  encima, #653). Lo que varía de verdad viaja como parámetro explícito
  —`alRestaurar: 'borrar' | 'desactivar'`, `bodyFormat`, `idioma`—, así que
  ninguna app cambia de comportamiento al migrar.
- Estrena consumidor: Tramitación, para el oficio de solicitud de copia (#831),
  que hasta ahora tenía la plantilla horneada en código y solo cubría 1 de las 6
  combinaciones que usa la notaría.

## 0.10.13 — server/feature-usage: señal de uso por funcionalidad (2026-09-13)

Type: **revision**

- Nuevo `server/feature-usage.ts`: `recordFeatureUse(permiso, orgId, userId)` +
  `flushFeatureUsage()`. Buffer en memoria agregado por (permiso·org·usuario·día),
  volcado cada 60 s y en SIGTERM a `AUTH_SERVICE_URL/internal/feature-usage`
  (auth, tabla `feature_usage_daily`). Fire-and-forget. E4 de
  `mycolegal-platform/PLAN_TECNICO_ESTADISTICAS_USO.md`.
- Se engancha en el gate `withPermission` de cada app (consultor y notaría en
  esta versión); sustituye a las copias locales `src/lib/feature-usage.ts`.
- **El paquete vuelve a tipar en aislamiento** (`npm run typecheck`, 0 errores;
  antes 8). Los peers `@prisma/client`, `jose` y `@google-cloud/storage` pasan a
  ser también devDependencies (no viajan al consumidor). Los tipos derivados de
  `$transaction` en `safe-transaction.ts` y `global-settings.ts` se reescriben
  con `infer` para que resuelvan igual con cliente generado (las apps) y con el
  stub (el paquete solo); `Prisma.TransactionIsolationLevel` → literal
  equivalente. Sin cambio de tipos para los consumidores (verificado en
  legifirma con aserción).

## 0.9.22 — extracción de texto → @mycolegal-app/text-extract (2026-08-21)

Type: **revision**

- `text-extract.ts` (capa de texto PDF) y `ocr-client.ts` (OCR vía platform) se
  **mueven** al package nuevo `@mycolegal-app/text-extract`, que consolida toda
  la extracción de texto (Word + PDF + OCR) en una fuente única.
- Se retira la dependencia `unpdf` (solo la usaba `text-extract.ts`).
- `pdf-client.ts` (generación de PDF vía platform) SE QUEDA — es otra prestación.
- Consumidores afectados (repin del import): `mycolegal-tramitacion`
  (`sharedlib/text-extract` → `text-extract`) y `mycolegal-consultor`
  (`sharedlib/ocr-client` → `text-extract`).

## 0.9.21 — storage: preview inline de objetos octet-stream (2026-08-19)

Type: **revision**

- `storage.ts` (`getSignedUrl`): las signed URLs de lectura con `disposition:'inline'`
  ahora fuerzan `response-content-type` inferido de la extensión del path (o del
  nuevo `SignOptions.responseType` si se pasa explícito). Antes, los objetos
  guardados como `application/octet-stream` (subidos sin tipo o vía ETL histórica)
  se **descargaban** en el `<iframe>` del visor en vez de previsualizarse, aunque el
  `Content-Disposition` fuese `inline`. Afecta a la previsualización de la Unidad de
  Red en todas las apps. Sólo se repone el tipo de los formatos renderizables
  nativamente (pdf, imágenes, audio/vídeo, texto).

##  — Fixes de TEST y mejoras del proceso de suscripción (2026-07-13)

Type: **revision**




## 0.9.0 — drive: catálogo unificado de ficheros (Unidad de Red) (2026-07-03)

Type: **minor**

- `drive.ts`: helper del **catálogo unificado** (`DriveNode` ampliado) — chokepoint
  único para altas/carpetas/movimientos/borrados, de modo que catálogo y GCS no
  divergen. Coexiste con la tabla de dominio de cada app (misma tx).
  - `storeFile(db, storage, input)` — sube (bytes) o registra (gcsPath) + `mkdir -p`
    + upsert idempotente por `gcsPath`; áreas DOCUMENTS/SHARED/PERSONAL.
  - `linkExisting(...)` — cataloga un objeto GCS ya existente **sin subir** (backfill legacy).
  - `mkdir`, `ensureFolderChain`, `moveNode`, `trashNode`/`restoreNode`, `deleteFileNode`.
  - Tipado con delegate estructural mínimo (`DriveDb`/`DriveNodeDelegate`) → compatible
    con el cliente Prisma de cada app (peer opcional).
  - Plan: `mycolegal-platform/PLAN_TECNICO_UNIDAD_ARCHIVO.md`.

## 0.8.0 — storage: contabilidad de almacenamiento (2026-07-02)

Type: **minor**

- `storage.ts`: el cliente GCS compartido pasa a ser el punto contable único del
  almacenamiento facturable. Nuevos hooks en `StorageClientConfig`:
  - `onUsageDelta(delta)` — callback best-effort que reporta cada delta de bytes;
    normalmente se cablea con `createStorageUsageReporter` → `POST /internal/storage/record`.
  - `resolveOrgId(path, bucket)` — atribuye el objeto a una org (o `null` = no
    facturable: plantillas/incidencias).
- Se contabiliza en: `uploadBuffer` (+size, server-side), `delete` (−size, lee la
  metadata antes de borrar) y el NUEVO `confirmUpload({path, bucket?, orgId?})`, que
  para subidas por signed-URL (navegador→GCS directo) lee el tamaño real vía
  `getMetadata` y emite `reason:'confirm'`. `getSignedUrl` NO contabiliza (los bytes
  llegan luego con el PUT; el conteo lo cierra `confirmUpload`).
- `orgId` explícito opcional en upload/delete/confirm (si se omite, `resolveOrgId`).
- Helper nuevo exportado: `createStorageUsageReporter({ platformUrl, serviceKey, app })`.
- Aditivo y retrocompatible: sin `onUsageDelta` el cliente no contabiliza (apps sin
  facturación de storage siguen igual).

##  — Fixes prod (2026-06-29)

Type: **revision**




## 0.7.0 — global-settings: lectura de parámetros globales desde las apps (2026-06-20)

- `global-settings.ts`: lado de LECTURA del catálogo `ConfiguracionGlobal`
  (clave→valor GLOBAL, versionado, editable por SuperAdmin en Admin → Datos
  globales). `getGlobalSettingRaw/Number/Boolean/Json(db, clave, fallback?, fecha?)`
  resuelven el valor efectivo (max `vigenciaDesde` ≤ fecha) leyendo directo por
  Prisma — las apps de negocio comparten la BD `mycolegal_app` con platform — y
  caen al `fallback` del consumidor (su constante legal de respaldo) si la org no
  ha fijado valor. Mismo enfoque que `resolverImpuesto`. El lado de ESCRITURA y el
  registro de claves siguen en platform (`global-settings-registry.ts`).
- Consumidor: la app debe declarar el modelo `ConfiguracionGlobal` en su
  `schema.prisma` (solo `prisma generate`; la migración la posee platform).
  Primeros usos: escala nº2 del arancel (`arancel.escalaN2`) en legifirma/notaria.

## 0.6.0 — app-roles: catálogo unificado B2B (#78) centralizado (2026-06-15)

- `app-roles.ts`: `addUnifiedB2BRoles(appRoles, options)` centraliza el bloque
  `APP_ROLES.push(ADMINISTRADOR_NOTARIA / USUARIO_NOTARIA / OBSERVADOR_NOTARIA /
  CONTABLE_NOTARIA)` que estaba copiado a mano en ~7 instrumentations. Opciones
  `adminFrom`/`usuarioFrom`/`observadorFrom`/`includeObservador`/`includeContable`
  reproducen exactamente cada variante. Adoptado en archivo, cancelaciones, actas,
  peticiones, moratorias y consultor. (notaria define los roles inline con otra
  estructura → no migrada; docfilling no cablea sharedlib → diferida.)

## 0.5.0 — Tier-2: api (helpers de respuesta + paginación, reconciliados) (2026-05-27)

- `api.ts`: helpers puros para route handlers — `successResponse`, `errorResponse`,
  `parseSearchParams`, `getPaginationParams`, `buildPaginationMeta` + tipos
  `PaginationMeta`/`ApiResponse`/`ApiError`/`ParsedSearchParams`. Reconciliados desde
  el `api-utils.ts` de las 10 apps: las diferencias eran tipado/formato salvo el clamp
  de paginación, donde este canónico es la versión robusta (guards de NaN + clamp de
  mín/máx) — estricta mejora, sin cambio para tráfico legítimo. `sortBy` se unifica a
  `string` (default `'createdAt'`); las 3 apps con la variante nullable no lo usaban.
- **NO se mueven** los wrappers `withAuth`/`withPermission` (+ variantes:
  withWritePermission/withCatalogPermission/withGestorAuth) ni `hasPerm`: atan
  `getAuthContext` y la capa de permisos (ROLE_PERMISSIONS / hasPermission /
  hasPermissionFromList / hasPermissionForRole), app-specific. Se quedan en cada
  `api-utils.ts`, que ahora re-exporta los helpers compartidos e importa `errorResponse`.
- legifirma mantiene `PaginationMeta`/`ApiResponse`/`ApiError` en `@/types`
  (estructuralmente idénticos → compatibles por tipado estructural).
- Añadido a `files` y a los fingerprints de deploy (common.sh + admin.sh).

## 0.4.0 — Tier-2: data-scope (2026-05-27)

- `data-scope.ts`: filtrado por usuario para queries Prisma (`isBypassUser`,
  `dataScopeWhere`, `mergeDataScopeWhere` + tipos `DataScopeAuth`/`DataScopeOptions`).
  Módulo PURO (sin imports de Prisma/Next). Core byte-idéntico en 8 apps; se publica
  como **superset**: incorpora la opción `mine?` de cross-visibility (solo lectura)
  que tenía notaria, y tipa `appRole` como `string` (no `AppRole`) para no acoplar
  sharedlib a ningún schema. Backward-compatible: `mine` por defecto es el
  comportamiento histórico (solo creados/asignados).
- Consumidores (10) re-exportan desde `@/lib/data-scope`. **archivo** conserva su
  `mergePeticionScopeWhere` local (ArchivoPeticion no tiene `asignadoId` propio: el
  asignado vive en ArchivoTarea). **notaria** abandona su fork.
- Tests: `data-scope.test.ts` (cancelaciones/legifirma/moratorias idénticos + notaria
  superset) se quedan en cada app y testean a través del re-export. Vitest v4
  transpila el TS crudo de sharedlib desde node_modules sin `deps.inline`.
- Añadido a `files` y a los fingerprints de deploy (common.sh + admin.sh).

## 0.3.0 — Tier-1 quick wins: org-apps + safe-transaction + auth-client (2026-05-27)

- `org-apps.ts`: `getEnabledAppSlugs` + `isAppEnabled` con cache 60s, byte-idéntico
  en 6 apps (actas, archivo, cancelaciones, legifirma, notaria, peticiones).
  Reusa `./config` (AUTH_INTERNAL_URL, JWT_COOKIE_NAME) y `next/headers`.
- `safe-transaction.ts`: `safeTransaction` (retry P2034/P2002, backoff exponencial,
  Serializable por defecto), byte-idéntico en legifirma + notaria. Usa el singleton
  `prisma` de `./db` (la misma instancia que las apps re-exportan como `@/lib/db`).
- `auth-client.ts`: `refreshToken` + `fetchUserProfile` (+ tipos `TokenRefreshResponse`
  /`AuthUserProfile`), byte-idéntico en legifirma + notaria. Único cambio respecto al
  original: import `@/lib/config` → `./config`.
- Añadidos a `files` y a los fingerprints de deploy (`SHAREDLIB_PUBLISHED_PATHS` en
  platform/scripts/common.sh + lista de `repo_src_paths` en admin.sh).
- Consumidores re-exportan desde `@/lib/{org-apps,safe-transaction,auth-client}`
  (sin tocar imports existentes). Bump de package.json/package-lock vía
  `publish-sharedlib.sh`.

## 0.2.0 — Tier-1: db + inter-auth (2026-05-25)

- `db.ts`: singleton de `PrismaClient` (`prisma`), byte-idéntico en las 10 apps.
  `withOrgScope` se queda en cada app (diverge: variante "smart" via `Prisma.dmmf`).
- `inter-auth.ts`: `verifyInterAuth` + `InterAuthOk`/`InterAuthErr` (núcleo canónico
  de INTEGRATIONS_CONTRACT §3, superset con `userId?` opcional). `resolveServiceCreatorId`
  se queda en cada app (diverge en filtro `active`).
- Añadidos a `files` y a los fingerprints de deploy (`SHAREDLIB_PUBLISHED_PATHS`,
  `repo_src_paths` en admin.sh).
- Consumidor de referencia: consultor re-exporta ambos (`@/lib/db`, `@/lib/inter-auth`).

## 0.1.1 — Tier-1: config + proxy (2026-05-25)

- `config.ts`: bloque auth/cookie (AUTH_INTERNAL_URL, JWT_SECRET, JWT_COOKIE_NAME,
  REFRESH_COOKIE_NAME, COOKIE_DOMAIN, COOKIE_MAX_AGE, REFRESH_COOKIE_MAX_AGE).
- `proxy.ts`: `proxyToAuth` / `fetchFromAuth`.
- (0.1.0 quedó ocupado en el registry por un scaffold vacío previo → se publicó 0.1.1.)

## 0.1.0 — Bootstrap (2026-05-08)

- Inicialización del paquete `@mycolegal-app/sharedlib`.
- `package.json` con `peerDependencies` opcionales (`@prisma/client`, `jose`, `next`, `zod`).
- `tsconfig.json` clonado de `mycolegal-ui`.
- Workflow `publish.yml` para GitHub Packages.
- `index.ts` vacío. Sin contenido funcional todavía.
- Plan de extracción documentado en `SHAREDLIB_PLAN.md`.
