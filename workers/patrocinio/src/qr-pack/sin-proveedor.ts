/**
 * Si el proveedor se corta. La venta se cierra sola (`venta.ts`) y lo que ya se compró anda igual. Queda quien pagó su QR y no recibió los dólares:
 * de cada uno hay guardada una prueba nuestra, y quien opera les puede dar lo suyo a todos, hasta un monto en total que se aprueba antes en
 * `PACKS_QR_ENTREGA_MANO`. Cómo se decide está en `docs/operacion.md`.
 */
import type { Respuesta } from "../servicio";
import type { FilaCompra } from "./libro";
import { type VentaDePacks, dolares, r } from "./venta";

/**
 * Las compras que el proveedor dio por pagadas con nuestra llave, que no se devolvieron y de las que no entró nada. Una que dejó retenida o
 * fallada, o que no es la que se pidió, no va: la mira una persona, una por una.
 */
export const pendientes = (v: VentaDePacks): FilaCompra[] =>
  v.libro.vistasSinLlegar().filter((c) => (c.estado === "visto" || c.motivo === "demorada") && c.adelantada === null && v.libro.primeraPrueba(c.orden) !== null && !v.libro.ordenesDe(c.orden).some((o) => o.devuelta !== null));

export function pagadosSinRecibir(v: VentaDePacks): Array<{ orden: string; producto: string; monto: string; prueba: number }> {
  return pendientes(v).map((c) => ({ orden: c.orden, producto: c.producto, monto: dolares(c.dolares), prueba: v.libro.primeraPrueba(c.orden) as number }));
}

/** Da lo suyo a cada uno, del que espera hace más al que menos, mientras alcance el monto aprobado. Repetirlo no da dos veces. */
export async function entregarPagados(v: VentaDePacks): Promise<Respuesta> {
  const tope = v.d.cfg.entregaMano;
  if (tope <= 0) return r(409, { motivo: "sin-aprobar" });
  let entregados = 0;
  const quedan: Record<string, number> = {};
  const queda = (porque: string): void => void (quedan[porque] = (quedan[porque] ?? 0) + 1);
  for (const c of pendientes(v)) {
    if (v.libro.entregadoAMano() + c.dolares > tope) queda("tope");
    else if (v.libro.tieneAdelanto(c.persona)) queda("adelanto");
    // Si a su cuenta entró algo de esa compra, ya no es este caso. Sin dos respuestas de la red no se sabe, y se espera.
    else if (!(await v.noEntroNada(c))) queda("red");
    // Mientras se leía la red el proveedor la pudo devolver, o dejarla retenida.
    else if (!pendientes(v).some((x) => x.orden === c.orden)) queda("red");
    else if (v.libro.tieneAdelanto(c.persona) || v.libro.entregadoAMano() + c.dolares > tope) queda("tope");
    else {
      v.adelantada(c, true);
      entregados++;
    }
  }
  v.d.registrar("admin-qr-pack", { accion: "entregar-pagados", entregados });
  return r(200, { ok: true, entregados, quedan, usado: dolares(v.libro.entregadoAMano()), tope: dolares(tope) });
}
