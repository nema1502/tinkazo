import { LEGACY_POLLAR_INTENT_KEY, pollarIntentKey } from "./pollar-config";
import { LATIDO_MS, MARCA_OCUPADA, TOPE_DE_LA_ESPERA_MS, alQuedarLibre, enReposoHaceMucho, estaOcupada, otraPestanaOcupada } from "./pollar-ocupada";

/**
 * Con el ingreso propio prendido, Salir cierra también la cuenta del proveedor de este navegador (#655), sea de quien sea y en las dos
 * redes. Vive aparte de la billetera del proveedor (`wallet-pollar.ts`) para que Salir no tenga que bajarla: si la página nunca la bajó,
 * no tiene ninguna cuenta abierta en memoria y basta con borrar lo guardado.
 *
 * Lo que pasa, en orden:
 *
 * 1. Antes de borrar nada, Salir mira si otra pestaña está en el momento del sorteo o usando la cuenta del proveedor
 *    (`pollar-ocupada.ts`). El kit de cada pestaña suelta su sesión en el acto al ver borrada la fila, sin esperar a nadie: por eso, si
 *    hay otra ocupada, la pestaña de Salir sale en el acto sin borrar lo guardado, y anota en el navegador qué sesiones hay que cerrar
 *    (`SALIR_PENDIENTE`). Lo cumple la primera pestaña que vea a todas libres: la de Salir, la que estaba ocupada al terminar o
 *    cualquier página que abra después, así se cumple aunque la de Salir se cierre. La de Salir lo dice en una línea. Pasados 15
 *    minutos desde que se anotó, una pestaña con una lista sellada que nadie sortea hace 15 minutos ya no lo frena: suelta su cuenta y
 *    lo cumple ella, o la última si hay varias. La lista queda sellada y se sortea igual. Para guardar ese sorteo, se entra de nuevo
 *    después del resultado. Una en medio de un sorteo, un pago o una firma no se corta nunca. Solo cierra esas sesiones: la de quien
 *    entró después tiene otro número y queda. Mientras espera, ningún cliente nuevo ve esas sesiones
 *    (`almacenSinLoAnotado`) y no se entra con la cuenta del proveedor en este navegador: la entrada nueva pisaría la fila que la otra
 *    pestaña está usando. Vale también si la otra solo espera con una lista sellada: su sorteo lo firma esa cuenta, y su kit la suelta al
 *    ver borrada la fila, o toma la de quien entra. Una pestaña que tiene abierta una de esas sesiones no lo cumple hasta que la página
 *    queda quieta. Las que no están ocupadas sueltan su cuenta mientras tanto, sin tocar lo guardado (`soltarMientrasEspera`): solo la
 *    ocupada la conserva.
 * 2. En el acto, sin red: se borra lo que el proveedor guardó en el navegador (sus marcas y la sesión del kit, en las dos redes). Lo que
 *    decían queda solo en la memoria de la página, para el aviso al proveedor. Se anota qué sesiones se cerraron
 *    (`SE_CERRO_EL_PROVEEDOR`): esas no se retoman nunca más en este navegador, aunque una página las vuelva a escribir. La billetera de
 *    esta página suelta el cliente que tiene. Entrar de nuevo arma otro cliente enseguida: nada espera a este cierre.
 * 3. Por detrás, con tope en cada paso: por cada sesión borrada, un cliente aparte la retoma de la memoria y le avisa al proveedor que
 *    la cierre, solo la de este navegador. Si este navegador se sumó a esa cuenta y en esa sesión en esta pestaña, antes lo saca de esa
 *    cuenta, salvo que alguien haya entrado después. De otra sesión nunca se saca ningún aparato: puede ser el único de esa persona.
 * 4. Si la pestaña se cierra antes de que el proveedor conteste, ese aviso no se reintenta: lo guardado ya no está, y el proveedor la da
 *    por terminada cuando vence.
 * 5. Las otras páginas sueltan la cuenta que tengan abierta solo si su propia sesión es una de las que se cerraron: al oírlo, o al
 *    volver a la pestaña o con Atrás. La herramienta espera a que la página quede quieta para pintarse sin cuenta.
 *
 * La marca de un pago en duda queda, para que ese pago no salga dos veces. Salir no cierra la cuenta de Google del navegador: eso lo
 * hace la persona en Google.
 */

