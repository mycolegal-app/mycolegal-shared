// EL PUERTO: qué necesita el motor de la base de datos, y nada más.
//
// POR QUÉ ESTO EXISTE (D30)
//
// El motor vive hoy en `consultor/src/lib/requisitos/` con su acceso tipado como
// `PrismaClient | Prisma.TransactionClient`. Eso arrastra el tipado de Prisma —y
// su VERSIÓN— a cualquier app que quiera usarlo, que es la razón por la que
// DocFilling no podía reutilizarlo y tendría que haber escrito un segundo motor
// de preguntas.
//
// Aquí se describe **sólo lo que el motor lee**: tres modelos, consultas de
// lectura, y de cada fila exactamente los campos que toca. Eso tiene un efecto
// secundario valioso: este fichero ES la documentación de lo que el motor
// necesita de la BD, y antes había que deducirlo leyendo 549 líneas.
//
// ⚠️ LAS FILAS SE DESCRIBEN POR LO QUE SE USA, NO POR EL SCHEMA. Si el schema
// gana un campo, aquí no cambia nada hasta que el motor lo lea. Y si un campo
// cambia de nulabilidad, el consumidor no compila — que es exactamente la
// protección que se busca.

/** `legal_act_documents_global` con sus relaciones incluidas. */
export interface ReglaGolden {
  id: string;
  codigo: string;
  descripcion: string | null;
  tipo: string;
  momento: string;
  scopeGeneracion: string;
  ccaaCodigo: string;
  documentoCodigo: string | null;
  estado: string;
  revisadoPor: string | null;
  tratamientoInstrumento: string;
  /** ⚠️ BOOLEANO, no el código de lo que sustituye: «esta regla sustituye a la
   *  que modifica» (el código está en `modificaCodigo`). Lo puse como
   *  `string | null` al escribir el puerto y lo cazó `tsc` al compilar el motor
   *  —`'string | null' y 'boolean' no se solapan`—, que es justo la protección
   *  que se busca: equivocar esto habría cambiado qué deltas sustituyen y qué
   *  complementan, en silencio. */
  sustituye: boolean | null;
  modificaCodigo: string | null;
  actoCodigo: string | null;
  /** `ACTO` o una transversal: `SUBFAMILIA`, `FAMILIA`, `TODOS`. Decide la precedencia
   *  (gana la más específica) y si un tipo de objeto que pide «acota». */
  ambito: string;
  /** Ejes de condición en columnas propias. `condObjeto`/`condSujeto` tienen su espejo en
   *  `objetos`/`roles` (medido: 240/240 y 249/249), pero forman parte de la COORDENADA con
   *  que se decide qué regla desplaza a cuál. Medio de pago y causa se evalúan con AND. */
  condObjeto: string | null;
  condSujeto: string | null;
  condMedioPago: string | null;
  condCausa: string | null;
  /** El grupo de evidencia por código (FK), sin cargar: entra en la coordenada de
   *  precedencia de las reglas que no piden un documento concreto. */
  evidenciaGrupoCodigo: string | null;
  /** VIGENCIA (0.3.32): primer y último día en que rige (incluidos), de `vigencia: {desde, hasta}` del catálogo. Nulo =
   *  sin límite. Un repositorio anterior que no los lea los deja `undefined`: la regla rige siempre, como hasta ahora. */
  vigenteDesde?: Date | string | null;
  vigenteHasta?: Date | string | null;

  condiciones: {
    /** El hecho se compone como `${ambito}.${codigo}`, y el resto es lo que
     *  convierte un hecho que falta en una PREGUNTA que se le puede hacer a una
     *  persona: su rótulo, el tipo de dato, las opciones si es una lista y de
     *  dónde se saca preferentemente. Sin estos cuatro campos el motor sabe qué
     *  le falta y no sabe cómo pedirlo. */
    atributoDef: {
      ambito: string;
      codigo: string;
      label: string;
      /** `AtributoTipoDato`: BOOLEANO, TEXTO, NUMERO, FECHA, LISTA… */
      tipoDato: string;
      /** `Json?`: las opciones de una LISTA. */
      opciones: unknown;
      fuentePreferente: string | null;
      /** Para qué tipo de interviniente / de bien existe el dato (nulo = para todos). En uno
       *  de otro tipo el motor lo da por NO_APLICA en vez de desconocido. */
      sujetoTipoCodigo?: string | null;
      objetoTipoCodigo?: string | null;
    };
    operador: string;
    /** `Json?` en el schema: el valor de una condición puede ser booleano,
     *  número, texto o lista. Tipado como `unknown` y no como `string`, que es
     *  lo que parecía al leer el motor. */
    valor: unknown;
    /** NO nulo (`Int` en el schema): el grupo 0 es «sin agrupar». */
    grupo: number;
    scopeRolCodigo: string | null;
  }[];
  roles: { rolCodigo: string | null; sujetoTipoCodigo: string | null }[];
  objetos: { objetoTipoCodigo: string }[];
  /** `responsable` NO es nulo en el schema; `metodo` y `comoObtener` sí. */
  obtencion: { responsable: string; metodo: string | null; comoObtener: string | null } | null;
  /** Ya ordenados por `orden`: el orden es parte del dato, no una preferencia. */
  fundamentos: { normaBoeId: string | null; articulo: string | null; nota: string | null }[];
  /** Ya ordenados por `prioridad`, por lo mismo. */
  evidenciaGrupo: {
    codigo: string;
    minRequerido: number;
    documentos: { documentTypeCodigo: string }[];
  } | null;
}

