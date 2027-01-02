/**
 * Lo que la llave dejó en el almacén y se lee sin el módulo de la llave (paquete F, vueltas 2 a 4 de la revisión). Archivo chico,
 * en la puerta, que solo importa `dueno.ts`: lo lee también el botón de sellar (`src/ui/llave-sello.ts`).
 *
 * En un navegador que usan varias personas, cada una ve solo lo suyo: todo lo que se pregunta acá recibe a la persona que está
 * adentro (la dirección de su sesión) y mira la marca de cada cosa guardada (`dueno.ts`). Una cuenta de sellar sin marca, de antes
 * de que existiera, no es de nadie. Un sello sin resolver sin marca sí cuenta, para no sellar dos veces la misma lista.
 *
 * - Lo que quedó sin resolver de una lista: un sello guardado que pudo haber salido (`pendiente.ts`) o una marca de que alguna
 *   pestaña lo está firmando. Las filas se validan acá con las mismas reglas con que las lee el módulo (`esFilaDePendiente` y
 *   `esFilaDeMarca`, que usa también `pendiente.ts`): una fila que el módulo no tomaría no traba la lista ni salta las guardas
 *   del sello. `src/ui/freeze.ts` lo pregunta con `hayAlgoSinResolver` antes de cualquier camino que selle.
 * - Los sorteos que se sellaron con la llave (`seSelloConLaLlave`): los que se anotaron en este navegador al sellar
 *   (`anotarSelladoConLlave`) y los que Mis sorteos sabe que son de una cuenta de sellar. El sorteo de una lista sellada así no pasa
 *   por las compuertas de la cuenta del proveedor (`src/ui/draw.ts`) y lo graba solo el servicio (`src/ui/grabar-sorteo.ts`).
 * - Si este aparato guarda una cuenta de sellar de quien está adentro (`hayCuentaGuardada`), para no bajar lo de la llave cuando no
 *   hace falta, y sacar las que el servicio dice que están marcadas perdidas (`olvidarLasPerdidas`, #608).
 * - Las cuentas de sellar que se sabe que son de cada persona (`anotarMisCuentas` y `misCuentas`), también las de sus otros
 *   aparatos: con ellas Mis sorteos le pregunta a la cadena (`src/ui/llave-historia.ts`).
 * - Quién eligió Ahora no en la oferta de preparar el aparato (`anotarAhoraNo` y `ahoraNoVigente`): vale para esa persona, y a las
 *   demás de este navegador se les sigue ofreciendo.
 * - El descanso de la pantalla de preparar en esta pestaña (`anotarDescanso` y `enDescanso`, #694), después de cancelar el aviso del
 *   sistema y tocar Ahora no.
 * - Lo que el portero atiende hoy con la llave, el cupón y la venta (`recordarLoQueAtiende` y `loQueAtiendeRecordado`): así Tu cuenta
 *   pinta Sumar sorteos y Tengo un cupón desde la primera vez, sin saltar cuando llega la respuesta.
 *
 * `freeze.ts`, `draw.ts`, `grabar-sorteo.ts` y `account.ts` lo importan fijo y lo usan solo detrás del literal de la bandera: viaja
 * con ellos, así que no hay nada que esperar a que baje, y apagada, como acá nada corre al cargar, el armado no lo lleva.
 */
import { esDe, esDeOtra, esMarca, esMarcaDe, marcaPara } from "./dueno";

/**
 * Cuánto vive un sello guardado que pudo haber salido: más que las 24 horas en que el portero decide un sello ajeno sin número
 * (`AJENO_POR_VER_MS` del paquete D: a las 24 horas lee el contrato y, si el sorteo no está, devuelve el derecho). Hasta que la
 * ruta 9 o la red digan en qué quedó, esa lista no se sella de ninguna otra forma.
 */
export const VIDA_DEL_PENDIENTE_MS = 30 * 3600_000;
/** Cuánto vale la marca de firmando: más que el tope del desbloqueo más lento (75 s y su margen). */
export const VIDA_DE_LA_MARCA_MS = 2 * 60_000;
/** Cuánto se recuerda que un sorteo se selló con la llave: lo que el portero guarda sus sellos (35 días). */
export const VIDA_DE_LOS_SELLADOS_MS = 35 * 24 * 3600_000;
/** Cuántos sorteos sellados con la llave se recuerdan por red, como mucho (los más nuevos). */
export const MAX_SELLADOS = 50;

export const claveDelPendiente = (red: string): string => `tinkazo.llave.${red}.pendiente`;
export const claveDeLaMarca = (red: string): string => `tinkazo.llave.${red}.firmando`;
export const claveDeLosSellados = (red: string): string => `tinkazo.llave.${red}.sellados`;
/** La clave del id de esta pestaña en el almacén de la pestaña (`sessionStorage`): dura lo que dura la pestaña, con sus recargas. */
export const CLAVE_DE_LA_PESTANA = "tinkazo.llave.pestana";

/** Las cuentas de sellar de este aparato: la clave de `claveDe` en `estado.ts` (`sin-resolver.test.ts` las ata). */
export const claveDeLasCuentas = (red: string): string => `tinkazo.llave.${red}.cuentas`;
/** Las cuentas de sellar que se sabe que son de cada persona de este navegador, con las de sus otros aparatos. */
export const claveDeMisCuentas = (red: string): string => `tinkazo.llave.${red}.mis-cuentas`;
/** Mis sorteos de este navegador: la clave de `history.ts` (`sin-resolver.test.ts` las ata). */
export const claveDeMisSorteos = (red: string): string => `tinkazo.history.${red}`;
/** La clave donde quedan las llaves del permiso por horas (issue 850) que se cortaron en este navegador: la ven todas las pestañas. */
export const claveDePermisosCortados = (red: string): string => `tinkazo.llave.${red}.permiso-cortados`;
/** Cuándo se dio cada permiso por horas con una llave de este navegador, y para qué cuenta. */
export const claveDePermisosDados = (red: string): string => `tinkazo.llave.${red}.permiso-dados`;
/**
 * Cuándo se cerró la sesión por última vez en este navegador (la escribe `src/ui/salir-de-la-llave.ts`): un permiso dado antes ya no
 * sella solo, hasta que la persona confirme otra vez.
 */
