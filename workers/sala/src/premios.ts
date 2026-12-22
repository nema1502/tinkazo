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
 * Los pasos de un premio, cada uno de un estado a otro. Los cuatro primeros llevan siempre la huella del pago (`tx`):
 *
 * | Paso        | De       | A       | Cuándo                                                                                        |
 * |-------------|----------|---------|-----------------------------------------------------------------------------------------------|
 * | `apartar`   | libre    | apartado| Justo antes de firmar, y solo si la cuenta de quien ganó sigue siendo la que vio la ventana     |
 * | `mandado`   | apartado | mandado | La billetera dijo que salió, o la red muestra ese mismo pago                                    |
 * | `soltar`    | apartado | libre   | Solo la ventana que lo apartó, cuando sabe que no se firmó nada o que ese pago ya no puede salir |
 * | `fallo`     | apartado | libre   | La red muestra que ese mismo pago entró y falló: no movió plata y ya no puede volver a entrar     |
 * | `anotar`    | libre    | mandado | Quien organiza dice que ya lo pagó por fuera, con la huella de ese pago si se sabe cuál fue       |
 * | dejar       | libre    | libre   | Quien ganó deja su cuenta, o la cambia, con la llave de su celular                                |
 * | `descartar` | libre    | libre   | Quien organiza saca la cuenta que está viendo. Quien ganó puede dejar otra                        |
 *
 * La ventana se dice con `quien`, un valor al azar que solo ella tiene: dos ventanas pueden armar el mismo pago en el mismo segundo,
 * con la misma huella, y la que no firma no puede soltar el de la que sí.
 *
 * Lo que no existe, a propósito: mandar otra vez, soltar porque pasó un rato y soltar porque la red no muestra el pago. Con
 * cualquier duda el premio queda apartado y nadie lo paga desde la página, que dice cómo comprobarlo.
 *
 * Un pago es de un solo premio: el que ya está anotado en uno no se aparta para otro. Sin eso, un mismo pago daría por mandados a dos y
 * a una persona no le llegaría el suyo.
 *
 * Y se aparta un premio por vez: mientras el pago de otro todavía puede entrar (`VIDA_DE_UN_PAGO_MS`) no se aparta ninguno más. Dos
 * aparatos con la misma cuenta arman sus pagos con la misma secuencia, la red acepta uno solo y el otro quedaría apartado para siempre.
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
 * no se aparta otro premio de la misma sala. No suelta nada: pasado ese rato, el premio apartado sigue apartado.
 */
export const VIDA_DE_UN_PAGO_MS = 360_000;

/** Dieciséis letras que se leen y se dictan sin confundirse. Sin vocales, así cuatro nunca arman una palabra. */
const LETRAS = "BCDFGHJKLMPQRTXY";

/** Cuatro letras al azar para la cuenta que se acaba de dejar. */
export const letrasNuevas = (): string => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => LETRAS[b & 15]).join("");

/** Lo más que se guarda por sala son sus ganadoras: una fila por cada una. `dejada` y `apartado` son horas (Unix, milisegundos). */
function crearTabla(sql: Ejecutar): void {
  sql(
    "CREATE TABLE IF NOT EXISTS campana_premios (linea TEXT PRIMARY KEY, cuenta TEXT, dejada INTEGER, letras TEXT, " +
      "estado TEXT, destino TEXT, tx TEXT UNIQUE, quien TEXT, apartado INTEGER)",
  );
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
}

function filaDe(sql: Ejecutar, linea: string): Fila | undefined {
  crearTabla(sql);
  return sql<Fila>("SELECT cuenta, dejada, letras, estado, destino, tx, quien FROM campana_premios WHERE linea = ?", linea)[0];
}

