# @mycolegal-app/text-extract — Changelog

## 0.3.2 — El OCR se puede cobrar a la notaría del documento (`orgId` + `cobrarComo`) (2026-12-26)

Type: **patch**

`OcrConfig` admite `orgId` y `cobrarComo: { app, actionKey }`, que viajan a `/internal/ocr` en cada tramo. Con
los dos, platform cobra el OCR a esa org con la acción indicada, que tiene que ser medida por tokens. Sin ellos,
el OCR sigue solo medido, como hasta ahora. Primer uso: los documentos que se adjuntan al chat de MycoBot
(Consultor), que paga la notaría (Carles, 26-dic). El resto de consumidores no cambia.

## 0.3.1 — Los tramos escaneados van al OCR en paralelo (2026-12-09)

Type: **patch**

Con el acta real de la #61 (63 págs., 54 escaneadas en 3 tramos), las llamadas en serie tardaban 90 s dentro de la
subida al Revisor (límite de Cloud Run: 300 s; 200 páginas serían 8 tramos, ~240 s). Ahora van hasta 4 a la vez:
~55 s. Si algún tramo no se puede separar, se separan todos antes de llamar y va el PDF entero en una sola llamada.

## 0.3.0 — Lo escaneado dentro de un documento con texto también se lee (opción `ocrParcial`) (2026-12-09)

Type: **minor**

PROD, Revisor de Consultor (María Lara, 9-dic-2026). Hasta ahora sólo iba al OCR un documento SIN nada de texto:
- #61: la copia simple de un acta de transparencia con la FEIN unida como documento digitalizado (págs. 10 a 63)
  llegaba con el texto de las 9 primeras páginas; el Revisor decía que no constaban las condiciones de la FEIN.
- #60: un borrador de hipoteca con el certificado de la junta pegado como imagen; el Revisor pedía la mención del
  carácter esencial de los activos que el certificado ya cubría.

Con `ocrParcial: true` (opt-in, cuesta llamadas al OCR):
- **PDF**: se mira página a página. Es escaneada la que no tiene texto, o la que tiene menos de 250 caracteres
  (el pie «Copia simple… Hoja 12 de 63») y una imagen pintada. Se mandan al OCR sólo esas páginas, por tramos
  seguidos de hasta 25 (pdf-lib), como mucho 200 por documento; la transcripción ocupa su sitio, rotulada
  «[Páginas 10 a 63: escaneadas, transcritas por OCR]». Si no se pueden separar (PDF cifrado, como muchas copias
  firmadas), va el PDF entero al OCR.
- **Word con texto**: también se leen sus imágenes de 40 KB o más (escaneos; logos y membretes no), al final y
  rotuladas.
- Aviso en `avisos`. `extractPdfText` devuelve además `paginas` y `escaneadas`; nuevo `pdfConPaginas`.
- Sin la opción, el comportamiento es el de 0.2.6.

Dependencia nueva: `pdf-lib`. Test: `npx tsx packages/text-extract/mixto.test.ts` (documentos inventados, OCR falso).

## 0.2.6 — Un Word sin extensión ya no va al OCR como PDF (2026-11-12)

Type: **patch**

PROD, Revisor de Consultor: un .docx llamado «CV RESTING RIOJA, S.L» llegó como `application/octet-stream`
y sin extensión reconocible. `sniffMime` no reconocía el `PK` de un ZIP, así que se trató como PDF y se
mandó al OCR como `application/pdf`; Vertex lo rechazó (400), platform devolvió 502 (los 3 errores 5xx del
panel de salud) y el usuario vio «no se pudo extraer texto» hasta que lo renombró.

- `sniffMime` reconoce los contenedores de Office: un ZIP por la pieza principal de su directorio central
  (`word/document.xml` → Word, `xl/workbook.xml` → Excel) y un OLE2 como Word (si es un .xls o .ppt
  antiguo, sale vacío).
- Los bytes de un contenedor de Office ganan al MIME declarado, salvo que éste ya sea de Word o Excel: un
  Word con nombre o MIME de PDF se lee como Word.
- Un ZIP o un OLE **nunca** se manda entero al OCR (las imágenes de dentro de un Word sí, como antes).

Test: `npx tsx packages/text-extract/contenedor.test.ts` (falla con la 0.2.5).

## 0.2.0 — El lector de Excel ya no tumba el libro por una celda y avisa si recorta (2026-10-22)

Type: **minor**

