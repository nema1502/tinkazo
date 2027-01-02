/**
 * Las tablas de la llave de quien organiza (contrato de las rutas, "Tablas nuevas"). Se crean aparte de las de `cupos.ts`,
 * cada consulta con su propio try/catch, con el molde de `crearSorteosDeSellos` y de `COLUMNAS_NUEVAS`: una tabla que no se
 * pudo crear nunca tumba al objeto, y los sellos, los sorteos y las altas de hoy siguen. Si falta alguna, `sinLlaves` queda
 * en verdadero y las rutas de la llave contestan 503 `apagado` con detalle `tablas-llave`. La alarma que cierra lo que la llave
 * ya tiene en el aire se apaga solo si falta una tabla o una columna que necesita (`sinCierre`): sin una columna opcional
 * (`COLUMNAS_OPCIONALES_DE_LLAVE`) la lee vacía y sigue.
 *
 * Nacen vacías. Con la llave apagada nada las escribe ni las lee, salvo el relleno de las huellas (que se corre antes de
 * prenderla) con su cuenta de pendientes (`conciliacion.ts`). Entran al exporte semanal (`exportarTablasDeLlave`) con la
 * llave prendida, con algo guardado o con alguna que existe y no se puede leer: apagada, vacías y legibles (o sin crear), el
 * exporte es el de siempre.
 * Las columnas nuevas de `uso` y `derechos` (`COLUMNAS_DE_LLAVE` del contrato) no van acá: las suma `Cupos`, con su propio
 * registro de lo que falta.
 */
import type { Sql } from "../cupos";
import { TABLAS_DE_PERMISOS } from "./permisos-confirmados";
import { NOMBRES_DE_UNIONES, TABLAS_DE_UNIONES } from "./uniones";

/**
 * La huella del correo de quien canjeó un lote con su cuenta del proveedor, con la llave prendida (`mismo-correo.ts`), #552: así
 * la misma persona no vuelve a canjear ese lote con la llave, aunque nunca haya pedido el regalo de bienvenida. Opcional: si no se
 * pudo crear, el canje sale como antes (sin ese lazo), queda en `faltan` y no apaga ni las rutas, ni la alarma, ni las uniones.
 */
export const TABLAS_DE_CANJES_CORREO: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  ["canjes_correo", "CREATE TABLE IF NOT EXISTS canjes_correo (lote TEXT NOT NULL, usuario TEXT NOT NULL, huella_correo TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (lote, usuario))"],
  ["canjes_correo_huella", "CREATE INDEX IF NOT EXISTS canjes_correo_huella ON canjes_correo (huella_correo, lote)"],
];

