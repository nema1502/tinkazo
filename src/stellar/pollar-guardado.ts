import { LEGACY_POLLAR_INTENT_KEY, pollarIntentKey } from "./pollar-config";

/**
 * Con el ingreso propio prendido, Salir cierra también la cuenta del proveedor de este navegador (#655), sea de quien sea y en las dos
 * redes. Vive aparte de la billetera del proveedor (`wallet-pollar.ts`) para que Salir no tenga que bajarla: si la página nunca la bajó,
 * no tiene ninguna cuenta abierta en memoria y basta con borrar lo guardado.
 *
 * Lo que pasa, en orden:
 *
 * 1. En el acto, sin red: se borra lo que el proveedor guardó en el navegador (sus marcas y la sesión del kit, en las dos redes). Sin
 *    esas filas nadie más retoma esas sesiones en este navegador. Lo que decían queda solo en la memoria de la página, para el aviso al
 *    proveedor, y nunca se copia a otro lado del navegador. Se avisa a las otras pestañas qué sesiones se cerraron
 *    (`SE_CERRO_EL_PROVEEDOR`). La billetera de esta página suelta el cliente que tiene, que deja de renovar y de guardar nada. Entrar
 *    de nuevo arma otro cliente enseguida: nada espera a este cierre, y la ventana de Google se abre en el mismo toque.
 * 2. Por detrás, con tope en cada paso: espera un pago con esa cuenta en curso (20 s) y una confirmación de este navegador (20 s). Por
 *    cada sesión borrada, un cliente aparte que no toca lo guardado la retoma de la memoria (renovándola si venció) y le avisa al
 *    proveedor que la cierre, solo la de este navegador (10 s). Si este navegador se sumó a la cuenta abierta en esta pestaña, antes lo
 *    saca de esa cuenta (10 s), salvo que alguien haya entrado después. Si no pudo, la página lo avisa, salvo que alguien ya haya
 *    entrado, y nunca en el momento del sorteo. De otra sesión nunca se saca ningún aparato: puede ser el único de esa persona.
 * 3. Si la pestaña se cierra antes de que el proveedor conteste, ese aviso no se reintenta: lo guardado ya no está, así que nadie la
 *    retoma en este navegador, y el proveedor la da por terminada cuando vence.
 * 4. Las otras pestañas de la herramienta sueltan la cuenta que tengan abierta si es una de las sesiones cerradas, o si su kit ya la
 *    soltó: al oírlo, o al volver a la pestaña si estaban congeladas. Sin red. Una sesión nueva de la misma cuenta (la persona entró de
 *    nuevo) queda. Durante el sorteo, mientras entran, pagan, activan o suman el navegador, esperan a que eso termine.
 *
 * La marca de un pago en duda queda, para que ese pago no salga dos veces. Lo que no cubre: un pago con la cuenta que estaba en
 * curso en la misma pestaña donde se tocó Salir se corta y queda en duda hasta que vence su marca. Las páginas que abren la cuenta del
 * proveedor sin la herramienta (la de una campaña, la de equipos) no oyen el aviso: su kit suelta la sesión al ver la fila borrada,
 * pero la página sigue mostrando la cuenta hasta recargar. Si el navegador no deja escribir, esta página cierra igual la suya, y lo
 * demás no se entera hasta recargar.
 */

/** El último Salir que cerró la cuenta del proveedor de este navegador, con las sesiones del kit que borró. Las otras pestañas lo oyen, o lo leen al volver. */
export const SE_CERRO_EL_PROVEEDOR = "tinkazo.pollar.salio";

/** Lo que vale el aviso a las otras pestañas: una pestaña que vuelve pasado ese tiempo ya no lo mira, y un Salir nuevo no lo arrastra. */
export const VIDA_DEL_AVISO_MS = 24 * 60 * 60 * 1000;

/** La cuenta que la billetera soltó (`null` si tenía un cliente sin cuenta) y el cierre que sigue por detrás. */
export interface CuentaSoltada {
  cuenta: string | null;
  /** Termina siempre, con tope. Dice si este navegador no pudo salir de la cuenta, para el aviso. Nunca falla. */
  cierre: Promise<boolean>;
}

/** Otra pestaña que está pagando, activando o sumando este navegador: no suelta nada. `termina` avisa cuando terminó, para volver a pedir. */
export interface CuentaOcupada {
  termina: Promise<void>;
}

/** Una sesión del kit que Salir borró: dónde estaba guardada y lo que decía. Vive solo en la memoria de la página, para el aviso al proveedor. */
export interface SesionBorrada {
  id: string;
  clave: string;
  fila: string;
}

/**
 * Suelta la cuenta del proveedor abierta en memoria, en el acto. `borradas` (la pestaña donde se tocó Salir): le avisa al proveedor por
 * detrás que cierre esas sesiones. Sin ellas (otra pestaña), solo la suelta, sin red, y solo si es una de `sesiones`, las que Salir
 * cerró. `null` si no había nada que soltar.
 */
export type SoltarLaCuenta = (sesiones: readonly string[], borradas: readonly SesionBorrada[] | null) => CuentaSoltada | CuentaOcupada | null;

let soltar: SoltarLaCuenta | null = null;

/** La billetera del proveedor se anota al cargar, con el ingreso propio prendido. */
export function alSoltarLaCuenta(f: SoltarLaCuenta): void {
  soltar = f;
}