/** Cómo va el premio de esa ganadora. */
export function premioDe(sql: Ejecutar, linea: string): PremioGuardado {
  const f = filaDe(sql, linea);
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
 * Quien ganó deja su cuenta, o la cambia por otra mientras el premio esté libre. La misma otra vez contesta que sí y no escribe nada:
 * sus letras siguen siendo las que ya vio. Con el premio apartado o mandado no escribe nunca: contesta que sí solo si va a esa misma
 * cuenta, y `en-camino` si va a otra, porque ahí decirle que sí sería mentira.
 */
export function dejarCuenta(sql: Ejecutar, linea: string, cuenta: string, ahora: number, letras: string): "ok" | "en-camino" {
  const f = filaDe(sql, linea);
  if (f?.estado) return f.destino === cuenta ? "ok" : "en-camino";
  if (f?.cuenta === cuenta) return "ok";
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
 * Sin ninguna cuenta contesta que sí: es un pedido repetido porque la respuesta se perdió.
 */
export function descartarCuenta(sql: Ejecutar, linea: string, cuenta: string): "ok" | "en-camino" | "mandado" | "cambio" {
  const f = filaDe(sql, linea);
  if (f?.estado) return f.estado === "mandado" ? "mandado" : "en-camino";
  if (!f?.cuenta) return "ok";
  if (f.cuenta !== cuenta) return "cambio";
  sql("UPDATE campana_premios SET cuenta = NULL, dejada = NULL, letras = NULL WHERE linea = ? AND estado IS NULL", linea);
  return "ok";
}

/** Por qué no se apartó un premio. */
export type NoSeAparto = "en-camino" | "mandado" | "de-otro" | "cambio" | "ocupada";

/** Un pago armado: a qué cuenta va, su huella, la ventana que lo armó y la cuenta de quien ganó que esa ventana tenía a la vista. */
export interface PagoArmado {
  destino: string;
  tx: string;
  quien: string;
  /** `null` si la ventana no vio ninguna: quien organiza pegó una dirección. */
  cuenta: string | null;
}

/**
 * Aparta el premio para el pago `tx`. Es lo único que deja firmar. El mismo pago otra vez, desde la misma ventana, contesta que sí: es un
 * pedido repetido porque la respuesta se perdió, y la red cobra una sola vez un mismo pago. Con cualquier otro, o desde otra
 * ventana, dice en qué estado está. Con el premio libre tampoco se aparta si:
 *
 * - `de-otro`: ese pago ya es el de otro premio.
 * - `cambio`: quien ganó dejó, cambió o ya no tiene la cuenta que la ventana mostraba. Hay que mirar la nueva.
 * - `ocupada`: el pago de otro premio de esta sala todavía puede entrar.
 */
export function apartarPremio(sql: Ejecutar, linea: string, p: PagoArmado, ahora: number): "ok" | NoSeAparto {
  const f = filaDe(sql, linea);
  if (f?.estado) {
    if (f.estado === "mandado") return "mandado";
    return f.estado === "apartado" && f.tx === p.tx && f.destino === p.destino && f.quien === p.quien ? "ok" : "en-camino";
  }
  if (esDeOtro(sql, linea, p.tx)) return "de-otro";
  if ((f?.cuenta ?? null) !== p.cuenta) return "cambio";
  if (sql("SELECT linea FROM campana_premios WHERE estado = 'apartado' AND linea <> ? AND apartado > ?", linea, ahora - VIDA_DE_UN_PAGO_MS).length > 0) return "ocupada";
  sql(
    "INSERT INTO campana_premios (linea, estado, destino, tx, quien, apartado) VALUES (?, 'apartado', ?, ?, ?, ?) " +
      "ON CONFLICT(linea) DO UPDATE SET estado = 'apartado', destino = excluded.destino, tx = excluded.tx, quien = excluded.quien, apartado = excluded.apartado",
    linea,
    p.destino,
    p.tx,
    p.quien,
    ahora,
  );
  return "ok";
}

/** Si ese pago ya está anotado en otro premio. */
const esDeOtro = (sql: Ejecutar, linea: string, tx: string): boolean => sql("SELECT linea FROM campana_premios WHERE tx = ? AND linea <> ?", tx, linea).length > 0;

/**
 * Quien organiza dice que este premio ya lo pagó por fuera: queda mandado sin que salga nada. `pago` es cuál fue, o `null` si no se sabe.
 * Lo mismo otra vez contesta que sí.
 */
export function anotarPremio(sql: Ejecutar, linea: string, pago: { destino: string; tx: string } | null): "ok" | "en-camino" | "mandado" | "de-otro" {
  const f = filaDe(sql, linea);
  if (f?.estado) {
    if (f.estado !== "mandado") return "en-camino";
    return f.tx === (pago?.tx ?? null) ? "ok" : "mandado";
  }
  if (pago !== null && esDeOtro(sql, linea, pago.tx)) return "de-otro";
  sql(
    "INSERT INTO campana_premios (linea, estado, destino, tx) VALUES (?, 'mandado', ?, ?) " +
      "ON CONFLICT(linea) DO UPDATE SET estado = 'mandado', destino = excluded.destino, tx = excluded.tx",
    linea,
    pago?.destino ?? null,
    pago?.tx ?? null,
  );
  return "ok";
}

/** El pago `tx` salió. `false` si ese premio no se apartó para ese pago: no se toca nada. */
export function premioMandado(sql: Ejecutar, linea: string, tx: string): boolean {
  const f = filaDe(sql, linea);
  if (!f?.estado || f.tx !== tx) return false;
  sql("UPDATE campana_premios SET estado = 'mandado' WHERE linea = ? AND tx = ?", linea, tx);
  return true;
}

function liberar(sql: Ejecutar, linea: string, tx: string): true {
  sql("UPDATE campana_premios SET estado = NULL, destino = NULL, tx = NULL, quien = NULL, apartado = NULL WHERE linea = ? AND estado = 'apartado' AND tx = ?", linea, tx);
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
