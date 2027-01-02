import type { Registro } from "../protocol/verificacion";
import type { Leer } from "../ui/espectador-cadena";
import type { Pizarra } from "./pizarra";
import { REESCRITURAS_MAX, REESCRIBIR_HORAS, decidirReescritura, etiqueta, type FilaQueCambia } from "../../workers/enlaces/src/reescribir";

/**
 * Un servicio de enlaces de mentira para las pruebas de la noche en vivo, con las reglas de verdad para reescribir
 * (`workers/enlaces/src/reescribir.ts`). Nada de esto se importa desde la página.
 */
export function servicioDeMentira(): {
  fetch: typeof fetch;
  /** Los pedidos que llegaron, por método. */
  pedidos: Record<string, number>;
  /** Con esto prendido no contesta nadie, como sin internet. */
  sinInternet: (si: boolean) => void;
  /** La próxima escritura llega, pero su respuesta se pierde en el camino. */
  perderLaRespuesta: () => void;
  /** La próxima escritura queda colgada, como en un wifi saturado: no contesta hasta que la página la corta. Con `llega`, igual llegó. */
  colgarLaProxima: (llega: boolean) => void;
  /** Cuántas veces se reescribió un enlace. */
  cambios: (id: string) => number;
  /** Las hojas que siguen guardadas. */
  quedan: () => string[];
  /** Cuántas reescrituras por hora deja esta conexión: el servicio de verdad, 300. */
  cupo: (n: number) => void;
  /** Con esto prendido, el servicio entero llegó a su tope del día. */
  topeDelDia: (si: boolean) => void;
} {
  const filas = new Map<string, FilaQueCambia & { datos: ArrayBuffer }>();
  const pedidos: Record<string, number> = { POST: 0, GET: 0, PUT: 0, DELETE: 0 };
  let cortado = false;
  let perder = false;
  let colgar: "" | "llega" | "se pierde" = "";
  let siguiente = 0;
  let porHora = Number.POSITIVE_INFINITY;
  let hora = { vence: 0, n: 0 };
  let lleno = false;
  const contestar = (cuerpo: BodyInit | null, estado: number, cabeceras: Record<string, string> = {}): Response => new Response(cuerpo, { status: estado, headers: cabeceras });
  const falso = async (entrada: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    if (cortado) throw new TypeError("Failed to fetch");
    const u = new URL(String(entrada));
    const metodo = init.method ?? "GET";
    pedidos[metodo] = (pedidos[metodo] ?? 0) + 1;
    const id = u.pathname.split("/")[2] ?? "";
    const cuerpo = async (): Promise<ArrayBuffer> => (await new Response(init.body).arrayBuffer());
    if (metodo === "POST") {
      const nuevo = `Hoja${String(++siguiente).padStart(4, "0")}`;
      filas.set(nuevo, { borrar: `permiso-${nuevo}`, cambia: 1, version: 1, cambios: 0, creado: Date.now(), datos: await cuerpo() });
      return contestar(JSON.stringify({ id: nuevo, borrar: `permiso-${nuevo}`, cambia: true, version: etiqueta(1) }), 201);
    }
    const fila = filas.get(id) ?? null;
    if (metodo === "GET") return fila ? contestar(fila.datos.slice(0), 200, { ETag: etiqueta(fila.version), "X-Enlace-Cambia": "1" }) : contestar("{}", 404);
    const h = new Headers(init.headers);
    if (metodo === "DELETE") {
      if (!fila) return contestar("{}", 404);
      if (h.get("Authorization") !== `Bearer ${fila.borrar}`) return contestar("{}", 403);
      filas.delete(id);
      return contestar(null, 204);
    }
    const cuelga = colgar;
    colgar = "";
    const colgada = (): Promise<never> =>
      new Promise((_, no) => {
        const cortar = (): void => no(new DOMException("cortada", "AbortError"));
        if (init.signal?.aborted) cortar();
        else init.signal?.addEventListener("abort", cortar, { once: true });
      });
    if (cuelga === "se pierde") await colgada();
    if (hora.vence <= Date.now()) hora = { vence: Date.now() + 3_600_000, n: 0 };
    if (hora.n >= porHora) return contestar(JSON.stringify({ error: "cupo-ip" }), 429, { "Retry-After": "3600" });
    if (lleno) return contestar(JSON.stringify({ error: "cupo-dia" }), 429, { "Retry-After": "86400" });
    hora.n++;
    const d = decidirReescritura(fila, (h.get("Authorization") ?? "").replace("Bearer ", ""), h.get("If-Match"), Date.now());
    if (!d.ok) return contestar(JSON.stringify({ error: d.error }), d.estado);
    if (fila) {
      fila.datos = await cuerpo();
      fila.version = d.version;
      fila.cambios++;
    }
    if (cuelga) await colgada();
    if (perder) {
      perder = false;
      throw new TypeError("Failed to fetch");
    }
    return contestar(null, 204, { ETag: etiqueta(d.version) });
  };
  return {
    fetch: falso as typeof fetch,
    pedidos,
    sinInternet: (si) => (cortado = si),
    perderLaRespuesta: () => (perder = true),
    colgarLaProxima: (llega) => (colgar = llega ? "llega" : "se pierde"),
    cambios: (id) => filas.get(id)?.cambios ?? 0,
    quedan: () => [...filas.keys()],
    cupo: (n) => (porHora = n),
    topeDelDia: (si) => (lleno = si),
  };
}

/**
 * La cadena de una noche de verdad: guarda los sorteos que la sala fue diciendo en su pizarra, y de otro contesta que no está. `escribe` va con
 * cada pizarra nueva, y `vaciar` antes de cada prueba. `personas`: cuántas hay en la lista de esa huella, si no son las que dice la pizarra.
 */
export function cadenaDeLaNoche(personas: (huella: string) => number | undefined = () => undefined): { leer: Leer; escribe: (p: Pizarra) => void; vaciar: () => void } {
  const hay = new Map<string, Registro>(), seguidos = new Set<string>();
  const poner = (d: { r: number; i: string }, count: number, w: number, z: string | undefined, listHash: string): void => {
    const sello = { id: d.i, organizer: "G", listHash, count, numWinners: w, round: d.r, sealedAt: 0, meta: z ?? "", drawn: true };
    hay.set(d.i, { sello, resultado: { raffleId: d.i, round: d.r, signature: "", randomness: "", winners: Array.from({ length: w }, (_, k) => k), drawnAt: 0 } } as unknown as Registro);
  };
  return {
    leer: async (_, id) => hay.get(id) ?? ({ sello: null, resultado: null } as unknown as Registro),
    escribe(p) {
      // El que ya se siguió está guardado con su lista, que lo de antes no dice.
      if (p.t && !seguidos.has(p.t.i)) poner(p.t, p.t.q, p.t.w, p.t.z, "");
      if (!p.d || !p.l) return;
      seguidos.add(p.d.i);
      poner(p.d, personas(p.l.h) ?? p.q, p.w, p.z, p.l.h);
    },
    vaciar() {
      hay.clear();
      seguidos.clear();
    },
  };
}

export { REESCRITURAS_MAX, REESCRIBIR_HORAS };
