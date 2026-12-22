/**
 * El relleno del libro (18-dic): la huella del correo de cada usuario del proveedor de cuentas que tiene algo en Tinkazo, para
 * reconocerlo cuando entre con el Google de Tinkazo (`uniones.ts`), y si el proveedor comprobó ese correo (`correo-probado.ts`).
 *
 *   POST /v1/admin/libro/huellas  {despues, cuantos, contar}   (con la clave de administración, solo en la red principal)
 *        contar: 200 {libro, conHuella, faltan}
 *        si no:  200 {vistos, guardados, sinCorreo, gmail, otros, probados, unidos, pasajeras, faltan, siguiente}
 *        400 forma   409 relleno-en-curso   503 apagado {detalle}
 *
 * Los usuarios del libro son los de las altas, los derechos, los canjes, las órdenes y las compras con QR, sin las personas de la
 * llave. Se recorren en orden, de a `cuantos` (hasta 10) después de `despues` (un usuario, o vacío para empezar), solo los que
 * todavía no tienen nada en el índice o no se sabe si su correo está comprobado (`POR_LEER`): así cortarlo y retomarlo nunca
 * repite a nadie. Antes de cada pasada se copian al índice las huellas que ya están en la tabla de los regalos (las del proveedor
 * y las repetidas), sin tocar esa tabla.
 *
 * Cada ficha sale por el turno de las fichas como fondo (`TurnoDeFichas`), con `GET /v3/users?q=<id>`, o con `?q=<G>` para un
 * `cuenta:G` (la ficha que tiene esa dirección). Con su correo deja la huella (`guardados`, y cuenta si es de Gmail o no); sin un
 * correo que leer deja la marca `sin-correo` (no se vuelve a preguntar). Una huella que ya estaba no se pisa. `probados` son los que
 * quedan con el correo comprobado: se unen solos cuando su persona entre, y si ya había entrado (una sola persona con ese correo,
 * de Gmail, y sin la pausa de las uniones) se unen ahí mismo, sin que tenga que volver a entrar (`unidos`). Una ficha que falla
 * por ahora, o sin lugar en el turno, corta el lote sin dejar nada: `siguiente` queda justo antes de ese usuario. Sin corte,
 * `siguiente` es el último visto, o null cuando no quedan. `faltan` son los que falta leer: el relleno terminó cuando vale 0.
 *
 * Con `contar` no le pide nada al proveedor ni escribe nada: cuántos usuarios tiene el libro y cuántos ya tienen huella. Un solo
 * relleno a la vez, compartido con el de los regalos (`409 relleno-en-curso`). El correo vive en memoria: no se guarda ni se anota.
 */
import type { Sql } from "../cupos";
import type { TurnoDeFichas } from "../fichas-proveedor";
import { type FichaDelRegalo, correoQueReconoce } from "../pollar";
import type { Respuesta } from "../servicio";
import { MARCAR_CORREO } from "./correo-probado";
import { INDICE, LIBRO, POR_LEER, SIN_CORREO, Uniones, esGmail } from "./uniones";

/** Lo más que se procesa por pedido, como el relleno de los regalos. */
export const RELLENO_LIBRO_MAXIMO = 10;

export interface DependenciasRellenoLibro {
  sql: Sql;
  /** La ficha de un usuario del proveedor por su id (`Pollar.fichaDelRegalo`). */
  ficha: (usuario: string) => Promise<FichaDelRegalo>;
  /** La ficha que tiene esta dirección G (`Pollar.fichaDeLaCuenta`), para los `cuenta:G`. */
  fichaDeCuenta: (cuenta: string) => Promise<FichaDelRegalo>;
  /** La huella de un correo (`personas.ts`, con `CORREO_SECRETO_V1`), o null si no tiene forma de correo. */
  huellaDe: (correo: string) => Promise<string | null>;
  turno: TurnoDeFichas;
  /** Si las uniones están en pausa (`llave_union`): entonces el relleno marca y no une. */
  unionPausada?: () => boolean;
  reloj?: () => number;
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

/** Un pedido del relleno: `despues` (un usuario, o vacío), `cuantos` (de 1 a 10) y `contar`. null si está mal armado. */
export function leerPedidoDelLibro(datos: unknown): { despues: string; cuantos: number; contar: boolean } | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const o = datos as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "despues" && k !== "cuantos" && k !== "contar")) return null;
  const { despues, cuantos, contar } = o;
  if (typeof despues !== "string" || despues.length > 200) return null;
  if (typeof cuantos !== "number" || !Number.isInteger(cuantos) || cuantos < 1 || cuantos > RELLENO_LIBRO_MAXIMO) return null;
  if (typeof contar !== "boolean") return null;
  return { despues, cuantos, contar };
}

const numero = (sql: Sql, consulta: string, ...enlaces: unknown[]): number => Number(sql.exec(consulta, ...enlaces).toArray()[0]?.n ?? 0);

