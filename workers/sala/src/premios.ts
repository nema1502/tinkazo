import type { LimiteDelPago } from "./pago-armado";
import type { LoQueDiceLaRed, PagoPorMirar } from "./pago-en-la-red";
import type { Ejecutar } from "./registro";

/**
 * Los premios en dólares de una campaña de personas (issue 584): a qué cuenta va cada uno y si ya salió. **Este archivo es el único
 * lugar que decide si un premio ya salió.** El panel pregunta acá justo antes de firmar, y sin un sí no se firma nada.
 *
 * Un premio está en uno de tres estados:
 *
 * - **libre**: no hay ningún pago armado para él. Es el único en que se puede mandar.
 * - **apartado**: hay un solo pago armado, con su huella, su destino y la ventana que lo armó. Pudo haber salido o no.
 * - **mandado**: ese pago salió. Es el final.
 *
 * Los pasos de un premio, cada uno de un estado a otro. Los cuatro primeros y `comprobar` llevan siempre la huella del pago (`tx`):
 *
 * | Paso        | De       | A       | Cuándo                                                                                        |
 * |-------------|----------|---------|-----------------------------------------------------------------------------------------------|
 * | `apartar`   | libre    | apartado| Justo antes de firmar, y solo si la cuenta de quien ganó sigue siendo la que vio la ventana     |
 * | `mandado`   | apartado | mandado | La billetera dijo que salió, o la red muestra ese mismo pago                                    |
 * | `soltar`    | apartado | libre   | Solo la ventana que lo apartó, cuando sabe que no se firmó nada o que ese pago ya no puede salir |
 * | `fallo`     | apartado | libre   | La red muestra que ese mismo pago entró y falló: no movió plata y ya no puede volver a entrar     |
 * | `comprobar` | apartado | mandado | La sala mira la red y ese pago entró bien                                                       |
 * | `comprobar` | apartado | libre   | La sala mira la red y ese pago entró y falló, o hay prueba de que no entró ni puede entrar nunca  |
 * | `comprobar` | apartado | libre   | Lo prueba un solo nodo y, además, quien organiza confirma que a quien ganó no le llegó           |
 * | `anotar`    | libre    | mandado | Quien organiza dice que ya lo pagó por fuera, con la huella de ese pago si se sabe cuál fue       |
 * | `anotar`    | apartado | mandado | Lo mismo, y solo cuando el pago apartado ya venció, con margen (`yaVencio`)                      |
 * | dejar       | libre    | libre   | Quien ganó deja su cuenta, o la cambia, con la llave de su celular, pocas veces seguidas          |
 * | `descartar` | libre    | libre   | Quien organiza saca la cuenta que está viendo. Quien ganó puede dejar otra                        |
 * | `codigo`    | cerrada  | abierta | Quien organiza escribe las cuatro cifras que le muestra quien ganó (solo si la campaña nació así)  |
 *
 * **El código abre el premio** (issue 848). En una campaña que nació con esa regla, cada premio empieza cerrado. Quien ganó tiene su código
 * en el celular, quien organiza no lo recibe de la sala: lo escribe, sin decir de quién es, y la sala contesta de qué puesto era. Con la
 * fila cerrada no se aparta ni se anota nada (`falta-codigo`). Abrir una fila se guarda y no se deshace: cambiar la cuenta después no la
 * cierra, porque quien está adelante es la misma persona. Los códigos mal escritos los cuenta la sala: a los cinco seguidos no se prueba
 * ninguno por un minuto, ni desde otra pestaña ni el código bueno. La regla se decide al crear la sala. Apagar la variable la frena también
 * en las que ya nacieron, que terminan con el camino de siempre: `conCodigo` es lo que vale en ese momento, y lo dice la sala.
 *
 * La ventana se dice con `quien`, un valor al azar que solo ella tiene: dos ventanas pueden armar el mismo pago en el mismo segundo,
 * con la misma huella, y la que no firma no puede soltar el de la que sí.
 *
 * **Soltar con prueba** (issue 804). Si se cierra la página entre apartar y mandar, el pago nunca sale. Que haya pasado un rato no lo
 * prueba, y que la red no lo muestre tampoco: el nodo puede estar atrasado o no guardar esos bloques. Sí lo prueban las dos cosas
 * juntas: la red ya cerró un bloque posterior a la hora límite del pago, y ese pago no está en ninguno. Un pago así no entra nunca más,
 * y mandar otro no paga dos veces. La regla completa, con dos nodos que tienen que decir lo mismo, está en `pago-en-la-red.ts`. Si lo
 * prueba uno solo, porque el otro no contesta, falta alguien más que lo diga: quien organiza, que se fija con quien ganó y lo confirma. Sin
 * eso, un servidor caído dejaría el premio en camino hasta que vuelva. Confirmar sin que ningún nodo lo pruebe no suelta nada.
 *
 * Para tener esa hora límite, el panel manda el pago armado al apartar (`pago-armado.ts`). De uno que se apartó solo con su huella, como
 * hace un panel de antes, se puede saber si entró, pero no que ya no puede: ese no se suelta nunca. Tampoco se puede anotar enseguida como
 * pagado por fuera, porque el reloj del aparato que lo armó pudo estar adelantado y ese pago seguir vivo. A la hora (`SIN_HORA_LIMITE_MS`)
 * sí. La hora límite se guarda con la huella de su pago (`limite_tx`) y vale solo para él: si se vuelve por un rato a una sala de antes,
 * que no la conoce, esa aparta otro pago sin tocarla.
 *
 * Mirar la red tarda, y la sala no espera: el Worker pregunta y vuelve con la respuesta. Al volver se lee la fila de nuevo y se escribe
 * solo si sigue apartada para ese mismo pago. Lo que dice la red de un pago no cambia más, así que una respuesta que llega tarde es
 * cierta o es de otro pago, y entonces no toca nada.
 *
 * Lo que no existe, a propósito: mandar otra vez, soltar porque pasó un rato y soltar solo porque la red no muestra el pago. Con
 * cualquier duda el premio queda apartado y nadie lo paga desde la página, que dice cómo comprobarlo.
 *
 * Un pago es de un solo premio: el que ya está anotado en uno no se aparta para otro. Sin eso, un mismo pago daría por mandados a dos y
 * a una persona no le llegaría el suyo.
 *
 * Y se aparta un premio por vez: mientras el pago de otro todavía puede entrar (`VIDA_DE_UN_PAGO_MS`) no se aparta ninguno más. Dos
 * aparatos con la misma cuenta arman sus pagos con la misma secuencia, la red acepta uno solo y el otro quedaría en camino hasta su hora.
 *
 * La sala solo sabe de los pagos que apartó. Uno hecho por fuera lo busca el panel antes de apartar (`src/stellar/pagos-mandados.ts`), y
 * si quien organiza dice que era este premio, se anota: queda mandado sin que salga nada.
 *
 * La cuenta de quien ganó se guarda con la hora y con cuatro letras al azar, nuevas en cada cambio. Las ve quien ganó en su celular y
 * quien organiza en la fila: si las dos dicen lo mismo, es la cuenta que se dejó desde ese celular. Con el premio apartado o mandado ya
 * no se cambia. Cada paso escribe la fila entera en una sola consulta.
 *
 * El objeto de la sala atiende de a un pedido y nada de esto espera: entre mirar y escribir no entra otro.
 */