/** Cada consulta con un nombre fijo, para saber cuál faltó. Son las del contrato, en su orden. */
export const TABLAS_DE_LLAVE: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  ["personas", "CREATE TABLE IF NOT EXISTS personas (persona TEXT PRIMARY KEY, huella_correo TEXT, creada INTEGER NOT NULL, ultimo INTEGER NOT NULL, sesion_desde INTEGER NOT NULL DEFAULT 0, bloqueada INTEGER NOT NULL DEFAULT 0)"],
  ["personas_huella", "CREATE INDEX IF NOT EXISTS personas_huella ON personas (huella_correo)"],
  // Solo los desafíos usados: se insertan al gastarlos, nunca al emitirlos (`desafio.ts`). La purga borra los vencidos por su índice.
  ["desafios", "CREATE TABLE IF NOT EXISTS desafios (desafio TEXT PRIMARY KEY, proposito TEXT NOT NULL, vence INTEGER NOT NULL, usado INTEGER NOT NULL DEFAULT 0)"],
  ["desafios_vence", "CREATE INDEX IF NOT EXISTS desafios_vence ON desafios (vence)"],
  // La clave es el par credencial y llave: la misma credencial con otra llave es otra fila y otra cuenta (la sal de la
  // creación lleva las dos), así que conocer la credencial de alguien no le ocupa su cuenta.
  [
    "cuentas_llave",
    [
      "CREATE TABLE IF NOT EXISTS cuentas_llave (credencial TEXT NOT NULL, cuenta TEXT NOT NULL UNIQUE, persona TEXT NOT NULL, pub TEXT NOT NULL,",
      "rp_id TEXT NOT NULL, estado TEXT NOT NULL, etiqueta TEXT, gastada INTEGER NOT NULL DEFAULT 0, hash_interno TEXT, hash_externo TEXT,",
      "ledger_nacimiento INTEGER, sobre TEXT, huella_args TEXT, claves TEXT, ultimo_sello INTEGER, creada INTEGER NOT NULL, actualizada INTEGER NOT NULL,",
      "grupo_ip TEXT, perdida_a_mano INTEGER, copiada INTEGER, guardada_en TEXT, PRIMARY KEY (credencial, pub))",
    ].join(" "),
  ],
  ["cuentas_llave_persona", "CREATE INDEX IF NOT EXISTS cuentas_llave_persona ON cuentas_llave (persona, estado, creada)"],
  ["regalos_unicos", "CREATE TABLE IF NOT EXISTS regalos_unicos (huella TEXT PRIMARY KEY, camino TEXT NOT NULL, quien TEXT NOT NULL, ref TEXT NOT NULL, creado INTEGER NOT NULL)"],
  // Por su `ref`: el relleno y el conciliador preguntan si un regalo ya tiene su fila.
  ["regalos_unicos_ref", "CREATE INDEX IF NOT EXISTS regalos_unicos_ref ON regalos_unicos (ref)"],
  // Por camino y hora: los frenos del regalo de la llave cuentan solo los suyos del último día y la última hora.
  ["regalos_unicos_camino_creado", "CREATE INDEX IF NOT EXISTS regalos_unicos_camino_creado ON regalos_unicos (camino, creado)"],
  // La cuenta de los regalos del proveedor sin conciliar (`conciliacion.ts`): `pendientes` y hasta qué id de `derechos` se miró.
  ["conciliacion", "CREATE TABLE IF NOT EXISTS conciliacion (clave TEXT PRIMARY KEY, valor INTEGER NOT NULL)"],
  // Esos regalos, uno por fila (`id` es el de `derechos`), con cuántas veces falló su ficha, desde cuándo (`desde`, 0 si
  // todavía no falló) y cuándo toca volver a intentarla.
  [
    "regalos_pendientes",
    "CREATE TABLE IF NOT EXISTS regalos_pendientes (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, usuario TEXT NOT NULL, creado INTEGER NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, desde INTEGER NOT NULL DEFAULT 0, proximo INTEGER NOT NULL DEFAULT 0)",
  ],
  ["regalos_pendientes_proximo", "CREATE INDEX IF NOT EXISTS regalos_pendientes_proximo ON regalos_pendientes (proximo, id)"],
  [
    "sellos_llave",
    [
      "CREATE TABLE IF NOT EXISTS sellos_llave (cuenta TEXT NOT NULL, nonce TEXT NOT NULL, persona TEXT NOT NULL, raiz TEXT NOT NULL, intencion TEXT NOT NULL,",
      "ronda INTEGER NOT NULL, huella_lista TEXT NOT NULL, vence_ledger INTEGER NOT NULL, max_time INTEGER, selladora TEXT, secuencia TEXT,",
      "hash_interno TEXT, hash_externo TEXT, xdr_bump TEXT, estado TEXT NOT NULL, sorteo TEXT, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL,",
      "entro INTEGER NOT NULL DEFAULT 0, revisado INTEGER, visto INTEGER, contrato TEXT, PRIMARY KEY (cuenta, nonce))",
    ].join(" "),
  ],
  ["sellos_llave_intencion", "CREATE INDEX IF NOT EXISTS sellos_llave_intencion ON sellos_llave (intencion, creado)"],
  // Una sola intención viva por vez, también en la base: dos nonces con los mismos argumentos nunca son dos sellos.
  ["sellos_llave_intencion_viva", "CREATE UNIQUE INDEX IF NOT EXISTS sellos_llave_intencion_viva ON sellos_llave (intencion) WHERE estado IN ('reservado', 'enviado', 'ok', 'ajeno-por-ver', 'ajeno')"],
  ["sellos_llave_hash", "CREATE INDEX IF NOT EXISTS sellos_llave_hash ON sellos_llave (hash_interno)"],
  ["selladoras", "CREATE TABLE IF NOT EXISTS selladoras (cuenta TEXT PRIMARY KEY, hash_pendiente TEXT, max_time INTEGER, actualizada INTEGER NOT NULL)"],
  ["frenos_ip", "CREATE TABLE IF NOT EXISTS frenos_ip (grupo TEXT NOT NULL, dia TEXT NOT NULL, creaciones INTEGER NOT NULL DEFAULT 0, entradas INTEGER NOT NULL DEFAULT 0, regalos INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (grupo, dia))"],
  // 18-dic: las cuentas de antes (`uniones.ts`). Opcionales: sin ellas se apagan las uniones y lo demás de la llave sigue.
  ...TABLAS_DE_UNIONES,
  // 18-dic (#552): el correo de los canjes con la cuenta del proveedor. Opcional, como las de arriba.
  ...TABLAS_DE_CANJES_CORREO,
  // Cuándo se confirmó cada permiso por horas (issue 850). Opcional, como las de arriba.
  ...TABLAS_DE_PERMISOS,
];

