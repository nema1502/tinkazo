/**
 * Mirar y deshacer a mano con qué se entra a la cuenta de un correo (issue 854), para quien escribe desde ese correo: con la clave de
 * operar, solo en la red principal y con la llave prendida.
 *
 *   POST /v1/admin/llave/formas  {correo}          200 {formas: [{forma, entraCon: "codigo" | "google", desde, deAntes?}]}
 *   POST /v1/admin/llave/soltar  {correo, forma}   200 {ok}   404 forma   409 bloqueada
 *   POST /v1/admin/llave/borrar-nombre  {correo}   200 {borrados}   el nombre cifrado de quien lo pide desde ese correo (#557)
 *        las tres: 400 cuerpo   503 apagado {detalle: "tablas-llave"}
 *
 * Hace falta cuando un buzón pasa de una persona a otra: lo que abre el buzón abre la cuenta de quien lo tenía antes.
 *
 *  - Soltar un `google` borra su unión: ese Google deja de abrir la cuenta de este correo.
 *  - Soltar el `codigo` es decir que el buzón ya es de otra persona. Desde ahí el código abre una cuenta nueva, y el Google que se le
 *    sume también. La cuenta de antes no se borra ni cambia: la siguen abriendo los Google que ya la abrían. Desde ahí tampoco comparten
 *    los cupones ni el regalo: la nueva queda anotada en ese buzón y la de antes sale de él. Otra cuenta de ese buzón con una etiqueta
 *    (`ventas+x@…`) la abre quien lo tiene hoy, así que sigue contando con la nueva hasta que también se suelte.
 *
 * Si el buzón pasó a otra persona y ella ya sumó su Google a la cuenta de antes, se sueltan los dos, en cualquier orden: después de soltar
 * el código, los Google que siguen abriendo la cuenta de antes salen en la lista con `deAntes`. Cada uno corta las sesiones de las cuentas
 * que abría, y cada llave de esas cuentas pide Google otra vez para entrar con la huella. El correo no se guarda ni se anota, y el registro lleva solo el resultado. `forma` es un resumen con clave: no dice de quién
 * es.
 */
import { esCorreo } from "../correo-bienvenida";
import type { Cupos, Sql } from "../cupos";
import type { Respuesta } from "../servicio";
import { anotarCuentaDeCorreo, buzonDeUnaDireccion, cambiarBuzon, crearTablasDeCuentasDeCorreo } from "./cuentas-de-correo";
import { Formas, personaDelCorreo, sujetoDelCorreo } from "./formas-de-entrar";
import { olvidarQuien, pedirGoogleEnCadaLlave } from "./quien-entra";
import { ES_PERSONA, PREFIJO_HUELLA, PREFIJO_PERSONA, Personas, hmacHex, huellaDeCorreo, normalizarCorreo } from "./personas";

export type AccionDeFormas = "llave-formas" | "llave-soltar" | "llave-borrar-nombre";

export interface DependenciasDeFormas {
  sql: Sql;
  cupos: Cupos;
  claves: { persona: string; correo: string };
  /** Si se entra con la huella (`HUELLA_ENTRA`). */
  huella?: boolean;
  reloj?: () => number;
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

/** El pedido con sus claves y ninguna más, o null. */
function leerPedido(datos: unknown, conForma: boolean): { correo: string; forma: string } | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const o = datos as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "correo" && !(conForma && k === "forma"))) return null;
  const correo = typeof o.correo === "string" ? o.correo.trim() : "";
  if (!esCorreo(correo) || (conForma && !(typeof o.forma === "string" && ES_PERSONA.test(o.forma)))) return null;
  return { correo, forma: conForma ? String(o.forma) : "" };
}

