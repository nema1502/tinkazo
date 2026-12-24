/**
 * Lo que se guarda del cobro con el QR de un banco (#775): una fila en `qr_pagos` por cada QR que se pidió y cómo terminó. De quien
 * paga no se guarda nada: ni su nombre, ni su banco, ni su número de cuenta.
 *
 * La compra es una orden de siempre (`ordenes`) que nace con `metodo` `qr-bs` y sin pagar. Con eso queda afuera de todo lo que mira
 * las órdenes en dólares (la abierta, las que se reemplazan, la lectura de los pagos): nadie la cierra mientras alguien está pagando
 * su QR. Se entrega con `Cobros.marcarPagadaAMano`, como las que se marcan a mano. Una compra puede tener varios QR.
 *
 * `como` dice cómo terminó un pago, una sola vez:
 *  - `bien`: dio su evento.
 *  - `repetido`: la compra ya estaba pagada, por otro QR o de otra forma.
 *  - `tarde`: la compra ya estaba cerrada.
 *  - `otro-monto`: llegó otro monto u otra moneda, o el servicio dijo que se pagó sin decir cuánto o de qué compra.
 * Con `pagado` y sin `como`, el pago está confirmado y falta entregarlo (el tope del día, o una falla): la alarma vuelve.
 * `resuelto` es lo que hizo después una persona: `dado` o `devuelto`.
 *
 * La tabla nace la primera vez que el objeto arranca con el QR prendido. Apagado y sin haberse usado, no existe.
 */
import type { Producto } from "../config";
import { type Cobros, ORDEN_VIVE_MS, ordenAlAzar } from "../cobros";
import type { Cupos, Sql } from "../cupos";
import type { EstadoDelCobro } from "./servicio-qr";

const TABLAS = [
  [
    "CREATE TABLE IF NOT EXISTS qr_pagos (pedido TEXT PRIMARY KEY, orden TEXT NOT NULL, checkout TEXT, estado_url TEXT, centavos INTEGER NOT NULL,",
    "creado INTEGER NOT NULL, vence INTEGER, qr TEXT, estado TEXT NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, mirado INTEGER, fallas INTEGER NOT NULL DEFAULT 0,",
    "proxima INTEGER, pagado INTEGER, recibido INTEGER, como TEXT, resuelto TEXT, ref TEXT, hecho INTEGER, avisado INTEGER NOT NULL DEFAULT 0)",
  ].join(" "),
  "CREATE UNIQUE INDEX IF NOT EXISTS qr_pagos_checkout ON qr_pagos (checkout) WHERE checkout IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS qr_pagos_orden ON qr_pagos (orden)",
  "CREATE INDEX IF NOT EXISTS qr_pagos_proxima ON qr_pagos (proxima) WHERE proxima IS NOT NULL",
];

export type Como = "bien" | "repetido" | "tarde" | "otro-monto";
/** `creando`: se pidió y todavía no se sabe si el servicio lo creó. Nadie vio ese QR. */
export type EstadoDeFila = EstadoDelCobro | "creando";

export interface FilaQr {
  pedido: string;
  orden: string;
  checkout: string | null;
  estadoUrl: string | null;
  centavos: number;
  /** Cuándo se pidió por última vez sin haberse mostrado: de acá salen los repasos, el aviso a quien opera y el tope por hora. */
  creado: number;
  vence: number | null;
  qr: string | null;
  estado: EstadoDeFila;
  intentos: number;
  /** La última vez que se preguntó, con o sin respuesta. */
  mirado: number | null;
  /** Cuántas preguntas seguidas no se pudieron leer. */
  fallas: number;
  proxima: number | null;
  pagado: number | null;
  recibido: number | null;
  como: Como | null;
  resuelto: "dado" | "devuelto" | null;
  ref: string | null;
}

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;
/** Cuándo se pregunta de fondo por un QR, desde que se mostró. Después, una vez por día. */
export const PASOS_MS = [MINUTO, 5 * MINUTO, 15 * MINUTO, 60 * MINUTO] as const;
/** Hasta cuándo se pregunta por un QR del que nunca se supo cómo terminó. Después queda en la lista de administración. */
export const REPASO_MAXIMO_MS = 30 * DIA;