Prueba real de las skills de MycoBot (22-oct): el Excel de superficies de una promoción
(Girona, 34 entidades) se rechazaba con «No se pudo extraer texto».

- **Una celda no tumba el libro** — `cell.text` de exceljs LANZA en ciertas fórmulas y esa
  excepción se llevaba el libro entero. Ahora se lee el valor de cada celda a mano, con
  try/catch por celda y por hoja; lo que no se puede leer se deja vacío y se avisa.
- **Fórmulas que valen 0** — `cell.value` de exceljs 4.4 descarta un resultado 0 (copia el
  modelo con `if (value)`): 109 celdas vacías en el Excel de Girona, todos los coeficientes 0
  de locales y plazas. Se lee `cell.result`.
- **Celdas combinadas** una sola vez (en la maestra); **números** sin ruido binario
  (80.52000000000001 → 80.52); **fechas** dd/mm/aaaa.
- **Recorte avisado** — tope por defecto 400.000 caracteres (antes 20.000 y en silencio). Si no
  cabe, se corta por filas enteras y se añade una línea `[AVISO DEL LECTOR DE EXCEL: …]` al
  final del texto (la lee la IA) diciendo desde qué hoja y fila falta.
- **.xls antiguo** (OLE2) → texto vacío con un aviso que dice que se guarde como .xlsx.
- **API nueva** (aditiva): `extractXlsx(bytes, { maxChars })` → `{ texto, recortado, avisos,
  hojas }`; `XLSX_MAX_CHARS`; `extraerTexto` devuelve además `recortado?` y `avisos?`.
  `extractXlsxText` mantiene su firma.

Comprobado con los Excel reales: Girona (16.232 caracteres, 0 avisos), superficies DH 4
(4 hojas, 170.249), Churruca (71.008), plantilla DH (#592) y los de herencias de #10.
Test: `npx tsx packages/text-extract/xlsx.test.ts`.

## 0.1.4 — El OCR ya no convierte un documento ilegible en un 500 (2026-10-03)

Type: **patch**

`extraerTexto` documenta que "nunca lanza", pero no cumplía: `/internal/ocr` de
platform traduce CUALQUIER fallo del OCR a un 502 genérico —incluido un 400 de
Vertex por entrada inválida— y `ocrViaPlatform` lo lanzaba. La excepción escapaba
del orquestador y el llamante respondía **500**, saltándose el 422 legible que ya
tenía previsto. En producción (sep-2026) se comió 4 peticiones de Consultor:
3 en `/api/revisor` y 1 en `/api/resoluciones/doc-context`.

- **OCR tolerante** — un fallo del OCR se registra y degrada a
  `{ metodo: 'empty' }`; el llamante decide qué contestar (típicamente un 422).
- **MIME por número mágico** — el navegador manda a veces
  `application/octet-stream`, y Vertex RECHAZA ese valor: era una de las dos
  causas de los 502. Ahora, cuando el MIME declarado no dice nada, se sniffan los
  bytes (PDF, PNG, JPEG, GIF, TIFF, WEBP) y **nunca** se envía octet-stream.
  De paso mejora el enrutado: un PDF declarado octet-stream pasa por su capa de
  texto —gratis— en vez de irse directo al OCR.

Sin cambios de API. Afecta a los llamantes de `extraerTexto`: `mycolegal-consultor`
(Revisor, Biblioteca, doc-context, conectores de fuentes) y `mycolegal-web` (CMS).

## 0.1.0 — Package inicial: extracción de texto consolidada (2026-08-21)

Type: **minor**

Fuente única para la extracción de texto de documentos de la flota MycoLegal.
Consolida procedimientos que vivían dispersos en `@mycolegal-app/sharedlib` y
añade soporte Word.

- **Word (.doc/.docx)** — `word.ts` (`extractWordText`, `esWord`) vía `word-extractor`.
- **PDF (capa de texto)** — `pdf.ts` (`extractText`, `extractPdfText`), movido desde
  `sharedlib/text-extract.ts` (unpdf, sin OCR).
- **OCR** — `ocr-client.ts` (`ocrViaPlatform`), movido desde `sharedlib/ocr-client.ts`.
- **Orquestador** — `extraerTexto(bytes, { mime, fileName, ocr })` en `index.ts`:
  Word → PDF capa-de-texto → (escaneo/imagen) OCR. Devuelve `{ texto, chars, metodo }`.

Consumidores: `mycolegal-consultor` (Revisor), `mycolegal-tramitacion` (inbox).