export const claveDelPermisoCerrado = (red: string): string => `tinkazo.llave.${red}.permiso-cerrado`;
/** Hasta qué sesión se cortaron desde otro aparato: el vencimiento de la última que el servicio dio por cortada. */
export const claveDeLaSesionCortada = (red: string): string => `tinkazo.llave.${red}.permiso-sesion-cortada`;
export const hastaQueSesionSeCorto = (red: string, almacen: SoloLeer | null): number => Number(almacen?.getItem(claveDeLaSesionCortada(red)) ?? 0) || 0;
/**
 * El servicio dijo que una sesión se cortó desde otro aparato: los permisos dados con ella, o con una de antes, no sellan más hasta que la
 * persona confirme otra vez. Todas las sesiones duran lo mismo (`SESION_MS` del portero), así que la que vence después es la más nueva.
 * Se compara por eso y no por la hora de ahora: una pestaña se puede enterar mucho
 * después, cuando en otra la persona ya volvió a entrar y a confirmar, y ese permiso nuevo no se toca. Dice si quedó anotado.
 */
export function anotarSesionCortada(red: string, vencia: number, almacen: LeerYEscribir | null): boolean {
  try {
    if (!almacen) return false;
    if (vencia > hastaQueSesionSeCorto(red, almacen)) almacen.setItem(claveDeLaSesionCortada(red), String(vencia));
    return true;
  } catch {
    return false;
  }
}
/** Lo último que dijo el servicio de si atiende el permiso por horas. */
export const claveDeAtiendeElPermiso = (red: string): string => `tinkazo.llave.${red}.permiso-atiende`;
/** Cuándo lo dijo. */
const claveDeCuandoLoDijo = (red: string): string => `${claveDeAtiendeElPermiso(red)}-cuando`;
/** Cuánto vale esa respuesta para prometer algo: lo que tarda quien entra en llegar a Preparar. Una de otro día no alcanza. */
export const VIDA_DE_LO_QUE_DIJO_MS = 5 * 60_000;
/** Lo anota: `1`, `0`, o que lo atiende y hoy no queda lugar para abrir otro. Sin una respuesta clara queda lo que había. */
export function anotarSiAtiendeElPermiso(red: string, dijo: boolean | "sin-lugar" | "no-se-sabe", almacen: LeerYEscribir | null, ahora: number = Date.now()): void {
  if (dijo === "no-se-sabe") return;
  try {
    almacen?.setItem(claveDeAtiendeElPermiso(red), dijo === "sin-lugar" ? dijo : dijo ? "1" : "0");
    almacen?.setItem(claveDeCuandoLoDijo(red), String(ahora));
  } catch {
    /* sin almacén: la próxima carga lo pregunta */
  }
}
/** Si lo anotado es de hace un momento. */
export const loDijoRecien = (red: string, almacen: SoloLeer | null, ahora: number): boolean => vivo(Number(almacen?.getItem(claveDeCuandoLoDijo(red)) ?? Number.NaN), ahora, VIDA_DE_LO_QUE_DIJO_MS);

/** Lo mínimo de un almacén: el del navegador, o uno de mentira en las pruebas. */
interface SoloLeer {
  getItem(clave: string): string | null;
}
interface LeerYEscribir extends SoloLeer {
  setItem(clave: string, valor: string): void;
}

/** Los objetos de una lista guardada, o ninguno si no se puede leer. */
function filas(almacen: SoloLeer | null, clave: string): Array<Record<string, unknown>> {
  try {
    const texto = almacen?.getItem(clave);
    if (!texto) return [];
    const lista: unknown = JSON.parse(texto);
    return Array.isArray(lista) ? lista.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)) : [];
  } catch {
    return [];
  }
}

const vivo = (desde: unknown, ahora: number, vida: number): boolean => typeof desde === "number" && Number.isFinite(desde) && ahora - desde < vida && desde - ahora < vida;

/* ------------------------------------------------ la forma de lo guardado (la misma que lee el módulo) */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** El byte de versión de una dirección de contrato (la C): 2 << 3. */
const VERSION_DE_CONTRATO = 16;

/**
 * Una dirección de contrato (una C) con su suma de control, sin el SDK: lo mismo que `StrKey.isValidContract`
 * (`esCuentaC` de `contrato-portero.ts`). 56 letras de base32 que dan 35 bytes: la versión, los 32 de la dirección y la suma
 * (CRC16-XModem de los 33 primeros, el byte bajo primero). `sin-resolver.test.ts` la compara con la del SDK.
 */