/** Los estados de `sellos_llave` con la intención viva: los que el índice único no deja repetir. */
export const ESTADOS_DE_INTENCION_VIVA = ["reservado", "enviado", "ok", "ajeno-por-ver", "ajeno"] as const;

/**
 * Las tablas y los índices de la llave sin los que lo demás sigue: los de las cuentas de antes (`uniones.ts`), el correo de los
 * canjes (`TABLAS_DE_CANJES_CORREO`) y los permisos confirmados (`permisos-confirmados.ts`). Si falta alguno de las cuentas de antes, las uniones se apagan (`unionesListas`); si falta el
 * correo de los canjes, el canje sale sin ese lazo; si faltan los permisos confirmados, uno de antes de un corte no vuelve a servir. Ni las rutas ni la alarma se frenan.
 */
export const TABLAS_OPCIONALES_DE_LLAVE: readonly string[] = [...NOMBRES_DE_UNIONES, ...[...TABLAS_DE_CANJES_CORREO, ...TABLAS_DE_PERMISOS].map(([n]) => n)];

/** Si las tablas de las cuentas de antes están: sin ellas, nada se une ni se lee de ellas. Las del correo de los canjes no cuentan. */
export const unionesListas = (t: Pick<EstadoDeTablasLlave, "faltan">): boolean => !t.faltan.some((n) => NOMBRES_DE_UNIONES.includes(n));

export interface EstadoDeTablasLlave {
  /** Si falta alguna tabla o columna: las rutas de la llave contestan 503 `apagado` `tablas-llave`. */
  sinLlaves: boolean;
  /**
   * Si falta una tabla, o una columna que el cierre de lo ya reservado necesita: entonces tampoco corre la alarma de la llave (ni
   * los sellos ni las creaciones que quedaron en el aire). Si solo faltan columnas opcionales (`COLUMNAS_OPCIONALES_DE_LLAVE`), se
   * apagan las rutas y la alarma sigue cerrando lo que ya tiene plata reservada.
   */
  sinCierre: boolean;
  /** Los nombres de lo que no se pudo crear. */
  faltan: string[];
  /** El primer error, recortado (es el de una consulta fija: no lleva datos de nadie), o null. */
  error: string | null;
}

/**
 * Las tablas de la llave que van al exporte semanal (las del contrato), con su consulta y en un orden fijo: las personas, sus
 * cuentas, los regalos únicos, los sellos, las selladoras, el índice del libro, las uniones de las cuentas de antes, el correo
 * comprobado y el correo de los canjes. Los desafíos, los frenos por dirección y los permisos confirmados son de paso y no van.
 */
export const EXPORTE_DE_LLAVE: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  ["personas", "SELECT * FROM personas ORDER BY creada, persona"],
  ["cuentas_llave", "SELECT * FROM cuentas_llave ORDER BY creada, cuenta"],
  ["regalos_unicos", "SELECT * FROM regalos_unicos ORDER BY creado, huella"],
  ["sellos_llave", "SELECT * FROM sellos_llave ORDER BY creado, cuenta, nonce"],
  ["selladoras", "SELECT * FROM selladoras ORDER BY cuenta"],
  ["huellas_del_libro", "SELECT * FROM huellas_del_libro ORDER BY creado, usuario, huella"],
  ["uniones", "SELECT * FROM uniones ORDER BY creado, usuario"],
  ["correo_probado", "SELECT * FROM correo_probado ORDER BY creado, usuario"],
  ["canjes_correo", "SELECT * FROM canjes_correo ORDER BY creado, lote, usuario"],
];

