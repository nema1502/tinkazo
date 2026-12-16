/**
 * El paso de los errores de la gente en la vuelta del vigilante (issue 525): lee lo que juntó el servicio de enlaces, decide
 * con `errores.ts` y manda por los mismos canales que los demás avisos.
 *
 * Lee por un enlace entre servicios (`ENLACES` en `wrangler.toml`): `c.tinkazo.app` es una ruta de la misma zona, y
 * Cloudflare no deja que un servicio le pida a otro por una ruta. Sin el enlace o sin la clave, el paso no hace nada.
 *
 * Si un correo no sale por ningún canal, no se guarda lo decidido: la vuelta siguiente vuelve a ver lo mismo y lo reintenta.
 * Al registro van solo cuentas: ni códigos ni lugares, para que no se puedan cruzar con los otros registros.
 */
import { leerListado, type Listado } from "../../enlaces/src/errores";
import { canalesActivos, horasDeResumen, secreto } from "./config";
import { codigoDe, enviarPor } from "./envio";
import { type EstadoDeErrores, decidir, estadoDe } from "./errores";
import { type Embudo, mensajeDeSucesos, mensajeDelDia, mensajeSeLeeOtraVez, mensajeSinLeer } from "./errores-mensaje";
import type { Mensaje } from "./mensaje";
import { type Dependencias, type Entorno, inicioDeResumen } from "./vuelta";

export const CLAVE_ERRORES = "errores";
/** A la tercera vuelta seguida sin leer, se avisa: media hora a ciegas. */
export const SIN_LEER_MAX = 3;
const TIEMPO_MS = 15_000;
const SERVICIO = "https://c.tinkazo.app";
const DIA_MS = 86_400_000;

const diaDe = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

type Enlace = { fetch(pedido: Request): Promise<Response> };
/** El enlace y la clave, si están los dos. */
export function enlaceDeErrores(env: Entorno): { enlace: Enlace; clave: string } | null {
  const clave = secreto(env.ERRORES_TOKEN);
  return env.ENLACES && clave ? { enlace: env.ENLACES, clave } : null;
}

async function leer(x: { enlace: Enlace; clave: string }, ahora: number): Promise<{ ok: true; listado: Listado } | { ok: false; motivo: string }> {
  try {
    const r = await x.enlace.fetch(
      new Request(`${SERVICIO}/v1/errores?desde=${diaDe(ahora - DIA_MS)}&hasta=${diaDe(ahora)}`, { headers: { Authorization: `Bearer ${x.clave}` }, redirect: "manual", signal: AbortSignal.timeout(TIEMPO_MS) }),
    );
    if (!r.ok) return { ok: false, motivo: `contestó ${r.status}` };
    const listado = leerListado(await r.json());
    return listado ? { ok: true, listado } : { ok: false, motivo: "no se entiende la respuesta" };
  } catch {
    return { ok: false, motivo: "no contestó" };
  }
}

/** Los números públicos del contador de hoy, para decir cuántos salieron bien. Si no contesta, el correo sale sin ellos. */
async function embudoDe(x: { enlace: Enlace }, ahora: number): Promise<Embudo | null> {
  try {
    const r = await x.enlace.fetch(new Request(`${SERVICIO}/v1/conteos?desde=${diaDe(ahora)}&hasta=${diaDe(ahora)}`, { signal: AbortSignal.timeout(TIEMPO_MS) }));
    const filas: unknown = r.ok ? await r.json() : null;
    if (!Array.isArray(filas)) return null;
    const n = (e: string): number => (filas as { e?: unknown; n?: unknown }[]).reduce((s, f) => s + (f?.e === e && typeof f.n === "number" ? f.n : 0), 0);
    return { sellos: { pedidos: n("seal_sent"), hechos: n("seal_confirmed"), fallidos: n("seal_failed") }, sorteos: { hechos: n("draw_confirmed"), fallidos: n("draw_failed") } };
  } catch {
    return null;
  }
}