/** Las sesiones del kit que cerraron los Salir de este navegador. Las otras pestañas lo oyen, o lo leen al volver. */
export const SE_CERRO_EL_PROVEEDOR = "tinkazo.pollar.salio";

/**
 * Cuántas sesiones cerradas se recuerdan: las últimas. Una sesión nueva tiene otro número, así que no hace falta que venzan, pero el
 * tope tiene que ser tan alto que no se llegue mientras viva una sesión: una compu de un evento ve muchas entradas y salidas.
 */
export const SESIONES_QUE_SE_RECUERDAN = 200;

/** El Salir que espera a otra pestaña ocupada: las sesiones del kit que tiene que cerrar. Lo cumple cualquier pestaña. */
export const SALIR_PENDIENTE = "tinkazo.pollar.salir-pendiente";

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
 * Cómo se suelta. `soloSiEsUna`: con `borradas`, la suelta solo si su sesión es una de `sesiones` (un Salir anotado que se cumple acá).
 * `sinBorrar`: sin `borradas`, no toca lo guardado ni la marca de que este navegador se sumó (la pestaña de un Salir que espera: la
 * sesión sigue en uso en otra).
 */
export interface ComoSeSuelta {
  soloSiEsUna?: boolean;
  sinBorrar?: boolean;
}

/**
 * Suelta la cuenta del proveedor abierta en memoria, en el acto. `borradas` (la pestaña donde se tocó Salir): le avisa al proveedor por
 * detrás que cierre esas sesiones. Sin ellas (otra pestaña), solo la suelta, sin red, y solo si es una de `sesiones`, las que Salir
 * cerró. `null` si no había nada que soltar.
 */
export type SoltarLaCuenta = (sesiones: readonly string[], borradas: readonly SesionBorrada[] | null, como?: ComoSeSuelta) => CuentaSoltada | CuentaOcupada | null;

let soltar: SoltarLaCuenta | null = null;

/** La billetera del proveedor se anota al cargar, con el ingreso propio prendido. */
export function alSoltarLaCuenta(f: SoltarLaCuenta): void {
  soltar = f;
}

/** La herramienta oye el cierre a su manera (`wallet-ui.ts`, con la página quieta): la billetera no lo hace por su cuenta. */
let oyeLaHerramienta = false;

export function laHerramientaOyeElCierre(): void {
  oyeLaHerramienta = true;
}

export const oyeElCierreLaHerramienta = (): boolean => oyeLaHerramienta;

/** Suelta la cuenta del proveedor que esta página tenga abierta (`SoltarLaCuenta`). Sin la billetera bajada, no hay ninguna. */
export function soltarLaCuentaAbierta(sesiones: readonly string[], borradas: readonly SesionBorrada[] | null = null, como: ComoSeSuelta = {}): CuentaSoltada | CuentaOcupada | null {
  try {
    return soltar?.(sesiones, borradas, como) ?? null;
  } catch {
    return null;
  }
}

const listaDeTextos = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);

/** Las sesiones que dice una de las listas guardadas (`{ en, sesiones }`), o ninguna si no se puede leer. */
function sesionesDe(clave: string): string[] {
  try {
    const texto = localStorage.getItem(clave);
    if (texto === null) return [];
    return listaDeTextos((JSON.parse(texto) as { sesiones?: unknown } | null)?.sesiones);
  } catch {
    return [];
  }
}

/** Cuándo se anotó el Salir que espera, o `null` si no hay ninguno o no se puede leer. */
function cuandoSeAnoto(): number | null {
  try {
    const en = (JSON.parse(localStorage.getItem(SALIR_PENDIENTE) ?? "null") as { en?: unknown } | null)?.en;
    return typeof en === "number" && Number.isFinite(en) ? en : null;
  } catch {
    return null;
  }
}

/** Las sesiones del kit que cerraron los Salir de este navegador (las últimas), o ninguna si no se puede leer. */
export const sesionesQueSeCerraron = (): string[] => sesionesDe(SE_CERRO_EL_PROVEEDOR);