/** Lo que la llave suma al exporte: las tablas que se pudieron leer y los nombres de las que no. */
export interface ExporteDeLlave {
  tablas: Record<string, Array<Record<string, unknown>>>;
  /** Las que no se pudieron leer (no se crearon, o leerlas falló): el exporte no las trae y lo dice. */
  incompleto: string[];
}

/**
 * Si la tabla existe: verdadero si `PRAGMA table_info` le da columnas, falso si no le da ninguna (no se creó). Si el `PRAGMA`
 * también falla, no se puede saber: cuenta como que existe, así su falla nunca se calla.
 */
function existe(sql: Sql, tabla: string): boolean {
  try {
    return sql.exec(`PRAGMA table_info(${tabla})`).toArray().length > 0;
  } catch {
    return true;
  }
}

/**
 * Las tablas de la llave para el exporte, cada una con su propio try/catch: una que no se puede leer no deja afuera a las demás
 * (tampoco con `sinLlaves`: las que existen salen igual), va en `incompleto` y queda anotada como `error-interno` con su nombre.
 * Con `siempre` en falso (la llave apagada), nada suyo guardado en las que se pudieron leer y ninguna que exista sin poder
 * leerse, el exporte es el de siempre: ni sus tablas, ni `incompleto`, ni nada en la bitácora, aunque alguna no se haya podido
 * crear (una instalación sin esa tabla). Una tabla que existe y no se pudo leer sale siempre en `incompleto` y en la bitácora,
 * con la llave prendida o apagada: que las demás estén vacías no dice nada de la que no se leyó. Nunca lanza.
 */
export function exportarTablasDeLlave(sql: Sql, siempre: boolean, registrar?: (evento: string, datos: Record<string, string | number>) => void): ExporteDeLlave {
  const tablas: Record<string, Array<Record<string, unknown>>> = {};
  const fallas: Array<[tabla: string, error: string, existe: boolean]> = [];
  for (const [nombre, consulta] of EXPORTE_DE_LLAVE) {
    try {
      tablas[nombre] = sql.exec(consulta).toArray();
    } catch (e) {
      // Solo el nombre del error: el mensaje de la base no hace falta.
      fallas.push([nombre, e instanceof Error ? e.name : "desconocido", existe(sql, nombre)]);
    }
  }
  const ilegibles = fallas.some(([, , hay]) => hay);
  if (!siempre && !ilegibles && Object.values(tablas).every((filas) => filas.length === 0)) return { tablas: {}, incompleto: [] };
  for (const [tabla, error] of fallas) registrar?.("error-interno", { donde: "exportar-llave", tabla, error });
  return { tablas, incompleto: fallas.map(([tabla]) => tabla) };
}

/**
 * Las columnas que se suman a una tabla de la llave que ya existía con una forma anterior (una corrida local con su almacén):
 * `cuentas_llave.grupo_ip`, el HMAC del grupo de dirección que contó la creación en `frenos_ip` (paquete C), para devolverle
 * su lugar si nunca se cobró (acepta null); y `sellos_llave.entro` (paquete D), si la interna del sello llegó a un ledger, con 0
 * para las filas de antes (las `ok` y `fallo`, que siempre entraron, cuentan igual por su estado); y `sellos_llave.revisado`
 * (paquete D, vuelta 4), la última vez que la alarma miró una fila que no se pudo decidir, null en las de antes; y
 * `sellos_llave.visto`, el ledger en que la simulación vio usado el nonce de un ajeno sin sobre, null en las de antes; y
 * `sellos_llave.contrato` (paquete D, vuelta 6), el contrato del sorteo al que apuntaba el pedido: en las de antes, el de la
 * configuración en las vivas (`rellenarContrato`, en cada arranque mientras quede alguna vacía) y null en las cerradas; y
 * `frenos_ip.regalos`, los regalos de la llave que recibió ese grupo de dirección ese día, con 0 en las de antes (el código que no
 * la conoce no la nombra y sigue escribiendo igual); y `cuentas_llave.perdida_a_mano`, cuándo la marcó perdida quien opera
 * (`perdida-a-mano.ts`), null si la marcó la persona o no está perdida; y `cuentas_llave.copiada` y `cuentas_llave.guardada_en`, si esa
 * llave se copia a otros equipos y qué administrador la guarda (`copia-de-la-llave.ts`), null en las de antes o si no se sabe.
 */