/** La huella de un pago armado: 64 cifras hexadecimales en minúscula. */
export const ES_HUELLA_DE_PAGO = /^[0-9a-f]{64}$/;
/** El valor al azar de una ventana: 32 cifras hexadecimales en minúscula. */
export const ES_VENTANA = /^[0-9a-f]{32}$/;

/**
 * Lo más que un pago de premio puede tardar en entrar en la red: 300 segundos como mucho (`VIDA_MAXIMA_DEL_PAGO_S`, la billetera no
 * firma uno que viva más), y 60 más por un reloj corrido. Mientras tanto
 * no se aparta otro premio de la misma sala. Tampoco se aparta uno cuyo pago dice que vive más. No suelta nada: pasado ese rato, el premio
 * apartado sigue apartado.
 */
export const VIDA_DE_UN_PAGO_MS = 360_000;

/**
 * Cuánto se espera después de la hora límite de un pago para darlo por vencido. La hora de un bloque puede ir unos segundos atrás de la de
 * verdad, y el reloj de la sala no es el de la red: un pago que entró justo a su hora tiene que haberse podido ver.
 */
export const MARGEN_TRAS_EL_LIMITE_MS = 60_000;

/**
 * Lo que se espera con un pago que se apartó solo con su huella, sin saber su hora límite. La billetera lo manda apenas se aparta y no lo
 * guarda para después, así que en una hora ya se habría visto en la red, también con el reloj de ese aparato corrido.
 */
