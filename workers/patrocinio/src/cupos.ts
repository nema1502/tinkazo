/**
 * Los cupos y el gasto: todo lo que el portero guarda, en el SQLite de su objeto.
 *
 * Guarda cuenta (G…), mes, contador, los hashes que se pagaron con su resultado y
 * el gasto; en mainnet con altas, también el libro de cuentas y sus tablas (huellas de
 * cupones, el identificador de Pollar, derechos y pagos). Nada más: ni nombres, ni
 * correos, ni listas, ni direcciones IP, ni códigos en claro. Las clases del objeto
 * solo llaman a estas funciones y a las de los archivos que tienen su propio SQL:
 * `altas.ts` (los cupones), `cobros.ts` (las órdenes y los pagos), `compras.ts` (la
 * compra con QR), `pagos-uso.ts` (los pagos de premios y los retiros) y `altas-premio.ts`
 * (el alta de quien ganó). Ningún SQL queda afuera de este archivo y de esos cinco, para
 * poder migrar el día que haga falta (ver README.md).
 *
 * Es código síncrono a propósito: un objeto de Cloudflare atiende de a uno mientras
 * no haya un `await` en el medio, así que comprobar el cupo y reservarlo es una sola
 * jugada. Treinta pedidos a la vez de una cuenta no pasan del tope.
 *
 * El reloj entra como argumento (`ahora`, en ms): las pruebas lo corren a mano.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { DIA_MS, RESERVA_SORTEO_MS, inicioDelMesQueViene, mesUtc } from "./config";

/** Un texto no vacío de hasta `max` caracteres. */
export const texto = (s: unknown, max: number): s is string => typeof s === "string" && s.length > 0 && s.length <= max;
/** Un entero entre `min` y `max`. */
export const entre = (n: unknown, min: number, max: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

export interface Cursor {
  toArray(): Array<Record<string, unknown>>;
}
/** Lo que usa de `ctx.storage.sql` de un Durable Object (y de un SQLite de prueba). */
export interface Sql {
  exec(consulta: string, ...enlaces: unknown[]): Cursor;
  /** Todo o nada: `ctx.storage.transactionSync` en el objeto. Si `fn` lanza, no queda nada escrito. */
  transaccion<T>(fn: () => T): T;
}

/** Por qué una cuenta entró al libro: un cupón, un pago, un alta a mano o el premio de un sorteo (la nombró quien lo organizó). */
export type MotivoAlta = "cupon" | "pago" | "admin" | "premio";
const MOTIVOS_ALTA: readonly MotivoAlta[] = ["cupon", "pago", "admin", "premio"];

/**
 * Las tablas de las altas (ver el modelo de datos del diseño de cupones). Viven en el mismo SQLite que los cupos para
 * que el libro, los sorteos que le quedan a una cuenta, el cupo del mes y el presupuesto se decidan en la misma jugada.
 * En testnet quedan vacías: nada las escribe.
 */
const TABLAS_ALTAS = [
  "CREATE TABLE IF NOT EXISTS cupones (huella TEXT PRIMARY KEY, lote TEXT NOT NULL, creado INTEGER NOT NULL, vence INTEGER NOT NULL, usos_max INTEGER NOT NULL DEFAULT 1, usos INTEGER NOT NULL DEFAULT 0, sorteos INTEGER NOT NULL, dias INTEGER NOT NULL, anulado INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS cupones_lote ON cupones (lote)",
  "CREATE TABLE IF NOT EXISTS canjes (huella TEXT NOT NULL, usuario TEXT NOT NULL, lote TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (huella, usuario))",
  "CREATE UNIQUE INDEX IF NOT EXISTS canjes_lote_usuario ON canjes (lote, usuario)",
  "CREATE TABLE IF NOT EXISTS altas (usuario TEXT PRIMARY KEY, motivo TEXT NOT NULL, ref TEXT NOT NULL, cuenta TEXT, pedido TEXT, estado TEXT NOT NULL, creada INTEGER NOT NULL, actualizada INTEGER NOT NULL)",
  "CREATE UNIQUE INDEX IF NOT EXISTS altas_cuenta ON altas (cuenta) WHERE cuenta IS NOT NULL",
  "CREATE TABLE IF NOT EXISTS derechos (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL, cuenta TEXT, origen TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, sorteos INTEGER NOT NULL, usados INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL, vence INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS derechos_cuenta ON derechos (cuenta, vence)",
  "CREATE INDEX IF NOT EXISTS derechos_usuario ON derechos (usuario)",
  // Las inscripciones de campaña que Tinkazo devolvió (`Altas.devolverOrganizadora`): cuántos sorteos se habían dado y usado
  // cuando se devolvió, y el `ref` de quien opera. Un evento devuelto no vuelve a dar acceso.
  "CREATE TABLE IF NOT EXISTS campanas_devueltas (evento TEXT PRIMARY KEY, cuenta TEXT NOT NULL, dados INTEGER NOT NULL, usados INTEGER NOT NULL, ref TEXT NOT NULL, ms INTEGER NOT NULL)",
  // Un sello de más de 50 ganadores gasta dos sorteos y los puede tomar de dos derechos: una fila por derecho.
  "CREATE TABLE IF NOT EXISTS consumos (hash TEXT NOT NULL, derecho INTEGER NOT NULL, cuantos INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (hash, derecho))",
  "CREATE TABLE IF NOT EXISTS sellos_portero (hash TEXT PRIMARY KEY, organizador TEXT NOT NULL, huella_lista TEXT NOT NULL, ronda INTEGER NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS sellos_portero_clave ON sellos_portero (organizador, huella_lista, ronda)",
  "CREATE TABLE IF NOT EXISTS ordenes (id TEXT PRIMARY KEY, usuario TEXT NOT NULL, producto TEXT NOT NULL, monto INTEGER NOT NULL, sorteos INTEGER NOT NULL, dias INTEGER NOT NULL, creada INTEGER NOT NULL, vence INTEGER NOT NULL, pagada INTEGER, metodo TEXT, ref TEXT)",
  "CREATE INDEX IF NOT EXISTS ordenes_usuario ON ordenes (usuario, producto, pagada)",
  "CREATE TABLE IF NOT EXISTS pagos (operacion TEXT PRIMARY KEY, paging_token TEXT NOT NULL, tx TEXT NOT NULL, orden TEXT NOT NULL, de TEXT NOT NULL, monto INTEGER NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS pagos_orden ON pagos (orden)",
  "CREATE TABLE IF NOT EXISTS pagos_sueltos (operacion TEXT PRIMARY KEY, tx TEXT NOT NULL, de TEXT NOT NULL, activo TEXT NOT NULL, monto INTEGER NOT NULL, nota TEXT, motivo TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'suelto', orden TEXT, ref TEXT, ms INTEGER NOT NULL)",
  // La compra con QR (`compras.ts`): una fila por compra, la orden que lleva su recargo y la lista del piloto.
  // Nace con `avisada`: en un portero que todavía no tenía la tabla no hace falta sumarla después (`COLUMNAS_NUEVAS`).
  "CREATE TABLE IF NOT EXISTS compras_qr (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT NOT NULL, producto TEXT NOT NULL, creada INTEGER NOT NULL, desde INTEGER NOT NULL, reserva INTEGER NOT NULL, recargo INTEGER NOT NULL, primera INTEGER NOT NULL, nueva INTEGER NOT NULL, cargada INTEGER, cerrada INTEGER, motivo TEXT, avisada INTEGER)",
  "CREATE INDEX IF NOT EXISTS compras_qr_usuario ON compras_qr (usuario, id)",
  "CREATE TABLE IF NOT EXISTS compras_qr_ordenes (orden TEXT PRIMARY KEY, compra INTEGER NOT NULL, recargo INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS compras_qr_ordenes_compra ON compras_qr_ordenes (compra)",
  "CREATE TABLE IF NOT EXISTS compras_piloto (cuenta TEXT PRIMARY KEY, creada INTEGER NOT NULL)",
  // Cada vez que una persona anuló su compra cargada (`compras.ts`, `soltarReserva`): el tope es por persona y por semana.
  "CREATE TABLE IF NOT EXISTS compras_anulaciones (id INTEGER PRIMARY KEY AUTOINCREMENT, compra INTEGER NOT NULL, usuario TEXT NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS compras_anulaciones_usuario ON compras_anulaciones (usuario, ms)",
  // Cada aviso de carga que dio el sí (`compras.ts`, `marcarCargada`): el tope es por compra y por semana.
  "CREATE TABLE IF NOT EXISTS compras_avisos (id INTEGER PRIMARY KEY AUTOINCREMENT, compra INTEGER NOT NULL, ms INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS compras_avisos_compra ON compras_avisos (compra, ms)",
];

/**
 * Las columnas que se suman a tablas que ya existían en un portero desplegado. Se agregan una sola vez (si ya están, no
 * se tocan) y aceptan null o traen su valor por defecto: la versión anterior del código sigue andando sobre los mismos
 * datos, porque escribe nombrando sus columnas y lee con `SELECT *`.
 */
const COLUMNAS_NUEVAS: ReadonlyArray<readonly [tabla: string, columna: string, alter: string]> = [
  // Las del libro, en `cuenta_app`.
  ["cuenta_app", "motivo", "ALTER TABLE cuenta_app ADD COLUMN motivo TEXT"],
  ["cuenta_app", "permanente", "ALTER TABLE cuenta_app ADD COLUMN permanente INTEGER NOT NULL DEFAULT 0"],
  // Cuándo se reemplazó una orden (`cobros.ts`): un pago con su nota que entró a la red hasta 2 minutos después se honra.
  // Null en las de antes y en las que reemplace la versión anterior: esas no se honran.
  ["ordenes", "reemplazada", "ALTER TABLE ordenes ADD COLUMN reemplazada INTEGER"],
  // El último aviso de carga que dio el sí (`compras.ts`): a menos de 3 minutos de ese, otro aviso da `409 cargando`.
  // Null en las compras que cargó la versión anterior: esas cuentan desde `cargada`, el primer aviso.
  ["compras_qr", "avisada", "ALTER TABLE compras_qr ADD COLUMN avisada INTEGER"],
];

export type Estado = "reservado" | "enviado" | "ok" | "fallo" | "devuelto";
export type Metodo = "seal" | "draw";

export interface FilaUso {
  hash: string;
  cuenta: string;
  metodo: Metodo;
  mes: string;
  creado: number;
  estado: Estado;
  estimado: number;
  real: number | null;
  /** Hasta cuándo vale la transacción (`maxTime`), en segundos de la red. */
  vence: number;
}

export interface Limites {
  /** Sellos por mes de esta cuenta. */
  maxSellos: number;
  /** Sorteos por mes de esta cuenta. */
  maxSorteos: number;
  /** Lo más que se gasta en 24 h móviles, en stroops. */
  topeGeneral: number;
  /** Lo que se guarda, fijo, para el sorteo de cada sello (stroops). Nunca sale de lo que declara el cliente. */
  reservaSorteo: number;
  /**
   * Si cada sello gasta sorteos oficiales de los derechos de la cuenta (mainnet con altas). Sin esto, como siempre:
   * los derechos ni se miran.
   */
  porSorteos?: boolean;
}

export type Reservado =
  | { ok: true; quedan: number; quedanSorteos: number; yaContado: boolean }
  | { ok: false; motivo: "cupo-cuenta"; que: "sellos" | "sorteos"; liberaEn: number; max: number }
  | { ok: false; motivo: "fondo" }
  /** No le quedan sorteos oficiales que alcancen. `vencieron`: los que se le vencieron sin usar. */
  | { ok: false; motivo: "sin-sorteos"; vencieron: number };

/**
 * De dónde salen unos sorteos oficiales. `gratis` es el regalo de bienvenida: el código de antes lo lee sin romper (un sorteo
 * devuelto de un origen que no conoce vuelve como `admin`, y lo demás no mira el origen). `campana` son los de quien organiza
 * una campaña, que pide la sala con su secreto.
 */
export type OrigenDerecho = "cupon" | "alta" | "paquete" | "admin" | "gratis" | "campana";
const ORIGENES: readonly OrigenDerecho[] = ["cupon", "alta", "paquete", "admin", "gratis", "campana"];

/**
 * Pasados estos días sin abrir, un alta autorizada o pedida deja de contar en el piso, ella y sus sorteos (con las
 * variables por encima de 0, deja de apartar créditos): quien entró y nunca activó no frena a los demás para siempre.
 * Si vuelve y activa, su firma sale del margen: el piso es un colchón, no una cuenta exacta.
 */
export const ALTA_SIN_ABRIR_DIAS = 7;

/** Lo que le queda a una cuenta (o a una persona) de sorteos oficiales sin vencer. */
export interface Quedan {
  quedan: number;
  /** El próximo vencimiento con sorteos sin usar, y cuántos vencen ese momento. */
  proximoVence: { fecha: number; cuantos: number } | null;
  /** Los que se vencieron sin usar. */
  vencieron: number;
}

/**
 * Lo mínimo que tiene que quedarle a un derecho para que el sorteo de un sello que entró tarde vuelva a él
 * (`devolverSelloTardio`). Con menos, o ya vencido, vuelve en un derecho nuevo: la persona que vio fallar su sello tiene
 * que tener tiempo de leer el aviso, esperar a que el sorteo vuelva y sellar otra vez. Media hora alcanza para eso.
 */
export const MINIMO_PARA_USAR_MS = 30 * 60_000;
/**
 * Cuánto dura el derecho nuevo de un sorteo devuelto que no podía volver al suyo: un día. Alcanza para volver a sellar
 * esa misma noche o al día siguiente, sin regalar un sorteo que dure lo que un paquete.
 */
export const VIGENCIA_DEVUELTO_MS = DIA_MS;

/** Hasta cuántos ganadores un sello gasta un sorteo oficial; de ahí al tope del contrato (300), dos. */
export const GANADORES_POR_SORTEO = 50;

/** Cuántos sorteos oficiales gasta un sello con estos ganadores. Lo que no se pueda leer cuenta como lo más caro. */
export function sorteosDeUnSello(ganadores: number | null | undefined): number {
  return typeof ganadores === "number" && Number.isInteger(ganadores) && ganadores >= 1 && ganadores <= GANADORES_POR_SORTEO ? 1 : 2;
}

/** Cómo terminó atar una cuenta a una persona. */
export type Atado = "ok" | "sin-alta" | "cuenta-de-otro";

/** Un alta: quién, por qué, su cuenta si ya se sabe, el pedido de apertura (fase 2) y en qué está. */
export interface FilaAlta {
  usuario: string;
  motivo: MotivoAlta;
  cuenta: string | null;
  pedido: string | null;
  estado: "autorizada" | "pedida" | "abierta";
}

function filaAlta(f: Record<string, unknown>): FilaAlta {
  const estado = String(f.estado);
  return {
    usuario: String(f.usuario),
    motivo: String(f.motivo) as MotivoAlta,
    cuenta: f.cuenta === null || f.cuenta === undefined ? null : String(f.cuenta),
    pedido: f.pedido === null || f.pedido === undefined ? null : String(f.pedido),
    estado: estado === "pedida" || estado === "abierta" ? estado : "autorizada",
  };
}

export interface Cupo {
  mes: string;
  sellos: number;
  sorteos: number;
  maxSellos: number;
  maxSorteos: number;
  quedan: number;
  quedanSorteos: number;
  /** Cuándo se libera el cupo del mes (ms). */
  liberaEn: number;
}

/** Cuánto se guarda lo ya cerrado. Alcanza para conciliar con la red y aclarar un reclamo. */
export const PURGA_USO_MS = 35 * DIA_MS;

/**
 * Cuánto dura un sorteo para el tope de cada sorteo (`sorteos_devueltos`, `mismo-sorteo`). La huella es la de la lista y
 * nada más: una comunidad que sortea cada semana con la misma lista sella siempre la misma huella, y cada semana es otro
 * sorteo. El mismo sorteo que se vuelve a intentar se intenta en las horas o los días que siguen. Pasado este plazo, la
 * misma lista de la misma cuenta cuenta como otro sorteo.
 */
export const VENTANA_MISMO_SORTEO_MS = 3 * DIA_MS;

/**
 * Cuánto sigue `/cupo` anunciando la devolución que acaba de hacer. El tope de una por cuenta al día queda lleno con esa
 * misma devolución, y el aviso tiene que darle tiempo al sitio para verla y reintentar en lugar de mandar a escribir.
 */
export const ANUNCIO_DEVOLUCION_RECIENTE_MS = 15 * 60_000;

/** Por qué un sello que entró tarde quedó para devolverlo a mano (`anotarPorDevolver`): un tope, o el de cada sorteo sin su tabla. */
export type MotivoPorDevolver = "tope" | "tope-general" | "mismo-sorteo" | "sin-tope-por-sorteo";

const ESTADOS_QUE_GASTAN = "('reservado','enviado','ok','fallo')";

export class Cupos {
  /** Las columnas de `COLUMNAS_NUEVAS` que no se pudieron sumar al arrancar (`tabla.columna`), y el primer error. */
  private readonly faltan: string[] = [];
  private errorAlSumar: string | null = null;
  /** Si la tabla `sorteos_de_sellos` no se pudo crear al arrancar: sin ella ningún sello respalda un premio ni un alta. */
  private sinSorteosDeSellos = false;
  /**
   * Si `sorteos_devueltos` no se creó al arrancar, y el error recortado. Sin ella no se puede mirar el tope de cada sorteo, así
   * que ningún sello que entró tarde se devuelve solo: todos quedan para devolverlos a mano (`sin-tope-por-sorteo`).
   */
  private sinSorteosDevueltos = false;
  private errorAlCrearSorteosDevueltos: string | null = null;
  /**
   * Si `sorteos_conocidos` no se creó al arrancar, y el error recortado. Sin ella el servicio no sabe en el acto qué sorteos
   * reservó, y el ocupado temprano de `/v1/sorteo` deja de valer: cada pedido sigue el camino completo.
   */
  private sinSorteosConocidos = false;
  private errorAlCrearSorteosConocidos: string | null = null;
  /**
   * Si una escritura en `sorteos_conocidos` falló desde que arrancó el objeto: un sorteo que no está ahí puede ser uno que el
   * servicio pagó sin poder anotarlo. Vive en la memoria del objeto y dura hasta que se reinicie.
   */
  private sorteosConocidosDudosos = false;

  constructor(private readonly sql: Sql) {
    for (const q of [
      "CREATE TABLE IF NOT EXISTS uso (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, metodo TEXT NOT NULL, mes TEXT NOT NULL, creado INTEGER NOT NULL, estado TEXT NOT NULL, estimado INTEGER NOT NULL, real INTEGER, vence INTEGER NOT NULL)",
      "CREATE INDEX IF NOT EXISTS uso_cuenta ON uso (cuenta, creado)",
      "CREATE INDEX IF NOT EXISTS uso_creado ON uso (creado)",
      "CREATE TABLE IF NOT EXISTS cuentas (cuenta TEXT NOT NULL, mes TEXT NOT NULL, sellos INTEGER NOT NULL DEFAULT 0, sorteos INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (cuenta, mes))",
      "CREATE TABLE IF NOT EXISTS reserva (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, creado INTEGER NOT NULL, stroops INTEGER NOT NULL, usada TEXT)",
      "CREATE INDEX IF NOT EXISTS reserva_creado ON reserva (creado)",
      "CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, cambiado INTEGER NOT NULL)",
      "CREATE TABLE IF NOT EXISTS cuenta_app (cuenta TEXT PRIMARY KEY, visto INTEGER NOT NULL)",
      "CREATE INDEX IF NOT EXISTS cuenta_app_visto ON cuenta_app (visto)",
      // Los sellos que entraron tarde y el contrato rechazó, con lo que se les devolvió (`devolverSelloTardio`). Una fila
      // por hash: es lo que hace que se devuelva una sola vez. Nace vacía en un portero ya desplegado.
      "CREATE TABLE IF NOT EXISTS devoluciones (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, ms INTEGER NOT NULL, sorteos INTEGER NOT NULL, ronda INTEGER NOT NULL, faltaban INTEGER NOT NULL)",
      "CREATE INDEX IF NOT EXISTS devoluciones_cuenta ON devoluciones (cuenta, ms)",
      // Los sellos fallidos que no se devolvieron solos (`anotarSinProbar`, `anotarPorDevolver`): `sin-datos`, que la alarma
      // vuelve a probar, y los que quedan para devolver a mano (`sin-probar`, `tope`, `tope-general`, `mismo-sorteo` y
      // `sin-tope-por-sorteo`). Nace vacía.
      "CREATE TABLE IF NOT EXISTS devoluciones_pendientes (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, ms INTEGER NOT NULL, motivo TEXT NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, ultimo INTEGER NOT NULL)",
      ...TABLAS_ALTAS,
    ]) {
      this.sql.exec(q);
    }
    this.sumarColumnas();
    this.crearSorteosDeSellos();
    this.crearSorteosDevueltos();
    this.crearSorteosConocidos();
  }

  /**
   * La tabla que ata cada sello del portero a UN sorteo: el primero cuyo `draw` pagó el portero con ese sello. Se crea con su
   * propio try/catch y no en la lista de arriba: un `CREATE` que lanzara tumbaría el objeto entero, y con él los sellos del
   * evento. Si falla, los premios y las altas de quien ganó fallan cerrados (`selloDelSorteo` da null) y todo lo demás sigue.
   */
  private crearSorteosDeSellos(): void {
    const consultas = [
      [
        "CREATE TABLE IF NOT EXISTS sorteos_de_sellos (sello TEXT PRIMARY KEY, contrato TEXT NOT NULL, sorteo TEXT NOT NULL,",
        "draw TEXT NOT NULL, ms INTEGER NOT NULL)",
      ].join(" "),
      "CREATE UNIQUE INDEX IF NOT EXISTS sorteos_de_sellos_sorteo ON sorteos_de_sellos (contrato, sorteo)",
    ];
    try {
      for (const q of consultas) {
        this.sql.exec(q);
      }
    } catch {
      this.sinSorteosDeSellos = true;
    }
  }

  /**
   * Esta tabla se crea con su propio try/catch y no en la lista del constructor: un `CREATE` que lanzara tumbaría el
   * objeto entero, y con él los sellos del evento. Si falla, queda anotado (`faltaSorteosDevueltos`, con su error) para que
   * el registro y el estado lo digan, y ninguna devolución sale sola: sin el tope de cada sorteo, todas van a mano.
   */
  private crearSorteosDevueltos(): void {
    // Los sorteos que ya tuvieron su devolución por un sello que entró tarde, sola (`devolverSelloTardio`) o apartada
    // para hacerla a mano por un tope del día (`anotarPorDevolver`): la cuenta y la huella de la lista del sello (volver
    // a sellar la misma lista da la misma huella), con ese sello. Es lo que hace que cada sorteo se devuelva una sola
    // vez, dentro de `VENTANA_MISMO_SORTEO_MS`. Nace vacía en un portero ya desplegado y se purga como `devoluciones`.
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS sorteos_devueltos (cuenta TEXT NOT NULL, huella_lista TEXT NOT NULL, hash TEXT NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (cuenta, huella_lista))");
    } catch (e) {
      this.sinSorteosDevueltos = true;
      this.errorAlCrearSorteosDevueltos = String(e instanceof Error ? e.message : e).slice(0, 120);
    }
  }

  /** Si la tabla `sorteos_devueltos` no se pudo crear al arrancar: ningún sello que entró tarde se devuelve solo. */
  faltaSorteosDevueltos(): boolean {
    return this.sinSorteosDevueltos;
  }

  /** El error al crear `sorteos_devueltos`, recortado (sin datos de nadie: es el de un `CREATE` fijo), o null. */
  errorDeSorteosDevueltos(): string | null {
    return this.errorAlCrearSorteosDevueltos;
  }

  /**
   * Los sorteos cuyo `draw` reservó el servicio, por cualquiera de los dos caminos, aunque después ese `draw` no haya entrado:
   * el contrato y el número, en decimal, con la hora. Se anotan al reservar y no se desanotan si el `draw` se devuelve. Siempre, también cuando el `draw` no se puede atar a un sello (`atarSorteo`: un sorteo gemelo que ya no
   * tiene sello libre, un sello que no está en `sellos_portero` o una escritura que falló). Es lo que deja al servicio
   * reconocer en el acto un pedido repetido de un sorteo suyo (`sorteoConocido`). Se crea con su propio try/catch, como
   * `sorteos_devueltos`: un `CREATE` que lanzara tumbaría el objeto entero. Nace vacía en un portero ya desplegado y se purga
   * como `uso`.
   */
  private crearSorteosConocidos(): void {
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS sorteos_conocidos (contrato TEXT NOT NULL, sorteo TEXT NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (contrato, sorteo))");
    } catch (e) {
      this.sinSorteosConocidos = true;
      this.errorAlCrearSorteosConocidos = String(e instanceof Error ? e.message : e).slice(0, 120);
    }
  }

  /** Si la tabla `sorteos_conocidos` no se pudo crear al arrancar: el servicio no contesta ocupado antes de leer ningún sorteo. */
  faltaSorteosConocidos(): boolean {
    return this.sinSorteosConocidos;
  }

  /** El error al crear `sorteos_conocidos`, recortado (es el de un `CREATE` fijo, sin datos de nadie), o null. */
  errorDeSorteosConocidos(): string | null {
    return this.errorAlCrearSorteosConocidos;
  }

  /**
   * Los `ALTER` de `COLUMNAS_NUEVAS`, solo si la tabla no tiene la columna: correr esto dos veces no rompe nada. Si uno
   * falla por algo que no es una columna que ya estaba (la base llena, un error raro), NO se lanza: el objeto entero
   * (sellos, sorteos y cupones del evento) no se puede caer por una columna de la venta. La columna queda anotada en
   * `columnasQueFaltan`, la venta queda cerrada (`rutas-altas.ts`) y el estado lo dice para que la vigilancia avise.
   */
  private sumarColumnas(): void {
    const leidas = new Map<string, Set<string> | null>();
    const columnasDe = (tabla: string): Set<string> | null => {
      if (!leidas.has(tabla)) {
        try {
          leidas.set(tabla, new Set(this.filas(`PRAGMA table_info(${tabla})`).map((f) => String(f.name))));
        } catch {
          leidas.set(tabla, null);
        }
      }
      return leidas.get(tabla) ?? null;
    };
    for (const [tabla, columna, alter] of COLUMNAS_NUEVAS) {
      const hay = columnasDe(tabla);
      if (hay?.has(columna)) continue;
      try {
        this.sql.exec(alter);
      } catch (e) {
        // Sin poder leer las columnas, una que ya estaba da este error y se sigue; cualquier otro queda anotado.
        if (hay === null && /duplicate column/i.test(String(e))) continue;
        this.faltan.push(`${tabla}.${columna}`);
        this.errorAlSumar ??= String(e instanceof Error ? e.message : e).slice(0, 120);
      }
    }
  }

  /** Las columnas nuevas que no se pudieron sumar al arrancar, como `tabla.columna`. Vacío si está todo. */
  columnasQueFaltan(): string[] {
    return [...this.faltan];
  }

  /** Si esta columna nueva no se pudo sumar al arrancar: quien la usa consulta sin ella. */
  faltaColumna(tabla: string, columna: string): boolean {
    return this.faltan.includes(`${tabla}.${columna}`);
  }

  /** El primer error al sumar una columna, recortado (sin datos de nadie: es el de un `ALTER` fijo), o null. */
  errorDeColumnas(): string | null {
    return this.errorAlSumar;
  }

  /** Todo o nada (ver `Sql.transaccion`). Lo que vale plata se escribe adentro. */
  transaccion<T>(fn: () => T): T {
    return this.sql.transaccion(fn);
  }

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  private numero(consulta: string, ...enlaces: unknown[]): number {
    return Number(this.filas(consulta, ...enlaces)[0]?.n ?? 0);
  }

  // ---------- lo que se pagó ----------

  buscar(hash: string): FilaUso | undefined {
    return this.filas("SELECT * FROM uso WHERE hash = ?", hash)[0] as unknown as FilaUso | undefined;
  }

  /** Lo gastado en las últimas 24 h, en stroops: lo real si se sabe, lo estimado si no. Lo devuelto no cuenta. */
  gastoDeLaVentana(ahora: number): number {
    return this.numero(`SELECT COALESCE(SUM(COALESCE(real, estimado)), 0) AS n FROM uso WHERE creado > ? AND estado IN ${ESTADOS_QUE_GASTAN}`, ahora - DIA_MS);
  }

  /** Lo guardado para los sorteos de los sellos que todavía no sortearon. */
  reservadoParaSorteos(ahora: number): number {
    return this.numero("SELECT COALESCE(SUM(stroops), 0) AS n FROM reserva WHERE usada IS NULL AND creado > ?", ahora - RESERVA_SORTEO_MS);
  }

  /** El cupo de una cuenta en el mes de `ahora`. */
  consultar(cuenta: string, ahora: number, lim: Pick<Limites, "maxSellos" | "maxSorteos">): Cupo {
    const mes = mesUtc(ahora);
    const f = this.filas("SELECT sellos, sorteos FROM cuentas WHERE cuenta = ? AND mes = ?", cuenta, mes)[0];
    const sellos = Number(f?.sellos ?? 0);
    const sorteos = Number(f?.sorteos ?? 0);
    return {
      mes,
      sellos,
      sorteos,
      maxSellos: lim.maxSellos,
      maxSorteos: lim.maxSorteos,
      quedan: Math.max(0, lim.maxSellos - sellos),
      quedanSorteos: Math.max(0, lim.maxSorteos - sorteos),
      liberaEn: inicioDelMesQueViene(ahora),
    };
  }

  /**
   * Reserva de una vez el cupo de la cuenta y el presupuesto general. Síncrono.
   *
   * - Un `seal` cuenta un sello y guarda también un monto FIJO para su sorteo
   *   (`lim.reservaSorteo`, el costo medido de un `draw`): se acepta solo si queda para
   *   el sello y para ese monto, así lo sellado siempre se puede sortear. Lo guardado
   *   no depende de lo que declare nadie: 8 sellos retienen 8 montos fijos, no más.
   * - Un `draw` no se frena por el cupo de sellos. Si la cuenta tiene un sello con lo
   *   guardado, usa la reserva hasta `2 × reservaSorteo`: lo que su estimado pase de eso
   *   se comprueba contra el presupuesto como un pedido nuevo (si no hay, `fondo`). Sin
   *   sello guardado compite por el presupuesto por todo su estimado.
   * - Un hash que ya estaba devuelto se reserva de nuevo (la red lo había rechazado).
   *   Los otros estados los resuelve quien llama antes de reservar.
   * - Con `lim.porSorteos`, un `seal` gasta además uno o dos sorteos oficiales de la cuenta (dos con más de
   *   `GANADORES_POR_SORTEO` ganadores), de los derechos sin vencer que vencen primero. Si no alcanzan, `sin-sorteos`
   *   sin escribir nada. Un `draw` nunca gasta sorteos oficiales.
   * - Con `lim.porSorteos` y `p.sello`, el `seal` queda además en `sellos_portero` con el organizador (la cuenta: la lista
   *   blanca exige que sean la misma), la huella de la lista y la ronda, en la misma transacción.
   * - Un `draw` con `p.selloHash` (el hash del sello del portero que sortea) usa lo guardado para ESE sello y no el primero
   *   de la cuenta, y queda anotado en la fila de `reserva` del sello (`usada`) aunque lo guardado ya haya vencido: así se
   *   sabe qué `draw` se pagó para cada sello (`sorteoDelSello`). Sin `selloHash`, como siempre.
   */
  reservar(
    p: {
      hash: string;
      cuenta: string;
      metodo: Metodo;
      estimado: number;
      vence: number;
      ganadores?: number | null;
      sello?: { huellaLista: string; ronda: number } | null;
      selloHash?: string | null;
    },
    ahora: number,
    lim: Limites,
  ): Reservado {
    const cupo = this.consultar(p.cuenta, ahora, lim);
    // Otro pedido del mismo hash llegó antes (hubo un await entre mirar y reservar): ya está contado, no se cuenta dos veces.
    const previa = this.buscar(p.hash);
    if (previa && previa.estado !== "devuelto") return { ok: true, quedan: cupo.quedan, quedanSorteos: cupo.quedanSorteos, yaContado: true };
    // Los sorteos oficiales van antes que el cupo del mes: sin sorteos no se gasta nada más.
    let tomar: Array<{ id: number; cuantos: number }> = [];
    if (p.metodo === "seal" && lim.porSorteos) {
      const elegidos = this.elegirDerechos(p.cuenta, sorteosDeUnSello(p.ganadores), ahora);
      if (!elegidos) return { ok: false, motivo: "sin-sorteos", vencieron: this.quedan({ cuenta: p.cuenta }, ahora).vencieron };
      tomar = elegidos;
    }
    const tope = p.metodo === "seal" ? cupo.maxSellos : cupo.maxSorteos;
    const usados = p.metodo === "seal" ? cupo.sellos : cupo.sorteos;
    if (usados >= tope) return { ok: false, motivo: "cupo-cuenta", que: p.metodo === "seal" ? "sellos" : "sorteos", liberaEn: cupo.liberaEn, max: tope };

    const gasto = this.gastoDeLaVentana(ahora) + this.reservadoParaSorteos(ahora);
    let guardada: string | null = null;
    if (p.metodo === "draw") {
      const r = p.selloHash
        ? this.filas("SELECT hash FROM reserva WHERE hash = ? AND usada IS NULL AND creado > ?", p.selloHash, ahora - RESERVA_SORTEO_MS)[0]
        : this.filas("SELECT hash FROM reserva WHERE cuenta = ? AND usada IS NULL AND creado > ? ORDER BY creado LIMIT 1", p.cuenta, ahora - RESERVA_SORTEO_MS)[0];
      guardada = r ? String(r.hash) : null;
    }
    const falta = p.metodo === "seal" ? p.estimado + lim.reservaSorteo : guardada ? Math.max(0, p.estimado - 2 * lim.reservaSorteo) : p.estimado;
    // Un sorteo que cabe en lo guardado (falta = 0) no vuelve a pedirle al presupuesto: lo sellado siempre se puede sortear.
    if (falta > 0 && gasto + falta > lim.topeGeneral) return { ok: false, motivo: "fondo" };

    this.sql.transaccion(() => {
      this.sql.exec(
        "INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES (?, ?, ?, ?, ?, 'reservado', ?, NULL, ?) ON CONFLICT(hash) DO UPDATE SET cuenta = excluded.cuenta, metodo = excluded.metodo, mes = excluded.mes, creado = excluded.creado, estado = 'reservado', estimado = excluded.estimado, real = NULL, vence = excluded.vence",
        p.hash,
        p.cuenta,
        p.metodo,
        cupo.mes,
        ahora,
        p.estimado,
        p.vence,
      );
      this.sql.exec("INSERT OR IGNORE INTO cuentas (cuenta, mes, sellos, sorteos) VALUES (?, ?, 0, 0)", p.cuenta, cupo.mes);
      this.sql.exec(`UPDATE cuentas SET ${p.metodo === "seal" ? "sellos = sellos + 1" : "sorteos = sorteos + 1"} WHERE cuenta = ? AND mes = ?`, p.cuenta, cupo.mes);
      if (p.metodo === "seal") this.sql.exec("INSERT OR REPLACE INTO reserva (hash, cuenta, creado, stroops, usada) VALUES (?, ?, ?, ?, NULL)", p.hash, p.cuenta, ahora, lim.reservaSorteo);
      else if (guardada) this.sql.exec("UPDATE reserva SET usada = ? WHERE hash = ?", p.hash, guardada);
      if (p.metodo === "draw" && p.selloHash) this.sql.exec("UPDATE reserva SET usada = ? WHERE hash = ?", p.hash, p.selloHash);
      if (p.metodo === "seal" && lim.porSorteos && p.sello) {
        this.sql.exec("INSERT OR REPLACE INTO sellos_portero (hash, organizador, huella_lista, ronda, ms) VALUES (?, ?, ?, ?, ?)", p.hash, p.cuenta, p.sello.huellaLista, p.sello.ronda, ahora);
      }
      for (const t of tomar) {
        this.sql.exec("UPDATE derechos SET usados = usados + ? WHERE id = ?", t.cuantos, t.id);
        this.sql.exec("INSERT INTO consumos (hash, derecho, cuantos) VALUES (?, ?, ?) ON CONFLICT(hash, derecho) DO UPDATE SET cuantos = consumos.cuantos + excluded.cuantos", p.hash, t.id, t.cuantos);
      }
    });
    const despues = this.consultar(p.cuenta, ahora, lim);
    return { ok: true, quedan: despues.quedan, quedanSorteos: despues.quedanSorteos, yaContado: false };
  }

  marcarEnviado(hash: string): void {
    this.sql.exec("UPDATE uso SET estado = 'enviado' WHERE hash = ? AND estado = 'reservado'", hash);
  }

  /**
   * La transacción entró a un ledger: se pagó, salió bien o no. Cuenta igual (la red cobró).
   * Si un sello falló, su sorteo no va a existir: se suelta lo guardado para él. Si salió
   * bien, lo guardado para su sorteo NO cambia: se queda en el monto fijo hasta que el sorteo
   * cierre (el costo del sello es otro costo que el del sorteo).
   *
   * Una fila devuelta no se resucita: se anota lo que cobró la red, pero sigue devuelta y no
   * vuelve a contar el cupo, el gasto ni lo guardado para el sorteo. Para volver a contar tiene
   * que pasar por `reservar`, que es quien comprueba el cupo y el presupuesto.
   */
  cerrar(hash: string, estado: "ok" | "fallo", real: number | null): void {
    const f = this.buscar(hash);
    if (!f) return;
    if (f.estado === "devuelto") {
      this.sql.exec("UPDATE uso SET real = ? WHERE hash = ? AND estado = 'devuelto'", real, hash);
      return;
    }
    this.sql.exec("UPDATE uso SET estado = ?, real = ? WHERE hash = ?", estado, real, hash);
    if (f.metodo === "seal" && estado === "fallo") {
      this.sql.exec("DELETE FROM reserva WHERE hash = ? AND usada IS NULL", hash);
      // Un sello que falló no creó ningún sorteo: no queda como sello del portero.
      this.sql.exec("DELETE FROM sellos_portero WHERE hash = ?", hash);
    }
  }

  /**
   * La red la rechazó sin que entrara a ningún ledger: no se pagó nada, el cupo vuelve.
   * Lo guardado para su sorteo se suelta (un sello) o se devuelve al sello que lo tenía (un sorteo). Los sorteos
   * oficiales que gastó un sello vuelven a sus derechos.
   *
   * Con `ahora`: un sorteo que salió de una renovación del gratis por mes (`mes:<AAAA-MM>:<persona>`, que vence el último
   * instante de su mes) que ya venció, o a la que le queda menos que `MINIMO_PARA_USAR_MS`, no vuelve a ella: vuelve en un
   * derecho nuevo del mismo dueño y el mismo origen que vence `VIGENCIA_DEVUELTO_MS` después, como en `devolverSelloTardio`.
   * Así el sello del último día que se devuelve después del cambio de mes no pierde su sorteo. Los demás derechos, como
   * siempre: sin renovaciones (con `GRATIS_MES` en "0") nada cambia.
   */
  devolver(hash: string, ahora?: number): void {
    const f = this.buscar(hash);
    if (!f || f.estado === "devuelto") return;
    this.sql.transaccion(() => {
      this.sql.exec("UPDATE uso SET estado = 'devuelto' WHERE hash = ?", hash);
      this.sql.exec(`UPDATE cuentas SET ${f.metodo === "seal" ? "sellos = MAX(0, sellos - 1)" : "sorteos = MAX(0, sorteos - 1)"} WHERE cuenta = ? AND mes = ?`, f.cuenta, f.mes);
      if (f.metodo === "seal") {
        this.sql.exec("DELETE FROM reserva WHERE hash = ?", hash);
        const consumos = this.filas(
          "SELECT c.derecho AS derecho, c.cuantos AS cuantos, d.vence AS vence, d.usuario AS usuario, d.cuenta AS cuenta, d.origen AS origen, d.ref AS ref FROM consumos c LEFT JOIN derechos d ON d.id = c.derecho WHERE c.hash = ?",
          hash,
        );
        for (const c of consumos) {
          const cuantos = Number(c.cuantos);
          const deUnaRenovacion = typeof c.ref === "string" && c.ref.startsWith("mes:");
          if (ahora !== undefined && deUnaRenovacion && c.vence !== null && c.vence !== undefined && Number(c.vence) - ahora < MINIMO_PARA_USAR_MS) {
            const origen = ORIGENES.includes(String(c.origen) as OrigenDerecho) ? String(c.origen) : "gratis";
            this.sql.exec(
              "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
              c.usuario === null || c.usuario === undefined ? `cuenta:${f.cuenta}` : String(c.usuario),
              c.cuenta === null || c.cuenta === undefined ? f.cuenta : String(c.cuenta),
              origen,
              `devuelto:${hash}:${Number(c.derecho)}`,
              cuantos,
              ahora,
              ahora + VIGENCIA_DEVUELTO_MS,
            );
            continue;
          }
          this.sql.exec("UPDATE derechos SET usados = MAX(0, usados - ?) WHERE id = ?", cuantos, Number(c.derecho));
        }
        this.sql.exec("DELETE FROM consumos WHERE hash = ?", hash);
        this.sql.exec("DELETE FROM sellos_portero WHERE hash = ?", hash);
      } else this.sql.exec("UPDATE reserva SET usada = NULL WHERE usada = ?", hash);
    });
  }

  /**
   * Un sello que entró a un ledger y el contrato rechazó por la ronda muy cerca (lo comprueba quien llama con lo que
   * guardó la red, `sello-tarde.ts`): la cuenta vuelve a como estaba antes de ese intento. Vuelven los sorteos oficiales
   * que gastó (los de `consumos`, a sus derechos) y el sello del mes. La comisión que cobró la red sigue contada en el
   * gasto (la fila queda en `fallo` con lo real), y la fila de `devoluciones` lo deja anotado.
   *
   * Una sola vez por intento: con la fila de `devoluciones` de ese hash, `repetido`. Una sola vez por sorteo: si en los
   * últimos `VENTANA_MISMO_SORTEO_MS` otro sello de la cuenta con la misma lista (`huellaLista`, en `sorteos_devueltos`) ya
   * tuvo su devolución, sola o apartada para hacerla a mano, `mismo-sorteo`. Y a lo sumo `tope`
   * por cuenta en 24 horas móviles (`tope`) y, con `topeGeneral`, a lo sumo eso entre todas las cuentas en 24 horas
   * (`tope-general`): así lo que se paga dos veces queda acotado. Solo un `seal` en `fallo`; lo demás es `no-aplica`. Todo
   * en una transacción, sin `await`: un reintento que reserva en el medio no puede tomar un sorteo a medio devolver.
   *
   * Sin la tabla `sorteos_devueltos` (no se pudo crear al arrancar) no se puede saber si el sorteo ya tuvo su devolución, así
   * que nada vuelve solo: `sin-tope-por-sorteo`, y quien llama lo deja para devolverlo a mano.
   *
   * Si el derecho del que salió un sorteo ya venció, o le queda menos que `MINIMO_PARA_USAR_MS`, volver a él no serviría:
   * la cuenta seguiría sin sorteo aunque el registro dijera devuelto. Entonces ese sorteo vuelve en un derecho nuevo, del
   * mismo dueño y el mismo origen, que vence `VIGENCIA_DEVUELTO_MS` después, y el viejo queda como estaba (lo que no se
   * usó de él sigue vencido). `aNuevo` dice cuántos fueron así.
   */
  devolverSelloTardio(
    hash: string,
    ahora: number,
    d: { ronda: number; huellaLista: string; faltaban: number; tope: number; topeGeneral?: number },
  ):
    | { que: "devuelto"; sorteos: number; aNuevo?: number }
    | { que: "repetido" | "mismo-sorteo" | "sin-tope-por-sorteo" | "tope" | "tope-general" | "no-aplica" } {
    const f = this.buscar(hash);
    if (!f || f.metodo !== "seal" || f.estado !== "fallo") return { que: "no-aplica" };
    if (this.filas("SELECT 1 AS n FROM devoluciones WHERE hash = ?", hash).length) return { que: "repetido" };
    if (this.sinSorteosDevueltos) return { que: "sin-tope-por-sorteo" };
    const huella = d.huellaLista.toLowerCase();
    if (this.sorteoYaDevuelto(f.cuenta, huella, hash, ahora)) return { que: "mismo-sorteo" };
    const lleno = this.topeDeDevoluciones(f.cuenta, ahora, d);
    if (lleno) return { que: lleno };
    return this.sql.transaccion(() => {
      let sorteos = 0;
      let aNuevo = 0;
      const consumos = this.filas(
        "SELECT c.derecho AS derecho, c.cuantos AS cuantos, d.vence AS vence, d.usuario AS usuario, d.cuenta AS cuenta, d.origen AS origen FROM consumos c LEFT JOIN derechos d ON d.id = c.derecho WHERE c.hash = ?",
        hash,
      );
      for (const c of consumos) {
        const cuantos = Number(c.cuantos);
        sorteos += cuantos;
        if (c.vence !== null && c.vence !== undefined && Number(c.vence) - ahora >= MINIMO_PARA_USAR_MS) {
          this.sql.exec("UPDATE derechos SET usados = MAX(0, usados - ?) WHERE id = ?", cuantos, Number(c.derecho));
          continue;
        }
        // Vencido o por vencer (o un derecho que ya no está): vuelve en uno nuevo, con el mismo dueño y el mismo origen.
        const origen = ORIGENES.includes(String(c.origen) as OrigenDerecho) ? String(c.origen) : "admin";
        this.sql.exec(
          "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
          c.usuario === null || c.usuario === undefined ? `cuenta:${f.cuenta}` : String(c.usuario),
          c.cuenta === null || c.cuenta === undefined ? f.cuenta : String(c.cuenta),
          origen,
          `devuelto:${hash}:${Number(c.derecho)}`,
          cuantos,
          ahora,
          ahora + VIGENCIA_DEVUELTO_MS,
        );
        aNuevo += cuantos;
      }
      this.sql.exec("DELETE FROM consumos WHERE hash = ?", hash);
      this.sql.exec("UPDATE cuentas SET sellos = MAX(0, sellos - 1) WHERE cuenta = ? AND mes = ?", f.cuenta, f.mes);
      this.sql.exec("INSERT INTO devoluciones (hash, cuenta, ms, sorteos, ronda, faltaban) VALUES (?, ?, ?, ?, ?, ?)", hash, f.cuenta, ahora, sorteos, d.ronda, Math.round(d.faltaban));
      this.anotarSorteoDevuelto(f.cuenta, huella, hash, ahora);
      this.sql.exec("DELETE FROM devoluciones_pendientes WHERE hash = ?", hash);
      return { que: "devuelto" as const, sorteos, ...(aNuevo ? { aNuevo } : {}) };
    });
  }

  /**
   * Si otro sello de esta cuenta con esta lista ya tuvo su devolución en los últimos `VENTANA_MISMO_SORTEO_MS`. El mismo
   * hash no cuenta: un intento que vuelve a probarse es el mismo intento, y ese lo cuida `repetido`.
   */
  private sorteoYaDevuelto(cuenta: string, huella: string, hash: string, ahora: number): boolean {
    if (this.sinSorteosDevueltos) return false;
    return this.filas("SELECT 1 AS n FROM sorteos_devueltos WHERE cuenta = ? AND huella_lista = ? AND hash <> ? AND ms > ?", cuenta, huella, hash, ahora - VENTANA_MISMO_SORTEO_MS).length > 0;
  }

  /** Este sorteo ya tuvo su devolución. Una fila de fuera de la ventana se reemplaza, y una de dentro queda como estaba. */
  private anotarSorteoDevuelto(cuenta: string, huella: string, hash: string, ahora: number): void {
    if (this.sinSorteosDevueltos) return;
    this.sql.exec(
      "INSERT INTO sorteos_devueltos (cuenta, huella_lista, hash, ms) VALUES (?, ?, ?, ?) ON CONFLICT(cuenta, huella_lista) DO UPDATE SET hash = excluded.hash, ms = excluded.ms WHERE sorteos_devueltos.ms <= ?",
      cuenta,
      huella,
      hash,
      ahora,
      ahora - VENTANA_MISMO_SORTEO_MS,
    );
  }

  /**
   * Qué tope de devoluciones está lleno ahora para esta cuenta, o `null` si ninguno: `tope` si la cuenta ya tuvo `tope`
   * devoluciones en las últimas 24 horas, y `tope-general` si el portero ya hizo `topeGeneral` entre todas las cuentas.
   * Lo usan `devolverSelloTardio`, para no devolver, y `anunciarDevolucion`, para decidir qué promete `/cupo`.
   */
  topeDeDevoluciones(cuenta: string, ahora: number, d: { tope: number; topeGeneral?: number }): "tope" | "tope-general" | null {
    if (this.numero("SELECT COUNT(*) AS n FROM devoluciones WHERE cuenta = ? AND ms > ?", cuenta, ahora - DIA_MS) >= d.tope) return "tope";
    // Además del de la cuenta, el de todo el portero (`topeGeneral`): muchas cuentas no lo pasan entre todas.
    if (d.topeGeneral !== undefined && this.numero("SELECT COUNT(*) AS n FROM devoluciones WHERE ms > ?", ahora - DIA_MS) >= d.topeGeneral) return "tope-general";
    return null;
  }

  /**
   * Si `/cupo` anuncia que un sello tardío de esta cuenta vuelve solo. Una devolución automática recién hecha mantiene
   * el anuncio durante `ANUNCIO_DEVOLUCION_RECIENTE_MS`, aunque haya llenado el tope de la cuenta con ella. Después,
   * cualquier sorteo devuelto o apartado dentro de `VENTANA_MISMO_SORTEO_MS` lo corta: `/cupo` no recibe la huella de la
   * próxima lista, así que no puede prometer que esa lista no chocará con la regla de una devolución por sorteo. El tope
   * general siempre corta, también durante el margen. Sin la tabla, nada se promete.
   */
  anunciarDevolucion(cuenta: string, ahora: number, d: { tope: number; topeGeneral?: number }): boolean {
    if (this.sinSorteosDevueltos) return false;
    // `topeDeDevoluciones` informa primero el tope de la cuenta. El anuncio mira el general por separado para que
    // una devolución reciente no lo tape cuando los dos están llenos.
    const generalLleno =
      d.topeGeneral !== undefined && this.numero("SELECT COUNT(*) AS n FROM devoluciones WHERE ms > ?", ahora - DIA_MS) >= d.topeGeneral;
    if (generalLleno) return false;
    const tope = this.topeDeDevoluciones(cuenta, ahora, d);
    const ultimo = this.filas(
      [
        "SELECT s.ms AS ms, d.hash AS automatica FROM sorteos_devueltos s",
        "LEFT JOIN devoluciones d ON d.hash = s.hash",
        "WHERE s.cuenta = ? AND s.ms > ? ORDER BY s.ms DESC, s.rowid DESC LIMIT 1",
      ].join(" "),
      cuenta,
      ahora - VENTANA_MISMO_SORTEO_MS,
    )[0];
    if (ultimo) {
      const automatica = ultimo.automatica !== null && ultimo.automatica !== undefined;
      return automatica && Number(ultimo.ms) > ahora - ANUNCIO_DEVOLUCION_RECIENTE_MS;
    }
    return tope === null;
  }

  /**
   * Un sello fallido que no se pudo probar con lo que trajo la red (`sin-datos`): queda para que la alarma vuelva a
   * preguntar (`porProbar`). Cada vez suma un intento, y con `max` intentos pasa a `sin-probar`: se deja de preguntar y
   * queda para devolverlo a mano. Devuelve los intentos y si se agotaron con este.
   */
  anotarSinProbar(hash: string, cuenta: string, ahora: number, max: number): { intentos: number; agotado: boolean } {
    this.sql.exec(
      "INSERT INTO devoluciones_pendientes (hash, cuenta, ms, motivo, intentos, ultimo) VALUES (?, ?, ?, 'sin-datos', 1, ?) ON CONFLICT(hash) DO UPDATE SET intentos = devoluciones_pendientes.intentos + 1, ultimo = excluded.ultimo WHERE devoluciones_pendientes.motivo = 'sin-datos'",
      hash,
      cuenta,
      ahora,
      ahora,
    );
    const f = this.filas("SELECT intentos, motivo FROM devoluciones_pendientes WHERE hash = ?", hash)[0];
    const intentos = Number(f?.intentos ?? 0);
    const agotado = f?.motivo === "sin-datos" && intentos >= max;
    if (agotado) this.sql.exec("UPDATE devoluciones_pendientes SET motivo = 'sin-probar' WHERE hash = ?", hash);
    return { intentos, agotado };
  }

  /**
   * Un sello que entró tarde y no se devolvió solo por un tope (`tope`, `tope-general` o `mismo-sorteo`), o porque sin la
   * tabla `sorteos_devueltos` no se puede mirar el tope de cada sorteo (`sin-tope-por-sorteo`): queda para devolverlo a mano.
   * Con un tope del día y la huella de su lista, ese sorteo queda además como ya devuelto (`sorteos_devueltos`): su devolución
   * es la que se hace a mano, y si otro sello del mismo sorteo vuelve a entrar tarde no vuelve solo. Con `mismo-sorteo` no se
   * toca: la ventana sigue contando desde la primera. Sin la tabla, no hay dónde anotarlo.
   */
  anotarPorDevolver(hash: string, cuenta: string, ahora: number, motivo: MotivoPorDevolver, huellaLista?: string): void {
    this.sql.exec("INSERT INTO devoluciones_pendientes (hash, cuenta, ms, motivo, intentos, ultimo) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(hash) DO UPDATE SET motivo = excluded.motivo, ultimo = excluded.ultimo", hash, cuenta, ahora, motivo, ahora);
    if (motivo !== "mismo-sorteo" && huellaLista) this.anotarSorteoDevuelto(cuenta, huellaLista.toLowerCase(), hash, ahora);
  }

  /** Ya no hay nada que devolver de ese sello (se probó que la falla fue otra): sale de lo pendiente. */
  soltarPendiente(hash: string): void {
    this.sql.exec("DELETE FROM devoluciones_pendientes WHERE hash = ? AND motivo = 'sin-datos'", hash);
  }

  /**
   * Los sellos `sin-datos` que la alarma tiene que volver a probar: los que se miraron por última vez en `antes` (ms) o
   * antes. Con la espera cumplida justo, se prueba: si no, cada intento se corría una vuelta entera de la alarma.
   */
  porProbar(antes: number): string[] {
    return this.filas("SELECT hash FROM devoluciones_pendientes WHERE motivo = 'sin-datos' AND ultimo <= ? ORDER BY ultimo LIMIT 20", antes).map((f) => String(f.hash));
  }

  /** Cuántos sellos esperan que la alarma los vuelva a probar: mientras haya, la alarma sigue. */
  cuantosPorProbar(): number {
    return this.numero("SELECT COUNT(*) AS n FROM devoluciones_pendientes WHERE motivo = 'sin-datos'");
  }

  /** Los sellos de una cuenta que siguen en el aire, creados después de `desde` (ms), los más nuevos primero, a lo sumo `max`. */
  sellosEnElAire(cuenta: string, desde: number, max: number): FilaUso[] {
    return this.filas("SELECT * FROM uso WHERE cuenta = ? AND metodo = 'seal' AND estado IN ('reservado','enviado') AND creado > ? ORDER BY creado DESC LIMIT ?", cuenta, desde, max) as unknown as FilaUso[];
  }

  /** Lo que sigue en el aire desde antes de `antes` (ms): para preguntarle a la red qué fue de cada una. */
  pendientes(antes: number): FilaUso[] {
    return this.filas("SELECT * FROM uso WHERE estado IN ('reservado','enviado') AND creado < ? ORDER BY creado LIMIT 50", antes) as unknown as FilaUso[];
  }

  /** Cuántas hay en el aire, para saber si queda trabajo para la alarma. */
  enElAire(): number {
    return this.numero("SELECT COUNT(*) AS n FROM uso WHERE estado IN ('reservado','enviado')");
  }

  // ---------- los sellos que pagó el portero ----------

  /**
   * El hash del sello del portero que creó el sorteo de este organizador, con esta huella de la lista y esta ronda (lo
   * que devuelve `get_raffle`). null si el portero no pagó ese sello.
   */
  selloDelPortero(organizador: string, huellaLista: string, ronda: number): string | null {
    const f = this.filas("SELECT hash FROM sellos_portero WHERE organizador = ? AND huella_lista = ? AND ronda = ? ORDER BY ms DESC LIMIT 1", organizador, huellaLista.toLowerCase(), ronda)[0];
    return f ? String(f.hash) : null;
  }

  /**
   * Ata un sello del portero a UN sorteo: el del primer `draw` que el portero paga con ese sello (`draw` es su hash). El contrato
   * deja sellar varias veces la misma lista con la misma ronda y cada sello crea un sorteo nuevo, así que el organizador, la huella
   * y la ronda no alcanzan para saber cuál de esos sorteos selló el portero: sin esto, un solo sello pagado respaldaría todos los
   * sorteos iguales que la cuenta sellara por fuera.
   *
   * - Si ese sorteo ya está atado a un sello, no cambia nada (un `draw` que se reintenta no ata otro).
   * - Si no, se ata al sello más viejo con el mismo organizador, huella y ronda que todavía no respalda a ningún sorteo. Un sello
   *   ya atado nunca se desata ni se ata a otro sorteo.
   * - Sin un sello libre, no se ata nada: ese sorteo no tiene premios ni altas por el portero.
   *
   * Nunca lanza: lo llama el camino del sorteo, que no se puede caer por esto. Devuelve false si la tabla no está o algo falló.
   */
  atarSorteo(p: { sello: string; contrato: string; sorteo: string; draw: string }, ahora: number): boolean {
    if (this.sinSorteosDeSellos) return false;
    try {
      const s = this.filas("SELECT organizador, huella_lista, ronda FROM sellos_portero WHERE hash = ?", p.sello)[0];
      if (!s) return true;
      if (this.filas("SELECT 1 AS n FROM sorteos_de_sellos WHERE contrato = ? AND sorteo = ?", p.contrato, p.sorteo).length > 0) return true;
      const libre = this.filas(
        [
          "SELECT s.hash AS hash FROM sellos_portero s LEFT JOIN sorteos_de_sellos d ON d.sello = s.hash",
          "WHERE s.organizador = ? AND s.huella_lista = ? AND s.ronda = ? AND d.sello IS NULL ORDER BY s.ms, s.hash LIMIT 1",
        ].join(" "),
        s.organizador,
        s.huella_lista,
        s.ronda,
      )[0];
      if (!libre) return true;
      const insertar = "INSERT OR IGNORE INTO sorteos_de_sellos (sello, contrato, sorteo, draw, ms) VALUES (?, ?, ?, ?, ?)";
      this.sql.exec(insertar, String(libre.hash), p.contrato, p.sorteo, p.draw, ahora);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * El sello del portero que respalda ESTE sorteo (el contrato y el número, en decimal), si el portero pagó su `draw` con un sello
   * del mismo organizador, huella y ronda que dice la red. null si no lo pagó, si el sello es de un sorteo gemelo, si es un sello
   * de antes de que se guardara esto o si la tabla no está: el premio y el alta de quien ganó fallan cerrados.
   */
  selloDelSorteo(contrato: string, sorteo: string, enRed: { organizador: string; huellaLista: string; ronda: number }): string | null {
    if (this.sinSorteosDeSellos) return null;
    const f = this.filas(
      [
        "SELECT s.hash AS hash FROM sorteos_de_sellos d JOIN sellos_portero s ON s.hash = d.sello",
        "WHERE d.contrato = ? AND d.sorteo = ? AND s.organizador = ? AND s.huella_lista = ? AND s.ronda = ? LIMIT 1",
      ].join(" "),
      contrato,
      sorteo,
      enRed.organizador,
      enRed.huellaLista.toLowerCase(),
      enRed.ronda,
    )[0];
    return f ? String(f.hash) : null;
  }

  /**
   * Anota que el servicio reservó un `draw` de este sorteo (el contrato y el número, en decimal). Si ya estaba, no cambia nada.
   * Nunca lanza: lo llama el camino del sorteo, que no se puede caer por esto. false si la tabla no está o la escritura falló,
   * y entonces, hasta que el objeto se reinicie, un sorteo que no se encuentra deja de darse por desconocido (`sorteoConocido`
   * da null).
   */
  anotarSorteoConocido(contrato: string, sorteo: string, ahora: number): boolean {
    if (this.sinSorteosConocidos) {
      this.sorteosConocidosDudosos = true;
      return false;
    }
    try {
      this.sql.exec("INSERT OR IGNORE INTO sorteos_conocidos (contrato, sorteo, ms) VALUES (?, ?, ?)", contrato, sorteo, ahora);
      return true;
    } catch {
      this.sorteosConocidosDudosos = true;
      return false;
    }
  }

  /**
   * Si el servicio reservó un `draw` de este sorteo (el contrato y el número, en decimal) por cualquiera de los dos caminos. Solo
   * mira la base, nunca la red. true si está en `sorteos_conocidos` o atado a un sello en `sorteos_de_sellos`. false solo si
   * se pudieron leer las dos tablas, ninguna lo tiene y ninguna escritura de `sorteos_conocidos` falló desde que arrancó el
   * objeto. Si no, null: no se puede saber. Nunca lanza.
   */
  sorteoConocido(contrato: string, sorteo: string): boolean | null {
    let dudoso = this.sorteosConocidosDudosos;
    const tablas = [
      { falta: this.sinSorteosConocidos, consulta: "SELECT 1 AS n FROM sorteos_conocidos WHERE contrato = ? AND sorteo = ? LIMIT 1" },
      { falta: this.sinSorteosDeSellos, consulta: "SELECT 1 AS n FROM sorteos_de_sellos WHERE contrato = ? AND sorteo = ? LIMIT 1" },
    ];
    for (const t of tablas) {
      if (t.falta) {
        dudoso = true;
        continue;
      }
      try {
        if (this.filas(t.consulta, contrato, sorteo).length > 0) return true;
      } catch {
        dudoso = true;
      }
    }
    return dudoso ? null : false;
  }

  /**
   * El `draw` que se pagó para un sello del portero y en qué quedó, si se sabe: sirve para no mandar dos veces el mismo
   * sorteo. Lo devuelto no cuenta (la red no lo tomó). null si no hay ninguno.
   */
  sorteoDelSello(selloHash: string): { hash: string; estado: Estado } | null {
    const f = this.filas("SELECT u.hash AS hash, u.estado AS estado FROM reserva r JOIN uso u ON u.hash = r.usada WHERE r.hash = ? AND u.metodo = 'draw'", selloHash)[0];
    if (!f || f.estado === "devuelto") return null;
    return { hash: String(f.hash), estado: String(f.estado) as Estado };
  }

  // ---------- cuentas abiertas por nuestra app, y el libro ----------

  cuentaConocida(cuenta: string): boolean {
    return this.filas("SELECT 1 AS n FROM cuenta_app WHERE cuenta = ?", cuenta).length > 0;
  }

  /** Solo cambia cuándo se la vio: si la cuenta está en el libro, sigue en el libro. */
  recordarCuenta(cuenta: string, ahora: number): void {
    this.sql.exec("INSERT INTO cuenta_app (cuenta, visto) VALUES (?, ?) ON CONFLICT(cuenta) DO UPDATE SET visto = excluded.visto", cuenta, ahora);
  }

  /**
   * Mete la cuenta en el libro (`permanente = 1`): la escribe el servidor cuando confirma un cupón, un pago o un alta a
   * mano, nunca el navegador. Lo del libro no se purga. Si ya estaba, se queda con el primer motivo.
   */
  admitir(cuenta: string, motivo: MotivoAlta, ahora: number): void {
    if (!MOTIVOS_ALTA.includes(motivo)) throw new Error("motivo-de-alta");
    this.sql.exec(
      "INSERT INTO cuenta_app (cuenta, visto, motivo, permanente) VALUES (?, ?, ?, 1) ON CONFLICT(cuenta) DO UPDATE SET visto = excluded.visto, motivo = COALESCE(cuenta_app.motivo, excluded.motivo), permanente = 1",
      cuenta,
      ahora,
      motivo,
    );
  }

  /** ¿Está en el libro? Solo lo que se admitió: una cuenta vista antes no alcanza. */
  estaEnElLibro(cuenta: string): boolean {
    return this.filas("SELECT 1 AS n FROM cuenta_app WHERE cuenta = ? AND permanente = 1", cuenta).length > 0;
  }

  // ---------- los derechos: los sorteos oficiales de cada persona ----------

  /**
   * Le da sorteos oficiales a una persona (`usuario`, el id de Pollar, o `cuenta:G…` si la admitió administración),
   * con su cuenta si ya se sabe. Vencen `dias` días después de `ahora`. El `ref` dice de dónde salen (`cupon:<huella>:<usuario>`,
   * `orden:<id>`, `admin:<ref>`) y es único: el mismo `ref` otra vez no suma nada (`repetido`), aunque lo demás cambie. Con
   * `vence` (un instante en ms, después de `ahora` y a menos de `dias` días), vencen ahí: la renovación del gratis por mes vence a fin de mes.
   */
  otorgar(d: { usuario: string; cuenta: string | null; origen: OrigenDerecho; ref: string; sorteos: number; dias: number; vence?: number }, ahora: number): { repetido: boolean } {
    if (!texto(d.usuario, 200) || !texto(d.ref, 400)) throw new Error("derecho-forma");
    if (d.cuenta !== null && !StrKey.isValidEd25519PublicKey(d.cuenta)) throw new Error("derecho-cuenta");
    if (!ORIGENES.includes(d.origen)) throw new Error("derecho-origen");
    if (!entre(d.sorteos, 1, 1000) || !entre(d.dias, 1, 3650)) throw new Error("derecho-cantidad");
    if (d.vence !== undefined && !entre(d.vence, ahora + 1, ahora + 3650 * DIA_MS)) throw new Error("derecho-vence");
    if (this.filas("SELECT 1 AS n FROM derechos WHERE ref = ?", d.ref).length) return { repetido: true };
    this.sql.exec(
      "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
      d.usuario,
      d.cuenta,
      d.origen,
      d.ref,
      d.sorteos,
      ahora,
      d.vence ?? ahora + d.dias * DIA_MS,
    );
    return { repetido: false };
  }

  /**
   * Los sorteos oficiales sin usar y sin vencer, de una cuenta (lo que mira el sello) o de una persona (lo que mira la
   * pantalla antes de saber su cuenta), con el próximo vencimiento y cuántos vencen ese momento.
   */
  quedan(clave: { cuenta: string } | { usuario: string }, ahora: number): Quedan {
    const [columna, valor] = "cuenta" in clave ? ["cuenta", clave.cuenta] : ["usuario", clave.usuario];
    const donde = `${columna} = ? AND usados < sorteos`;
    const quedan = this.numero(`SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE ${donde} AND vence > ?`, valor, ahora);
    const prox = this.filas(`SELECT vence, SUM(sorteos - usados) AS n FROM derechos WHERE ${donde} AND vence > ? GROUP BY vence ORDER BY vence LIMIT 1`, valor, ahora)[0];
    const vencieron = this.numero(`SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE ${donde} AND vence <= ?`, valor, ahora);
    return { quedan, proximoVence: prox ? { fecha: Number(prox.vence), cuantos: Number(prox.n) } : null, vencieron };
  }

  /** De qué derechos salen `cuantos` sorteos de una cuenta: los sin vencer que vencen primero. null si no alcanzan. */
  private elegirDerechos(cuenta: string, cuantos: number, ahora: number): Array<{ id: number; cuantos: number }> | null {
    const elegidos: Array<{ id: number; cuantos: number }> = [];
    let falta = cuantos;
    for (const f of this.filas("SELECT id, sorteos - usados AS libres FROM derechos WHERE cuenta = ? AND vence > ? AND usados < sorteos ORDER BY vence, id", cuenta, ahora)) {
      const toma = Math.min(falta, Number(f.libres));
      elegidos.push({ id: Number(f.id), cuantos: toma });
      falta -= toma;
      if (falta === 0) return elegidos;
    }
    return null;
  }

  /**
   * Si atar esta cuenta a esta persona choca con lo que ya está escrito: la persona ya tiene otra cuenta, o la cuenta es de
   * otra persona. Una cuenta que administración admitió a mano (`cuenta:G…`) no choca: es la misma cuenta.
   */
  cuentaDeOtro(usuario: string, cuenta: string): boolean {
    const suya = this.filas("SELECT cuenta FROM altas WHERE usuario = ?", usuario)[0];
    if (suya && suya.cuenta !== null && suya.cuenta !== cuenta) return true;
    return this.filas("SELECT 1 AS n FROM altas WHERE cuenta = ? AND usuario <> ? AND usuario <> ?", cuenta, usuario, `cuenta:${cuenta}`).length > 0;
  }

  /**
   * Ata la cuenta de una persona con alta: el alta la guarda (si nadie más la tiene), sus derechos sin cuenta pasan a
   * contar para esa cuenta y la cuenta entra al libro con el motivo del alta. Todo o nada. Sin alta no ata nada; si la
   * cuenta choca (`cuentaDeOtro`), tampoco.
   */
  atarCuenta(usuario: string, cuenta: string, ahora: number): Atado {
    return this.transaccion(() => this.atar(usuario, cuenta, ahora));
  }

  /**
   * Lo mismo que `atarCuenta`, sin abrir una transacción: para quien ya está adentro de una (el canje). Así no se anida
   * una `transactionSync` adentro de otra.
   */
  atar(usuario: string, cuenta: string, ahora: number): Atado {
    if (!texto(usuario, 200) || !StrKey.isValidEd25519PublicKey(cuenta)) throw new Error("atar-forma");
    const alta = this.filas("SELECT motivo, cuenta FROM altas WHERE usuario = ?", usuario)[0];
    if (!alta) return "sin-alta";
    if (this.cuentaDeOtro(usuario, cuenta)) return "cuenta-de-otro";
    // Pasado `cuentaDeOtro`, otra alta con esta cuenta solo puede ser la que administración admitió a mano: esa se queda con ella.
    const laTieneAdministracion = this.filas("SELECT 1 AS n FROM altas WHERE cuenta = ? AND usuario <> ?", cuenta, usuario).length > 0;
    if (alta.cuenta === null && !laTieneAdministracion) this.sql.exec("UPDATE altas SET cuenta = ?, actualizada = ? WHERE usuario = ?", cuenta, ahora, usuario);
    this.sql.exec("UPDATE derechos SET cuenta = ? WHERE usuario = ? AND cuenta IS NULL", cuenta, usuario);
    this.admitir(cuenta, String(alta.motivo) as MotivoAlta, ahora);
    return "ok";
  }

  /** El alta de una persona (o de `cuenta:G…`, si la admitió administración), o null. */
  altaDe(usuario: string): FilaAlta | null {
    const f = this.filas("SELECT usuario, motivo, cuenta, pedido, estado FROM altas WHERE usuario = ?", usuario)[0];
    return f ? filaAlta(f) : null;
  }

  /** El alta que tiene esta cuenta atada, sea de quien sea, o null. */
  altaDeCuenta(cuenta: string): FilaAlta | null {
    const f = this.filas("SELECT usuario, motivo, cuenta, pedido, estado FROM altas WHERE cuenta = ?", cuenta)[0];
    return f ? filaAlta(f) : null;
  }

  /**
   * Lo que ya se prometió y todavía le puede costar créditos de Pollar a Tinkazo: los sorteos oficiales sin usar de
   * derechos sin vencer, y las altas que todavía no se activaron. Es la base del piso de créditos. Un alta autorizada o
   * pedida que no se movió en `ALTA_SIN_ABRIR_DIAS` días ya no cuenta, ni ella ni los sorteos de su dueño.
   */
  prometido(ahora: number): { sorteos: number; altas: number } {
    const desde = ahora - ALTA_SIN_ABRIR_DIAS * DIA_MS;
    // COALESCE: un derecho sin alta (la unión da NULL) cuenta siempre.
    const dormida = "COALESCE(a.estado IN ('autorizada','pedida') AND a.actualizada <= ?, 0)";
    return {
      sorteos: this.numero(
        "SELECT COALESCE(SUM(d.sorteos - d.usados), 0) AS n FROM derechos d LEFT JOIN altas a ON a.usuario = d.usuario " +
          `WHERE d.vence > ? AND d.usados < d.sorteos AND NOT ${dormida}`,
        ahora,
        desde,
      ),
      altas: this.numero("SELECT COUNT(*) AS n FROM altas WHERE estado IN ('autorizada','pedida') AND actualizada > ?", desde),
    };
  }

  /** La cuenta del alta ya existe en la red: deja de contar como activación pendiente. */
  marcarAbierta(usuario: string, ahora: number): void {
    this.sql.exec("UPDATE altas SET estado = 'abierta', actualizada = ? WHERE usuario = ? AND estado <> 'abierta'", ahora, usuario);
  }

  /**
   * Fase 2: Pollar dejó un pedido para abrir la cuenta del alta (`wallets/fund`, su `requestId`). Sigue contando como
   * activación pendiente hasta que la cuenta exista. Una ya abierta no cambia.
   */
  marcarPedida(usuario: string, pedido: string, ahora: number): void {
    if (!texto(pedido, 200)) throw new Error("pedido-forma");
    this.sql.exec("UPDATE altas SET pedido = ?, estado = 'pedida', actualizada = ? WHERE usuario = ? AND estado <> 'abierta'", pedido, ahora, usuario);
  }

  /**
   * Las firmas de cuentas de Google que explican nuestros números desde `desde` (ms), para la vigilancia de firmas: los
   * sellos (y, si `sorteos`, los sorteos) que llegaron al portero desde cuentas del libro, en cualquier estado (la
   * persona firmó aunque la red los haya rechazado), y las activaciones (altas que pasaron a abiertas después de nacer;
   * una que nació con la cuenta ya abierta no tuvo activación). Con el sorteo del servidor, el `draw` lo firma la
   * sorteadora y no cuenta como firma de Pollar. Sin cuentas: solo cifras.
   */
  firmasExplicadas(desde: number, o: { sorteos: boolean }): { sellos: number; sorteos: number; activaciones: number } {
    const delLibro = (m: Metodo) => this.numero("SELECT COUNT(*) AS n FROM uso u JOIN cuenta_app c ON c.cuenta = u.cuenta AND c.permanente = 1 WHERE u.metodo = ? AND u.creado > ?", m, desde);
    return {
      sellos: delLibro("seal"),
      sorteos: o.sorteos ? delLibro("draw") : 0,
      activaciones: this.numero("SELECT COUNT(*) AS n FROM altas WHERE estado = 'abierta' AND actualizada > ? AND actualizada > creada", desde),
    };
  }

  // ---------- ajustes ----------

  ajuste(clave: string): string | undefined {
    const f = this.filas("SELECT valor FROM ajustes WHERE clave = ?", clave)[0];
    return f ? String(f.valor) : undefined;
  }

  fijarAjuste(clave: string, valor: string, ahora: number): void {
    this.sql.exec("INSERT OR REPLACE INTO ajustes (clave, valor, cambiado) VALUES (?, ?, ?)", clave, valor, ahora);
  }

  // ---------- limpieza y exportación ----------

  /** Borra lo viejo. Se llama al escribir, no hace falta una alarma aparte. */
  purgar(ahora: number): void {
    this.sql.exec("DELETE FROM uso WHERE creado < ? AND estado NOT IN ('reservado','enviado')", ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM reserva WHERE creado < ?", ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM devoluciones WHERE ms < ?", ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM devoluciones_pendientes WHERE ms < ?", ahora - PURGA_USO_MS);
    if (!this.sinSorteosDevueltos) this.sql.exec("DELETE FROM sorteos_devueltos WHERE ms < ?", ahora - PURGA_USO_MS);
    // Los sorteos que reservó el servicio, con la misma ventana que `uso` y `reserva`: de ahí sale el repetido del camino completo.
    if (!this.sinSorteosConocidos) this.sql.exec("DELETE FROM sorteos_conocidos WHERE ms < ?", ahora - PURGA_USO_MS);
    this.sql.exec("DELETE FROM cuentas WHERE mes < ?", mesUtc(ahora - 400 * DIA_MS));
    // Lo del libro no se purga: es el registro de a quién se le dio acceso.
    this.sql.exec("DELETE FROM cuenta_app WHERE visto < ? AND permanente = 0", ahora - 400 * DIA_MS);
  }

  /**
   * Todo lo que hay, para el exporte semanal (con la clave de administración). Con `conAltas` (el portero de mainnet),
   * también las tablas de las altas: huellas de cupones, canjes, altas, derechos, las inscripciones de campaña devueltas,
   * consumos, sellos, órdenes y pagos.
   */
  exportar(conAltas = false): Record<string, Array<Record<string, unknown>>> {
    return {
      uso: this.filas("SELECT * FROM uso ORDER BY creado"),
      cuentas: this.filas("SELECT * FROM cuentas ORDER BY mes, cuenta"),
      reserva: this.filas("SELECT * FROM reserva ORDER BY creado"),
      ajustes: this.filas("SELECT * FROM ajustes ORDER BY clave"),
      cuenta_app: this.filas("SELECT * FROM cuenta_app ORDER BY cuenta"),
      ...(conAltas
        ? {
            cupones: this.filas("SELECT * FROM cupones ORDER BY creado, huella"),
            canjes: this.filas("SELECT * FROM canjes ORDER BY creado"),
            altas: this.filas("SELECT * FROM altas ORDER BY creada"),
            derechos: this.filas("SELECT * FROM derechos ORDER BY id"),
            // Las inscripciones de campaña que Tinkazo devolvió (`devolverOrganizadora`): lo que decide que un evento no vuelva a dar acceso.
            campanas_devueltas: this.filas("SELECT * FROM campanas_devueltas ORDER BY ms, evento"),
            consumos: this.filas("SELECT * FROM consumos ORDER BY hash, derecho"),
            // Los sellos que entraron tarde y se devolvieron (`devolverSelloTardio`): van con los consumos que devolvieron.
            devoluciones: this.filas("SELECT * FROM devoluciones ORDER BY ms, hash"),
            // Los que no se devolvieron solos: los que la alarma vuelve a probar y los que hay que devolver a mano.
            devoluciones_pendientes: this.filas("SELECT * FROM devoluciones_pendientes ORDER BY ms, hash"),
            // Los sorteos que ya se devolvieron una vez, con la huella de su lista.
            sorteos_devueltos: this.sinSorteosDevueltos ? [] : this.filas("SELECT * FROM sorteos_devueltos ORDER BY ms, cuenta"),
            // Los sorteos cuyo `draw` reservó el servicio, con la hora: los que reconoce en el acto con la sorteadora tomada.
            sorteos_conocidos: this.sinSorteosConocidos ? [] : this.filas("SELECT * FROM sorteos_conocidos ORDER BY ms, sorteo"),
            sellos_portero: this.filas("SELECT * FROM sellos_portero ORDER BY ms"),
            ordenes: this.filas("SELECT * FROM ordenes ORDER BY creada"),
            pagos: this.filas("SELECT * FROM pagos ORDER BY ms"),
            pagos_sueltos: this.filas("SELECT * FROM pagos_sueltos ORDER BY ms"),
            compras_qr: this.filas("SELECT * FROM compras_qr ORDER BY id"),
            compras_qr_ordenes: this.filas("SELECT * FROM compras_qr_ordenes ORDER BY compra, orden"),
            compras_piloto: this.filas("SELECT * FROM compras_piloto ORDER BY creada, cuenta"),
            compras_anulaciones: this.filas("SELECT * FROM compras_anulaciones ORDER BY id"),
            compras_avisos: this.filas("SELECT * FROM compras_avisos ORDER BY id"),
          }
        : {}),
    };
  }

  /**
   * Las sumas del día móvil, sin ninguna cuenta. `devueltos24h` son los sellos que entraron tarde y se devolvieron: siguen
   * en `sellos24h` (la red los cobró) y su comisión en `gasto24h`. `porDevolver24h`: los del último día que no se
   * devolvieron solos y quedan para devolver a mano (un tope o una falla que nunca se pudo probar).
   */
  resumen(ahora: number): { gasto24h: number; sellos24h: number; sorteos24h: number; reservadoParaSorteos: number; enElAire: number; devueltos24h: number; porDevolver24h: number } {
    const n = (m: Metodo) => this.numero(`SELECT COUNT(*) AS n FROM uso WHERE creado > ? AND metodo = ? AND estado IN ${ESTADOS_QUE_GASTAN}`, ahora - DIA_MS, m);
    return {
      gasto24h: this.gastoDeLaVentana(ahora),
      sellos24h: n("seal"),
      sorteos24h: n("draw"),
      reservadoParaSorteos: this.reservadoParaSorteos(ahora),
      enElAire: this.enElAire(),
      devueltos24h: this.numero("SELECT COUNT(*) AS n FROM devoluciones WHERE ms > ?", ahora - DIA_MS),
      porDevolver24h: this.numero("SELECT COUNT(*) AS n FROM devoluciones_pendientes WHERE motivo <> 'sin-datos' AND ms > ?", ahora - DIA_MS),
    };
  }
}