export const COLUMNAS_DE_TABLAS_LLAVE: ReadonlyArray<readonly [tabla: string, columna: string, alter: string]> = [
  ["cuentas_llave", "grupo_ip", "ALTER TABLE cuentas_llave ADD COLUMN grupo_ip TEXT"],
  ["cuentas_llave", "perdida_a_mano", "ALTER TABLE cuentas_llave ADD COLUMN perdida_a_mano INTEGER"],
  ["cuentas_llave", "copiada", "ALTER TABLE cuentas_llave ADD COLUMN copiada INTEGER"],
  ["cuentas_llave", "guardada_en", "ALTER TABLE cuentas_llave ADD COLUMN guardada_en TEXT"],
  ["sellos_llave", "entro", "ALTER TABLE sellos_llave ADD COLUMN entro INTEGER NOT NULL DEFAULT 0"],
  ["sellos_llave", "revisado", "ALTER TABLE sellos_llave ADD COLUMN revisado INTEGER"],
  ["sellos_llave", "visto", "ALTER TABLE sellos_llave ADD COLUMN visto INTEGER"],
  ["sellos_llave", "contrato", "ALTER TABLE sellos_llave ADD COLUMN contrato TEXT"],
  ["frenos_ip", "regalos", "ALTER TABLE frenos_ip ADD COLUMN regalos INTEGER NOT NULL DEFAULT 0"],
];

/**
 * Las columnas sin las que el cierre de lo ya reservado sigue andando: la alarma solo las lee, y sin ellas las lee vacías
 * (`columnasOpcionalesQueFaltan`). Sin `sellos_llave.visto`, la búsqueda hacia atrás de un ajeno lee después del vencimiento de la
 * firma; sin `sellos_llave.contrato`, no busca, y la fila queda sin decidir con su aviso. `frenos_ip.regalos`,
 * `cuentas_llave.perdida_a_mano`, `cuentas_llave.copiada` y `cuentas_llave.guardada_en` no las mira. Las rutas sí las escriben: sin alguna, se apagan.
 */
export const COLUMNAS_OPCIONALES_DE_LLAVE: readonly string[] = ["sellos_llave.visto", "sellos_llave.contrato", "frenos_ip.regalos", "cuentas_llave.perdida_a_mano", "cuentas_llave.copiada", "cuentas_llave.guardada_en"];

/** Las columnas opcionales de `sellos_llave` que no se pudieron sumar, por base: las anota `crearTablasDeLlave`. */
const opcionalesQueFaltan = new WeakMap<Sql, ReadonlySet<string>>();
const NINGUNA: ReadonlySet<string> = new Set();

/** Las columnas opcionales de `sellos_llave` (sus nombres) que esta base no tiene, según su `crearTablasDeLlave`. */
export function columnasOpcionalesQueFaltan(sql: Sql): ReadonlySet<string> {
  return opcionalesQueFaltan.get(sql) ?? NINGUNA;
}

/** Lo que `crearTablasDeLlave` usa de afuera, si lo tiene. */
export interface OpcionesDeTablasLlave {
  /**
   * El contrato del sorteo de la configuración: las filas vivas (en el aire, o ajenas sin decidir) que no tienen el suyo, de antes
   * de `sellos_llave.contrato`, lo toman, porque se armaron contra ese contrato antes de que la fila lo guardara. Sin él, quedan
   * vacías hasta un arranque que lo traiga (y un ajeno sin sobre así no se busca).
   */
  contrato?: string | null;
  /** La bitácora: el relleno se anota con cuántas filas, sin nada de ninguna. */
  registrar?: (evento: string, datos: Record<string, string | number>) => void;
}