export function esCuentaDeContrato(s: unknown): s is string {
  if (typeof s !== "string" || s.length !== 56 || s[0] !== "C") return false;
  const bytes = new Uint8Array(35);
  let acumulado = 0;
  let bits = 0;
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = BASE32.indexOf(s.charAt(i));
    if (v < 0) return false;
    acumulado = ((acumulado << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[n++] = (acumulado >> bits) & 0xff;
    }
  }
  if (n !== 35 || bytes[0] !== VERSION_DE_CONTRATO) return false;
  let crc = 0;
  for (let i = 0; i < 33; i++) {
    crc ^= (bytes[i] as number) << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return bytes[33] === (crc & 0xff) && bytes[34] === crc >> 8;
}

// Los topes de un entero de 64 bits con signo, escritos enteros: una cuenta acá correría al cargar el archivo.
const MIN_I64 = -9223372036854775808n;
const MAX_I64 = 9223372036854775807n;
/** El nonce de una entrada: el texto decimal de un entero de 64 bits con signo (lo mismo que `esNonce` de `contrato-portero.ts`). */
export function esNonceDeEntrada(s: unknown): s is string {
  if (typeof s !== "string" || !/^(0|-?[1-9]\d{0,18})$/.test(s)) return false;
  const n = BigInt(s);
  return n >= MIN_I64 && n <= MAX_I64;
}

const esEnteroPositivo = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/**
 * Si una fila del sello guardado tiene la forma que lee el módulo (`valido` de `pendiente.ts` la usa): la C, la huella de la
 * lista, el nonce, lo firmado, lo que se selló y desde cuándo.
 */
export function esFilaDePendiente(x: unknown): boolean {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  if (!esCuentaDeContrato(o.cuenta) || typeof o.huella !== "string" || !/^[0-9a-f]{64}$/.test(o.huella)) return false;
  if (!esNonceDeEntrada(o.nonce) || typeof o.func !== "string" || typeof o.auth !== "string" || typeof o.meta !== "string") return false;
  if (![o.cantidad, o.ganadores, o.ronda, o.vence, o.desde].every(esEnteroPositivo)) return false;
  return o.premio === undefined || (typeof o.premio === "string" && o.premio.length <= 2000);
}

/** Si una marca de firmando tiene la forma que lee el módulo (`leerMarcas` de `pendiente.ts` la usa): la C, la huella y la hora. */
export function esFilaDeMarca(x: unknown): boolean {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  return esCuentaDeContrato(o.cuenta) && typeof o.huella === "string" && esEnteroPositivo(o.desde);
}

/* ------------------------------------------------ lo que quedó sin resolver */

/** El id de esta pestaña si ya tiene uno (sin crearlo), o null. */
export function pestanaGuardada(pestana: SoloLeer | null): string | null {
  try {
    const id = pestana?.getItem(CLAVE_DE_LA_PESTANA);
    return id && /^[0-9a-z-]{8,64}$/u.test(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * Si de esta lista (por su huella) quedó algo de la llave sin resolver: un sello guardado vivo, de cualquier cuenta, o una
 * marca de firmando viva de otra pestaña (la de esta pestaña, `miPestana`, no cuenta: la deja una recarga en medio del
 * desbloqueo, y el módulo la suelta al volver). Solo las filas que el módulo toma: una fila rara no traba nada. Lo que dejó otra
 * persona en este navegador (`persona` es la que está adentro) no cuenta: es su sello, y solo ella lo sigue. Nunca lanza: sin
 * almacén no hay nada.
 */
export function hayAlgoSinResolver(red: string, huella: string, ahora: number, almacen: SoloLeer | null, miPestana: string | null = null, persona: string | null = null): boolean {
  const pendiente = filas(almacen, claveDelPendiente(red)).some((x) => esFilaDePendiente(x) && x.huella === huella && vivo(x.desde, ahora, VIDA_DEL_PENDIENTE_MS) && !esDeOtra(x.dueno, persona));
  return (
    pendiente ||
    filas(almacen, claveDeLaMarca(red)).some(
      (x) => esFilaDeMarca(x) && x.huella === huella && vivo(x.desde, ahora, VIDA_DE_LA_MARCA_MS) && (miPestana === null || x.pestana !== miPestana) && !esDeOtra(x.dueno, persona),
    )
  );
}

/**
 * Hasta cuándo otra pestaña puede estar sellando con alguna de estas cuentas, o null si ninguna lo hace. Lo dicen la marca de firmando
 * de otra pestaña (mientras espera la huella) y el sello guardado (desde que lo manda hasta que sabe en qué quedó). Ninguno de los dos
 * vale más que `VIDA_DE_LA_MARCA_MS` para esto: a una pestaña que se cerró o se durmió en el medio no se la espera más que eso. El sello
 * guardado no dice de qué pestaña es, así que uno en duda de esta también cuenta ese rato. Solo lee. Nunca lanza.
 */
export function otraPestanaSellaHasta(red: string, cuentas: readonly string[], ahora: number, almacen: SoloLeer | null, miPestana: string | null): number | null {
  const firmando = filas(almacen, claveDeLaMarca(red)).filter((x) => esFilaDeMarca(x) && (miPestana === null || x.pestana !== miPestana));
  const mandando = filas(almacen, claveDelPendiente(red)).filter(esFilaDePendiente);
  const hasta = [...firmando, ...mandando]
    .filter((x) => cuentas.includes(x.cuenta as string) && vivo(x.desde, ahora, VIDA_DE_LA_MARCA_MS))
    .map((x) => Math.min(x.desde as number, ahora) + VIDA_DE_LA_MARCA_MS);
  return hasta.length > 0 ? Math.max(...hasta) : null;
}

/**
 * Si este aparato guarda una cuenta de sellar de `persona` (la que está adentro) para esa red, sin leerla entera (eso lo hace el
 * módulo, que elige con la misma marca). La de otra persona, o una sin marca, es como ninguna. Nunca lanza.
 */
export function hayCuentaGuardada(red: string, almacen: SoloLeer | null, persona: string | null): boolean {
  return filas(almacen, claveDeLasCuentas(red)).some((x) => esDe(x.dueno, persona));
}

/**
 * Saca de este aparato las cuentas de sellar de `persona` que el servicio, al leer su estado, dice que están marcadas perdidas (desde
 * otro aparato o por quien opera): con ellas el servicio no deja sellar más (#608). Es lo mismo que hace la llave cuando el servicio
 * rechaza un sello por eso (`olvidarCuenta` de `estado.ts`), pero con la página quieta, antes del toque. Una cuenta que el estado
 * también trae en otro estado no se toca: ante la duda, queda. Las de otras personas quedan como estaban. Devuelve si sacó alguna.
 * Nunca lanza.
 */
export function olvidarLasPerdidas(red: string, persona: string | null, llaves: ReadonlyArray<{ cuenta?: unknown; estado?: unknown }>, almacen: (LeerYEscribir & { removeItem?(clave: string): void }) | null): boolean {
  if (!persona || !almacen) return false;
  const perdidas = new Set(llaves.filter((l) => l.estado === "perdida" && typeof l.cuenta === "string").map((l) => l.cuenta as string));
  for (const l of llaves) if (l.estado !== "perdida" && typeof l.cuenta === "string") perdidas.delete(l.cuenta);
  if (perdidas.size === 0) return false;
  const todas = filas(almacen, claveDeLasCuentas(red));
  const quedan = todas.filter((x) => !(typeof x.cuenta === "string" && perdidas.has(x.cuenta) && esDe(x.dueno, persona)));
  if (quedan.length === todas.length) return false;
  try {
    if (quedan.length > 0) almacen.setItem(claveDeLasCuentas(red), JSON.stringify(quedan));
    else if (almacen.removeItem) almacen.removeItem(claveDeLasCuentas(red));
    else almacen.setItem(claveDeLasCuentas(red), "[]");
  } catch {
    /* sin almacén o bloqueado: la cuenta queda, y el sello la rechaza como antes */
    return false;
  }
  anotarLaPerdida(red, persona, Date.now(), almacen);
  return true;
}

/** Cuánto se recuerda que este aparato perdió la cuenta de una persona por estar marcada perdida. */
export const VIDA_DE_LA_PERDIDA_MS = 30 * 24 * 3600_000;
/** La marca de que este aparato olvidó la cuenta de una persona porque el servicio la dijo perdida (#608). */
export const claveDeLaPerdida = (red: string): string => `tinkazo.llave.${red}.perdida-aca`;

/** Al recuperar el aparato, borra la marca de esa persona sin tocar las de las demás. */
export function borrarLaPerdida(red: string, persona: string | null, almacen: LeerYEscribir | null): void {
  if (!persona || !almacen) return;
  const clave = claveDeLaPerdida(red);
  const todas = filas(almacen, clave);
  const otras = todas.filter((x) => !esDe(x.dueno, persona));
  if (otras.length === todas.length) return;
  try {
    almacen.setItem(clave, JSON.stringify(otras));
  } catch {
    /* almacén bloqueado: con cuenta guardada la marca tampoco se muestra */
  }
}

/** Anota que este aparato olvidó por perdida la cuenta de `persona`. Las marcas de otras personas quedan. Nunca lanza. */
function anotarLaPerdida(red: string, persona: string, ahora: number, almacen: LeerYEscribir): void {
  const dueno = marcaPara(persona);
  if (!dueno) return;
  const otras = filas(almacen, claveDeLaPerdida(red)).filter((x) => esMarca(x.dueno) && !esDe(x.dueno, persona) && vivo(x.desde, ahora, VIDA_DE_LA_PERDIDA_MS));
  try {
    almacen.setItem(claveDeLaPerdida(red), JSON.stringify([...otras, { dueno, desde: Math.floor(ahora) }].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén o lleno: la línea sale solo en la lectura que la olvidó */
  }
}

/**
 * Si este aparato olvidó por perdida la cuenta de `persona` (en esta lectura, en otra pestaña o antes de recargar) y todavía no tiene
 * otra suya: con esto la línea junto a la tecla dice por qué ya no sella, aunque la cuenta ya no esté para olvidarla. Nunca lanza.
 */
export function llavePerdidaEnEsteAparato(red: string, persona: string | null, ahora: number, almacen: SoloLeer | null): boolean {
  if (!persona || hayCuentaGuardada(red, almacen, persona)) return false;
  return filas(almacen, claveDeLaPerdida(red)).some((x) => esDe(x.dueno, persona) && vivo(x.desde, ahora, VIDA_DE_LA_PERDIDA_MS));
}

/* ------------------------------------------------ las cuentas de sellar de cada persona */

/** Cuántas cuentas de sellar se recuerdan por persona, y de cuántas personas, como mucho. */
export const MAX_MIS_CUENTAS = 40;
export const MAX_PERSONAS = 12;

/** Lo que se sabe de las cuentas de sellar de una persona, y cuándo Mis sorteos terminó de buscar los de todas (null: nunca). */
export interface MisCuentas {
  cuentas: string[];
  confirmadas: number | null;
}

/** Las cuentas de sellar que este navegador sabe que son de `persona`: las de este aparato y las que dijo el servicio. Nunca lanza. */
export function misCuentas(red: string, persona: string | null, almacen: SoloLeer | null): MisCuentas {
  const deEsteAparato = filas(almacen, claveDeLasCuentas(red)).filter((x) => esDe(x.dueno, persona)).map((x) => x.cuenta);
  // Con el ingreso propio (#557), las de quien entró con él (`tk:`) suman las de cada una de sus cuentas de antes, que son filas aparte.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esDelIngresoPropio(persona)) return misCuentasConLasDeAntes(red, persona, almacen, deEsteAparato);
  const fila = filas(almacen, claveDeMisCuentas(red)).find((x) => esDe(x.dueno, persona));
  const anotadas: unknown[] = Array.isArray(fila?.cuentas) ? fila.cuentas : [];
  return {
    cuentas: [...new Set([...anotadas, ...deEsteAparato].filter(esCuentaDeContrato))],
    confirmadas: typeof fila?.confirmadas === "number" && Number.isFinite(fila.confirmadas) ? fila.confirmadas : null,
  };
}

/**
 * Suma cuentas de sellar a las que se sabe que son de `persona`. Con `confirmadas`, Mis sorteos acaba de traer los sorteos de todas
 * las que dijo el servicio, y se anota cuándo (`llave-historia.ts`). Se guardan con la marca de la persona, nunca con su dirección. Nunca lanza.
 */
export function anotarMisCuentas(red: string, persona: string | null, cuentas: readonly string[], almacen: LeerYEscribir | null, confirmadas?: number): void {
  if (!persona || !almacen) return;
  // Con el ingreso propio (#557), la fila de quien entró con él (`tk:`) se reescribe sin tocar las de sus cuentas de antes. Una cuenta
  // del proveedor (una G, también en Prueba) sigue como siempre.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esDelIngresoPropio(persona)) return anotarEnLaFilaPropia(red, persona, cuentas, almacen, confirmadas);
  const suyas = misCuentas(red, persona, almacen);
  const todas = [...new Set([...suyas.cuentas, ...cuentas.filter(esCuentaDeContrato)])].slice(-MAX_MIS_CUENTAS);
  const otras = filas(almacen, claveDeMisCuentas(red)).filter((x) => esMarca(x.dueno) && !esDe(x.dueno, persona));
  try {
    almacen.setItem(claveDeMisCuentas(red), JSON.stringify([...otras, { dueno: marcaPara(persona), cuentas: todas, confirmadas: confirmadas ?? suyas.confirmadas }].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén o lleno: Mis sorteos sigue con lo que hay en este navegador */
  }
}

/**
 * Con el ingreso propio (#557): reescribe Ahora no con el de `persona`. Las filas de sus cuentas de antes quedan como estaban y no cuentan
 * para el tope: el tope recorta solo filas de otras personas, las más viejas. Nunca lanza.
 */
function anotarAhoraNoConLasDeAntes(red: string, ahora: number, persona: string | null, dueno: string, ajenas: Array<Record<string, unknown>>, almacen: LeerYEscribir): void {
  const deAntes = filas(almacen, claveDeAhoraNo(red)).filter((x) => esMarca(x.dueno) && esDe(x.dueno, persona) && !esMarcaDe(x.dueno, persona) && vivo(x.desde, ahora, AHORA_NO_MS));
  try {
    almacen.setItem(claveDeAhoraNo(red), JSON.stringify([...deAntes, ...ajenas.slice(-(MAX_PERSONAS - 1)), { dueno, desde: Math.floor(ahora) }]));
  } catch {
    /* sin almacén o lleno: vale lo que ya estaba */
  }
}

/** La clave de quien entró con el ingreso propio (`tk:`, `esClavePropia` de `src/ingreso/sesion-propia.ts`), copiada para no importar nada. */
const esDelIngresoPropio = (persona: string | null): persona is string => persona !== null && /^tk:[0-9a-f]{64}$/.test(persona);

/**
 * Con el ingreso propio (#557): las cuentas de sellar de `persona` son las de su fila y las de las filas de cada una de sus cuentas de
 * antes (`esDe` las reconoce), que pueden ser varias. Cuándo terminó de buscar las suyas es lo de su propia fila: lo de una cuenta de
 * antes no dice que se buscaron las de la persona.
 */
function misCuentasConLasDeAntes(red: string, persona: string, almacen: SoloLeer | null, deEsteAparato: unknown[]): MisCuentas {
  const todas = filas(almacen, claveDeMisCuentas(red));
  const anotadas = todas.filter((x) => esDe(x.dueno, persona)).flatMap((x): unknown[] => (Array.isArray(x.cuentas) ? x.cuentas : []));
  const propia = todas.find((x) => esMarcaDe(x.dueno, persona));
  return {
    cuentas: [...new Set([...anotadas, ...deEsteAparato].filter(esCuentaDeContrato))],
    confirmadas: typeof propia?.confirmadas === "number" && Number.isFinite(propia.confirmadas) ? propia.confirmadas : null,
  };
}

/**
 * Con el ingreso propio (#557): suma cuentas a la fila de `persona` misma, con las de sellar de este aparato hechas a su nombre, como
 * siempre. Las filas de sus cuentas de antes (y sus cuentas de este aparato) quedan como estaban, para la vuelta atrás, y se siguen
 * leyendo con las suyas (`misCuentasConLasDeAntes`). Nunca lanza.
 */
function anotarEnLaFilaPropia(red: string, persona: string, cuentas: readonly string[], almacen: LeerYEscribir, confirmadas?: number): void {
  const todas = filas(almacen, claveDeMisCuentas(red));
  const propia = todas.find((x) => esMarcaDe(x.dueno, persona));
  const suyas: unknown[] = Array.isArray(propia?.cuentas) ? propia.cuentas : [];
  const deEsteAparato = filas(almacen, claveDeLasCuentas(red)).filter((x) => esMarcaDe(x.dueno, persona)).map((x) => x.cuenta);
  const nuevas = [...new Set([...suyas, ...deEsteAparato, ...cuentas].filter(esCuentaDeContrato))].slice(-MAX_MIS_CUENTAS);
  const antes = typeof propia?.confirmadas === "number" && Number.isFinite(propia.confirmadas) ? propia.confirmadas : null;
  // Las filas de sus cuentas de antes quedan y no cuentan para el tope: el tope recorta solo filas de otras personas, las más viejas.
  const deAntes = todas.filter((x) => esMarca(x.dueno) && esDe(x.dueno, persona) && !esMarcaDe(x.dueno, persona));
  const ajenas = todas.filter((x) => esMarca(x.dueno) && !esDe(x.dueno, persona));
  try {
    almacen.setItem(claveDeMisCuentas(red), JSON.stringify([...deAntes, ...ajenas.slice(-(MAX_PERSONAS - 1)), { dueno: marcaPara(persona), cuentas: nuevas, confirmadas: confirmadas ?? antes }]));
  } catch {
    /* sin almacén o lleno: Mis sorteos sigue con lo que hay en este navegador */
  }
}

/* ------------------------------------------------ Ahora no */

/** Cuánto se recuerda Ahora no. */
export const AHORA_NO_MS = 30 * 24 * 3600_000;
/** La clave de Ahora no: la de `claveDe` en `estado.ts` (`sin-resolver.test.ts` las ata). */
export const claveDeAhoraNo = (red: string): string => `tinkazo.llave.${red}.ahora-no`;

/** Si `persona` eligió Ahora no hace menos de 30 días. Lo que eligió otra persona de este navegador no cuenta. Nunca lanza. */
export function ahoraNoVigente(red: string, ahora: number, persona: string | null, almacen: SoloLeer | null): boolean {
  return filas(almacen, claveDeAhoraNo(red)).some((x) => esEnteroPositivo(x.desde) && x.desde <= ahora && ahora - x.desde < AHORA_NO_MS && esDe(x.dueno, persona));
}

/** Anota que `persona` eligió Ahora no. Sin nadie adentro no se anota nada. Nunca lanza. */
export function anotarAhoraNo(red: string, ahora: number, persona: string | null, almacen: LeerYEscribir | null): void {
  const dueno = marcaPara(persona);
  if (!dueno || !almacen) return;
  const otras = filas(almacen, claveDeAhoraNo(red)).filter((x) => esMarca(x.dueno) && !esDe(x.dueno, persona) && vivo(x.desde, ahora, AHORA_NO_MS));
  // Con el ingreso propio (#557), el Ahora no de cada cuenta de antes de la persona queda como estaba: se reemplaza solo el suyo, y esas
  // filas no le quitan el lugar a las de otras personas de este navegador (el tope).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return anotarAhoraNoConLasDeAntes(red, ahora, persona, dueno, otras, almacen);
  try {
    almacen.setItem(claveDeAhoraNo(red), JSON.stringify([...otras, { dueno, desde: Math.floor(ahora) }].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén o lleno: la oferta vuelve a salir */
  }
}

/* ------------------------------------------------ el descanso de la pantalla de preparar */

/**
 * Cancelar el aviso del sistema al guardar la llave y tocar Ahora no no anota los 30 días de Ahora no (#694): la tecla sigue ofreciendo
 * preparar este aparato, a un toque. Pero la pantalla no vuelve a abrirse sola al abrir la herramienta en cada carga. Lo mismo con
 * cualquier otra falla al preparar: ninguna es un Ahora no (#792). El descanso vive en el almacén de la pestaña (`sessionStorage`)
 * mientras dure, y unas horas en el del navegador, así una pestaña nueva tampoco la abre sola (#737). Es de quien lo eligió.
 */
export const DESCANSO_MS = 6 * 3600_000;
const claveDelDescansoDelNavegador = (red: string): string => `tinkazo.llave.${red}.descanso-desde`;
const claveDelDescanso = (red: string): string => `tinkazo.llave.${red}.descanso`;

function descansos(almacen: SoloLeer, red: string): string[] {
  try {
    const v: unknown = JSON.parse(almacen.getItem(claveDelDescanso(red)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Anota el descanso de `persona` en esta pestaña y en este navegador. Sin nadie adentro o sin almacén no se anota nada. Nunca lanza. */
export function anotarDescanso(red: string, persona: string | null, pestana: LeerYEscribir | null, almacen: LeerYEscribir | null = null, ahora: number = Date.now()): void {
  const marca = marcaPara(persona);
  if (!marca) return;
  try {
    const otras = filas(almacen, claveDelDescansoDelNavegador(red)).filter((x) => esMarca(x.dueno) && !esDe(x.dueno, persona) && vivo(x.desde, ahora, DESCANSO_MS));
    almacen?.setItem(claveDelDescansoDelNavegador(red), JSON.stringify([...otras, { dueno: marca, desde: Math.floor(ahora) }].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén o lleno: vale lo de la pestaña */
  }
  if (!pestana) return;
  try {
    const otras = descansos(pestana, red).filter((x) => !esDe(x, persona));
    pestana.setItem(claveDelDescanso(red), JSON.stringify([...otras, marca].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén o lleno: la pantalla vuelve a ofrecerse al abrir la herramienta */
  }
}

/** Si `persona` tiene el descanso en esta pestaña, o en este navegador hace unas horas. Lo de otra persona no cuenta. Nunca lanza. */
export function enDescanso(red: string, persona: string | null, pestana: SoloLeer | null, almacen: SoloLeer | null = null, ahora: number = Date.now()): boolean {
  if (!persona) return false;
  if (pestana && descansos(pestana, red).some((x) => esDe(x, persona))) return true;
  return filas(almacen, claveDelDescansoDelNavegador(red)).some((x) => esDe(x.dueno, persona) && vivo(x.desde, ahora, DESCANSO_MS));
}

/* ------------------------------------------------ los sorteos sellados con la llave */

const esFilaDeSellado = (x: Record<string, unknown>): boolean => typeof x.id === "string" && /^[1-9]\d{0,19}$/.test(x.id) && typeof x.contrato === "string" && esEnteroPositivo(x.desde);

/**
 * Anota que el sorteo `id` del contrato `contrato` se selló con la llave en este navegador (lo lee `src/ui/draw.ts` al sortear,
 * también después de recargar y desde otra pestaña). Los más viejos que su vida se van, y quedan los más nuevos. Dice si se pudo
 * escribir (sin almacén, no: el sorteo de esta página lo sabe igual por su lista sellada).
 */
export function anotarSelladoConLlave(red: string, contrato: string, id: string, ahora: number, almacen: LeerYEscribir | null): boolean {
  if (!almacen || !contrato || !/^[1-9]\d{0,19}$/.test(id)) return false;
  try {
    const otros = filas(almacen, claveDeLosSellados(red)).filter((x) => esFilaDeSellado(x) && vivo(x.desde, ahora, VIDA_DE_LOS_SELLADOS_MS) && !(x.id === id && x.contrato === contrato));
    almacen.setItem(claveDeLosSellados(red), JSON.stringify([...otros, { id, contrato, desde: ahora }].slice(-MAX_SELLADOS)));
    return true;
  } catch {
    return false;
  }
}

/** Si lo que dice una fila de Mis sorteos es que ese sorteo es de una cuenta de sellar: la anotó al sellar, o la trajo la cadena. */
export const filaDeLaLlave = (x: { llave?: unknown; organizer?: unknown }): boolean => esCuentaDeContrato(x.llave) || esCuentaDeContrato(x.organizer);

/**
 * Si se sabe, sin preguntarle a nadie, que el sorteo `id` del contrato `contrato` se selló con la llave: lo anotó la llave al sellar,
 * o lo dice su fila de Mis sorteos. Que no se sepa no quiere decir que no: la última palabra la tiene la cadena
 * (`esDeLaLlaveSegunLaRed` en `src/ui/grabar-sorteo.ts`).
 */
export function seSelloConLaLlave(red: string, contrato: string, id: string, ahora: number, almacen: SoloLeer | null): boolean {
  return selladoConLlave(red, contrato, id, ahora, almacen) || filas(almacen, claveDeMisSorteos(red)).some((x) => x.id === id && x.contract === contrato && filaDeLaLlave(x));
}

/** Si el sorteo `id` del contrato `contrato` se selló con la llave en este navegador (y se anotó hace menos de su vida). */
export function selladoConLlave(red: string, contrato: string, id: string, ahora: number, almacen: SoloLeer | null): boolean {
  return filas(almacen, claveDeLosSellados(red)).some((x) => esFilaDeSellado(x) && x.id === id && x.contrato === contrato && vivo(x.desde, ahora, VIDA_DE_LOS_SELLADOS_MS));
}

/* ------------------------------------------------ lo que el portero atiende con la llave */

/** Cuánto se recuerda en la pestaña lo que el portero atiende con la llave (ruta 14). */
export const VIDA_DE_LO_QUE_ATIENDE_MS = 10 * 60_000;
/** La clave de lo que el portero atiende, en el almacén de la pestaña (`sessionStorage`). Es del portero: no lleva a nadie. */
export const claveDeLoQueAtiende = (red: string): string => `tinkazo.llave.${red}.atiende`;

/** Anota lo que contestó el portero de `red`. Sin almacén o lleno, no se anota y se vuelve a preguntar. Nunca lanza. */
export function recordarLoQueAtiende(red: string, valor: { cupon: boolean; venta: boolean }, ahora: number, almacen: LeerYEscribir | null): void {
  try {
    almacen?.setItem(claveDeLoQueAtiende(red), JSON.stringify({ cupon: valor.cupon, venta: valor.venta, desde: Math.floor(ahora) }));
  } catch {
    /* sin almacén o lleno: se vuelve a preguntar */
  }
}

/**
 * La clave del aviso de la bolsa única del portero (#570), en el almacén del navegador (`localStorage`): así lo leen también el botón
 * de sellar antes de que baje lo de la llave (`llave-temprana.ts`) y las otras pestañas. Es del portero: no lleva a nadie.
 */
export const claveDeLaBolsaUnica = (red: string): string => `tinkazo.llave.${red}.bolsa`;

/**
 * Cuánto vale el aviso de la bolsa única sin que el portero lo repita. Lo apaga un no del portero (`recordarBolsaUnica` con `false`),
 * no el paso del tiempo: una pestaña quieta o un portero lento no hacen aparecer y desaparecer la oferta. El sitio vuelve a
 * preguntar mucho antes (`llave-sello.ts`). Este tope es solo para un aviso que quedó olvidado en el navegador.
 */
export const VIDA_DE_LA_BOLSA_UNICA_MS = 24 * 3600_000;

/**
 * Anota lo que dijo el portero de `red` sobre la bolsa única: con `true`, la hora; con `false` (un portero de antes, o uno que volvió
 * a su versión anterior), lo borra. Nunca lanza.
 */
export function recordarBolsaUnica(red: string, bolsa: boolean, ahora: number, almacen: (LeerYEscribir & { removeItem?(clave: string): void }) | null): void {
  try {
    if (bolsa) almacen?.setItem(claveDeLaBolsaUnica(red), JSON.stringify({ desde: Math.floor(ahora) }));
    else almacen?.removeItem?.(claveDeLaBolsaUnica(red));
  } catch {
    /* sin almacén o lleno: se vuelve a preguntar */
  }
}

/** Si el portero de `red` dijo que tiene la bolsa única y no dijo después que no (con el tope de un día). Sin el dato, no. Nunca lanza. */
export function bolsaUnicaRecordada(red: string, ahora: number, almacen: SoloLeer | null): boolean {
  try {
    const texto = almacen?.getItem(claveDeLaBolsaUnica(red));
    if (!texto) return false;
    const x: unknown = JSON.parse(texto);
    return typeof x === "object" && x !== null && vivo((x as Record<string, unknown>).desde, ahora, VIDA_DE_LA_BOLSA_UNICA_MS);
  } catch {
    return false;
  }
}

/**
 * La marca de la unión pendiente (#570), en el almacén del navegador: quien ya usaba su cuenta del proveedor preparó este aparato y
 * su cuenta de siempre todavía no quedó unida a la llave. Mientras esté, sella por el camino de siempre, donde están sus sorteos
 * (`caminoDeSello`). Es de la red y de quien está adentro.
 */
const claveDeLaUnionPendiente = (red: string, persona: string): string => `tinkazo.llave.${red}.unir.${persona}`;

/** Pone (`pendiente`) o borra la marca de la unión pendiente de `persona` en `red`. Sin persona, nada. Nunca lanza. */
export function anotarUnionPendiente(red: string, persona: string | null, pendiente: boolean, almacen: (LeerYEscribir & { removeItem?(clave: string): void }) | null): void {
  if (!persona) return;
  try {
    if (pendiente) almacen?.setItem(claveDeLaUnionPendiente(red, persona), "1");
    else almacen?.removeItem?.(claveDeLaUnionPendiente(red, persona));
  } catch {
    /* sin almacén: la llave sigue como antes */
  }
}

/** Lo que vale la marca de una unión que el portero contestó que no sale (`anotarUnionSinVuelta`): esto y la hora. */
const SIN_VUELTA = "no-une:";

/**
 * Cuánto no se vuelve a pedir una unión que el portero contestó que no sale (la cuenta de siempre es de otro correo, o ya está
 * unida a otra persona): cada pedido le cuesta al portero una verificación con el proveedor, y la respuesta no cambia por insistir.
 */
export const VIDA_DE_LA_UNION_SIN_VUELTA_MS = 24 * 3600_000;

/** Si la unión de `persona` en `red` quedó pendiente en este navegador, también la que no sale. Sin el dato, no. Nunca lanza. */
export function unionPendiente(red: string, persona: string | null, almacen: SoloLeer | null): boolean {
  if (!persona) return false;
  try {
    const v = almacen?.getItem(claveDeLaUnionPendiente(red, persona));
    return v === "1" || (typeof v === "string" && v.startsWith(SIN_VUELTA));
  } catch {
    return false;
  }
}

/**
 * Anota que el portero contestó que la unión de `persona` en `red` no sale: sigue pendiente (`unionPendiente`, por el camino de
 * siempre), pero no se vuelve a pedir de fondo por un día (`unionSinVuelta`). Sin persona, nada. Nunca lanza.
 */
export function anotarUnionSinVuelta(red: string, persona: string | null, ahora: number, almacen: LeerYEscribir | null): void {
  if (!persona) return;
  try {
    almacen?.setItem(claveDeLaUnionPendiente(red, persona), `${SIN_VUELTA}${ahora}`);
  } catch {
    /* sin almacén: la llave sigue como antes */
  }
}

/** Si la unión de `persona` en `red` es una que el portero contestó que no sale, hace menos de un día. Sin el dato, no. Nunca lanza. */
export function unionSinVuelta(red: string, persona: string | null, ahora: number, almacen: SoloLeer | null): boolean {
  if (!persona) return false;
  try {
    const v = almacen?.getItem(claveDeLaUnionPendiente(red, persona));
    return typeof v === "string" && v.startsWith(SIN_VUELTA) && vivo(Number(v.slice(SIN_VUELTA.length)), ahora, VIDA_DE_LA_UNION_SIN_VUELTA_MS);
  } catch {
    return false;
  }
}

/**
 * Anota que la cuenta de siempre de `persona` quedó unida a la llave en `red` por la bolsa única (#570): reemplaza la marca de la
 * unión pendiente. Con ella, si el portero deja de avisar la bolsa (volvió a su versión anterior), quien usa la cuenta del proveedor
 * sella otra vez por el camino de siempre, donde el portero de antes ve sus sorteos (`caminoDeSello`). Sin persona, nada. Nunca lanza.
 */
export function anotarUnionHecha(red: string, persona: string | null, almacen: LeerYEscribir | null): void {
  if (!persona) return;
  try {
    almacen?.setItem(claveDeLaUnionPendiente(red, persona), "unida");
  } catch {
    /* sin almacén: la llave sigue como antes */
  }
}

/** Si la cuenta de siempre de `persona` quedó unida en `red` por la bolsa única, en este navegador. Sin el dato, no. Nunca lanza. */
export function unidaPorLaBolsa(red: string, persona: string | null, almacen: SoloLeer | null): boolean {
  if (!persona) return false;
  try {
    return almacen?.getItem(claveDeLaUnionPendiente(red, persona)) === "unida";
  } catch {
    return false;
  }
}

/** Lo que contestó el portero de `red` hace menos de 10 minutos, o null. Nunca lanza. */
export function loQueAtiendeRecordado(red: string, ahora: number, almacen: SoloLeer | null): { cupon: boolean; venta: boolean } | null {
  try {
    const texto = almacen?.getItem(claveDeLoQueAtiende(red));
    if (!texto) return null;
    const x: unknown = JSON.parse(texto);
    if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
    const { cupon, venta, desde } = x as Record<string, unknown>;
    if (typeof cupon !== "boolean" || typeof venta !== "boolean" || !vivo(desde, ahora, VIDA_DE_LO_QUE_ATIENDE_MS)) return null;
    return { cupon, venta };
  } catch {
    return null;
  }
}