export const SIN_HORA_LIMITE_MS = 3_600_000;

/** Cuántas veces puede cambiar su cuenta quien ganó, por minuto y por hora. Dejar la misma otra vez no cuenta, y que la descarten las borra. */
export const CAMBIOS_POR_MINUTO = 3;
export const CAMBIOS_POR_HORA = 10;

/** Cuántos códigos mal escritos seguidos frenan, y por cuánto. */
export const CODIGOS_MAL_SEGUIDOS = 5;
export const FRENO_DE_LOS_CODIGOS_MS = 60_000;

/** Dieciséis letras que se leen y se dictan sin confundirse. Sin vocales, así cuatro nunca arman una palabra. */
const LETRAS = "BCDFGHJKLMPQRTXY";

/** Cuatro letras al azar para la cuenta que se acaba de dejar. */
export const letrasNuevas = (): string => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => LETRAS[b & 15]).join("");

/**
 * Lo más que se guarda por sala son sus ganadoras: una fila por cada una. `dejada` y `apartado` son horas (Unix, milisegundos). `origen`,
 * `secuencia` y `vence` (Unix, segundos) son del pago `limite_tx`, y una sala creada antes de la issue 804 no los tiene. `abierta` es la
 * hora en que se escribió el código de esa ganadora, solo en una campaña donde el código abre el premio. `comprobado` es 1 cuando la red ya
 * mostró el pago de un premio mandado (issue 848). Que quien organiza diga que lo pagó por fuera no alcanza: también se busca en la red.
 * `dicho` es lo último que el portero sabe de ese premio (`aviso-al-portero.ts`).
 */
export function crearTabla(sql: Ejecutar): void {
  sql(
    "CREATE TABLE IF NOT EXISTS campana_premios (linea TEXT PRIMARY KEY, cuenta TEXT, dejada INTEGER, letras TEXT, " +
      "estado TEXT, destino TEXT, tx TEXT UNIQUE, quien TEXT, apartado INTEGER, origen TEXT, secuencia TEXT, vence INTEGER, limite_tx TEXT, abierta INTEGER, comprobado INTEGER, dicho TEXT)",
  );
  const columnas = sql<{ name: string }>("PRAGMA table_info(campana_premios)").map((columna) => columna.name);
  for (const nueva of ["origen TEXT", "secuencia TEXT", "vence INTEGER", "limite_tx TEXT", "abierta INTEGER", "comprobado INTEGER", "dicho TEXT"]) {
    if (!columnas.includes(nueva.split(" ")[0] as string)) sql(`ALTER TABLE campana_premios ADD COLUMN ${nueva}`);
  }
  // Cuándo cambió su cuenta cada quien (Unix, milisegundos), en la última hora. En la sala y no en memoria: dormirse no lo borra.
  sql("CREATE TABLE IF NOT EXISTS campana_premios_cambios (linea TEXT NOT NULL, cuando INTEGER NOT NULL)");
}

/** Cómo va un premio. Sin `estado` está libre. */
export interface PremioGuardado {
  /** La cuenta que dejó quien ganó, cuándo la dejó (Unix, milisegundos) y sus cuatro letras. */
  cuenta?: string;
  dejada?: number;
  letras?: string;
  estado?: "apartado" | "mandado";
  /** A qué cuenta va el pago armado, y su huella. Solo apartado o mandado, y uno que se anotó sin saber cuál fue no los tiene. */
  destino?: string;
  tx?: string;
}

interface Fila extends Record<string, string | number | null> {
  cuenta: string | null;
  dejada: number | null;
  letras: string | null;
  estado: string | null;
  destino: string | null;
  tx: string | null;
  quien: string | null;
  apartado: number | null;
  origen: string | null;
  secuencia: string | null;
  vence: number | null;
  limite_tx: string | null;
  abierta: number | null;
}

