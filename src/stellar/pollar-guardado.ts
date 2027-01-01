import { LEGACY_POLLAR_INTENT_KEY, pollarIntentKey } from "./pollar-config";
import { LATIDO_MS, MARCA_OCUPADA, TOPE_DE_LA_ESPERA_MS, actualizarLaMarca, alQuedarLibre, alguienEstaEntrando, estaOcupada, latirLaMarca, marcarMientrasSeAvisa, otraLaConservaAparte, otraPestanaOcupada } from "./pollar-ocupada";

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
 *    minutos desde que se anotó, una pestaña con una lista sellada que nadie sorteó ya no lo frena: lo cumple ella misma. Borra lo
 *    guardado, así otra persona puede entrar, y conserva la cuenta solo en su memoria, aparte de lo guardado
 *    (`alApartarLaCuenta`), para terminar ese sorteo. La suelta cuando se cierra el resultado. Mientras tanto la herramienta no la
 *    muestra ni deja abrirla (`wallet-ui.ts`). Con listas selladas en varias pestañas, cada una aparta la suya, lo cumple la última en
 *    hacerlo, y al proveedor se le avisa recién cuando ninguna la conserva. Una en medio de un sorteo, un pago o una firma no se corta
 *    nunca. Solo cierra esas sesiones: la de quien entró después tiene otro número y queda. Mientras espera, ningún cliente nuevo ve esas
 *    sesiones (`almacenSinLoAnotado`) y no se entra con la cuenta del proveedor en este navegador: la entrada nueva pisaría la fila que la otra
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
 *    por terminada cuando vence. El de una cuenta apartada lo da también la pestaña que la conservaba, al soltarla: no depende de que la
 *    de Salir siga abierta.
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
  /** Nadie tocó Salir: en una página sin la herramienta quisieron entrar con otra cuenta (`anotarSalirPendiente`). */
  paraCambiar?: true;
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
    // Se mira antes: al soltarla ya no se sabe qué sesión era.
    const paraCambiar = laPaginaTieneAbierta([...paraCambiarEn(SALIR_PENDIENTE), ...paraCambiarEn(SE_CERRO_EL_PROVEEDOR)]);
    const soltada = soltar?.(sesiones, borradas, como) ?? null;
    return paraCambiar && soltada && "cuenta" in soltada ? { ...soltada, paraCambiar } : soltada;
  } catch {
    return null;
  }
}

const listaDeTextos = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);

/**
 * Las sesiones que dice una de las listas guardadas (`{ en, sesiones, cambio, duenos, relevo }`), o ninguna si no se puede leer. `cambio`:
 * las de esa lista que no son de un Salir, sino de alguien que quiso entrar con otra cuenta. `relevo`: las de `cambio` después de las que
 * alguien tocó Salir, sin que se sepa que fue la misma persona. Lo que no tiene nada que decir falta.
 */
function sesionesDe(clave: string, cuales: "sesiones" | "cambio" | "relevo" = "sesiones"): string[] {
  try {
    const texto = localStorage.getItem(clave);
    if (texto === null) return [];
    return listaDeTextos((JSON.parse(texto) as Partial<Record<typeof cuales, unknown>> | null)?.[cuales]);
  } catch {
    return [];
  }
}

/** De qué persona es cada sesión, con el número que le da el kit. De la que no se sabe, no hay nada. */
type Duenos = Map<string, string>;

/** Las personas que dice una de esas listas, o nadie si no se puede leer. */
function duenosDe(clave: string): Duenos {
  try {
    const pares = (JSON.parse(localStorage.getItem(clave) ?? "null") as { duenos?: unknown } | null)?.duenos;
    return new Map(Array.isArray(pares) ? pares.map(listaDeTextos).flatMap(([s, d]) => (s && d ? [[s, d] as const] : [])) : []);
  } catch {
    return new Map();
  }
}

/** Las personas de las filas que guarda el kit. */
function duenosDeLasFilas(filas: readonly { id: string | null; fila: string }[]): Duenos {
  const van: Duenos = new Map();
  for (const { id, fila } of filas) {
    try {
      const { userId, user } = JSON.parse(fila) as { userId?: unknown; user?: { id?: unknown } };
      const dueno = userId ?? user?.id;
      if (id && typeof dueno === "string" && dueno) van.set(id, dueno);
    } catch {
      /* una fila que no se entiende no dice de quién es */
    }
  }
  return van;
}

