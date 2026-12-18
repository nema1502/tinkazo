/**
 * Preguntar al portero, sin bajar el módulo de la llave, si junta en una bolsa los sorteos de la persona y los de su cuenta del
 * proveedor (#570): la ruta de lo que atiende con la llave (`GET /v1/llave/comprado`), sin sesión. Lo usa el botón de sellar
 * (`llave-sello.ts`) para quien ya usa su cuenta del proveedor: así el módulo baja solo si el portero tiene la bolsa, y con el
 * portero de antes nadie paga la bajada. Liviano a propósito: vive fuera de la carpeta de la llave, no importa el contrato entero y
 * solo mira lo que decide. El plazo, con `AbortController` y `setTimeout` (`AbortSignal.timeout` no está en Safari viejo).
 */

/** La ruta, escrita acá para no traer el contrato entero al botón (una prueba la compara con `PREFIJO_RUTAS`). */
export const RUTA_DE_LA_BOLSA = "/v1/llave/comprado";

/** Lo más que se espera la respuesta. */
export const TOPE_DE_LA_BOLSA_MS = 3_000;

/**
 * `true` si el portero avisa la bolsa única, `false` si contesta sin el aviso (o no tiene la ruta: el portero de antes), y
 * `no-se-sabe` si no contestó o contestó algo que no se entiende. Nunca lanza.
 */
export async function preguntarLaBolsaUnica(base: string, f: typeof fetch = (...a) => fetch(...a), topeMs = TOPE_DE_LA_BOLSA_MS): Promise<boolean | "no-se-sabe"> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(new Error("plazo-vencido")), topeMs);
  try {
    const r = await f(`${base.replace(/\/+$/, "")}${RUTA_DE_LA_BOLSA}`, { method: "GET", credentials: "omit", cache: "no-store", signal: corte.signal });
    const c: unknown = await r.json();
    if (typeof c !== "object" || c === null) return "no-se-sabe";
    const x = c as Record<string, unknown>;
    if (r.status === 200) return typeof x.cupon === "boolean" && typeof x.venta === "boolean" && (x.bolsa === undefined || typeof x.bolsa === "boolean") ? x.bolsa === true : "no-se-sabe";
    return r.status === 404 && x.motivo === "no-existe" ? false : "no-se-sabe";
  } catch {
    return "no-se-sabe";
  } finally {
    clearTimeout(reloj);
  }
}