/** Cuántos usuarios tiene el libro, cuántos ya se leyeron y cuántos faltan. Solo lee. */
function contarLibro(sql: Sql): { libro: number; conHuella: number; faltan: number } {
  const libro = numero(sql, `SELECT COUNT(*) AS n FROM (${LIBRO}) WHERE substr(usuario, 1, 3) <> 'v1:'`);
  const faltan = numero(sql, `SELECT COUNT(*) AS n FROM (${POR_LEER})`);
  return { libro, conHuella: libro - faltan, faltan };
}

/**
 * Copia al índice del relleno las huellas del proveedor que ya están en la tabla de los regalos, sin tocarla. Repetirlo no cambia
 * nada. Síncrono.
 */
function copiarDeLosRegalos(sql: Sql, ahora: number): void {
  sql.exec(
    `INSERT OR IGNORE INTO huellas_del_libro (huella, usuario, cuenta, creado) SELECT huella, usuario, NULL, ? FROM (${INDICE}) WHERE usuario NOT IN (SELECT usuario FROM huellas_del_libro)`,
    ahora,
  );
}

export async function rellenarLibro(d: DependenciasRellenoLibro, datos: unknown): Promise<Respuesta> {
  const pedido = leerPedidoDelLibro(datos);
  if (!pedido) return r(400, { motivo: "forma" });
  if (!d.turno.tomarRelleno()) return r(409, { motivo: "relleno-en-curso" });
  try {
    if (pedido.contar) return r(200, { ...contarLibro(d.sql) });
    return await rellenar(d, pedido);
  } finally {
    d.turno.soltarRelleno();
  }
}

async function rellenar(d: DependenciasRellenoLibro, pedido: { despues: string; cuantos: number }): Promise<Respuesta> {
  const reloj = d.reloj ?? (() => Date.now());
  d.sql.transaccion(() => copiarDeLosRegalos(d.sql, reloj()));
  const usuarios = d.sql
    .exec(`SELECT usuario FROM (${POR_LEER}) WHERE usuario > ? ORDER BY usuario LIMIT ?`, pedido.despues, pedido.cuantos)
    .toArray()
    .map((f) => String(f.usuario));
  const uniones = new Uniones(d.sql);
  let vistos = 0;
  let guardados = 0;
  let sinCorreo = 0;
  let gmail = 0;
  let otros = 0;
  let probados = 0;
  let unidos = 0;
  let pasajeras = 0;
  let anterior: string | null = pedido.despues || null;
  let corte = false;
  for (const usuario of usuarios) {
    const deCuenta = usuario.startsWith("cuenta:") ? usuario.slice("cuenta:".length) : null;
    const enVuelo = d.turno.ficha(usuario, () => (deCuenta ? d.fichaDeCuenta(deCuenta) : d.ficha(usuario)), "fondo");
    if (!enVuelo) {
      corte = true;
      break;
    }
    const ficha = await enVuelo;
    if (!ficha.ok && ficha.falla !== "definitiva") {
      // El turno ya armó la pausa: el lote se corta y el pedido que sigue empieza por este usuario.
      pasajeras++;
      corte = true;
      break;
    }
    const correo = correoQueReconoce(ficha);
    const huella = correo === null ? null : await d.huellaDe(correo);
    const esDeGmail = correo !== null && esGmail(correo);
    // Desde acá, sin esperas hasta escribir. La cuenta, la de hoy en el libro.
    d.sql.transaccion(() => {
      const ahora = reloj();
      const previas = uniones.huellasDelUsuario(usuario);
      if (previas.length === 0) {
        d.sql.exec("INSERT OR IGNORE INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, ?, ?)", huella ?? SIN_CORREO, usuario, uniones.cuentaDe(usuario), ahora);
        if (huella === null) return;
      }
      // Lo comprobado es el correo de la ficha de hoy: si el índice tiene otro de antes, esa huella no queda comprobada.
      const probado = ficha.ok && ficha.probado === true && huella !== null && previas.every((h) => h === huella);
      d.sql.exec(MARCAR_CORREO, usuario, probado ? 1 : 0, ahora);
      if (!probado || huella === null) return;
      probados++;
      const persona = esDeGmail && d.unionPausada?.() !== true ? uniones.personaDeLaHuella(huella) : null;
      if (persona === null) return;
      const union = uniones.unirSola(persona, huella, ahora);
      if (union.resultado === "unida") unidos += union.cuantos;
    });
    vistos++;
    if (huella === null) sinCorreo++;
    else {
      guardados++;
      if (esDeGmail) gmail++;
      else otros++;
    }
    anterior = usuario;
  }
  const siguiente = corte ? anterior : usuarios.length < pedido.cuantos ? null : (usuarios[usuarios.length - 1] ?? null);
  const faltan = numero(d.sql, `SELECT COUNT(*) AS n FROM (${POR_LEER})`);
  d.registrar?.("relleno-libro", { vistos, guardados, sinCorreo, gmail, otros, probados, unidos, pasajeras, faltan, cortado: corte ? 1 : 0 });
  return r(200, { vistos, guardados, sinCorreo, gmail, otros, probados, unidos, pasajeras, faltan, siguiente });
}