/** Las sesiones del kit que un Salir anotado todavía tiene que cerrar, o ninguna. */
export const salirPendiente = (): string[] => sesionesDe(SALIR_PENDIENTE);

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
 *
 * `solo` (un Salir anotado que se cumple después): borra solo las filas de esas sesiones, y las marcas de por dónde entró solo si no
 * queda ninguna sesión del kit, porque la que queda es de quien entró después.
 */
export function borrarLoDelProveedorGuardado(solo?: readonly string[]): SesionBorrada[] {
  const borradas: SesionBorrada[] = [];
  try {
    const claves: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (!esFilaDelKit(clave)) continue;
      const fila = clave.endsWith(":session") ? localStorage.getItem(clave) : null;
      const id = fila === null ? null : sesionDeLaFila(fila);
      if (solo) {
        if (!clave.endsWith(":session") || id === null || !solo.includes(id)) continue;
        claves.push(clave, `${clave.slice(0, -":session".length)}:walletType`);
      } else claves.push(clave);
      if (id && fila !== null) borradas.push({ id, clave, fila });
    }
    for (const clave of claves) localStorage.removeItem(clave);
    if (!solo || !haySesionDelKitGuardada()) for (const clave of [pollarIntentKey("mainnet"), pollarIntentKey("testnet"), LEGACY_POLLAR_INTENT_KEY]) localStorage.removeItem(clave);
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
export function cerrarElProveedorDeEsteNavegador(solo?: readonly string[], conLaPaginaQuieta = false): CuentaSoltada | null {
  const borradas = borrarLoDelProveedorGuardado(solo);
  // Las de un Salir anotado van todas, aunque su fila ya no esté: una pestaña puede tenerla todavía en memoria.
  const sesiones = solo ? [...solo] : borradas.map((b) => b.id);
  try {
    const todas = [...sesionesQueSeCerraron().filter((s) => !sesiones.includes(s)), ...sesiones].slice(-SESIONES_QUE_SE_RECUERDAN);
    localStorage.setItem(SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: todas }));
  } catch {
    /* sin poder escribir, las otras pestañas no se enteran: lo guardado ya no está */
  }
  if (conLaPaginaQuieta) {
    // La página tiene abierta una de esas sesiones y no está quieta: lo guardado ya no está, y la cuenta que tiene en memoria se suelta
    // cuando quede quieta, así la pantalla nunca muestra una cuenta que ya no tiene detrás. El borrado de esta misma pestaña no le llega
    // a su kit, que sigue con la sesión hasta entonces.
    esperarLaPaginaQuieta(() => {
      const soltada = soltarLaCuentaAbierta(sesiones, borradas, { soloSiEsUna: true });
      // Si su kit renovó la sesión mientras tanto, no queda guardada.
      borrarLasSesionesQueSeCerraron(sesiones);
      if (soltada && "cuenta" in soltada) alCumplir?.(soltada);
      else avisarAlProveedor(borradas);
    });
    return null;
  }
  const soltada = soltarLaCuentaAbierta(sesiones, borradas, { soloSiEsUna: solo !== undefined });
  if (soltada && "cuenta" in soltada) return soltada;
  avisarAlProveedor(borradas);
  return null;
}

/** La billetera le avisa al proveedor por detrás que cierre las sesiones borradas que ninguna página tenía abiertas. Nadie lo espera. */
function avisarAlProveedor(borradas: readonly SesionBorrada[]): void {
  if (borradas.length === 0) return;
  void import("./wallet-pollar")
    .then((m) => m.cerrarSesionesBorradas(borradas))
    .catch(() => undefined);
}

/**
 * Salir con otra pestaña ocupada (`wallet-ui.ts`): anota en el navegador las sesiones del kit que hay que cerrar, sumadas a las de otro
 * Salir anotado, sin borrar nada. Devuelve las de ahora. Sin almacenamiento, ninguna.
 */
