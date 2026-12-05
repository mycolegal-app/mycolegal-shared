// UNA CADENA QUE NO ARRASTRA EL TEXTO DEL QUE SALIÓ (4-dic-2026, investigación de memoria con Rendimiento).
//
// Para V8, un trozo de un texto grande (`slice`, `substring`, un grupo de una regex, un `trim`) es un «sliced string»: un
// puntero al texto de origen. Guardar en una caché de módulo veinte caracteres de un esquema expandido de 7 MB retiene los
// 7 MB hasta que la entrada sale. En Redactor LOCAL, tras dos pasadas e2e, había 32 esquemas expandidos (240 MB) vivos
// sólo por trozos así. Lo que se guarda en una caché cuya clave NO es el propio texto de origen pasa por aquí.
//
// JSON ida y vuelta crea una cadena nueva y plana (vale también en el navegador, sin `Buffer`). Para cadenas cortas,
// como las condiciones, cuesta microsegundos.

/** Copia plana de `s`: lo que se guarda no retiene el texto del que se recortó. */
export const textoPropio = (s: string): string => JSON.parse(JSON.stringify(s)) as string;
