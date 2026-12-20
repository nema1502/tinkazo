/**
 * `VITE_INGRESO_PROPIO`: quien organiza entra con el Google de Tinkazo y no con el del proveedor de cuentas (#557). Nace apagada.
 *
 * Tres valores: sin definir, vacía, `0` o `false` (apagada: el armado no lleva nada de `src/ingreso/` y el sitio queda igual),
 * `piloto` (lo ve solo el navegador que abrió el sitio con `?piloto=ingreso`) y `1` (todos, en Oficial). Cualquier otro valor
 * frena el armado (`en-el-build.ts`). Prendida pide la llave de quien organiza: sin ella no hay con qué sellar.
 *
 * Archivo mínimo a propósito, sin importar nada: lo leen las pantallas sin bajar el módulo. El entorno y la pestaña entran como
 * argumento para probarlo. Los lugares del sitio que cambian con la bandera la preguntan detrás del literal de
 * `import.meta.env.VITE_INGRESO_PROPIO`, que es lo que deja al armado borrar todo con la bandera apagada.
 *
 * - **La marca del piloto.** Se pone abriendo el sitio con `?piloto=ingreso` y se saca con `?piloto=no`. Queda en este navegador
 *   (`localStorage`) con la hora en que se puso y vale 30 días, lo mismo que la sesión que se abre con ella: un aparato de prueba no
 *   queda con el ingreso nuevo para siempre. Al abrir o renovar una sesión propia la marca vuelve a valer 30 días desde ahora
 *   (`renovarLaMarcaDelPiloto`): la sesión no queda huérfana antes de vencer. Guardada, `?piloto=ingreso` sale de la
 *   dirección. `?piloto=no` es la misma salida del piloto de la venta: se borra la marca y la dirección la limpia la venta.
 */
export type ValorDelIngreso = "1" | "piloto";

type Entorno = Record<string, unknown>;

/** Dónde guarda la marca del piloto este navegador. */
export const CLAVE_DEL_PILOTO_DEL_INGRESO = "tinkazo.ingreso.piloto";
/** El valor de `?piloto=` que pone la marca. */
export const VALOR_DEL_PILOTO_DEL_INGRESO = "ingreso";
/** Cuánto vale la marca desde que se puso: 30 días, lo mismo que la sesión propia. */
export const VIDA_DEL_PILOTO_DEL_INGRESO_MS = 30 * 24 * 60 * 60 * 1000;

/** Lo que se usa de la pestaña. Se pasa a mano en las pruebas. */
export interface PestanaDelIngreso {
  location?: { search?: string; pathname?: string; hash?: string } | null;
  localStorage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  history?: { state?: unknown; replaceState(data: unknown, unused: string, url?: string | null): void } | null;
  ahora?: () => number;
}

function entornoDelArmado(): Entorno {
  try {
    return { VITE_INGRESO_PROPIO: import.meta.env.VITE_INGRESO_PROPIO, VITE_LLAVE: import.meta.env.VITE_LLAVE };
  } catch {
    return {};
  }
}

/** El valor de la bandera en este armado, o null si está apagada o si falta la llave. */
export function valorDelIngreso(env: Entorno = entornoDelArmado()): ValorDelIngreso | null {
  const llave = env.VITE_LLAVE === "1" || env.VITE_LLAVE === "prueba";
  const v = env.VITE_INGRESO_PROPIO;
  return llave && (v === "1" || v === "piloto") ? v : null;
}

function sacarDeLaDireccion(p: PestanaDelIngreso): void {
  try {
    const loc = p.location;
    if (!loc || !p.history) return;
    const consulta = new URLSearchParams(loc.search ?? "");
    if (consulta.get("piloto") !== VALOR_DEL_PILOTO_DEL_INGRESO) return;
    consulta.delete("piloto");
    const resto = consulta.toString();
    p.history.replaceState(p.history.state ?? null, "", `${loc.pathname ?? ""}${resto ? `?${resto}` : ""}${loc.hash ?? ""}`);
  } catch {
    /* sin historial: la dirección queda como está */
  }
}

/**
 * La marca del piloto en esta pestaña. `?piloto=ingreso` la guarda y vale, `?piloto=no` la borra. Sin ninguna, vale lo guardado si
 * tiene menos de 30 días: vencida o rota, se borra. Nunca lanza: sin almacén vale solo la dirección.
 */
export function marcaDelPilotoDelIngreso(p: PestanaDelIngreso = globalThis as unknown as PestanaDelIngreso): boolean {
  let ahora = Date.now();
  try {
    if (p.ahora) ahora = p.ahora();
  } catch {
    /* la hora del reloj */
  }
  let pide: string | null = null;
  try {
    pide = new URLSearchParams(p.location?.search ?? "").get("piloto");
  } catch {
    pide = null;
  }
  let almacen: PestanaDelIngreso["localStorage"] = null;
  try {
    almacen = p.localStorage ?? null;
  } catch {
    almacen = null;
  }
  if (pide === VALOR_DEL_PILOTO_DEL_INGRESO) {
    let guardada = false;
    try {
      almacen?.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(ahora));
      guardada = almacen?.getItem(CLAVE_DEL_PILOTO_DEL_INGRESO) === String(ahora);
    } catch {
      /* vale para esta carga */
    }
    if (guardada) sacarDeLaDireccion(p);
    return true;
  }
  let guardado: string | null = null;
  try {
    if (pide === "no") {
      almacen?.removeItem(CLAVE_DEL_PILOTO_DEL_INGRESO);
      return false;
    }
    guardado = almacen?.getItem(CLAVE_DEL_PILOTO_DEL_INGRESO) ?? null;
  } catch {
    return false;
  }
  if (guardado === null) return false;
  const desde = /^\d{1,15}$/.test(guardado) ? Number(guardado) : Number.NaN;
  const vale = Number.isFinite(desde) && desde <= ahora && ahora - desde < VIDA_DEL_PILOTO_DEL_INGRESO_MS;
  if (!vale) {
    try {
      almacen?.removeItem(CLAVE_DEL_PILOTO_DEL_INGRESO);
    } catch {
      /* nada que borrar */
    }
  }
  return vale;
}

/** Si el ingreso propio vale en esta pestaña: con `1`, siempre. Con `piloto`, con la marca. Apagada o sin la llave, nunca. */
export function ingresoPropioALaVista(env?: Entorno, pestana?: PestanaDelIngreso): boolean {
  const v = valorDelIngreso(env);
  return v === "1" || (v === "piloto" && marcaDelPilotoDelIngreso(pestana));
}

/**
 * Con la bandera en piloto y la marca vigente en este navegador, la marca vuelve a valer 30 días desde ahora. Se llama al abrir o
 * renovar una sesión propia (`entrada.ts`), que también vale 30 días: así la marca no vence antes que la sesión, y la persona no cae
 * al ingreso de siempre con su sesión guardada sin uso. Sin la marca no la pone: el piloto no se prende solo. Nunca lanza.
 */
export function renovarLaMarcaDelPiloto(env?: Entorno, p: PestanaDelIngreso = globalThis as unknown as PestanaDelIngreso): void {
  if (valorDelIngreso(env) !== "piloto" || !marcaDelPilotoDelIngreso(p)) return;
  try {
    p.localStorage?.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(p.ahora ? p.ahora() : Date.now()));
  } catch {
    /* sin almacén: vale lo que ya estaba */
  }
}
