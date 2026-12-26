// PDF con texto y páginas escaneadas, y Word con texto e imágenes: `npx tsx packages/text-extract/mixto.test.ts`.
//
// PROD, Revisor de Consultor (9-dic-2026): la copia simple de un acta con la FEIN unida como documento digitalizado
// (#61) y un borrador con el certificado de la junta pegado como imagen (#60) llegaban sin lo escaneado. Documentos
// INVENTADOS, construidos aquí; el OCR es un servidor local falso que contesta cuántas páginas le llegan.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { deflateRawSync } from 'node:zlib';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { extraerTexto, tramosDePaginas } from './index';

// Un PNG de 4×4 válido, inflado con un bloque privado para que pese como un escaneo.
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGP4z8AARAwMDAwMACiAA/1k3Ug8AAAAAElFTkSuQmCC';
const png = Uint8Array.from(Buffer.from(PNG_B64, 'base64'));

const LOREM = 'Ante mí, Notario ficticio de Villaejemplo, comparece don Fulano Inventado Pruebas, mayor de edad. '.repeat(12);

async function pdfMixto(escaneadas: Set<number>, total: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const img = await doc.embedPng(png);
  for (let i = 0; i < total; i++) {
    const p = doc.addPage([595, 842]);
    if (escaneadas.has(i)) {
      p.drawImage(img, { x: 0, y: 30, width: 595, height: 800 });
      p.drawText(`Copia simple. Hoja ${i + 1} de ${total}`, { x: 40, y: 10, size: 8, font }); // el pie del programa notarial
    } else {
      p.drawText(`PAGINA DE TEXTO ${i + 1}`, { x: 40, y: 800, size: 12, font });
      LOREM.match(/.{1,90}/g)!.forEach((l, k) => p.drawText(l, { x: 40, y: 780 - k * 12, size: 9, font }));
    }
  }
  return doc.save();
}

// OCR falso: cuenta las páginas del PDF o dice que es una imagen.
const llamadas: number[] = [];
const cobros: unknown[] = [];
const servidor = createServer((req, res) => {
  let cuerpo = '';
  req.on('data', (c) => (cuerpo += c));
  req.on('end', async () => {
    const { base64, mimeType, orgId, cobrarComo } = JSON.parse(cuerpo);
    cobros.push({ orgId, cobrarComo });
    let texto: string;
    if (mimeType === 'application/pdf') {
      const n = (await PDFDocument.load(Buffer.from(base64, 'base64'))).getPageCount();
      llamadas.push(n);
      texto = `TRANSCRIPCION OCR DE ${n} PAGINAS`;
    } else {
      llamadas.push(0);
      texto = 'CERTIFICADO DE LA JUNTA (OCR): se aprueba la hipoteca.';
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ texto, chars: texto.length }));
  });
});
await new Promise<void>((r) => servidor.listen(0, r));
const puerto = (servidor.address() as { port: number }).port;
const ocr = { platformUrl: `http://127.0.0.1:${puerto}`, serviceKey: 'x' };

