/**
 * El vigilante de Tinkazo: un Worker de Cloudflare propio y aparte que mira el portero de mainnet cada diez minutos y
 * avisa por correo (y por Telegram si está prendido). Solo enchufa a Cloudflare lo que `vuelta.ts` y `publica.ts`
 * deciden: el KV, el binding del correo, el reloj y el `fetch` del Worker. Ver README.md.
 *
 *   scheduled   cada 10 minutos (Cron Trigger): los errores de la gente, la vuelta del portero, la red de Stellar y el puente.
 *   GET /       la hora de la última vuelta y si salió bien, sin nada privado.
 *   POST /prueba  forzar un aviso de prueba (con la clave de prueba, un derivado de la clave de operar).
 */
import { conSeguridad, rastroDe } from "../../cabeceras";
import { servir } from "./publica";
import { registrador } from "./registro";
import { pasoErrores } from "./vuelta-errores";
import { pasoProtocolo } from "./vuelta-protocolo";
import { pasoPuente } from "./vuelta-puente";
import { type Entorno, vuelta } from "./vuelta";

const registrar = registrador();

const dependencias = () => ({
  fetch: (...a: Parameters<typeof fetch>) => fetch(...a),
  ahora: () => Date.now(),
  registrar,
});

export type { Entorno };

export default {
  async fetch(req: Request, env: Entorno): Promise<Response> {
    try {
      return conSeguridad(await servir(req, env, dependencias()));
    } catch (e) {
      registrar("error-interno", { donde: "fetch", error: rastroDe(e) });
      return conSeguridad(new Response(JSON.stringify({ motivo: "interno" }), {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
      }));
    }
  },

  async scheduled(_controlador: { scheduledTime: number; cron: string }, env: Entorno, _ctx: { waitUntil(promesa: Promise<unknown>): void }): Promise<void> {
    // Los errores de la gente (issue 525) van primero: no dependen del portero, y el resumen de la vuelta dice si se leen.
    await pasoErrores(env, dependencias());
    let falla: { e: unknown } | null = null;
    try {
      await vuelta(env, dependencias());
    } catch (e) {
      // Una falla que la vuelta no esperaba: queda anotada, lo que sigue corre igual y al final se deja subir para que
      // Cloudflare la cuente como falla.
      registrar("error-interno", { donde: "vuelta", error: e instanceof Error ? e.name : "desconocido" });
      falla = { e };
    }
    // La red de Stellar (issue #220): protocolo y costos contra la línea base, al lado de la vuelta del portero.
    await pasoProtocolo(env, dependencias());
    // El puente a Stellar (issue 486): un pase trabado, poca comisión o dinero que salió por afuera.
    await pasoPuente(env, dependencias());
    if (falla) throw falla.e;
  },
};
