import { vi } from "vitest";
import { llavesDe } from "./clave";
import { paraBuscar } from "./reglas";
import { espacioDe, ponerTimingSafeEqual } from "../../workers/enlaces/src/servicio-falso";

/**
 * El servicio de enlaces de verdad (`workers/enlaces/src/index.ts`), con sus bases en memoria, detrás de un `fetch`: lo que manda el
 * sitio llega al mismo código que corre publicado. Nada de esto se importa desde la página.
 */
/** Con la ruta en una variable, los tipos del servicio (que son los de Cloudflare) quedan afuera de los del sitio. */
const SERVICIO: string = "../../workers/enlaces/src/index";
type Servicio = { default: { fetch: (req: Request, env: never) => Promise<Response> }; Almacen: never; Contador: never };

/** El secreto con que Tinkazo saca o guarda un nombre, acá y en las pruebas. */
const ADMIN = "un-secreto-de-prueba-de-mas-de-32-caracteres";
export async function servicioDeVerdad() {
  ponerTimingSafeEqual();
  const { default: servicio, Almacen, Contador } = (await import(/* @vite-ignore */ SERVICIO)) as Servicio;
  const env: Record<string, unknown> = { ADMIN_TOKEN: ADMIN };
  const almacen = espacioDe(Almacen, () => env);
  Object.assign(env, { ALMACEN: almacen, CONTADOR: espacioDe(Contador, () => env) });
  const pedidos: string[] = [];
  let ip = "190.1.1.1";
  let cortado = false;
  const falso = vi.fn(async (entrada: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    if (cortado) throw new TypeError("Failed to fetch");
    const url = String(entrada);
    pedidos.push(`${init.method ?? "GET"} ${new URL(url).pathname}${new URL(url).search}`);
    const h = new Headers(init.headers);
    h.set("Origin", "https://tinkazo.app");
    h.set("CF-Connecting-IP", ip);
    const cuerpo = init.body === undefined || init.body === null ? undefined : typeof init.body === "string" ? new TextEncoder().encode(init.body) : new Uint8Array(init.body as Uint8Array<ArrayBuffer>);
    if (cuerpo) h.set("Content-Length", String(cuerpo.length));
    return servicio.fetch(new Request(url, { method: init.method ?? "GET", headers: h, ...(cuerpo ? { body: cuerpo } : {}) }), env as never);
  });
  return {
    fetch: falso as unknown as typeof fetch,
    /** Lo que hace Tinkazo a mano con un nombre (`workers/enlaces/README.md`): `reserva&para=<enlace>` se lo guarda a una marca. */
    deTinkazo: async (dir: string, como: string): Promise<number> =>
      (await falso(`https://c.tinkazo.app/v1/nombres/${(await llavesDe(paraBuscar(dir))).pedir}?como=${como}`, { method: "DELETE", headers: { Authorization: `Bearer ${ADMIN}` } })).status,
    pedidos,
    almacen,
    desde: (otra: string): void => void (ip = otra),
    sinInternet: (si: boolean): void => void (cortado = si),
  };
}
