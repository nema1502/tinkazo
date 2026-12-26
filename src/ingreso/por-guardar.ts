/**
 * Lo que leyó quien entró con el código de su correo, mientras el servicio no contestó que lo anotó (issue 861): si la página se cierra o se
 * recarga antes, al volver con esa cuenta se manda otra vez (`contacto.ts`). Va con la dirección de la cuenta, que es pública, y nunca con el
 * correo. Se borra apenas el servicio contesta, cuando la persona cambia sus novedades en Tu cuenta o al salir (`ui/lo-escrito.ts`). A la semana
 * no vale más, y se borra al leerla. Lleva la hora en que lo leyó, y sale con ella: un envío de después no es una aceptación nueva.
 */
import { VALE_LO_LEIDO_MS, type RenglonLeido } from "../contrato-contacto";

export const CLAVE_POR_GUARDAR = "tinkazo.por-guardar";
/** Lo leído y la hora en que lo leyó, con el reloj de este aparato. */
export interface PorGuardar {
  leido: RenglonLeido;
  hora: number;
}

/** Lo que quedó sin mandar de esa cuenta, o null. */
export function porGuardar(cuenta: string, ahora = Date.now()): PorGuardar | null {
  try {
    const o = JSON.parse(localStorage.getItem(CLAVE_POR_GUARDAR) ?? "null") as { cuenta?: unknown; leido?: RenglonLeido; hora?: unknown } | null;
    if (o && ahora - Number(o.hora) >= VALE_LO_LEIDO_MS) localStorage.removeItem(CLAVE_POR_GUARDAR);
    return o && o.cuenta === cuenta && typeof o.hora === "number" && ahora >= o.hora && ahora - o.hora < VALE_LO_LEIDO_MS && o.leido ? { leido: o.leido, hora: o.hora } : null;
  } catch {
    return null;
  }
}

/**
 * Deja lo leído hasta que el servicio conteste. Un sí de antes que no llegó a salir no se pierde por entrar otra vez sin marcar, y sigue con
 * su frase y su hora: la persona no volvió a decirlo.
 */
export function dejarPorGuardar(cuenta: string, leido: RenglonLeido, ahora = Date.now()): PorGuardar {
  const antes = porGuardar(cuenta, ahora);
  const todo: PorGuardar = !leido.novedades && antes?.leido.novedades ? { leido: { ...leido, version: antes.leido.version, novedades: true }, hora: antes.hora } : { leido, hora: ahora };
  try {
    localStorage.setItem(CLAVE_POR_GUARDAR, JSON.stringify({ cuenta, ...todo }));
  } catch {
    /* sin almacén, vale mientras la página esté abierta */
  }
  return todo;
}

/** Ya no hay nada que mandar de esa cuenta. */
export function yaSeGuardo(cuenta: string): void {
  if (!porGuardar(cuenta)) return;
  try {
    localStorage.removeItem(CLAVE_POR_GUARDAR);
  } catch {
    /* sin almacén no quedó nada */
  }
}