const TERMINADOS: ReadonlySet<EstadoDeFila> = new Set(["expired", "failed", "cancelled"]);
/** Si el servicio ya dijo que ese QR terminó sin pagarse. Igual se vuelve a mirar hasta el día siguiente. */
export const terminado = (f: Pick<FilaQr, "estado">): boolean => TERMINADOS.has(f.estado);

/** Cuándo toca volver a preguntar por un QR sin pagar que se pudo leer, o null si ya no hace falta. */
export function proximoPaso(f: Pick<FilaQr, "creado" | "estado">, ahora: number): number | null {
  for (const paso of PASOS_MS) if (f.creado + paso > ahora) return f.creado + paso;
  const dias = Math.floor((ahora - f.creado) / DIA);
  if (dias >= 1 && terminado(f)) return null;
  return ahora - f.creado >= REPASO_MAXIMO_MS ? null : f.creado + (dias + 1) * DIA;
}

const numero = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x));
const cadena = (x: unknown): string | null => (x === null || x === undefined ? null : String(x));

function fila(f: Record<string, unknown>): FilaQr {
  return {
    pedido: String(f.pedido),
    orden: String(f.orden),
    checkout: cadena(f.checkout),
    estadoUrl: cadena(f.estado_url),
    centavos: Number(f.centavos),
    creado: Number(f.creado),
    vence: numero(f.vence),
    qr: cadena(f.qr),
    estado: String(f.estado) as EstadoDeFila,
    intentos: Number(f.intentos),
    mirado: numero(f.mirado),
    fallas: Number(f.fallas),
    proxima: numero(f.proxima),
    pagado: numero(f.pagado),
    recibido: numero(f.recibido),
    como: cadena(f.como) as Como | null,
    resuelto: cadena(f.resuelto) as FilaQr["resuelto"],
    ref: cadena(f.ref),
  };
}

/** Si la tabla existe. Nunca lanza. */
export function hayTablaQr(sql: Sql): boolean {
  try {
    return sql.exec("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'qr_pagos'").toArray().length > 0;
  } catch {
    return false;
  }
}

/** La tabla para el exporte, solo si existe y tiene algo. Sin la imagen del QR. Nunca lanza: el exporte es el respaldo de todo lo demás. */
export function exportarQr(sql: Sql): Record<string, Array<Record<string, unknown>>> {
  if (!hayTablaQr(sql)) return {};
  try {
    const filas = sql.exec("SELECT * FROM qr_pagos ORDER BY creado, pedido").toArray();
    return filas.length ? { qr_pagos: filas.map(({ qr: _imagen, ...resto }) => resto) } : {};
  } catch {
    return {};
  }
}

/** Lo que pide la mano de alguien: un pago que no dio su evento, o un QR del que no se sabe cómo terminó un día después. */
const POR_RESOLVER = "(pagado IS NOT NULL AND resuelto IS NULL AND (como IS NULL OR como <> 'bien'))";
const SIN_SABER = "(pagado IS NULL AND checkout IS NOT NULL AND estado IN ('pending','processing') AND creado < ?)";

export class LibroQr {
  constructor(
    private readonly sql: Sql,
    private readonly cupos: Cupos,
    private readonly cobros: Cobros,
    private readonly idAlAzar: () => string = ordenAlAzar,
  ) {}

  /** Crea la tabla si falta. Lo que lance lo ataja quien arma el objeto. */
  crearTablas(): void {
    for (const q of TABLAS) this.sql.exec(q);
  }

  private filas(consulta: string, ...enlaces: unknown[]): FilaQr[] {
    return this.sql.exec(consulta, ...enlaces).toArray().map(fila);
  }

