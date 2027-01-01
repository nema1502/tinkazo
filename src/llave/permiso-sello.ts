/**
 * El toque de Sellar con el permiso por horas (issue 850): lo firma la llave del navegador y no aparece nada. Es `alTocarSellar`
 * (`desbloqueo.ts`) sin el desbloqueo: arma la misma llamada, con la misma ronda, el mismo vencimiento y el mismo cuidado de guardar
 * el sello antes de mandarlo.
 *
 * Si el permiso no alcanza, la respuesta es `con-la-huella` y ese toque termina ahí: la ventana del sistema nunca sale sin que la tecla la
 * haya avisado antes. La pide el toque siguiente. Eso pasa solo cuando se sabe que nada salió: la firma no se pudo hacer, o el servicio la
 * rechazó sin mandarla. Si alguna respuesta deja la duda, se sigue como cualquier sello en duda, preguntando en qué quedó.
 *
 * Vive aparte de `desbloqueo.ts` a propósito: el sello con la huella no sabe nada de la sesión de la persona, y este la necesita.
 */
import type { Motivo } from "./contrato-portero";
import { guardarYMandar, type DependenciasDelToque, type ListaParaSellar, type ResultadoDelToque, type SelloFirmado } from "./desbloqueo";
import { armarSello, lecturaVigente, margenDelSello, nonceAlAzar, rondaDelSello, vencimientoDeLaFirma, type SelloArmado } from "./entrada";
import { comprobarFirmaDePermiso, entradaConPermiso, reglaDeLaFirmaEnXdr, resumenConPermiso } from "./permiso";
import type { ClientePortero } from "./portero-llave";
import type { SelloPreparado } from "./revision";

/** El permiso con el que se sella: su número en la cuenta y la llave del navegador que firma. */
export interface PermisoParaSellar {
  regla: number;
  llave: Uint8Array;
  firmar(resumen: Uint8Array): Promise<Uint8Array>;
}

/** `sello`: el que se guardó y el servicio rechazó sin mandar, para olvidarlo antes de firmar otro. */
export type ResultadoConPermiso = ResultadoDelToque | { tipo: "con-la-huella"; motivo: string; sello?: SelloFirmado };

/** Los rechazos que son de esta forma de firmar: con la huella, el mismo sello puede salir. */
export const RECHAZOS_DEL_PERMISO: ReadonlySet<Motivo> = new Set<Motivo>(["firma", "sesion", "no-permitida"]);

/** El cliente del portero que suma la sesión solo a los sellos firmados con el permiso. Los de la huella van como siempre, sin ella. */
export function clienteConSesion(cliente: ClientePortero, sesion: () => string | null): ClientePortero {
  return { ...cliente, sellar: (pedido) => cliente.sellar(pedido, (reglaDeLaFirmaEnXdr(pedido.auth) !== null && sesion()) || undefined) };
}

/** Todo lo síncrono pasa en el toque, también `alPedirDesbloqueo`, que pide la pantalla completa con el gesto vivo. */
export function sellarConPermiso(p: SelloPreparado, lista: ListaParaSellar, permiso: PermisoParaSellar, deps: DependenciasDelToque): Promise<ResultadoConPermiso> {
  const t0 = (deps.ahora ?? Date.now)();
  if (!lecturaVigente(p.lectura, t0)) return Promise.resolve({ tipo: "revisando" });
  let armado: SelloArmado;
  let vence: number;
  let ronda: number;
  let firma: Promise<Uint8Array>;
  try {
    ronda = rondaDelSello(t0 + (deps.correccionMs?.() ?? 0), margenDelSello(false));
    vence = vencimientoDeLaFirma(p.lectura, t0);
    armado = armarSello(p.fila, { cuenta: p.cuenta.cuenta, ...lista, ronda }, nonceAlAzar(deps.azar));
    firma = permiso.firmar(resumenConPermiso(armado.entrada, vence, p.fila.passphrase, permiso.regla));
  } catch {
    return Promise.resolve({ tipo: "no-se-comprobo", motivo: "armado" });
  }
  try {
    deps.alPedirDesbloqueo?.();
  } catch {
    /* lo de la pantalla no toca el sello */
  }
  return despuesDeFirmar(firma, p, permiso, armado, vence, ronda, deps, lista.evento);
}

async function despuesDeFirmar(firma: Promise<Uint8Array>, p: SelloPreparado, permiso: PermisoParaSellar, armado: SelloArmado, vence: number, ronda: number, deps: DependenciasDelToque, evento?: string): Promise<ResultadoConPermiso> {
  let auth: string;
  try {
    const firmada = entradaConPermiso(armado.entrada, vence, { verificador: p.fila.verificadorPermiso, regla: permiso.regla, llave: permiso.llave, firma: await firma });
    const comprobada = comprobarFirmaDePermiso(firmada, { cuenta: p.cuenta.cuenta, passphrase: p.fila.passphrase, verificador: p.fila.verificadorPermiso });
    if (!comprobada.ok) return { tipo: "con-la-huella", motivo: comprobada.motivo };
    auth = firmada.toXdr("base64");
  } catch {
    return { tipo: "con-la-huella", motivo: "no-firmo" };
  }
  deps.alDesbloquear?.();
  const sello: SelloFirmado = { cuenta: p.cuenta.cuenta, func: armado.func.toXdr("base64"), auth, nonce: String(armado.nonce), vence, ronda, ...(evento === undefined ? {} : { evento }) };
  /** Alguna respuesta no dejó en claro si salió: desde ahí no se firma otro. */
  let enDuda = false;
  const cliente: ClientePortero = {
    ...deps.cliente,
    sellar: async (pedido) => {
      const r = await deps.cliente.sellar(pedido);
      if (r.tipo !== "error" || r.pudoSalir) enDuda = true;
      return r;
    },
  };
  const r = await guardarYMandar(sello, { ...deps, cliente });
  if (r.tipo === "rechazado" && !enDuda && RECHAZOS_DEL_PERMISO.has(r.motivo as Motivo)) return { tipo: "con-la-huella", motivo: r.motivo, sello };
  return r;
}
