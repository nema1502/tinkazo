/**
 * Qué cuentas del libro tienen su correo comprobado por el proveedor de cuentas: solo esas se unen solas a la persona que entra
 * con el Google de Tinkazo (`uniones.ts`). Una fila por usuario:
 *
 *  - `probado = 1`: el proveedor comprobó el correo. Lo dice la sesión, al verla en `/v1/alta/*` (`sesionPruebaElCorreo`), o la
 *    ficha, al pasar el relleno del libro (`relleno-libro.ts`).
 *  - `probado = 0`: el relleno ya leyó su ficha y no lo dice. Así no se vuelve a preguntar. Si después entra con una vía que lo
 *    comprueba, pasa a 1. Mientras tanto le queda el camino de las dos sesiones (`/v1/llave/unir`).
 *
 * La tabla nace vacía y ningún arranque la llena desde lo de antes: tener la huella de un correo en el índice no dice de quién es.
 * Un archivo aparte y sin imports, porque la usan las altas y las uniones.
 */
export const TABLA_CORREO_PROBADO =
  "CREATE TABLE IF NOT EXISTS correo_probado (usuario TEXT PRIMARY KEY, probado INTEGER NOT NULL DEFAULT 1, creado INTEGER NOT NULL)";

/** Anota un usuario, con `probado` en 1 o en 0. Lo comprobado no vuelve atrás, y repetirlo no cambia nada. */
export const MARCAR_CORREO =
  "INSERT INTO correo_probado (usuario, probado, creado) VALUES (?, ?, ?) ON CONFLICT(usuario) DO UPDATE SET probado = 1, creado = excluded.creado WHERE excluded.probado = 1 AND correo_probado.probado = 0";