/** De quién es cada sesión guardada en este navegador, o de nadie si no se puede leer. Se pide antes de borrarlas: después ya no se sabe. */
export function duenosDeLasGuardadas(): Duenos {
  try {
    return duenosDeLasFilas(filasDeSesion());
  } catch {
    return new Map();
  }
}

/**
 * Las de `cambio` que siguen siendo de un cambio de cuenta después de que salieron `salen`: un Salir de verdad manda sobre las de esa misma
 * persona, y nunca sobre las de otra (#718). Si no se sabe de quién es una, queda como estaba.
 */
function sinLasDeQuienSale(cambio: readonly string[], salen: readonly string[], duenos: Duenos): string[] {
  const personas = new Set(salen.flatMap((s) => duenos.get(s) ?? []));
  return cambio.filter((s) => !salen.includes(s) && !personas.has(duenos.get(s) ?? ""));
}

/** Las de una lista que se cerraron para cambiar de cuenta, sin las de quien después tocó Salir, aunque ese Salir todavía espere. */
function paraCambiarEn(clave: string): string[] {
  const pendientes = sesionesDe(SALIR_PENDIENTE, "cambio");
  const salen = sesionesDe(SALIR_PENDIENTE).filter((s) => !pendientes.includes(s));
  return sinLasDeQuienSale(sesionesDe(clave, "cambio"), salen, new Map([...duenosDe(SE_CERRO_EL_PROVEEDOR), ...duenosDe(SALIR_PENDIENTE)]));
}