export function anotarSalirPendiente(): string[] {
  const ahora: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (!clave?.startsWith("pollar:") || !clave.endsWith(":session")) continue;
      const id = sesionDeLaFila(localStorage.getItem(clave));
      if (id !== null) ahora.push(id);
    }
    // Con otro Salir que ya esperaba, el tope sigue contando desde el primero.
    const antes = salirPendiente().length > 0 ? cuandoSeAnoto() : null;
    if (ahora.length > 0) localStorage.setItem(SALIR_PENDIENTE, JSON.stringify({ en: antes ?? Date.now(), sesiones: [...new Set([...salirPendiente(), ...ahora])] }));
  } catch {
    return [];
  }
  return ahora;
}

/** La billetera dice si tiene abierta en memoria una de estas sesiones (`wallet-pollar.ts`). */
let tieneAbierta: (sesiones: readonly string[]) => boolean = () => false;

export function alMirarLaCuentaAbierta(f: (sesiones: readonly string[]) => boolean): void {
  tieneAbierta = f;
}

/**
 * La herramienta dice si la página está quieta (`wallet-ui.ts`): fuera del momento del sorteo, sin lista sellada y sin entrar. Una lista
 * sellada que nadie sortea hace 15 minutos no cuenta.
 */
let quieta: () => boolean = () => true;
/** Y hace algo cuando la página queda quieta: sin la herramienta, enseguida. */
let esperarLaPaginaQuieta: (f: () => void) => void = (f) => f();

export function mirarSiLaPaginaEstaQuieta(f: () => boolean, cuando?: (g: () => void) => void): void {
  quieta = f;
  if (cuando) esperarLaPaginaQuieta = cuando;
}

/** ¿La página tiene abierta en memoria una de estas sesiones? Sin la billetera bajada, no. Nunca falla. */
export function laPaginaTieneAbierta(sesiones: readonly string[]): boolean {
  try {
    return tieneAbierta(sesiones);
  } catch {
    return false;
  }
}

/** Ya pasaron 15 minutos desde que se anotó el Salir que espera. */
const pasoElTope = (ahora = Date.now()): boolean => {
  const en = cuandoSeAnoto();
  return en !== null && ahora >= en + TOPE_DE_LA_ESPERA_MS;
};

/**
 * Cumple el Salir anotado si ni esta pestaña ni otra están ocupadas: cierra solo esas sesiones (`cerrarElProveedorDeEsteNavegador`).
 * Si esta página tiene abierta una de esas sesiones, además espera a que quede quieta: soltarla antes dejaría la pantalla con una cuenta
 * que ya no está. Con `forzar`, o pasados 15 minutos desde que se anotó, lo cumple igual en la pestaña con una lista sellada que nadie
 * sortea hace 15 minutos (`enReposoHaceMucho`): suelta la cuenta ahí mismo. Si otra espera con una lista sellada, se lo deja a ella.
 * Borra lo guardado en el acto, y si esta página tiene abierta una de esas sesiones y está en medio de otra cosa, como una entrada, la
 * suelta cuando quede quieta. Devuelve la cuenta que soltó esta página, con su cierre, o `null`.
 */
export function cumplirElSalirPendiente(forzar = false): CuentaSoltada | null {
  const sesiones = salirPendiente();
  if (sesiones.length === 0) return null;
  let conLaPaginaQuieta = false;
  if (forzar || pasoElTope()) {
    // Ni esta pestaña ni otra en medio de un sorteo, un pago o una firma: borrar la sesión ahí la cortaría en el acto.
    if (estaOcupada(true) || otraPestanaOcupada(Date.now(), true)) return null;
    // Otra pestaña espera con una lista sellada: lo cumple ella, que suelta su cuenta cuando lleva 15 minutos así. Si lo borrara otra, su
    // kit soltaría la sesión en el acto, quizás recién sellada, y la pantalla seguiría mostrando esa cuenta. Si esa pestaña se cierra, su
    // marca vence. Si esta también espera, suelta la suya mientras tanto (`soltarMientrasEspera`) y lo cumple la última.
    if (otraPestanaOcupada()) return null;
    // La lista sellada de esta pestaña es reciente: puede estar esperando su número.
    if (estaOcupada() && !enReposoHaceMucho()) return null;
    conLaPaginaQuieta = !laPaginaPuedeSoltar(sesiones);
  } else {
    if (estaOcupada() || otraPestanaOcupada()) return null;
    if (!laPaginaPuedeSoltar(sesiones)) return null;
  }
  try {
    localStorage.removeItem(SALIR_PENDIENTE);
  } catch {
    /* sin almacenamiento, la próxima vuelta lo cumple otra vez: no queda nada que borrar */
  }
  return cerrarElProveedorDeEsteNavegador(sesiones, conLaPaginaQuieta);
}

