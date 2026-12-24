/**
 * Si el portero atiende hoy el permiso por horas (issue 850), y el código de su verificador. Aparte de la ruta (`permiso.ts`) porque
 * también lo preguntan el sello y lo que se atiende.
 */
import type { ContextoLlave } from "./index-llave";
import { llaveEnPausa, permisoEnPausa, topeDeBolsa } from "./topes-llave";

/** El código del verificador Ed25519 publicado, el mismo en las dos redes (comprobado en las dos el 24 de diciembre de 2026). */
export const CODIGO_DEL_VERIFICADOR_DEL_PERMISO = "60e8798db610bdaf3370d39ebda56ee1dc2c15ce1c3a9e28b528bfa24a06b477";

/** Lo más que se acepta del mínimo de recursos de abrir o renovar, en stroops. */
export const TOPE_RECURSOS_DEL_PERMISO = 3_000_000;

/** Prendido en la configuración, sin apagar en caliente (`llave_permiso`) y sin la llave en pausa. */
export function permisoSeAtiende(c: Pick<ContextoLlave, "cfg" | "cupos">): boolean {
  if (!c.cfg.llave.permiso) return false;
  const ajuste = (k: string) => c.cupos.ajuste(k);
  return !permisoEnPausa(ajuste) && !llaveEnPausa(ajuste);
}

/**
 * Si en la bolsa de hoy ya no entra el permiso más caro que se acepta. Se dice antes de que el sitio lo ofrezca: pedirle la huella a la
 * persona para contestarle `bolsa` sería una ventana de más, y al sortear le saldría otra.
 */
export const permisoSinLugar = (c: Pick<ContextoLlave, "cupos" | "reloj">): boolean =>
  c.cupos.gastoDeBolsa("permiso", c.reloj()) + TOPE_RECURSOS_DEL_PERMISO > topeDeBolsa("permiso", (k) => c.cupos.ajuste(k));
