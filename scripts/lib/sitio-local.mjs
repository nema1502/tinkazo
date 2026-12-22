/**
 * Lo que el auditor de la llave (`auditoria-llave.mjs`) comprueba de direcciones y rutas antes de abrir un Chrome sin la seguridad entre
 * sitios y de servir una carpeta: que el sitio sea el de esta máquina, y que no salga nada de afuera de la carpeta.
 */
import { join, resolve, sep } from "node:path";

/** Si `base` es un sitio en localhost (el único host en que la llave anda en esta máquina). */
export function esDeLocalhost(base) {
  try {
    const u = new URL(base);
    return /^https?:$/.test(u.protocol) && u.hostname === "localhost";
  } catch {
    return false;
  }
}

/** Si `url` es del origen `origen`, entero: `http://localhost:41830` no es de `http://localhost:4183`. */
export function esDelOrigen(url, origen) {
  try {
    return new URL(url).origin === origen;
  } catch {
    return false;
  }
}

/** Si `url` es la dirección `direccion`, con el origen y la ruta enteros. La consulta y lo que va después del # no cuentan. */
export function esDeLaDireccion(url, direccion) {
  const { origin, pathname } = new URL(direccion);
  return esDelOrigen(url, origin) && new URL(url).pathname === pathname;
}

/** La ruta de `camino` adentro de la carpeta `dir`, o null si sale de ella (también a una hermana que empieza igual). */
export function rutaAdentro(dir, camino) {
  const base = resolve(dir);
  const ruta = resolve(join(base, camino));
  return ruta === base || ruta.startsWith(base.endsWith(sep) ? base : base + sep) ? ruta : null;
}