export async function formasAMano(accion: AccionDeFormas, d: DependenciasDeFormas, datos: unknown): Promise<Respuesta> {
  const pedido = leerPedido(datos, accion === "llave-soltar");
  const huella = pedido && (await huellaDeCorreo(pedido.correo, d.claves.correo));
  if (!pedido || !huella) return r(400, { motivo: "cuerpo" });
  const ahora = (d.reloj ?? (() => Date.now()))();
  const delCorreo = await personaDelCorreo(pedido.correo, d.claves.persona);
  const formas = new Formas(d.sql);
  if (accion === "llave-formas") {
    const lista = formas.delCorreo(delCorreo, huella);
    d.registrar?.("admin-llave-formas", { cuantas: lista.length });
    return r(200, { formas: lista.map((f) => ({ forma: f.forma, entraCon: f.forma === delCorreo ? "codigo" : "google", desde: new Date(f.desde).toISOString(), ...(f.deAntes ? { deAntes: true } : {}) })) });
  }
  if (accion === "llave-borrar-nombre") {
    // Las cuentas que abre ese correo, con un código o con Google: las mismas que mira soltar.
    const suyas = new Set([formas.personaQueAbre(delCorreo), ...new Personas(d.sql, d.cupos).conLaHuella(huella)]);
    const borrados = [...suyas].filter((p) => olvidarQuien(d.sql, p)).length;
    d.registrar?.("admin-llave-borrar-nombre", { borrados });
    return r(200, { borrados });
  }
  // La cuenta que va a abrir el código si se suelta: con la hora, así se puede volver a soltar más adelante.
  const nueva = `${PREFIJO_PERSONA}${await hmacHex(d.claves.persona, `correo-de-otra:${delCorreo}:${ahora}`)}`;
  const sujeto = await sujetoDelCorreo(nueva);
  // Lo que ocupa el lugar del correo en las cuentas que lo pierden: propio de cada una, y no es el de ningún correo.
  const enSuLugar = new Map<string, string>();
  for (const p of [formas.personaQueAbre(delCorreo), ...new Personas(d.sql, d.cupos).conLaHuella(huella)]) enSuLugar.set(p, `${PREFIJO_HUELLA}${await hmacHex(d.claves.correo, `suelta:${p}`)}`);
  const deQueBuzon = await buzonDeUnaDireccion(normalizarCorreo(pedido.correo) as string, d.claves.correo);
  const resultado = d.sql.transaccion((): "ok" | "forma" | "bloqueada" => {
    if (!formas.delCorreo(delCorreo, huella).some((f) => f.forma === pedido.forma)) return "forma";
    const personas = new Personas(d.sql, d.cupos);
    const abre = formas.unidaA(pedido.forma)?.persona ?? pedido.forma;
    const delBuzon = pedido.forma !== delCorreo ? [abre] : [...new Set([abre, ...personas.conLaHuella(huella)])];
    // Una cuenta bloqueada no se deja atrás así: primero se decide qué pasa con ella.
    if (delBuzon.some((p) => (personas.leer(p)?.bloqueada ?? 0) !== 0)) return "bloqueada";
    for (const p of delBuzon) {
      personas.cortarSesiones(p, ahora + 1);
      pedirGoogleEnCadaLlave(d.sql, p, d.huella === true, d.registrar);
    }
    formas.soltar(pedido.forma);
    if (pedido.forma === delCorreo) {
      personas.cambiarHuella(huella, enSuLugar);
      crearTablasDeCuentasDeCorreo(d.sql);
      for (const [p, propio] of enSuLugar) cambiarBuzon(d.sql, p, propio);
      formas.recordarSuelta(delCorreo, abre, ahora);
      personas.entrar({ persona: nueva, huella }, ahora);
      anotarCuentaDeCorreo(d.sql, nueva, deQueBuzon, ahora);
      formas.unir(delCorreo, { persona: nueva, sujeto }, ahora);
    }
    return "ok";
  });
  d.registrar?.("admin-llave-soltar", { resultado, que: pedido.forma === delCorreo ? "codigo" : "google" });
  if (resultado === "ok") return r(200, { ok: true });
  return r(resultado === "forma" ? 404 : 409, { motivo: resultado });
}
