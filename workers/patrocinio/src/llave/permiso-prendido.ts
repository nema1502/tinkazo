/**
 * Si el portero atiende hoy el permiso por horas (issue 850), y el código de su verificador. Aparte de la ruta (`permiso.ts`) porque
 * también lo preguntan el sello y lo que se atiende.
 */
import type { ContextoLlave } from "./index-llave";
import { llaveEnPausa, permisoEnPausa } from "./topes-llave";

/** El código del verificador Ed25519 publicado, el mismo en las dos redes (comprobado en las dos el 24 de diciembre de 2026). */
export const CODIGO_DEL_VERIFICADOR_DEL_PERMISO = "60e8798db610bdaf3370d39ebda56ee1dc2c15ce1c3a9e28b528bfa24a06b477";

/** Prendido en la configuración, sin apagar en caliente (`llave_permiso`) y sin la llave en pausa. */
export function permisoSeAtiende(c: Pick<ContextoLlave, "cfg" | "cupos">): boolean {
  if (!c.cfg.llave.permiso) return false;
  const ajuste = (k: string) => c.cupos.ajuste(k);
  return !permisoEnPausa(ajuste) && !llaveEnPausa(ajuste);
}