export async function pasoErrores(env: Entorno, dep: Dependencias): Promise<void> {
  const { registrar } = dep;
  try {
    const x = enlaceDeErrores(env);
    const canales = canalesActivos(env);
    if (!x || canales.length === 0) {
      registrar("errores", { configurado: x !== null, canales: canales.length });
      return;
    }
    let guardado: string | null;
    try {
      guardado = await env.MEMORIA.get(CLAVE_ERRORES);
    } catch {
      // Sin saber qué ya se avisó, no se manda nada ni se escribe encima.
      registrar("error-kv", { donde: "errores-lectura" });
      return;
    }
    const ahora = dep.ahora();
    const estado = estadoDe(guardado);

    /** Si salió por al menos un canal. */
    const mandar = async (m: Mensaje): Promise<boolean> => {
      let salieron = 0;
      for (const canal of canales) {
        try {
          await enviarPor(canal, m, env, dep.fetch);
          salieron += 1;
        } catch (e) {
          registrar("error-envio", { canal, codigo: codigoDe(e), tipo: "errores" });
        }
      }
      return salieron > 0;
    };
    const guardar = async (s: EstadoDeErrores): Promise<void> => {
      const texto = JSON.stringify(s);
      if (texto === guardado) return;
      try {
        await env.MEMORIA.put(CLAVE_ERRORES, texto);
      } catch {
        registrar("error-kv", { donde: "errores-escritura" });
      }
    };

    const r = await leer(x, ahora);
    if (!r.ok) {
      const sinLeer = Math.min(estado.sinLeer + 1, SIN_LEER_MAX);
      const avisa = sinLeer >= SIN_LEER_MAX && !estado.avisoSinLeer;
      const salio = avisa && (await mandar(mensajeSinLeer(SIN_LEER_MAX, r.motivo)));
      await guardar({ ...estado, sinLeer, avisoSinLeer: estado.avisoSinLeer || salio });
      registrar("errores", { leyo: false, seguidas: sinLeer });
      return;
    }
    if (estado.avisoSinLeer && (await mandar(mensajeSeLeeOtraVez()))) estado.avisoSinLeer = false;
    estado.sinLeer = 0;

    const { sucesos, siguiente } = decidir(estado, r.listado, ahora);
    let final: EstadoDeErrores = siguiente;
    const embudo = sucesos.length > 0 ? await embudoDe(x, ahora) : null;
    if (sucesos.length > 0 && !(await mandar(mensajeDeSucesos(sucesos, r.listado, embudo)))) final = estado;

    // El resumen, una vez por ranura, con lo juntado desde el anterior. La primera vuelta de todas solo anota la ranura.
    const ranura = inicioDeResumen(new Date(ahora), Math.max(horasDeResumen(env.RESUMEN_CADA_HORAS), 24)).toISOString();
    if (final !== estado || sucesos.length === 0) {
      if (final.resumenEn === null) final.resumenEn = ranura;
      else if (final.resumenEn < ranura) {
        const m = mensajeDelDia(final, embudo ?? (Object.keys(final.junto).length > 0 ? await embudoDe(x, ahora) : null));
        if (m === null || (await mandar(m))) {
          const junto = Object.values(final.junto);
          final = { ...final, resumenEn: ranura, junto: {}, cortes: 0, anterior: { total: junto.reduce((s, y) => s + y.n, 0), codigos: [...new Set(junto.map((y) => y.c))] } };
        }
      }
    }
    // Por hora y no por vuelta: alcanza para el pulso y, sin errores, se escribe una vez por hora.
    final.leido = `${new Date(ahora).toISOString().slice(0, 13)}:00:00.000Z`;
    await guardar(final);
    registrar("errores", { leyo: true, renglones: r.listado.filas.length, sucesos: sucesos.length });
  } catch (e) {
    // Una falla que el paso no esperaba queda anotada y no sube: el portero se sigue vigilando.
    registrar("error-interno", { donde: "errores", error: e instanceof Error ? e.name : "desconocido" });
  }
}