/** Un nodo de jerarquía de tipos (objeto o sujeto): `codigo` y su padre. */
export interface NodoTipo {
  codigo: string;
  parentCodigo: string | null;
  /**
   * Solo roles: el papel ACOMPAÑA a otra persona en vez de ser parte del negocio
   * (representante, asistente, intérprete…). Lo dice el catálogo con `implicaAcompanado`;
   * el motor no conoce los códigos.
   */
  acompana?: boolean;
}

/**
 * Lo que el motor necesita leer. Tres métodos, no tres modelos de Prisma: así el
 * consumidor puede servirlos desde donde quiera —Prisma, una caché, un fichero
 * en los tests— sin que el motor se entere.
 */
export interface RepositorioRequisitos {
  /**
   * Reglas que alcanzan a un acto, con el filtro de capa ya aplicado: las del acto y, cuando
   * `soloGolden`, también las TRANSVERSALES activas de ámbito `TODOS`, `FAMILIA` (la del acto) y
   * `SUBFAMILIA` (la del acto). La legacy no tiene transversales.
   */
  reglasDeActo(args: {
    actoCodigo: string;
    /** `null` = sin filtro de estado. */
    estados: string[] | null;
    /** Qué capa se sirve: ver `capa.ts`. */
    soloGolden: boolean;
  }): Promise<ReglaGolden[]>;

  /** Jerarquía de tipos de objeto (`objeto_tipo_global`). */
  tiposDeObjeto(): Promise<NodoTipo[]>;

  /** Jerarquía de tipos de sujeto (`sujeto_tipo_global`). */
  tiposDeSujeto(): Promise<NodoTipo[]>;

  /**
   * Jerarquía de ROLES (`rol_sujeto_global`). Llegó tarde —hasta octubre de 2026 el rol se
   * comparaba por igualdad de cadena— y ésa era la causa de que 81 reglas no alcanzaran a
   * nadie: las que el curador escribió sobre `ADQUIRENTE`, `DISPONENTE`, `CAUSAHABIENTE` y
   * `HEREDERO` para no repetir la identidad, el titular real o la ficha ATC en cada hijo.
   * Los cuatro nodos con hijos del catálogo llevan reglas encima: la jerarquía no era
   * decorativa, simplemente no la leía nadie.
   */
  tiposDeRol(): Promise<NodoTipo[]>;

  /** ¿Cuáles de estos actos sirve el catálogo universal? Es el dato `goldenSirve` del acto,
   *  no una deducción por filas: un acto puede tener reglas retiradas o ser un STUB curado
   *  sin reglas. Decide la capa en modo `auto`. */
  actosConGolden(actoCodigos: string[]): Promise<Set<string>>;

  // ── Escenarios base (0.3.3, 9-oct-2026) ─────────────────────────────────────
  // OPCIONALES: un repositorio que no los tenga sigue funcionando y el acto va sin escenario,
  // como hasta ahora. Ver `escenario.ts`.

  /** Los escenarios del acto (`acto_escenario_base`) con sus presunciones (`acto_presuncion`)
   *  ordenadas por `orden`; el por defecto primero. */
  escenariosDeActo?(actoCodigo: string): Promise<FilaEscenario[]>;
  /**
   * 26-nov-2026 — Acto VARIANTE (0405-4 de 0405): su acto base y los hechos que fija (`legal_acts_global.varianteDe` y
   * `hechosFijos`). Opcional: sin él (repositorio anterior) todos los actos son normales. `null` = no es variante.
   */
  varianteDe?(actoCodigo: string): Promise<{ base: string; hechosFijos: Record<string, unknown> } | null>;

  /** Las presunciones transversales que alcanzan al acto (`presuncion_transversal_global`):
   *  ámbito `TODOS`, su FAMILIA y su SUBFAMILIA. */
  presuncionesTransversales?(actoCodigo: string): Promise<FilaTransversal[]>;

  /** Lo que una notaría presume o pregunta siempre en el acto (`acto_presuncion_override`). */
  ajustesDePresuncion?(orgId: string, actoCodigo: string): Promise<AjustePresuncion[]>;

