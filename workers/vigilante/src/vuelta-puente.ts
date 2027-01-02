/**
 * El paso del puente a Stellar en la vuelta del vigilante (issue 486): lee su estado y avisa por los mismos canales, con el mismo
 * criterio que los avisos del portero. Una vez por problema, un recordatorio a las 23 horas y uno corto cuando se arregla.
 *
 * Qué es un problema lo dice el puente (`atencion` en su estado). Acá se suma lo que él no puede decir de sí mismo: que no
 * contesta dos vueltas seguidas, que contesta pero no trabaja, que está mal configurado, y que salió plata y la dieron por vista antes
 * de que se pudiera avisar. Apagado y bien escrito no es un problema.
 *
 * Sin `PUENTE_URL` o sin la clave de leer, no hace nada y lo demás sigue igual. Si un correo no sale por ningún canal no se da nada
 * por avisado: la vuelta siguiente lo reintenta.
 */
import { SIN_LECTURA, decidirAviso, leerRecordado } from "../../../scripts/lib/revision-portero.mjs";
import { canalesActivos, secreto, urlDelPuente } from "./config";
import { codigoDe, enviarPor } from "./envio";
import type { Mensaje } from "./mensaje";
import { type Cifras, type Problema, esSalida, mensajeDeArregloDelPuente, mensajeDelPuente, problemaDe } from "./puente-mensaje";
import { type Dependencias, type Entorno, SIN_RESPUESTA_MAX } from "./vuelta";

export const CLAVE_PUENTE = "puente";
/** Sin una vuelta del puente en este tiempo, contesta pero no trabaja. */
export const SIN_VUELTAS_MS = 30 * 60_000;
const TIEMPO_MS = 20_000;
/** Lo que no dice cómo están las cosas: no da nada por arreglado y conserva lo avisado. */
const SIN_DATOS = new Set(["sin-lectura", "sin-clave", "respuesta-rara"]);
/** Contesta, pero sin configurar no mira la red: que un aviso falte no quiere decir que se haya arreglado. */
const NO_MIRA = new Set(["mal-escrito", "falta-configurar"]);
/** Sin empezar pases, el puente no se topa con lo que los traba y deja de decirlo. */
const DETENIDO = new Set(["en-pausa", "cortado", "apagado"]);
/** Lo que deja de decir. Que falte en ese momento no quiere decir que se haya arreglado: se sabe recién al seguir. */
const DETENIDO_NO_SE_SABE: ReadonlySet<Problema> = new Set<Problema>([
  ...(["pases-deshechos", "poca-comision-origen", "poca-comision-stellar", "sin-comision-origen", "sin-comision-stellar", "sin-pagadora", "comision-alta", "no-simula"] as const),
  ...(["destino-sin-cuenta", "destino-sin-linea", "destino-sin-autorizar", "destino-sin-lugar", "red-atrasada", "pocos-servidores", "pendiente-de-afuera", "circle-en-pausa", "permiso-no-se-ve", "tope-del-dia", "sin-respuesta"] as const),
]);

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null);
const textos = (x: unknown): string[] | null => (Array.isArray(x) && x.every((t) => typeof t === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(t)) ? (x as string[]) : null);
const entero = (x: unknown): number => (typeof x === "number" && Number.isSafeInteger(x) && x >= 0 ? x : 0);
const numeroDeEnvio = (x: unknown): string | null => (typeof x === "string" && /^0x[0-9a-f]{64}$/.test(x) ? x : null);

/** Los problemas que hay en el estado, o null si no se entiende. `sinVuelta`: cuántas veces seguidas dijo que no dio ninguna. */
export function problemasDelPuente(estado: unknown, ahora: number, sinVuelta: number): string[] | null {
  const e = objeto(estado);
  const mal = textos(e?.mal);
  const falta = textos(e?.falta);
  if (!e || e.servicio !== "puente" || !mal || !falta || !Array.isArray(e.atencion)) return null;
  const claves: string[] = [];
  for (const a of e.atencion) {
    const o = objeto(a);
    const [motivo] = textos([o?.motivo]) ?? [];
    if (!o || !motivo) return null;
    // Cada salida nueva es otro problema, aunque la anterior siga sin verse.
    claves.push(motivo === "salida-de-afuera" && numeroDeEnvio(o.numero) ? `${motivo}:${o.numero}` : motivo);
  }
  if (mal.length) claves.push(`mal-escrito:${[...mal].sort().join(",")}`);
  // Apagado y a medio configurar es como nace. Prendido y a medio configurar es un olvido.
  else if (falta.length && e.como === "mal-configurado") claves.push(`falta-configurar:${[...falta].sort().join(",")}`);
  const vuelta = typeof e.ultimaVuelta === "string" ? Date.parse(e.ultimaVuelta) : Number.NaN;
  if (Number.isNaN(vuelta) ? sinVuelta >= SIN_RESPUESTA_MAX : ahora - vuelta > SIN_VUELTAS_MS) claves.push("sin-vueltas");
  return [...new Set(claves)];
}