/** Lo que hace la página con la cuenta que soltó un Salir anotado (la herramienta se pinta sin cuenta). */
let alCumplir: ((soltada: CuentaSoltada) => void) | null = null;

export function alCumplirElSalir(f: (soltada: CuentaSoltada) => void): void {
  alCumplir = f;
}

/** Esta página no tiene abierta ninguna de esas sesiones, o está quieta. */
function laPaginaPuedeSoltar(sesiones: readonly string[]): boolean {
  try {
    return !tieneAbierta(sesiones) || quieta();
  } catch {
    return true;
  }
}

let enEspera: Promise<void> | null = null;
/** Vuelve a mirar enseguida en la espera que ya corre. */
let mirarYa: (() => void) | null = null;
/** Cuándo se cumple igual, aunque otra pestaña siga ocupada: solo lo pone la pestaña de Salir. */
let forzarEn = Number.POSITIVE_INFINITY;
/** Ya se pidió volver a mirar cuando la página quede quieta (`soltarMientrasEspera`). */
let esperandoQuieta = false;

/**
 * Mientras un Salir anotado espera a otra pestaña ocupada, esta suelta la cuenta que tenga abierta de esas sesiones, sin red y sin tocar
 * lo guardado, que la ocupada sigue usando (#718). Si la ocupada es esta, la conserva hasta terminar, o hasta que pasa el tope con una
 * lista sellada que nadie sortea hace 15 minutos. Si no está quieta, vuelve a mirar cuando lo esté.
 */
function soltarMientrasEspera(): void {
  const sesiones = salirPendiente();
  if (!laPaginaTieneAbierta(sesiones)) return;
  if (estaOcupada() && !(pasoElTope() && enReposoHaceMucho())) return;
  if (!laPaginaPuedeSoltar(sesiones)) {
    if (esperandoQuieta) return;
    esperandoQuieta = true;
    esperarLaPaginaQuieta(() => {
      mirarYa?.();
      esperandoQuieta = false;
    });
    return;
  }
  const soltada = soltarLaCuentaAbierta(sesiones, null, { sinBorrar: true });
  if (!soltada) return;
  if ("termina" in soltada) void soltada.termina.then(() => mirarYa?.());
  else alCumplir?.(soltada);
}

/**
 * Espera a que todas las pestañas estén libres para cumplir el Salir anotado: mira cuando una marca cambia, cuando esta pestaña queda
 * libre y cada 30 segundos, por las marcas que vencen sin aviso y por la página que queda quieta. Termina cuando ya no queda nada
 * anotado, lo cumpla esta pestaña u otra. A los 15 minutos de anotado lo cumple igual (`cumplirElSalirPendiente`), en cualquier
 * pestaña. `tope`: pasado ese tiempo desde ahora, también. Una sola espera por página: pedirla otra vez la hace mirar enseguida. Nunca
 * falla.
 */