/** Escribe una de esas listas. Falla si el navegador no deja escribir. */
function anotarLista(clave: string, en: number, sesiones: readonly string[], cambio: readonly string[], duenos: Duenos, relevo: readonly string[] = []): void {
  const siHay = <T>(x: readonly T[]): readonly T[] | undefined => (x.length > 0 ? x : undefined);
  localStorage.setItem(clave, JSON.stringify({ en, sesiones, cambio: siHay(cambio), duenos: siHay([...duenos].filter(([s]) => sesiones.includes(s))), relevo: siHay(relevo) }));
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

/**
 * Solo para la cabecera (#718): un cambio de cuenta no es Salir, pero si después entró otra persona ya no se muestra la cuenta anterior.
 * También si entró y salió mientras esta pestaña dormía: su sesión quedó anotada después de la de esta página, o quedó anotado que alguien
 * tocó Salir, si en el navegador no había ninguna guardada. La misma persona que vuelve a entrar trae otro número de sesión y no es otra: se
 * mira de quién es cada una, y la que no se sabe cuenta como de otra. `deAntes`: las sesiones que ya estaban guardadas cuando entró la cuenta de esta página (la de la otra red). No son de alguien que entró después.
 */
export function cambioDeLaPagina(deAntes: readonly string[] = []): "sin-relevo" | "con-relevo" | null {
  let cambia = false;
  const suyas: string[] = [], otras: (string | null)[] = [];
  for (const clave of [SALIR_PENDIENTE, SE_CERRO_EL_PROVEEDOR]) {
    const sesiones = sesionesDe(clave), suya = sesiones.findIndex((s) => laPaginaTieneAbierta([s])), sesion = sesiones[suya];
    if (sesion === undefined) continue;
    const cambio = paraCambiarEn(clave);
    if (laPaginaTieneAbierta(sesiones.filter((s) => !cambio.includes(s)))) return null;
    cambia = true;
    suyas.push(sesion);
    if (laPaginaTieneAbierta(sesionesDe(clave, "relevo"))) otras.push(null);
    otras.push(...sesiones.slice(suya + 1));
  }
  if (!cambia) return null;
  try {
    otras.push(...filasDeSesion().map(({ id }) => id));
  } catch {
    return "con-relevo";
  }
  const duenos: Duenos = new Map([...duenosDe(SE_CERRO_EL_PROVEEDOR), ...duenosDe(SALIR_PENDIENTE), ...duenosDeLasGuardadas()]);
  const personas = new Set(suyas.flatMap((s) => duenos.get(s) ?? []));
  return otras.some((id) => id === null || !(deAntes.includes(id) || laPaginaTieneAbierta([id]) || personas.has(duenos.get(id) ?? ""))) ? "con-relevo" : "sin-relevo";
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
 *
 * `solo` (un Salir anotado que se cumple después): borra solo las filas de esas sesiones, y las marcas de por dónde entró solo si no
 * queda ninguna sesión del kit ni hay nadie entrando, porque la que queda es de quien entró después.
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
    if (!solo || (!haySesionDelKitGuardada() && !alguienEstaEntrando())) for (const clave of [pollarIntentKey("mainnet"), pollarIntentKey("testnet"), LEGACY_POLLAR_INTENT_KEY]) localStorage.removeItem(clave);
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
  try {
    for (const { clave, id } of filasDeSesion()) if (id !== null && sesiones.includes(id)) localStorage.removeItem(clave);
  } catch {
    /* sin almacenamiento no quedó nada */
  }
}

/** Las filas donde el kit guarda sus sesiones en este navegador, con la sesión de cada una. Sin almacenamiento, falla. */
function filasDeSesion(): { id: string | null; clave: string; fila: string }[] {
  const van: ReturnType<typeof filasDeSesion> = [];
  for (let i = 0; i < localStorage.length; i++) {
    const clave = localStorage.key(i);
    const fila = clave?.startsWith("pollar:") && clave.endsWith(":session") ? localStorage.getItem(clave) : null;
    if (clave && fila !== null) van.push({ id: sesionDeLaFila(fila), clave, fila });
  }
  return van;
}

/** Las sesiones del kit guardadas en este navegador, o ninguna si no se puede leer. */
export function sesionesGuardadas(): string[] {
  try {
    return filasDeSesion().flatMap(({ id }) => id ?? []);
  } catch {
    return [];
  }
}

/** ¿Hay alguna sesión del kit guardada en este navegador? Después de Salir, quiere decir que alguien entró. */
export function haySesionDelKitGuardada(): boolean {
  try {
    return filasDeSesion().length > 0;
  } catch {
    // Sin almacenamiento no se sabe: no hay ninguna a la vista.
    return false;
  }
}

/**
 * Salir (`wallet-ui.ts`): borra lo guardado del proveedor, les dice a las otras pestañas qué sesiones se cerraron (sumadas a las de un
 * Salir anterior que todavía vale) y suelta la cuenta de esta página, que le avisa al proveedor por detrás. Si la página no tenía
 * ninguna abierta, el aviso de las sesiones borradas lo da igual la billetera, sin que nadie lo espere. Lo primero no depende de lo
 * demás: si el navegador no deja escribir, la cuenta de esta página se cierra igual. Devuelve la cuenta que soltó, con el cierre que
 * sigue por detrás, o `null` si no tenía ninguna. `paraCambiar`: las que se cierran sin que nadie tocara Salir. Un Salir de verdad manda
 * también sobre las que esa misma persona cerró antes para cambiar de cuenta y otra pestaña todavía conserva. Las de otra persona quedan
 * como un cambio: nadie salió de ellas, y el sorteo que tienen a la vista queda (#718). `anotados`: de quién son las que ya no están guardadas.
 */
export function cerrarElProveedorDeEsteNavegador(solo?: readonly string[], conLaPaginaQuieta = false, paraCambiar: readonly string[] = [], anotados: Duenos = new Map()): CuentaSoltada | null {
  const borradas = borrarLoDelProveedorGuardado(solo);
  // Las de un Salir anotado van todas, aunque su fila ya no esté: una pestaña puede tenerla todavía en memoria.
  const sesiones = solo ? [...solo] : borradas.map((b) => b.id);
  try {
    const todas = [...sesionesQueSeCerraron().filter((s) => !sesiones.includes(s)), ...sesiones].slice(-SESIONES_QUE_SE_RECUERDAN);
    const salen = solo ? sesiones.filter((s) => !paraCambiar.includes(s)) : sesiones;
    const duenos: Duenos = new Map([...duenosDe(SE_CERRO_EL_PROVEEDOR), ...anotados, ...duenosDeLasFilas(borradas)]);
    const deAntes = sinLasDeQuienSale(sesionesDe(SE_CERRO_EL_PROVEEDOR, "cambio").filter((s) => !sesiones.includes(s) && todas.includes(s)), salen, duenos);
    const cambio = [...deAntes, ...sinLasDeQuienSale(paraCambiar, salen, duenos)];
    const relevo = !solo || salen.length > 0 ? deAntes : sesionesDe(SE_CERRO_EL_PROVEEDOR, "relevo").filter((s) => deAntes.includes(s));
    // De quién es se guarda solo de las de un cambio, que son las que un Salir puede pisar después.
    anotarLista(SE_CERRO_EL_PROVEEDOR, Date.now(), todas, cambio, new Map([...duenos].filter(([s]) => cambio.includes(s))), relevo);
  } catch {
    /* sin poder escribir, las otras pestañas no se enteran: lo guardado ya no está */
  }
  if (conLaPaginaQuieta) {
    // La página tiene abierta una de esas sesiones y no está quieta: lo guardado ya no está, y la cuenta que tiene en memoria se suelta
    // cuando quede quieta, así la pantalla nunca muestra una cuenta que ya no tiene detrás. El borrado de esta misma pestaña no le llega
    // a su kit, que sigue con la sesión hasta entonces.
    esperarLaPaginaQuieta(() => {
      const soltada = soltarYAvisar(sesiones, borradas, true);
      // Si su kit renovó la sesión mientras tanto, no queda guardada.
      borrarLasSesionesQueSeCerraron(sesiones);
      if (soltada) alCumplir?.(soltada);
    });
    return null;
  }
  return soltarYAvisar(sesiones, borradas, solo !== undefined);
}

/**
 * Suelta la cuenta de esta página y le avisa al proveedor que cierre las sesiones borradas. La que otra pestaña conserva para terminar
 * su sorteo se le avisa recién cuando esa termina: con la sesión cerrada en el proveedor, ese sorteo no se podría guardar (#718).
 */
function soltarYAvisar(sesiones: readonly string[], borradas: readonly SesionBorrada[], soloSiEsUna: boolean): CuentaSoltada | null {
  const deOtra = sesiones.filter((s) => otraLaConservaAparte(s));
  const ahora = borradas.filter((b) => !deOtra.includes(b.id));
  avisarCuandoNadieLaConserve(borradas.filter((b) => deOtra.includes(b.id)));
  if (deOtra.length > 0 && laPaginaTieneAbierta(deOtra)) {
    void avisarAlProveedor(ahora);
    const sinAvisar = (): CuentaSoltada | null => {
      const soltada = soltarLaCuentaAbierta(deOtra, null, { sinBorrar: true });
      if (!soltada || "cuenta" in soltada) return soltada;
      // En medio de un pago o una firma: la suelta cuando termina, y la página se entera para pintarse sin ella.
      void soltada.termina.then(() => {
        const despues = sinAvisar();
        if (despues) alCumplir?.(despues);
      });
      return null;
    };
    return sinAvisar();
  }
  const soltada = soltarLaCuentaAbierta(sesiones, ahora, { soloSiEsUna });
  if (soltada && "cuenta" in soltada) return soltada;
  void avisarAlProveedor(ahora);
  return null;
}

/**
 * Le avisa al proveedor cuando ninguna otra pestaña conserva esas sesiones. Lo piden la pestaña que cumplió el Salir y, al soltarla, la que
 * la conservaba: alcanza con que una de las dos siga abierta. La que avisa, enseguida o después de esperar, deja su marca hasta que el
 * aviso termina, así ninguna otra borra en medio la llave con que se firma. Mientras espera a otra no la deja: ninguna espera a la otra.
 *
 * Mientras espera, toma del canal cada renovación que hace la que la conserva, solo en memoria: la que se borró de lo guardado deja de
 * servir con la primera, y si esa pestaña se cierra de golpe, el aviso lo da esta.
 */
export function avisarCuandoNadieLaConserve(borradas: readonly SesionBorrada[]): void {
  if (borradas.length === 0) return;
  // La que esta misma página conservaba aparte pudo renovarse después de borrarla de lo guardado: va como quedó.
  let alDia = borradas.map((b) => ultimasApartadas.get(b.id) ?? b);
  const laConservaOtra = (): boolean => alDia.some((b) => otraLaConservaAparte(b.id));
  const avisar = (): void => {
    const aviso = avisarAlProveedor(alDia);
    for (const b of alDia) marcarMientrasSeAvisa(b.id, aviso);
  };
  if (!laConservaOtra()) return avisar();
  const canal = abrirElCanal();
  if (canal) {
    canal.onmessage = (ev: MessageEvent<{ clave?: unknown; fila?: unknown } | null>) => {
      const { clave, fila } = ev.data ?? {};
      if (typeof clave !== "string" || typeof fila !== "string") return;
      const id = sesionDeLaFila(fila);
      alDia = alDia.map((b) => (b.id === id ? { id: b.id, clave, fila } : b));
    };
  }
  const mirar = (): void => {
    if (laConservaOtra()) {
      setTimeout(mirar, LATIDO_MS);
      return;
    }
    canal?.close();
    avisar();
  };
  setTimeout(mirar, LATIDO_MS);
  actualizarLaMarca();
}

function apartarLaCuenta(sesiones: readonly string[]): void {
  try {
    apartar(sesiones);
  } catch {
    /* sin apartarla, la página sigue con la cuenta como antes */
  }
  // Las otras pestañas se enteran en el acto de que borrar lo guardado ya no la corta, y de que esta la conserva aunque no esté ocupada:
  // si no, le avisarían al proveedor que la cierre.
  if (estaOcupada()) latirLaMarca();
  else actualizarLaMarca();
}

/** La billetera le avisa al proveedor por detrás que cierre las sesiones borradas que ninguna página tenía abiertas. Nadie lo espera. */
function avisarAlProveedor(borradas: readonly SesionBorrada[]): Promise<void> {
  if (borradas.length === 0) return Promise.resolve();
  return import("./wallet-pollar")
    .then((m) => m.cerrarSesionesBorradas(borradas))
    .catch(() => undefined);
}

/**
 * Salir con otra pestaña ocupada (`wallet-ui.ts`): anota en el navegador las sesiones del kit que hay que cerrar, sumadas a las de otro
 * Salir anotado, sin borrar nada. Devuelve las de ahora. Sin almacenamiento, ninguna.
 *
 * `paraCambiar`: no es un Salir, sino la página del celular donde quisieron entrar con otra cuenta (`cerrarSinCortar`). Se cierran igual,
 * pero la herramienta de otra pestaña no lo toma como que alguien salió de ella: el sorteo que tiene a la vista queda (#718). Un Salir de
 * verdad sobre la misma sesión, antes o después, manda.
 */
export function anotarSalirPendiente(paraCambiar = false): string[] {
  const ahora = sesionesGuardadas();
  try {
    // Con otro Salir que ya esperaba, el tope sigue contando desde el primero.
    const antes = salirPendiente().length > 0 ? cuandoSeAnoto() : null;
    const yaEstaban = salirPendiente(), eranCambio = sesionesDe(SALIR_PENDIENTE, "cambio");
    const cambio = paraCambiar ? [...eranCambio, ...ahora.filter((s) => !yaEstaban.includes(s))] : eranCambio.filter((s) => !ahora.includes(s));
    const duenos: Duenos = new Map([...duenosDe(SALIR_PENDIENTE), ...duenosDeLasFilas(filasDeSesion())]);
    if (ahora.length > 0) anotarLista(SALIR_PENDIENTE, antes ?? Date.now(), [...new Set([...yaEstaban, ...ahora])], cambio, duenos);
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
 * Aparta de lo guardado la cuenta que esta página tiene abierta, si es una de estas sesiones: su kit deja de mirar el navegador y de
 * escribir en él. La página la usa para terminar el sorteo ya sellado, sin tomar la cuenta de quien entre después en otra pestaña y sin
 * pisarle lo guardado cuando renueva la suya (#718).
 */
let apartar: (sesiones: readonly string[]) => void = () => undefined;

export function alApartarLaCuenta(f: (sesiones: readonly string[]) => void): void {
  apartar = f;
}

/** La herramienta dice si la página está quieta (`wallet-ui.ts`): fuera del momento del sorteo, sin lista sellada y sin entrar. */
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

/** Ya pasaron 15 minutos desde que se anotó el Salir que espera, o su hora no puede ser: el reloj de la compu se atrasó después. */
const pasoElTope = (ahora = Date.now()): boolean => {
  const en = cuandoSeAnoto();
  return en !== null && (ahora >= en + TOPE_DE_LA_ESPERA_MS || en > ahora + TOPE_DE_LA_ESPERA_MS);
};

/**
 * Cumple el Salir anotado si ni esta pestaña ni otra están ocupadas: cierra solo esas sesiones (`cerrarElProveedorDeEsteNavegador`).
 * Si esta página tiene abierta una de esas sesiones, además espera a que quede quieta: soltarla antes dejaría la pantalla con una cuenta
 * que ya no está. Con `forzar`, o pasados 15 minutos desde que se anotó, lo cumple igual en la pestaña con una lista sellada que nadie
 * sorteó: aparta primero la cuenta, y si otra espera igual y todavía no la apartó, se lo deja a ella. Borra lo guardado en el acto, y si
 * esta página tiene abierta una de esas sesiones sin estar quieta, la suelta cuando quede quieta: la lista sellada se sortea y se guarda
 * con la cuenta que la selló. Devuelve la cuenta que soltó esta página, con su cierre, o `null`.
 */
export function cumplirElSalirPendiente(forzar = false): CuentaSoltada | null {
  const sesiones = salirPendiente();
  if (sesiones.length === 0) return null;
  let conLaPaginaQuieta = false;
  if (forzar || pasoElTope()) {
    // Ni esta pestaña ni otra en medio de un sorteo, un pago o una firma: borrar la sesión ahí la cortaría en el acto.
    if (estaOcupada(true) || otraPestanaOcupada(Date.now(), true)) return null;
    conLaPaginaQuieta = !laPaginaPuedeSoltar(sesiones);
    if (conLaPaginaQuieta) apartarLaCuenta(sesiones);
    // Otra pestaña espera con una lista sellada y todavía no apartó su cuenta: lo cumple ella. Si lo borrara otra, su kit soltaría la
    // sesión en el acto y ese sorteo no se podría guardar. Con una lista sellada en cada una, las dos la apartan y ninguna espera a la
    // otra para siempre. Si esa pestaña se cierra, su marca vence.
    if (otraPestanaOcupada()) return null;
  } else {
    if (estaOcupada() || otraPestanaOcupada()) return null;
    if (!laPaginaPuedeSoltar(sesiones)) return null;
  }
  const paraCambiar = sesionesDe(SALIR_PENDIENTE, "cambio"), duenos = duenosDe(SALIR_PENDIENTE);
  try {
    localStorage.removeItem(SALIR_PENDIENTE);
  } catch {
    /* sin almacenamiento, la próxima vuelta lo cumple otra vez: no queda nada que borrar */
  }
  return cerrarElProveedorDeEsteNavegador(sesiones, conLaPaginaQuieta, paraCambiar, duenos);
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
 * lo guardado, que la ocupada sigue usando (#718). Si la ocupada es esta, la conserva hasta terminar. Si no está quieta, vuelve a mirar
 * cuando lo esté.
 */
function soltarMientrasEspera(): void {
  const sesiones = salirPendiente();
  if (!laPaginaTieneAbierta(sesiones)) return;
  if (estaOcupada()) return;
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

/** Por donde las pestañas que conservan la misma cuenta aparte de lo guardado se pasan la sesión renovada, de memoria a memoria. */
const CANAL_DE_LO_APARTADO = "tinkazo.pollar.aparte";

function abrirElCanal(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CANAL_DE_LO_APARTADO);
  } catch {
    return null;
  }
}

/** Los clientes apartados, con cómo cerrar su canal y su sesión como quedó en la última renovación. */
const apartados = new WeakMap<object, { cerrar: () => void; ultima: SesionBorrada | null }>();

/** Lo mismo por sesión, mientras el cliente siga abierto: el aviso de una sesión borrada antes sale con la última (`avisarCuandoNadieLaConserve`). */
const ultimasApartadas = new Map<string, SesionBorrada>();

/** ¿Este cliente ya sigue aparte de lo guardado? */
export const estaApartado = (client: object): boolean => apartados.has(client);

/**
 * La sesión de un cliente apartado como está ahora, para avisarle al proveedor que la cierre: la que se borró de lo guardado deja de
 * servir con la primera renovación. Solo en memoria. `null` si no está apartado o no se pudo leer.
 */
export const loApartado = (client: object): SesionBorrada | null => apartados.get(client)?.ultima ?? null;

/** El cliente se suelta: deja de oír a las otras pestañas. */
export function cerrarLoApartado(client: object): void {
  apartados.get(client)?.cerrar();
}

/** La fila donde está guardada esta sesión del kit, o `null`. */
function filaDeLaSesion(id: unknown): SesionBorrada | null {
  try {
    return filasDeSesion().find((f): f is SesionBorrada => f.id !== null && f.id === id) ?? null;
  } catch {
    // Sin almacenamiento no hay fila.
    return null;
  }
}

/**
 * Un cliente del kit que sigue con su sesión en memoria, sin dejar que lo guardado se la cambie ni guardarla él (`alApartarLaCuenta`). El
 * kit no tiene cómo pedirlo: se le cambia su oyente y su almacén. `pollar-guardado-kit.test.ts` comprueba con el kit instalado que alcanza.
 *
 * Cada renovación deja sin valor la anterior. Si dos pestañas conservan la misma sesión, la que renueva se la pasa a la otra por un canal
 * que no guarda nada. Y mientras su fila siga guardada, porque a la otra le falta apartarse, la renueva ahí y toma de ahí la que renueve
 * la otra. De otra sesión no toma ni toca nada.
 */
export function apartarElCliente(client: object): void {
  if (apartados.has(client)) return;
  const kit = client as { _storageEventHandler?: unknown; _storage?: unknown; getAuthState?: () => { session?: { clientSessionId?: unknown } | null } };
  const deSiempre = typeof kit._storageEventHandler === "function" ? (kit._storageEventHandler as (ev: Pick<StorageEvent, "key" | "newValue" | "storageArea">) => void) : null;
  const abierta = (): unknown => kit.getAuthState?.().session?.clientSessionId;
  const sesion = abierta();
  const esLaSuya = (fila: unknown): fila is string => typeof fila === "string" && typeof sesion === "string" && sesionDeLaFila(fila) === sesion;
  const cerrar = (): void => {
    canal?.close();
    if (typeof sesion === "string") ultimasApartadas.delete(sesion);
  };
  const apartado = { cerrar, ultima: filaDeLaSesion(sesion) };
  const anotar = (clave: string, fila: string): void => {
    if (typeof sesion !== "string") return;
    apartado.ultima = { id: sesion, clave, fila };
    ultimasApartadas.set(sesion, apartado.ultima);
  };
  // Sin canal, cada pestaña renueva la suya.
  const canal = abrirElCanal();
  /** La sesión renovada que el kit está tomando: la lee en el mismo momento en que se le avisa. */
  let renovada: string | null = null;
  const tomar = (clave: unknown, fila: unknown): void => {
    if (typeof clave !== "string" || !esLaSuya(fila) || abierta() !== sesion) return;
    anotar(clave, fila);
    renovada = fila;
    deSiempre?.({ key: clave, newValue: fila, storageArea: null });
    renovada = null;
  };
  const oyente = (ev: StorageEvent): void => tomar(ev.key, ev.newValue);
  if (deSiempre && typeof removeEventListener === "function") {
    removeEventListener("storage", deSiempre as unknown as EventListener);
    addEventListener("storage", oyente);
    // Al soltarse, el kit saca el oyente que tenga anotado.
    kit._storageEventHandler = oyente;
  }
  if (canal) canal.onmessage = (ev: MessageEvent<{ clave?: unknown; fila?: unknown } | null>) => tomar(ev.data?.clave, ev.data?.fila);
  kit._storage = {
    get: async (k) => (k.endsWith(":session") ? renovada : null),
    set: async (k, v) => {
      if (!k.endsWith(":session") || !esLaSuya(v)) return;
      anotar(k, v);
      try {
        if (esLaSuya(localStorage.getItem(k))) localStorage.setItem(k, v);
      } catch {
        /* sin almacenamiento no hay fila que renovar */
      }
      canal?.postMessage({ clave: k, fila: v });
    },
    remove: async () => undefined,
  } satisfies AlmacenDelKit;
  apartados.set(client, apartado);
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