  // ── Datos derivados (0.3.12, 7-nov-2026) ────────────────────────────────────
  /** Los datos que el catálogo DERIVA de otros (`atributo_defs_global.deriva`). OPCIONAL: sin él
   *  no se deriva nada, como hasta ahora. Ver `derivar` en `motor.ts`. */
  derivados?(): Promise<DerivadoDef[]>;

  /** Datos que no se preguntan ellos mismos sino por otro (`atributo_defs_global.preguntaPor`, catálogo
   *  1.1.64): la antigüedad de la obra se pregunta por su AÑO de terminación. OPCIONAL (0.3.14). */
  preguntasPor?(): Promise<PreguntaPor[]>;

  /** Datos que sólo EXISTEN si otro dato de la misma persona o bien tiene un valor
   *  (`atributo_defs_global.existeSi`): el régimen económico, si está casada. OPCIONAL (0.3.16): sin él,
   *  todo dato existe (salvo por su tipo, `paraTipo`). */
  existencias?(): Promise<ExisteSiDef[]>;
}

/**
 * Cuándo existe un dato (`atributo_defs_global.existeSi`, Lanzamiento + Carles, 14-nov-2026): condiciones
 * sobre OTROS datos del mismo interviniente o bien, todas a la vez (AND), con los operadores de una regla.
 *
 *   · se cumplen      → el dato existe y se pregunta como siempre;
 *   · alguna no       → NO_APLICA, aunque haya una respuesta guardada (se aparta, no se borra);
 *   · alguna no se sabe → se pregunta ESE dato, y el dependiente espera a la vuelta siguiente.
 */
export interface ExisteSiDef {
  fact: string;
  si: {
    fact: string; op: string; valor: unknown;
    /** Cómo se pregunta el dato de la condición, si falta. Sin él, se pregunta el dependiente, como antes. */
    def?: { label: string; tipoDato: string; opciones: unknown; fuentePreferente: string | null };
  }[];
}

/** Un dato que se pregunta por otro del mismo ámbito (y del mismo interviniente o bien), con cómo se pregunta éste. */
export interface PreguntaPor {
  fact: string;
  por: string;
  def: { label: string; tipoDato: string; opciones: unknown; fuentePreferente: string | null };
}

/**
 * Un dato derivado (catálogo 1.1.63, `vocabulario/README.md`): su valor sale del primer tramo cuyas
 * condiciones se cumplen todas, en orden. Las condiciones son las de una regla (`comparar`), y
 * `paraTipo` es el del dato, como en una condición de regla (NO_APLICA en otro tipo).
 */
export interface DerivadoDef {
  fact: string;
  tramos: {
    valor: unknown;
    porQue: string | null;
    /** El tramo sólo PROPONE su valor (0.3.19): no cuenta como sabido y el dato se sigue preguntando; la app lo
     *  enseña para que el oficial lo confirme (el país de residencia fiscal por el domicilio). */
    propone?: boolean;
    si: {
      fact: string; op: string; valor: unknown; scopeRol: string | null; paraTipo: string | null;
      /** Cómo se pregunta el dato si el tramo queda en duda (0.3.13): con él se pregunta lo que falta
       *  en el tramo y no el dato derivado. Sin él, se pregunta el derivado, como en 0.3.12. */
      def?: { label: string; tipoDato: string; opciones: unknown; fuentePreferente: string | null };
    }[];
  }[];
}

/** Un escenario base tal como se guarda. `presunciones[].modo`: PRESUMIR | PREGUNTAR (las transversales, también NO_PREGUNTAR). */
export interface FilaEscenario {
  actoCodigo: string;
  codigo: string;
  nombre: string;
  porDefecto: boolean;
  objetoTipoCodigo: string | null;
  esquemasDocFilling: string[];
  estado: string;
  revisadoPor: string | null;
  condiciones: { texto: string; temas: string[] }[];
  presunciones: { fact: string; modo: string; valor: unknown; tema: string | null; situacion: string | null; porQue: string | null }[];
}

/** Una presunción transversal. `ambito`: TODOS | FAMILIA | SUBFAMILIA; `fichero`: GLOBAL, F05, 05A…;
 *  `ccaaCodigo` y `objetoTipoCodigo` vacíos = sin acotar. */
export interface FilaTransversal {
  ambito: string;
  fichero: string;
  fact: string;
  modo: string;
  valor: unknown;
  objetoTipoCodigo: string;
  ccaaCodigo: string;
  tema: string | null;
  situacion: string | null;
  porQue: string | null;
}

/** Un ajuste de la notaría. `escenarioCodigo` `*` = todos los casos del acto. */
export interface AjustePresuncion {
  id: string;
  escenarioCodigo: string;
  fact: string;
  modo: string;
  valor: unknown;
  motivo: string | null;
}