try {
  assert.deepEqual(tramosDePaginas([9, 10, 11, 20, 3]), [[3], [9, 10, 11], [20]]);
  assert.deepEqual(tramosDePaginas([0, 1, 2, 3, 4], 2), [[0, 1], [2, 3], [4]]);
  console.log('  ✓ tramos de páginas seguidas, partidos por tamaño');

  // Acta: 3 páginas de texto y 4 escaneadas (4 a 7), con el pie del programa notarial en cada una.
  const acta = await pdfMixto(new Set([3, 4, 5, 6]), 7);
  const sinOpt = await extraerTexto(acta, { mime: 'application/pdf', ocr });
  assert.equal(llamadas.length, 0, 'sin ocrParcial no se llama al OCR (comportamiento anterior)');
  assert.ok(!sinOpt.texto.includes('TRANSCRIPCION'));

  const r = await extraerTexto(acta, { mime: 'application/pdf', ocr, ocrParcial: true });
  assert.deepEqual(llamadas, [4], 'una llamada con sólo las 4 páginas escaneadas');
  assert.ok(r.texto.includes('[Páginas 4 a 7: escaneadas, transcritas por OCR]\nTRANSCRIPCION OCR DE 4 PAGINAS'));
  assert.ok(r.texto.indexOf('PAGINA DE TEXTO 3') < r.texto.indexOf('Páginas 4 a 7'), 'la transcripción va en su sitio');
  assert.ok(!r.texto.includes('Copia simple. Hoja 5'), 'el pie de la hoja escaneada lo sustituye la transcripción');
  assert.deepEqual(r.avisos, ['4 páginas escaneadas se han transcrito por OCR.']);
  console.log('  ✓ PDF mixto: sólo lo escaneado va al OCR y queda en su sitio');

  // 0.3.2 — orgId + cobrarComo viajan en cada tramo; sin cobrarComo no se pide cobro.
  llamadas.length = 0; cobros.length = 0;
  const cobro = { app: 'consultor', actionKey: 'consultor:mycobot_adjunto_ocr' };
  await extraerTexto(acta, { mime: 'application/pdf', ocr: { ...ocr, orgId: 'org-1', cobrarComo: cobro }, ocrParcial: true });
  assert.deepEqual(cobros, [{ orgId: 'org-1', cobrarComo: cobro }]);
  cobros.length = 0;
  await extraerTexto(acta, { mime: 'application/pdf', ocr: { ...ocr, cobrarComo: cobro }, ocrParcial: true });
  assert.deepEqual(cobros, [{ orgId: undefined, cobrarComo: undefined }], 'sin orgId no se pide cobro');
  console.log('  ✓ orgId y cobrarComo llegan a /internal/ocr');

  // Todo texto: no se llama al OCR.
  llamadas.length = 0;
  await extraerTexto(await pdfMixto(new Set(), 3), { mime: 'application/pdf', ocr, ocrParcial: true });
  assert.equal(llamadas.length, 0);
  console.log('  ✓ PDF todo texto: ninguna llamada al OCR');

  // Dos tramos separados → dos llamadas.
  llamadas.length = 0;
  const r2 = await extraerTexto(await pdfMixto(new Set([1, 4, 5]), 6), { mime: 'application/pdf', ocr, ocrParcial: true });
  assert.deepEqual([...llamadas].sort(), [1, 2], "una llamada por tramo (en paralelo: en cualquier orden)");
  assert.ok(r2.texto.includes('[Página 2: escaneada') && r2.texto.includes('[Páginas 5 a 6: escaneadas'));
  console.log('  ✓ tramos separados: una llamada por tramo');

  // Word (.docx) con texto y una imagen grande pegada; un logo pequeño no va.
  const txt = (s: string) => new TextEncoder().encode(s);
  const docXml = txt('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>BORRADOR DE HIPOTECA INVENTADO</w:t></w:r></w:p></w:body></w:document>');
  const grande = new Uint8Array(60_000); grande.set(png); // un PNG «escaneado» (relleno al final)
  const logo = new Uint8Array(20_000); logo.set(png);
  const docx = zip([
    ['[Content_Types].xml', txt('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')],
    ['_rels/.rels', txt('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')],
    ['word/document.xml', docXml],
    ['word/media/image1.png', grande],
    ['word/media/image2.png', logo],
  ]);
  const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  llamadas.length = 0;
  const w0 = await extraerTexto(docx, { mime: MIME_DOCX, ocr });
  assert.equal(llamadas.length, 0);
  assert.ok(w0.texto.includes('BORRADOR DE HIPOTECA'));
  const w = await extraerTexto(docx, { mime: MIME_DOCX, ocr, ocrParcial: true });
  assert.deepEqual(llamadas, [0], 'sólo la imagen grande va al OCR');
  assert.ok(w.texto.includes('BORRADOR DE HIPOTECA') && w.texto.includes('[Imagen 1 de 1 incrustada en el documento, transcrita por OCR]\nCERTIFICADO DE LA JUNTA'));
  console.log('  ✓ Word con texto: la imagen grande se lee, el logo no');
} finally {
  servidor.close();
}

function zip(ficheros: [string, Uint8Array][]): Uint8Array {
  const unir = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
  const le16 = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255]);
  const le32 = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
  const locales: Uint8Array[] = [], centrales: Uint8Array[] = [];
  let offset = 0;
  for (const [nombre, datos] of ficheros) {
    const n = new TextEncoder().encode(nombre), c = new Uint8Array(deflateRawSync(datos));
    const local = unir(le32(0x04034b50), le16(20), le16(0), le16(8), le32(0), le32(0), le32(c.length), le32(datos.length), le16(n.length), le16(0), n, c);
    centrales.push(unir(le32(0x02014b50), le16(20), le16(20), le16(0), le16(8), le32(0), le32(0), le32(c.length), le32(datos.length),
      le16(n.length), le16(0), le16(0), le16(0), le16(0), le32(0), le32(offset), n));
    locales.push(local); offset += local.length;
  }
  const dir = unir(...centrales);
  return unir(...locales, dir, le32(0x06054b50), le16(0), le16(0), le16(ficheros.length), le16(ficheros.length), le32(dir.length), le32(offset), le16(0));
}