  private cuenta(consulta: string, ...enlaces: unknown[]): number {
    return Number(this.sql.exec(consulta, ...enlaces).toArray()[0]?.n ?? 0);
  }

  leer(pedido: string): FilaQr | null {
    return this.filas("SELECT * FROM qr_pagos WHERE pedido = ?", pedido)[0] ?? null;
  }

  porCheckout(checkout: string): FilaQr | null {
    return this.filas("SELECT * FROM qr_pagos WHERE checkout = ?", checkout)[0] ?? null;
  }

  /** Los QR de una compra, del más viejo al más nuevo. */
  deLaCompra(orden: string): FilaQr[] {
    return this.filas("SELECT * FROM qr_pagos WHERE orden = ? ORDER BY creado, rowid", orden);
  }

  /** La compra sin pagar y sin vencer de una persona para un producto, o null. */
  compraAbierta(usuario: string, producto: string, ahora: number): string | null {
    const f = this.sql
      .exec("SELECT id FROM ordenes WHERE usuario = ? AND producto = ? AND metodo = 'qr-bs' AND pagada IS NULL AND vence > ? AND id IN (SELECT orden FROM qr_pagos) ORDER BY creada DESC LIMIT 1", usuario, producto, ahora)
      .toArray()[0];
    return f ? String(f.id) : null;
  }

  /** Una orden nueva para el QR, con lo que se vende hoy. Sin abrir transacción. */
  nuevaOrden(p: { usuario: string; producto: Pick<Producto, "id" | "monto" | "sorteos" | "dias"> }, ahora: number): string {
    for (let i = 0; i < 8; i++) {
      const id = this.idAlAzar();
      if (this.cobros.orden(id)) continue;
      this.sql.exec(
        "INSERT INTO ordenes (id, usuario, producto, monto, sorteos, dias, creada, vence, pagada, metodo, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'qr-bs', NULL)",
        id,
        p.usuario,
        p.producto.id,
        p.producto.monto,
        p.producto.sorteos,
        p.producto.dias,
        ahora,
        ahora + ORDEN_VIVE_MS,
      );
      return id;
    }
    throw new Error("orden-id");
  }

  /**
   * El próximo QR de una compra, anotado antes de pedirlo: si la respuesta se pierde, se repite con el mismo `pedido` y el servicio
   * devuelve el mismo cobro. Sin `orden`, abre la compra. El monto de una compra es siempre el de su primer QR.
   */
  anotar(p: { orden: string | null; usuario: string; producto: Producto; centavos: number }, ahora: number): FilaQr {
    return this.cupos.transaccion(() => {
      const orden = p.orden ?? this.nuevaOrden(p, ahora);
      const previos = this.deLaCompra(orden);
      const ultimo = previos.at(-1);
      // Uno que se pidió y nunca se mostró se pide otra vez igual.
      if (ultimo && ultimo.qr === null && !terminado(ultimo) && ultimo.pagado === null && (ultimo.vence === null || ultimo.vence > ahora)) {
        // La hora es la de ahora: el intento que falló pudo ser hace días, y nadie tenía ese QR para pagarlo.
        this.sql.exec("UPDATE qr_pagos SET intentos = intentos + 1, creado = ? WHERE pedido = ?", ahora, ultimo.pedido);
        return this.leer(ultimo.pedido) as FilaQr;
      }
      const pedido = `${orden}-${previos.length + 1}`;
      this.sql.exec("INSERT INTO qr_pagos (pedido, orden, centavos, creado, estado, intentos) VALUES (?, ?, ?, ?, 'creando', 1)", pedido, orden, previos[0]?.centavos ?? p.centavos, ahora);
      return this.leer(pedido) as FilaQr;
    });
  }