const COLUMNAS = "cuenta, dejada, letras, estado, destino, tx, quien, apartado, origen, secuencia, vence, limite_tx, abierta";

/** Un dato suelto de la sala, o `null`. */
const datoDeLaSala = (sql: Ejecutar, k: string): string | null => sql<{ v: string }>("SELECT v FROM sala WHERE k = ?", k)[0]?.v ?? null;
const guardarDato = (sql: Ejecutar, k: string, v: number): void =>
  void sql("INSERT INTO sala (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, String(v));

/** La clave que deja una campaña que nació con la regla de que el código abre el premio. */
export const CLAVE_CODIGO_ABRE = "codigo_abre";
/** Si esta campaña nació con la regla de que el código de quien ganó abre su premio. Una sala sin la clave termina como siempre. */
export const elCodigoAbre = (sql: Ejecutar): boolean => datoDeLaSala(sql, CLAVE_CODIGO_ABRE) === "1";
/** Si ya se escribió el código de esa ganadora. */
export const estaAbierto = (sql: Ejecutar, linea: string): boolean => (filaDe(sql, linea)?.abierta ?? null) !== null;

/**
 * Quien organiza escribió un código. `codigos` son los de todas las ganadoras, en el orden de `lineas`, recién calculados: acá no se
 * guardan ni se devuelven. Contesta el puesto que abrió (o que ya estaba abierto), que no es de nadie, o cuántos segundos falta para
 * poder probar otro.
 */
export function abrirConCodigo(sql: Ejecutar, lineas: readonly string[], codigos: readonly string[], codigo: string, ahora: number): { puesto: number } | "codigo-no-es" | { esperaS: number } {
  const espera = (hasta: number): { esperaS: number } => ({ esperaS: Math.max(1, Math.ceil((hasta - ahora) / 1000)) });
  const frenado = Number(datoDeLaSala(sql, "codigo_frena") ?? 0);
  if (ahora < frenado) return espera(frenado);
  const puesto = codigos.indexOf(codigo);
  const linea = lineas[puesto];
  if (linea === undefined) {
    const seguidos = Number(datoDeLaSala(sql, "codigo_fallos") ?? 0) + 1;
    const frena = seguidos >= CODIGOS_MAL_SEGUIDOS;
    guardarDato(sql, "codigo_fallos", frena ? 0 : seguidos);
    if (!frena) return "codigo-no-es";
    guardarDato(sql, "codigo_frena", ahora + FRENO_DE_LOS_CODIGOS_MS);
    return espera(ahora + FRENO_DE_LOS_CODIGOS_MS);
  }
  // Repetir el de una fila abierta contesta lo mismo y no pone en cero los fallos: si no, uno conocido dejaría probar sin freno.
  if (!estaAbierto(sql, linea)) {
    sql("INSERT INTO campana_premios (linea, abierta) VALUES (?, ?) ON CONFLICT(linea) DO UPDATE SET abierta = excluded.abierta", linea, ahora);
    guardarDato(sql, "codigo_fallos", 0);
  }
  return { puesto };
}

function filaDe(sql: Ejecutar, linea: string): Fila | undefined {
  crearTabla(sql);
  return sql<Fila>(`SELECT ${COLUMNAS} FROM campana_premios WHERE linea = ?`, linea)[0];
}

/** Cómo va el premio de esa ganadora. */
export const premioDe = (sql: Ejecutar, linea: string): PremioGuardado => premioDeLaFila(filaDe(sql, linea));

function premioDeLaFila(f: Fila | undefined): PremioGuardado {
  const p: PremioGuardado = {};
  if (f?.cuenta) {
    p.cuenta = f.cuenta;
    if (f.dejada !== null) p.dejada = f.dejada;
    if (f.letras) p.letras = f.letras;
  }
  // Un estado que no se entiende no es un premio libre: con la duda, nadie lo manda.
  if (f?.estado) {
    p.estado = f.estado === "mandado" ? "mandado" : "apartado";
    if (f.destino) p.destino = f.destino;
    if (f.tx) p.tx = f.tx;
  }
  return p;
}

/**
 * Si el pago apartado ya venció: pasó su hora límite, con margen, o una hora entera si se apartó solo con su huella. No dice si entró, y no
 * suelta nada.
 */
function yaVencio(f: Fila, ahora: number): boolean {
  if (f.estado !== "apartado" || f.tx === null) return false;
  if (f.limite_tx === f.tx && f.vence !== null) return ahora >= f.vence * 1000 + MARGEN_TRAS_EL_LIMITE_MS;
  return f.apartado !== null && ahora - f.apartado >= SIN_HORA_LIMITE_MS;
}

/**
 * Los premios de esas ganadoras como los ve quien organiza. Con `vencio` ya puede decir que lo pagó por otro lado, aunque siga en camino.
 * El panel los lee cada pocos segundos: salen todos de una sola lectura de la tabla. `abierta` va solo donde el código abre el premio.
 */
export function premiosParaElPanel(sql: Ejecutar, lineas: readonly string[], ahora: number, conCodigo = elCodigoAbre(sql)): (PremioGuardado & { vencio?: true; abierta?: boolean })[] {
  crearTabla(sql);
  const filas = new Map(sql<Fila & { linea: string }>(`SELECT linea, ${COLUMNAS} FROM campana_premios`).map((f) => [f.linea, f]));
  return lineas.map((linea) => {
    const f = filas.get(linea);
    return { ...premioDeLaFila(f), ...(f && yaVencio(f, ahora) ? { vencio: true as const } : {}), ...(conCodigo ? { abierta: (f?.abierta ?? null) !== null } : {}) };
  });
}

/** Cuánto le falta a quien ganó para poder cambiar su cuenta otra vez, en segundos. Cero si ya puede. */
function esperaParaCambiar(sql: Ejecutar, linea: string, ahora: number): number {
  sql("DELETE FROM campana_premios_cambios WHERE cuando <= ?", ahora - 3_600_000);
  const cambios = sql<{ cuando: number }>("SELECT cuando FROM campana_premios_cambios WHERE linea = ? ORDER BY cuando DESC", linea);
  // Con los últimos N adentro de la ventana, se puede de nuevo cuando sale el más viejo de esos N.
  const falta = (n: number, ventanaMs: number): number => (cambios[n - 1]?.cuando ?? -Infinity) + ventanaMs - ahora;
  return Math.ceil(Math.max(0, falta(CAMBIOS_POR_MINUTO, 60_000), falta(CAMBIOS_POR_HORA, 3_600_000)) / 1000);
}

/**
 * Quien ganó deja su cuenta, o la cambia por otra mientras el premio esté libre. La misma otra vez contesta que sí y no escribe nada:
 * sus letras siguen siendo las que ya vio. Con el premio apartado o mandado no escribe nunca: contesta que sí solo si va a esa misma
 * cuenta, y `en-camino` si va a otra, porque ahí decirle que sí sería mentira. Con muchos cambios seguidos tampoco escribe: contesta en
 * cuántos segundos se puede de nuevo.
 */
export function dejarCuenta(sql: Ejecutar, linea: string, cuenta: string, ahora: number, letras: string): "ok" | "en-camino" | { esperaS: number } {
  const f = filaDe(sql, linea);
  if (f?.estado) return f.destino === cuenta ? "ok" : "en-camino";
  if (f?.cuenta === cuenta) return "ok";
  const esperaS = esperaParaCambiar(sql, linea, ahora);
  if (esperaS > 0) return { esperaS };
  sql("INSERT INTO campana_premios_cambios (linea, cuando) VALUES (?, ?)", linea, ahora);
  sql(
    "INSERT INTO campana_premios (linea, cuenta, dejada, letras) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(linea) DO UPDATE SET cuenta = excluded.cuenta, dejada = excluded.dejada, letras = excluded.letras",
    linea,
    cuenta,
    ahora,
    letras,
  );
  return "ok";
}

/**
 * Quien organiza saca la cuenta que está viendo, con el premio libre. `cambio`: quien ganó dejó otra mientras tanto, y esa no se toca.
 * Sin ninguna cuenta contesta que sí: es un pedido repetido porque la respuesta se perdió. Sus cambios se cuentan de nuevo desde cero: se
 * le está pidiendo otra cuenta, y no tiene que esperar para dejarla.
 */
export function descartarCuenta(sql: Ejecutar, linea: string, cuenta: string): "ok" | "en-camino" | "mandado" | "cambio" {
  const f = filaDe(sql, linea);
  if (f?.estado) return f.estado === "mandado" ? "mandado" : "en-camino";
  if (!f?.cuenta) return "ok";
  if (f.cuenta !== cuenta) return "cambio";
  sql("UPDATE campana_premios SET cuenta = NULL, dejada = NULL, letras = NULL, dicho = NULL WHERE linea = ? AND estado IS NULL", linea);
  sql("DELETE FROM campana_premios_cambios WHERE linea = ?", linea);
  return "ok";
}

/** Por qué no se apartó un premio. */
export type NoSeAparto = "falta-codigo" | "en-camino" | "mandado" | "de-otro" | "cambio" | "ocupada" | "reloj";

/** Un pago armado: a qué cuenta va, su huella, la ventana que lo armó y la cuenta de quien ganó que esa ventana tenía a la vista. */
export interface PagoArmado {
  destino: string;
  tx: string;
  quien: string;
  /** `null` si la ventana no vio ninguna: quien organiza pegó una dirección. */
  cuenta: string | null;
  /** Lo que se leyó del pago armado, o `null` si la ventana mandó solo su huella: ese no se puede soltar con prueba. */
  limite: LimiteDelPago | null;
}

/**
 * Aparta el premio para el pago `tx`. Es lo único que deja firmar. El mismo pago otra vez, desde la misma ventana, contesta que sí: es un
 * pedido repetido porque la respuesta se perdió, y la red cobra una sola vez un mismo pago. Con cualquier otro, o desde otra
 * ventana, dice en qué estado está. Con el premio libre tampoco se aparta si:
 *
 * - `falta-codigo`: en esta campaña el código abre el premio, y el de quien ganó todavía no se escribió.
 * - `de-otro`: ese pago ya es el de otro premio.
 * - `cambio`: quien ganó dejó, cambió o ya no tiene la cuenta que la ventana mostraba. Hay que mirar la nueva.
 * - `ocupada`: el pago de otro premio de esta sala todavía puede entrar.
 * - `reloj`: la hora límite de ese pago ya pasó, o está más lejos de lo que vive un pago. El reloj del aparato que lo armó está corrido.
 */
export function apartarPremio(sql: Ejecutar, linea: string, p: PagoArmado, ahora: number, conCodigo = elCodigoAbre(sql)): "ok" | NoSeAparto {
  const f = filaDe(sql, linea);
  if (f?.estado) {
    if (f.estado === "mandado") return "mandado";
    return f.estado === "apartado" && f.tx === p.tx && f.destino === p.destino && f.quien === p.quien ? "ok" : "en-camino";
  }
  if (conCodigo && sigueCerrada(f)) return "falta-codigo";
  if (esDeOtro(sql, linea, p.tx)) return "de-otro";
  if ((f?.cuenta ?? null) !== p.cuenta) return "cambio";
  if (sql("SELECT linea FROM campana_premios WHERE estado = 'apartado' AND linea <> ? AND apartado > ?", linea, ahora - VIDA_DE_UN_PAGO_MS).length > 0) return "ocupada";
  const vive = p.limite === null ? null : p.limite.vence * 1000 - ahora;
  if (vive !== null && (vive <= 0 || vive > VIDA_DE_UN_PAGO_MS)) return "reloj";
  sql(
    "INSERT INTO campana_premios (linea, estado, destino, tx, quien, apartado, origen, secuencia, vence, limite_tx) VALUES (?, 'apartado', ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(linea) DO UPDATE SET estado = 'apartado', destino = excluded.destino, tx = excluded.tx, quien = excluded.quien, " +
      "apartado = excluded.apartado, origen = excluded.origen, secuencia = excluded.secuencia, vence = excluded.vence, limite_tx = excluded.limite_tx",
    linea,
    p.destino,
    p.tx,
    p.quien,
    ahora,
    p.limite?.origen ?? null,
    p.limite?.secuencia ?? null,
    p.limite?.vence ?? null,
    p.limite === null ? null : p.tx,
  );
  return "ok";
}

/** Si nadie escribió todavía el código de esa ganadora. */
const sigueCerrada = (f: Fila | undefined): boolean => (f?.abierta ?? null) === null;

/** Hasta cuándo puede entrar todavía algún pago apartado de esta sala, con su margen (Unix, milisegundos). Cero si no hay ninguno. */
export function hastaQueNoEntreNinguno(sql: Ejecutar): number {
  crearTabla(sql);
  const ultimo = sql<{ c: number | null }>("SELECT MAX(apartado) AS c FROM campana_premios WHERE estado = 'apartado'")[0]?.c ?? null;
  return ultimo === null ? 0 : ultimo + VIDA_DE_UN_PAGO_MS + MARGEN_TRAS_EL_LIMITE_MS;
}

/** Si ese pago ya está anotado en otro premio. */
const esDeOtro = (sql: Ejecutar, linea: string, tx: string): boolean => sql("SELECT linea FROM campana_premios WHERE tx = ? AND linea <> ?", tx, linea).length > 0;

/**
 * Quien organiza dice que este premio ya lo pagó por fuera: queda mandado sin que salga nada. `pago` es cuál fue, o `null` si no se sabe.
 * Lo mismo otra vez contesta que sí. Con el premio apartado, solo si el pago apartado ya venció (`yaVencio`): antes, lo que diga quien
 * organiza no lo frena y saldrían los dos. Queda sin comprobar: donde el premio espera a su persona, lo suyo se guarda hasta que la red
 * muestre ese pago o se cumplan los días. Si a quien ganó no le llegó, todavía puede mostrar que ganó.
 */
export function anotarPremio(sql: Ejecutar, linea: string, pago: { destino: string; tx: string } | null, ahora: number, conCodigo = elCodigoAbre(sql)): "ok" | "falta-codigo" | "en-camino" | "mandado" | "de-otro" {
  const f = filaDe(sql, linea);
  if (f?.estado === "mandado") return f.tx === (pago?.tx ?? null) ? "ok" : "mandado";
  if (f?.estado && !yaVencio(f, ahora)) return "en-camino";
  if (!f?.estado && conCodigo && sigueCerrada(f)) return "falta-codigo";
  if (pago !== null && esDeOtro(sql, linea, pago.tx)) return "de-otro";
  sql(
    "INSERT INTO campana_premios (linea, estado, destino, tx) VALUES (?, 'mandado', ?, ?) " +
      "ON CONFLICT(linea) DO UPDATE SET estado = 'mandado', destino = excluded.destino, tx = excluded.tx, comprobado = NULL, " +
      "quien = NULL, apartado = NULL, origen = NULL, secuencia = NULL, vence = NULL, limite_tx = NULL",
    linea,
    pago?.destino ?? null,
    pago?.tx ?? null,
  );
  return "ok";
}

/** El pago `tx` salió. `false` si ese premio no se apartó para ese pago: no se toca nada. `visto`: la red mostró un pago que la sala leyó antes de que saliera. */
export function premioMandado(sql: Ejecutar, linea: string, tx: string, visto = false): boolean {
  const f = filaDe(sql, linea);
  if (!f?.estado || f.tx !== tx) return false;
  sql(`UPDATE campana_premios SET estado = 'mandado'${visto ? ", comprobado = 1" : ""} WHERE linea = ? AND tx = ?`, linea, tx);
  return true;
}

function liberar(sql: Ejecutar, linea: string, tx: string): true {
  sql(
    "UPDATE campana_premios SET estado = NULL, destino = NULL, tx = NULL, quien = NULL, apartado = NULL, " +
      "origen = NULL, secuencia = NULL, vence = NULL, limite_tx = NULL WHERE linea = ? AND estado = 'apartado' AND tx = ?",
    linea,
    tx,
  );
  return true;
}

/**
 * El pago `tx` no salió ni puede salir, dicho por la ventana que lo apartó: el premio vuelve a estar libre. `false` si no estaba
 * apartado para ese pago o lo apartó otra ventana.
 */
export function soltarPremio(sql: Ejecutar, linea: string, tx: string, quien: string): boolean {
  const f = filaDe(sql, linea);
  return f?.estado === "apartado" && f.tx === tx && f.quien === quien && liberar(sql, linea, tx);
}

/** La red muestra que el pago `tx` entró y falló: el premio vuelve a estar libre. `false` si no estaba apartado para ese pago. */
export function premioQueFallo(sql: Ejecutar, linea: string, tx: string): boolean {
  const f = filaDe(sql, linea);
  return f?.estado === "apartado" && f.tx === tx && liberar(sql, linea, tx);
}

/**
 * Cómo quedó un premio después de comprobarlo. `distinto`: ya no está apartado para ese pago, y no se tocó nada. `mirando`: todavía no se
 * sabe nada nuevo, porque la red está contestando a otra pregunta por ese mismo premio. `confirmable`: un nodo ya probó que no salió, y para
 * soltarlo falta que quien organiza confirme que a quien ganó no le llegó.
 */
export type Comprobado = { como: "mandado" | "fallo" | "no-salio" | "distinto" } | { como: "en-camino"; en?: number; mirando?: true; confirmable?: true };

/** El pago por el que hay que preguntarle a la red, o cómo está el premio si no hace falta. */
export function porComprobar(sql: Ejecutar, linea: string, tx: string): PagoPorMirar | Comprobado {
  const f = filaDe(sql, linea);
  if (f?.tx !== tx) return { como: "distinto" };
  if (f.estado !== "apartado") return { como: f.estado === "mandado" ? "mandado" : "distinto" };
  const { origen, secuencia, vence, limite_tx } = f;
  return { tx, limite: limite_tx !== tx || origen === null || secuencia === null || vence === null ? null : { origen, secuencia, vence } };
}

/** Lo que tarda en verse en la red que pasó la hora límite, y cada cuánto se prueba después, en segundos. */
const DESPUES_DEL_LIMITE_S = 20;
const DE_NUEVO_S = 60;

/** Sigue en camino. `en` es en cuántos segundos conviene volver a probar, y sin la hora límite no se promete ninguno. */
export function sigueEnCamino(limite: LimiteDelPago | null, ahora: number): Extract<Comprobado, { como: "en-camino" }> {
  if (limite === null) return { como: "en-camino" };
  const falta = Math.ceil(limite.vence - ahora / 1000);
  return { como: "en-camino", en: falta > 0 ? falta + DESPUES_DEL_LIMITE_S : DE_NUEVO_S };
}

/**
 * Lo que la red dijo del pago `tx` pasa al premio. Entre preguntar y volver pasó tiempo: se lee la fila de nuevo y se escribe solo si sigue
 * apartada para ese mismo pago. Que no puede entrar nunca más pide además que la hora límite haya pasado en el reloj de la sala: es un
 * tercer testigo, por si los nodos dijeran una hora que no es.
 *
 * `confirma`: quien organiza dice que a quien ganó no le llegó. Cuenta solo si un nodo ya lo probó y el pago venció con su margen, y ese es
 * también el momento en que se le puede preguntar (`confirmable`): antes, lo normal es que el otro nodo lo diga en unos segundos.
 */
export function aplicarLoQueDijo(sql: Ejecutar, linea: string, tx: string, dijo: LoQueDiceLaRed, ahora: number, confirma = false): Comprobado {
  const f = filaDe(sql, linea);
  const p = porComprobar(sql, linea, tx);
  if ("como" in p) return p;
  // De uno que se apartó solo con su huella no se sabe todavía si era el de este premio: eso lo mira la sala después (`pagosSinComprobar`).
  if (dijo === "entro") return premioMandado(sql, linea, tx, p.limite !== null) ? { como: "mandado" } : { como: "distinto" };
  if (dijo === "fallo") return liberar(sql, linea, tx) && { como: "fallo" };
  if (dijo === "nunca" && p.limite !== null && ahora > p.limite.vence * 1000) return liberar(sql, linea, tx) && { como: "no-salio" };
  const confirmable = dijo === "uno-dice-nunca" && p.limite !== null && f !== undefined && yaVencio(f, ahora);
  if (confirmable && confirma) return liberar(sql, linea, tx) && { como: "no-salio" };
  return { ...sigueEnCamino(p.limite, ahora), ...(confirmable ? { confirmable } : {}) };
}
