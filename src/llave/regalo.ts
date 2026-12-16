/**
 * Pedir los sorteos gratis con la llave (ruta 4): los de la primera vez y, con el gratis por mes, los de cada mes. Es una sola
 * acción para todas las pantallas (al terminar de preparar el aparato, al quedarse sin sorteos y en el panel de la cuenta), y
 * contesta lo mismo que Recibirlos de la cuenta de Google (`recibirRegalo` de `src/ui/cuenta-lista-flujo.ts`): quien la llama no
 * necesita saber por cuál de los dos caminos llegaron.
 *
 * Si están para pedir lo dice siempre el servicio, en cada lectura: acá no se guarda nada ni se mira el reloj del aparato, así
 * que un aparato con la hora de otro mes no ofrece ni esconde nada.
 */
import { gratisMesEnElBuild } from "../alta-textos-con-cobro";
import type { ReciboDelRegalo } from "../ui/cuenta-lista-flujo";
import type { RespuestaEstado } from "./contrato-portero";
import type { AlmacenLocal } from "./estado";
import type { ClientePortero } from "./portero-llave";
import type { NombreDeRed } from "./red-base";
import { estadoConSesion, olvidarSesion, sesionGuardada } from "./sesion";

/**
 * Si los sorteos gratis de la persona están para pedir, según su estado. Los de un mes siguiente al primero, solo con el gratis
 * por mes en el sitio (`VITE_GRATIS_MES`): sin él, el sitio promete un solo regalo y no ofrece otro, como con la cuenta de Google.
 */
export function regaloParaPedir(e: Pick<RespuestaEstado, "regalo">): boolean {
  return e.regalo.estado === "disponible" && (e.regalo.renovacion !== true || gratisMesEnElBuild());
}

export interface PedidoDelRegalo {
  cliente: Pick<ClientePortero, "regalo" | "estado">;
  red: NombreDeRed;
  ahora: () => number;
  pestana: AlmacenLocal | null | undefined;
  persona: string | null;
}

/**
 * Cómo salió, con los sorteos que se sumaron si llegaron. `otroCamino`: no llegaron porque su correo ya los recibió por otro lado
 * (con su cuenta de Google o con otra persona), o no se sabe su correo. Para quien llama es `lleno`, como en la cuenta de Google,
 * pero no es un ahora no hay: no cambia esperando.
 */
export interface RegaloPedido {
  recibo: ReciboDelRegalo;
  sumados: number;
  otroCamino?: true;
}

/**
 * Lo que la pantalla dice si no llegaron: no se supo, ahora no hay, ya los recibió (este mes, o sin el gratis por mes en el
 * sitio, sin hablar del mes) o los recibió con otra cuenta (con el gratis por mes, que los de cada mes se piden desde esa
 * cuenta). Null si llegaron.
 */
export type AvisoDelRegalo = "error" | "lleno" | "ya" | "ya-uno" | "otro" | "otro-mes";

export function avisoDelRegalo(g: RegaloPedido): AvisoDelRegalo | null {
  if (g.recibo === "dado") return null;
  if (g.recibo === "error") return "error";
  if (g.otroCamino) return gratisMesEnElBuild() ? "otro-mes" : "otro";
  if (g.recibo.startsWith("ya")) return gratisMesEnElBuild() ? "ya" : "ya-uno";
  return "lleno";
}

/**
 * Pide los sorteos gratis con la sesión guardada en la pestaña, una sola vez:
 * - `dado`: se sumaron.
 * - `ya`: los de este mes ya los recibió (otra pestaña, otro aparato).
 * - `lleno`: ahora no se dan (un freno, el tope del mes, cerrado), o su correo ya los recibió por otro lado (`otroCamino`).
 * - Si igual tiene sorteos para sellar así, `ya-con-sorteos` y `lleno-con-sorteos`.
 * - `error`: no se supo (sin sesión, sin red, el servicio). Si el servicio no acepta la sesión, se olvida: hay que entrar de nuevo.
 * Nunca lanza.
 */
export async function pedirElRegalo(d: PedidoDelRegalo): Promise<RegaloPedido> {
  let otro = false;
  const como = (recibo: ReciboDelRegalo, sumados = 0): RegaloPedido => ({ recibo, sumados, ...(otro ? { otroCamino: true as const } : {}) });
  try {
    const s = sesionGuardada(d.red, d.ahora(), undefined, d.pestana, d.persona);
    if (!s) return como("error");
    const r = await d.cliente.regalo(s.sesion);
    if (r.tipo === "error" && r.motivo === "sesion") {
      if (sesionGuardada(d.red, d.ahora(), undefined, d.pestana, d.persona)?.sesion === s.sesion) olvidarSesion(d.red, d.pestana);
      return como("error");
    }
    if (r.tipo === "ok" && r.cuerpo.dado) return como("dado", r.cuerpo.sorteos);
    const base = r.tipo === "ok" && !r.cuerpo.dado ? (r.cuerpo.motivo === "ya" ? "ya" : "lleno") : r.tipo === "error" && r.motivo === "freno" ? "lleno" : null;
    if (base === null) return como("error");
    otro = r.tipo === "ok" && !r.cuerpo.dado && r.cuerpo.motivo === "otro-camino";
    // No llegaron: si igual le quedan sorteos (los recibió en otra pestaña), puede sellar.
    const e = await estadoConSesion(d.cliente, d.red, d.ahora(), undefined, d.pestana, d.persona);
    return como(e.tipo === "estado" && e.estado.sorteos.quedan > 0 ? `${base}-con-sorteos` : base);
  } catch {
    return como("error");
  }
}