  /** El servicio creó el cobro. Falso si ese `checkout` ya es de otro QR: entonces no se escribe nada. */
  abrir(pedido: string, c: { checkout: string; estadoUrl: string; vence: number; qr: string | null; estado: EstadoDelCobro }, ahora: number): boolean {
    const otro = this.porCheckout(c.checkout);
    if (otro && otro.pedido !== pedido) return false;
    // Que se pagó lo dice solo la lectura del estado: hasta entonces, en camino.
    const estado = c.estado === "completed" ? "processing" : c.estado;
    this.sql.exec(
      "UPDATE qr_pagos SET checkout = ?, estado_url = ?, vence = ?, qr = ?, estado = ?, proxima = COALESCE(proxima, ?) WHERE pedido = ? AND pagado IS NULL",
      c.checkout,
      c.estadoUrl,
      c.vence,
      c.qr,
      estado,
      ahora + PASOS_MS[0],
      pedido,
    );
    return true;
  }

  /** El servicio no lo quiso o no contestó: ese intento no le cuenta a la persona, que no tiene la culpa. */
  descontar(pedido: string): void {
    this.sql.exec("UPDATE qr_pagos SET intentos = MAX(0, intentos - 1) WHERE pedido = ?", pedido);
  }

  /** Lo que dijo el servicio de un QR sin pagar. */
  anotarEstado(pedido: string, estado: EstadoDelCobro, ahora: number): void {
    this.sql.exec("UPDATE qr_pagos SET estado = ?, mirado = ?, fallas = 0 WHERE pedido = ? AND pagado IS NULL", estado, ahora, pedido);
  }

  anotarFalla(pedido: string, ahora: number): void {
    this.sql.exec("UPDATE qr_pagos SET mirado = ?, fallas = fallas + 1 WHERE pedido = ? AND pagado IS NULL", ahora, pedido);
  }

  fijarProxima(pedido: string, proxima: number | null): void {
    this.sql.exec("UPDATE qr_pagos SET proxima = ? WHERE pedido = ?", proxima, pedido);
  }

  /**
   * El pago está confirmado. Se anota antes de entregar: si lo que sigue falla, queda a la vista y la alarma vuelve. Si ya se había
   * avisado que no se sabía cómo terminó, esto es otra noticia: se avisa de nuevo.
   */
  anotarPago(pedido: string, recibido: number | null, vuelve: number, ahora: number): void {
    this.sql.exec("UPDATE qr_pagos SET estado = 'completed', pagado = ?, recibido = ?, mirado = ?, fallas = 0, qr = NULL, avisado = 0, proxima = ? WHERE pedido = ? AND pagado IS NULL", ahora, recibido, ahora, vuelve, pedido);
  }

  /** Cómo terminó. El que estaba por entregar y al final no dio su evento también se avisa de nuevo. */
  terminar(pedido: string, como: Como): void {
    this.sql.exec("UPDATE qr_pagos SET como = ?, proxima = NULL, avisado = 0 WHERE pedido = ? AND como IS NULL", como, pedido);
  }

  resolver(pedido: string, que: "dado" | "devuelto", ref: string, ahora: number): void {
    this.sql.exec("UPDATE qr_pagos SET resuelto = ?, ref = ?, hecho = ?, proxima = NULL WHERE pedido = ? AND resuelto IS NULL", que, ref, ahora, pedido);
  }

  /**
   * Quita el evento que dio una compra, si nadie usó nada de él: lo que queda vale cero y vence ahora. Devuelve cuántos sorteos se
   * habían usado (y entonces no toca nada), o null si la compra no dio ninguno.
   */
  quitarEvento(orden: string, ahora: number): number | null {
    const filas = this.sql.exec("SELECT id, usados FROM derechos WHERE ref = ? OR ref = ?", `orden:${orden}`, `orden:${orden}:qr-bs`).toArray();
    if (!filas.length) return null;
    const usados = filas.reduce((a, f) => a + Number(f.usados), 0);
    if (usados === 0) for (const f of filas) this.sql.exec("UPDATE derechos SET sorteos = 0, vence = MIN(vence, ?) WHERE id = ? AND usados = 0", ahora, Number(f.id));
    return usados;
  }

  // ---------- los topes ----------

