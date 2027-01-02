/**
 * Cerrar la sesión del sitio olvida la sesión del portero de la llave en esta pestaña (`src/llave/sesion.ts`), así quien entre
 * después no la hereda. Archivo chico y sin importar nada: lo llama el botón de Cerrar sesión (`wallet-ui.ts`), que viaja también en
 * páginas que nunca alcanzan el módulo de la llave.
 *
 * Con el módulo de la llave cargado, lo hace el módulo (`olvidarSesiones`, que se anota acá al cargarse desde `src/llave/carga.ts`):
 * además sube su número de cierre, así una entrada o una creación que estaba en camino no la vuelve a guardar al llegar. Sin el
 * módulo no hay nada en camino y basta con borrarla del almacén de la pestaña, en las dos redes, sin bajarlo.
 */

/** Lo que se necesita del almacén de la pestaña. */
interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

const REDES = ["testnet", "mainnet"] as const;

/** La clave de la sesión en el almacén de la pestaña: la misma que `claveDe(red, "sesion")` de `src/llave/estado.ts`. */
export const CLAVE_DE_LA_SESION = (red: (typeof REDES)[number]): string => `tinkazo.llave.${red}.sesion`;

/** La base donde vive la llave del permiso por horas (issue 850): la misma que `BASE_DEL_PERMISO` de `src/llave/permiso-aparato.ts`. */
export const BASE_DEL_PERMISO_AL_SALIR = "tinkazo-permiso";
/** Dónde queda anotado que se cerró la sesión: la misma que `claveDelPermisoCerrado` de `src/llave/sin-resolver.ts`. */
export const CLAVE_DEL_PERMISO_CERRADO = (red: (typeof REDES)[number]): string => `tinkazo.llave.${red}.permiso-cerrado`;

let delModulo: ((pestana?: Almacen | null) => void) | null = null;

/** El módulo de la llave, al cargarse, deja cómo olvida sus sesiones. */
export function alSalirConElModulo(olvidar: (pestana?: Almacen | null) => void): void {
  delModulo = olvidar;
}

/**
 * Duerme la llave del permiso por horas de este navegador, en todas las pestañas: desde acá no sella hasta que la persona vuelva a entrar y
 * confirme. Al cerrar la sesión, y también cuando el servicio dice que se cortó desde otro aparato. No se borra: la cuenta acepta pocos
 * permisos en toda su vida, y cada llave nueva gasta uno. Lo hace también con el permiso apagado en el armado, así al prenderlo no vuelve a
 * servir una de antes. Si no se pudo anotar, se borra. Nunca lanza.
 */
export function dormirElPermiso(): void {
  if (import.meta.env.VITE_LLAVE !== "1" && import.meta.env.VITE_LLAVE !== "prueba") return;
  try {
    for (const red of REDES) localStorage.setItem(CLAVE_DEL_PERMISO_CERRADO(red), String(Date.now()));
  } catch {
    try {
      globalThis.indexedDB?.deleteDatabase(BASE_DEL_PERMISO_AL_SALIR);
    } catch {
      /* sin IndexedDB no hay ninguna llave que borrar */
    }
  }
}

/**
 * Olvida la sesión del portero de esta pestaña y duerme la llave del permiso por horas (`dormirElPermiso`). `pestana` es solo para las
 * pruebas. Nunca lanza.
 */
export function olvidarSesionesDeLaLlave(pestana?: Almacen | null): void {
  dormirElPermiso();
  try {
    if (delModulo) {
      delModulo(pestana);
      return;
    }
    const almacen = pestana === undefined ? (typeof sessionStorage === "undefined" ? null : sessionStorage) : pestana;
    for (const red of REDES) almacen?.removeItem(CLAVE_DE_LA_SESION(red));
  } catch {
    // Un almacén bloqueado (Safari privado): no hay sesión guardada que borrar.
  }
}