/** Las filas vivas sin contrato: las que todavía pueden necesitar buscar su sorteo en el contrato. */
const VIVAS_SIN_CONTRATO = "contrato IS NULL AND estado IN ('reservado','enviado','ajeno-por-ver')";

/**
 * Las filas vivas sin contrato (de antes de `sellos_llave.contrato`) toman el contrato de la configuración. Corre en cada
 * arranque: si no queda ninguna vacía no hace nada ni anota, y si queda, las rellena y anota cuántas (`llave-migracion`). Solo
 * toca las vacías, así que repetirlo no cambia nada. Si falla, se anota y el arranque siguiente lo vuelve a intentar.
 */
function rellenarContrato(sql: Sql, contrato: string, registrar?: OpcionesDeTablasLlave["registrar"]): void {
  try {
    const filas = Number(sql.exec(`SELECT COUNT(*) AS n FROM sellos_llave WHERE ${VIVAS_SIN_CONTRATO}`).toArray()[0]?.n ?? 0);
    if (filas === 0) return;
    sql.exec(`UPDATE sellos_llave SET contrato = ? WHERE ${VIVAS_SIN_CONTRATO}`, contrato);
    registrar?.("llave-migracion", { columna: "sellos_llave.contrato", filas });
  } catch (e) {
    registrar?.("error-interno", { donde: "llave-migracion", columna: "sellos_llave.contrato", error: e instanceof Error ? e.name : "desconocido" });
  }
}

/**
 * Crea las tablas de la llave si no están, y les suma sus columnas nuevas (y las filas vivas sin contrato toman el de la
 * configuración: `rellenarContrato`). Nunca lanza: lo que falla queda anotado y el objeto sigue.
 */
export function crearTablasDeLlave(sql: Sql, o: OpcionesDeTablasLlave = {}): EstadoDeTablasLlave {
  const faltan: string[] = [];
  let error: string | null = null;
  for (const [nombre, consulta] of TABLAS_DE_LLAVE) {
    try {
      sql.exec(consulta);
    } catch (e) {
      faltan.push(nombre);
      error ??= String(e instanceof Error ? e.message : e).slice(0, 120);
    }
  }
  // Solo en una tabla que existe y no tiene la columna: una que no se pudo crear ya está en `faltan`.
  for (const [tabla, columna, alter] of COLUMNAS_DE_TABLAS_LLAVE) {
    if (faltan.includes(tabla)) continue;
    try {
      const hay = sql.exec(`PRAGMA table_info(${tabla})`).toArray().map((f) => String(f.name));
      if (hay.length > 0 && !hay.includes(columna)) sql.exec(alter);
    } catch (e) {
      faltan.push(`${tabla}.${columna}`);
      error ??= String(e instanceof Error ? e.message : e).slice(0, 120);
    }
  }
  // En cada arranque, con la columna y el contrato de la configuración: no depende de haberla sumado recién, así una fila que quedó
  // vacía (un arranque sin contrato, o un relleno que falló) lo toma en el siguiente que lo trae.
  if (o.contrato && !faltan.includes("sellos_llave") && !faltan.includes("sellos_llave.contrato")) rellenarContrato(sql, o.contrato, o.registrar);
  // `correo_probado` nace vacía y ningún arranque la llena desde lo de antes: la llenan la sesión de la cuenta al entrar por las
  // altas y el relleno del libro, que le pregunta al proveedor por cada cuenta de antes (`correo-probado.ts`).
  const opcionales = faltan.filter((n) => COLUMNAS_OPCIONALES_DE_LLAVE.includes(n) || TABLAS_OPCIONALES_DE_LLAVE.includes(n));
  const deSellos = "sellos_llave.";
  opcionalesQueFaltan.set(sql, new Set(opcionales.filter((n) => n.startsWith(deSellos)).map((n) => n.slice(deSellos.length))));
  const deTablasOpcionales = faltan.filter((n) => TABLAS_OPCIONALES_DE_LLAVE.includes(n)).length;
  return { sinLlaves: faltan.length > deTablasOpcionales, sinCierre: faltan.length > opcionales.length, faltan, error };
}