/** Suelta la cuenta del proveedor que esta página tenga abierta (`SoltarLaCuenta`). Sin la billetera bajada, no hay ninguna. */
export function soltarLaCuentaAbierta(sesiones: readonly string[], borradas: readonly SesionBorrada[] | null = null): CuentaSoltada | CuentaOcupada | null {
  try {
    return soltar?.(sesiones, borradas) ?? null;
  } catch {
    return null;
  }
}

const listaDeTextos = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);

/**
 * Las sesiones del kit que cerraron los Salir de este navegador en el último día, o `null` si no hubo ninguno, ya venció o no se puede
 * leer. `ahora` es para las pruebas.
 */
export function sesionesQueSeCerraron(ahora = Date.now()): string[] | null {
  try {
    const texto = localStorage.getItem(SE_CERRO_EL_PROVEEDOR);
    if (texto === null) return null;
    const aviso = JSON.parse(texto) as { en?: unknown; sesiones?: unknown } | null;
    if (typeof aviso?.en !== "number" || !(ahora - aviso.en <= VIDA_DEL_AVISO_MS)) return null;
    return listaDeTextos(aviso.sesiones);
  } catch {
    return null;
  }
}

const esFilaDelKit = (clave: string | null): clave is string => !!clave?.startsWith("pollar:") && (clave.endsWith(":session") || clave.endsWith(":walletType"));

function sesionDeLaFila(valor: string | null): string | null {
  try {
    const id = (JSON.parse(valor ?? "null") as { clientSessionId?: unknown } | null)?.clientSessionId;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

/**
 * Borra de este navegador lo que el proveedor guardó, en las dos redes: las marcas de por dónde entró y las filas donde el kit guarda
 * su sesión (`pollar:<huella>:session` y `:walletType`). Sin esas filas ningún cliente nuevo retoma la sesión. Solo el almacén, en el
 * acto, y sin copiar nada a otro lado. La marca de un pago en duda y la llave del navegador quedan. Devuelve las sesiones del kit que
 * borró, con lo que decían, para el aviso al proveedor. Sin almacenamiento no hace nada.
 */
export function borrarLoDelProveedorGuardado(): SesionBorrada[] {
  const borradas: SesionBorrada[] = [];
  try {
    const claves = [pollarIntentKey("mainnet"), pollarIntentKey("testnet"), LEGACY_POLLAR_INTENT_KEY];
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (!esFilaDelKit(clave)) continue;
      claves.push(clave);
      const fila = clave.endsWith(":session") ? localStorage.getItem(clave) : null;
      const id = fila === null ? null : sesionDeLaFila(fila);
      if (id && fila !== null) borradas.push({ id, clave, fila });
    }
    for (const clave of claves) localStorage.removeItem(clave);
  } catch {
    /* sin almacenamiento no quedó nada */
  }
  return borradas;
}

/**
 * Otra pestaña soltó una de las sesiones que se cerraron: si su kit la volvió a guardar mientras tanto (renovó su token antes de que
 * lo soltara), se borra. Una sesión de quien entró después tiene otro número y queda.
 */
export function borrarLasSesionesQueSeCerraron(sesiones: readonly string[]): void {
  if (sesiones.length === 0) return;
  try {
    const claves: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (clave?.startsWith("pollar:") && clave.endsWith(":session") && sesiones.includes(sesionDeLaFila(localStorage.getItem(clave)) ?? "")) claves.push(clave);
    }
    for (const clave of claves) localStorage.removeItem(clave);
  } catch {
    /* sin almacenamiento no quedó nada */
  }
}

/** ¿Hay alguna sesión del kit guardada en este navegador? Después de Salir, quiere decir que alguien entró. */
export function haySesionDelKitGuardada(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (clave?.startsWith("pollar:") && clave.endsWith(":session")) return true;
    }
  } catch {
    /* sin almacenamiento no se sabe: no hay ninguna a la vista */
  }
  return false;
}

/**
 * Salir (`wallet-ui.ts`): borra lo guardado del proveedor, les dice a las otras pestañas qué sesiones se cerraron (sumadas a las de un
 * Salir anterior que todavía vale) y suelta la cuenta de esta página, que le avisa al proveedor por detrás. Si la página no tenía
 * ninguna abierta, el aviso de las sesiones borradas lo da igual la billetera, sin que nadie lo espere. Lo primero no depende de lo
 * demás: si el navegador no deja escribir, la cuenta de esta página se cierra igual. Devuelve la cuenta que soltó, con el cierre que
 * sigue por detrás, o `null` si no tenía ninguna.
 */
export function cerrarElProveedorDeEsteNavegador(): CuentaSoltada | null {
  const borradas = borrarLoDelProveedorGuardado();
  const sesiones = borradas.map((b) => b.id);
  try {
    const antes = sesionesQueSeCerraron() ?? [];
    localStorage.setItem(SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: [...antes.filter((s) => !sesiones.includes(s)), ...sesiones] }));
  } catch {
    /* sin poder escribir, las otras pestañas no se enteran: lo guardado ya no está */
  }
  const soltada = soltarLaCuentaAbierta(sesiones, borradas);
  if (soltada && "cuenta" in soltada) return soltada;
  if (borradas.length > 0) {
    void import("./wallet-pollar")
      .then((m) => m.cerrarSesionesBorradas(borradas))
      .catch(() => undefined);
  }
  return null;
}