  /** Cuántos QR pidió una persona desde `desde`, y cuándo se suelta el primero de esos lugares. */
  pedidosDe(usuario: string, desde: number): { cuantos: number; primero: number | null } {
    const f = this.sql.exec("SELECT COALESCE(SUM(q.intentos), 0) AS n, MIN(q.creado) AS primero FROM qr_pagos q JOIN ordenes o ON o.id = q.orden WHERE o.usuario = ? AND q.creado > ?", usuario, desde).toArray()[0];
    return { cuantos: Number(f?.n ?? 0), primero: numero(f?.primero) };
  }

  /**
   * Los sorteos de las compras que alguien está pagando ahora, o que ya pagó y falta entregar. Un QR a la vista no cuenta: pedirlo es
   * gratis, y con unos pocos cualquiera le cerraría la venta a los demás. Uno en camino cuenta una hora: puede no terminar nunca.
   */
  sorteosEnCamino(ahora: number): number {
    return this.cuenta(
      "SELECT COALESCE(SUM(sorteos), 0) AS n FROM ordenes WHERE pagada IS NULL AND metodo = 'qr-bs' AND id IN (SELECT orden FROM qr_pagos WHERE (pagado IS NULL AND estado = 'processing' AND creado > ?) OR (pagado IS NOT NULL AND como IS NULL AND resuelto IS NULL))",
      ahora - 60 * MINUTO,
    );
  }

  // ---------- el repaso ----------

  /** Los que toca mirar o entregar, primero lo que ya se pagó. */
  tocan(ahora: number, cuantos: number): FilaQr[] {
    return this.filas("SELECT * FROM qr_pagos WHERE proxima <= ? ORDER BY pagado IS NULL, proxima, pedido LIMIT ?", ahora, cuantos);
  }

  proxima(): number | null {
    return numero(this.sql.exec("SELECT MIN(proxima) AS n FROM qr_pagos WHERE proxima IS NOT NULL").toArray()[0]?.n);
  }

  /** La imagen de un QR vencido no sirve para nada. */
  olvidarImagenes(ahora: number): void {
    this.sql.exec("UPDATE qr_pagos SET qr = NULL WHERE qr IS NOT NULL AND vence < ?", ahora - 60 * MINUTO);
  }

  // ---------- lo que ve quien opera ----------

  porResolver(limite = 200): FilaQr[] {
    return this.filas(`SELECT * FROM qr_pagos WHERE ${POR_RESOLVER} ORDER BY pagado, pedido LIMIT ?`, limite);
  }

  sinSaber(ahora: number, limite = 200): FilaQr[] {
    return this.filas(`SELECT * FROM qr_pagos WHERE ${SIN_SABER} ORDER BY creado, pedido LIMIT ?`, ahora - 60 * MINUTO, limite);
  }

  cuantosPorResolver(): number {
    return this.cuenta(`SELECT COUNT(*) AS n FROM qr_pagos WHERE ${POR_RESOLVER}`);
  }

  abiertos(): number {
    return this.cuenta("SELECT COUNT(*) AS n FROM qr_pagos WHERE pagado IS NULL AND checkout IS NOT NULL AND estado IN ('pending','processing')");
  }

  /** Los que todavía no se le avisaron a quien opera. */
  sinAvisar(ahora: number): FilaQr[] {
    return this.filas(`SELECT * FROM qr_pagos WHERE avisado = 0 AND (${POR_RESOLVER} OR ${SIN_SABER}) ORDER BY pedido LIMIT 200`, ahora - DIA);
  }

  /** Avisados tal como estaban: el que cambió mientras salía el correo queda para el que sigue. */
  marcarAvisados(filas: ReadonlyArray<Pick<FilaQr, "pedido" | "pagado" | "como">>): void {
    for (const f of filas) this.sql.exec("UPDATE qr_pagos SET avisado = 1 WHERE pedido = ? AND pagado IS ? AND como IS ?", f.pedido, f.pagado, f.como);
  }
}