export function cumplirElSalirCuandoSePueda(tope: number | null = null): Promise<void> {
  if (tope !== null) forzarEn = Math.min(forzarEn, Date.now() + tope);
  if (enEspera) {
    mirarYa?.();
    return enEspera;
  }
  let termino = false;
  const espera = new Promise<void>((resolver) => {
    let reloj: ReturnType<typeof setTimeout> | undefined;
    let dejarDeOir: () => void = () => undefined;
    const terminar = (): void => {
      clearTimeout(reloj);
      if (typeof removeEventListener === "function") removeEventListener("storage", alCambiar);
      dejarDeOir();
      termino = true;
      enEspera = null;
      mirarYa = null;
      forzarEn = Number.POSITIVE_INFINITY;
      resolver();
    };
    const intentar = (): void => {
      if (termino) return;
      clearTimeout(reloj);
      const soltada = cumplirElSalirPendiente(Date.now() >= forzarEn);
      if (soltada || salirPendiente().length === 0) {
        terminar();
        if (soltada) alCumplir?.(soltada);
        return;
      }
      soltarMientrasEspera();
      const en = cuandoSeAnoto();
      const vence = Math.min(forzarEn, en === null ? Number.POSITIVE_INFINITY : en + TOPE_DE_LA_ESPERA_MS) - Date.now();
      // Pasado el tope, una pestaña que sigue sorteando o pagando frena igual: se vuelve a mirar en el latido, no en el acto.
      reloj = setTimeout(intentar, vence > 0 ? Math.min(LATIDO_MS, vence) : LATIDO_MS);
    };
    const alCambiar = (ev: StorageEvent): void => {
      if (ev.key === null || ev.key === SALIR_PENDIENTE || ev.key.startsWith(MARCA_OCUPADA)) intentar();
    };
    if (typeof addEventListener === "function") addEventListener("storage", alCambiar);
    dejarDeOir = alQuedarLibre(intentar);
    mirarYa = intentar;
    intentar();
  });
  if (!termino) enEspera = espera;
  return espera;
}

let oyendo = false;

/**
 * Una página que puede cumplir un Salir anotado (la herramienta, o la billetera en las páginas sin ella): lo mira al abrir, cuando otra
 * pestaña lo anota, cuando esta deja de estar ocupada y al volver a la pestaña o con Atrás, porque una pestaña congelada no oye nada. Oye
 * una sola vez por página, y mira cada vez que se llama.
 */
export function oirElSalirPendiente(): void {
  const mirar = (): void => {
    if (salirPendiente().length > 0) void cumplirElSalirCuandoSePueda();
  };
  if (!oyendo && typeof addEventListener === "function") {
    oyendo = true;
    addEventListener("storage", (ev) => {
      if (ev.key === SALIR_PENDIENTE && ev.newValue !== null) mirar();
    });
    addEventListener("pageshow", mirar);
    // El aviso de la pestaña que vuelve sube del documento a la ventana.
    addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") mirar();
    });
    alQuedarLibre(mirar);
  }
  mirar();
}

/** Lo que el kit necesita de un almacén: leer, guardar y borrar, con promesas. */
export interface AlmacenDelKit {
  get(k: string): Promise<string | null>;
  set(k: string, v: string): Promise<void>;
  remove(k: string): Promise<void>;
}

/**
 * El almacén del navegador para un cliente del kit que se arma mientras un Salir anotado espera a otra pestaña ocupada: el mismo, pero
 * sin las sesiones anotadas ni las que ya se cerraron. Esas filas siguen guardadas porque la otra pestaña las usa, y un cliente nuevo
 * las retomaría: quien viene después entraría con la cuenta de quien salió. Se mira en cada lectura, así tampoco las retoma cuando la
 * otra pestaña las renueva. Como el cliente no las ve, tampoco las borra. Nunca falla: sin almacenamiento, nada.
 */
export function almacenSinLoAnotado(): AlmacenDelKit {
  return {
    get: async (k) => {
      try {
        const v = localStorage.getItem(k);
        if (v === null || !k.endsWith(":session")) return v;
        const id = sesionDeLaFila(v);
        return id !== null && (salirPendiente().includes(id) || sesionesQueSeCerraron().includes(id)) ? null : v;
      } catch {
        return null;
      }
    },
    set: async (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* sin almacenamiento, la sesión vive solo en memoria */
      }
    },
    remove: async (k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        /* sin almacenamiento no había nada */
      }
    },
  };
}

/**
 * Antes de entrar con la cuenta del proveedor: un Salir anotado que espera a otra pestaña se cumple si ya se puede. Si no, dice que hay
 * que esperar: la entrada nueva guardaría su sesión en la misma fila que la otra pestaña está usando, y le cambiaría la cuenta en medio
 * del sorteo o del pago. Sin red y en el acto, así no demora la ventana de Google.
 */
export function esperaUnSalir(): boolean {
  if (salirPendiente().length === 0) return false;
  cumplirElSalirPendiente();
  return salirPendiente().length > 0;
}