function cifrasDe(estado: unknown): Cifras {
  const e = objeto(estado);
  const hay = objeto(e?.hay);
  const comision = objeto(hay?.comision);
  const pases = (x: unknown): number | null => (typeof objeto(x)?.pases === "number" ? entero(objeto(x)?.pases) : null);
  const pase = objeto(e?.pase);
  const envios = Array.isArray(pase?.envios) ? pase.envios : [];
  return {
    dolares: typeof hay?.dolares === "string" && /^\d{1,12}\.\d{1,6}$/.test(hay.dolares) ? hay.dolares.replace(/(\.\d\d)\d*$/, "$1").replace(".", ",") : null,
    pasesOrigen: pases(comision?.origen),
    pasesStellar: pases(comision?.stellar),
    envio: numeroDeEnvio(pase?.quema) ?? numeroDeEnvio(envios.at(-1)),
    anterior: numeroDeEnvio((Array.isArray(e?.atencion) ? e.atencion : []).map(objeto).find((a) => a?.motivo === "cuenta-anterior")?.numero),
    como: typeof e?.como === "string" ? e.como : null,
  };
}

type Lectura = { ok: true; estado: unknown } | { ok: false; clave: boolean };

/** El pedido con la clave no sigue redirecciones: así la clave no puede terminar en otro lugar. */
async function leer(url: string, clave: string, dep: Dependencias): Promise<Lectura> {
  try {
    const r = await dep.fetch(`${url}/v1/estado`, { method: "GET", headers: { Authorization: `Bearer ${clave}`, Accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(TIEMPO_MS) });
    if (r.status === 401 || r.status === 403) return { ok: false, clave: true };
    return r.ok ? { ok: true, estado: await r.json() } : { ok: false, clave: false };
  } catch {
    return { ok: false, clave: false };
  }
}

export async function pasoPuente(env: Entorno, dep: Dependencias): Promise<void> {
  const { registrar } = dep;
  try {
    const url = urlDelPuente(env.PUENTE_URL);
    const clave = secreto(env.PUENTE_CLAVE_LEER);
    const canales = canalesActivos(env);
    if (!url || !clave) return;
    if (canales.length === 0) {
      registrar("puente", { canales: 0 });
      return;
    }
    let guardado: string | null;
    try {
      guardado = await env.MEMORIA.get(CLAVE_PUENTE);
    } catch {
      // Sin saber qué ya se avisó, no se manda nada ni se escribe encima.
      registrar("error-kv", { donde: "puente-lectura" });
      return;
    }
    const recordado = leerRecordado(guardado ?? "");
    const ahora = new Date(dep.ahora());
    const lectura = await leer(url, clave, dep);
    const antes = contadoresDe(guardado);
    const sinVuelta = lectura.ok && objeto(lectura.estado)?.ultimaVuelta === null ? antes.sinVuelta + 1 : 0;
    const sinRespuesta = lectura.ok || lectura.clave ? 0 : antes.sinRespuesta + 1;
    const contadores = { sinRespuesta: Math.min(sinRespuesta, SIN_RESPUESTA_MAX), sinVuelta: Math.min(sinVuelta, SIN_RESPUESTA_MAX) };

    const problemas = lectura.ok ? problemasDelPuente(lectura.estado, ahora.getTime(), sinVuelta) : null;
    // Cuántas salidas ajenas hubo en total. Una que ya dieron por vista falta en lo que hay que atender, pero acá se cuenta.
    const estado = problemas && lectura.ok ? objeto(lectura.estado) : null;
    const contadas = objeto(estado?.salidas);
    const salidas = contadas ? entero(contadas.cuantas) : antes.salidas;
    const claves = lectura.ok ? (problemas ?? ["respuesta-rara"]) : lectura.clave ? ["sin-clave"] : sinRespuesta >= SIN_RESPUESTA_MAX ? [SIN_LECTURA] : null;
    registrar("puente", { leyo: lectura.ok, problemas: claves?.length ?? 0 });

    const guardar = async (r: { claves: string[]; avisadoEn: string | null }, avisadas: number): Promise<void> => {
      const texto = JSON.stringify({ ...r, ...contadores, salidas: avisadas });
      if (texto === guardado || (guardado === null && r.claves.length === 0 && !sinRespuesta && !sinVuelta && !avisadas)) return;
      try {
        await env.MEMORIA.put(CLAVE_PUENTE, texto);
      } catch {
        registrar("error-kv", { donde: "puente-escritura" });
      }
    };
    // Una vuelta sola sin respuesta es un tropiezo.
    if (claves === null) return await guardar(recordado, antes.salidas);

    const aCiegas = (claves.every((c) => SIN_DATOS.has(c)) && claves.length > 0) || claves.some((c) => NO_MIRA.has(problemaDe(c)));
    const d = decidirAviso({ claves, recordado, ahora });
    const grupos = new Set(claves.map(problemaDe));
    const faltan = recordado.claves.filter((c: string) => !grupos.has(problemaDe(c)));
    const detenido = typeof estado?.como === "string" && DETENIDO.has(estado.como);
    /** Lo avisado que ya no está y no se sabe si se arregló: se conserva sin decir nada. */
    const dudosos = aCiegas ? recordado.claves : detenido ? faltan.filter((c: string) => DETENIDO_NO_SE_SABE.has(problemaDe(c))) : [];
    const arreglados = faltan.filter((c: string) => !dudosos.includes(c));
    const siguiente = { claves: [...new Set([...dudosos, ...d.siguiente.claves])].sort(), avisadoEn: d.siguiente.avisadoEn ?? (dudosos.length ? recordado.avisadoEn : null) };
    const cifras = lectura.ok ? cifrasDe(lectura.estado) : null;

    const avisar = !d.avisar ? [] : d.motivo === "recordatorio" ? claves : claves.filter((c) => (d.nuevos as string[]).includes(c));
    // Salió algo más y ninguna clave nueva lo dice: o ya lo dieron por visto, o no se sabe en qué transacción fue.
    const ultima = numeroDeEnvio(contadas?.ultima);
    const callada = salidas > antes.salidas && !avisar.some(esSalida) ? [claves.find(esSalida) ?? `salida-vista${ultima ? `:${ultima}` : ""}`] : [];
    const mensajes: Mensaje[] = [];
    if (callada.length + avisar.length) mensajes.push(mensajeDelPuente([...callada, ...avisar], d.motivo === "recordatorio" && !callada.length, cifras, ahora));
    // Con algo nuevo que avisar, lo arreglado espera. Que dieron por vista una salida se dice siempre.
    const deArreglo = mensajes.length ? arreglados.filter(esSalida) : arreglados;
    if (deArreglo.length) mensajes.push(mensajeDeArregloDelPuente(deArreglo, claves, cifras, ahora));
    for (const mensaje of mensajes) {
      let salieron = 0;
      for (const canal of canales) {
        try {
          await enviarPor(canal, mensaje, env, dep.fetch);
          salieron += 1;
        } catch (e) {
          registrar("error-envio", { canal, codigo: codigoDe(e), tipo: "puente" });
        }
      }
      if (salieron === 0) return await guardar(recordado, antes.salidas);
    }
    await guardar(siguiente, salidas);
  } catch (e) {
    // Una falla que el paso no esperaba queda anotada y no sube: lo demás se sigue vigilando.
    registrar("error-interno", { donde: "puente", error: e instanceof Error ? e.name : "desconocido" });
  }
}

function contadoresDe(texto: string | null): { sinRespuesta: number; sinVuelta: number; salidas: number } {
  try {
    const o = objeto(JSON.parse(texto ?? "null"));
    return { sinRespuesta: entero(o?.sinRespuesta), sinVuelta: entero(o?.sinVuelta), salidas: entero(o?.salidas) };
  } catch {
    return { sinRespuesta: 0, sinVuelta: 0, salidas: 0 };
  }
}
