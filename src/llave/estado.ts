/**
 * Lo que este aparato guarda de la llave, siempre por red: la misma passkey puede tener una cuenta en la red de prueba y otra
 * en la principal (otra dirección, otro desplegador), y una no puede pisar a la otra.
 *
 * - `tinkazo.llave.<red>.cuentas`: las cuentas de sellar sembradas en este aparato, cada una ya comprobada
 *   (`comprobarCreacion`, la confirmación fuera del portero y el control en vivo). Todo dato público de la cadena: la
 *   credencial, la llave pública, la C, el RP ID y el nacimiento. Y de quién es (`dueno`), con una marca que no deja leer a la
 *   persona (`dueno.ts`): la página usa solo la de quien está adentro. Ni nombre, ni correo, ni sesión.
 * - `tinkazo.llave.<red>.desbloqueo`: cuánto tardó el último desbloqueo, en milisegundos (decisión 9: si pasó de 20 s, la
 *   ronda siguiente suma 45 s de margen). Solo el tiempo.
 * - `tinkazo.llave.<red>.ahora-no`: quién eligió Ahora no y cuándo (se recuerda 30 días). Vive en la puerta (`sin-resolver.ts`).
 * - `tinkazo.llave.<red>.creacion`: una creación a medias. Se guarda al terminar el registro de la passkey y antes de mandar
 *   crear, y se borra al sembrar la cuenta o en un final que reintentar no arregla (el portero rechaza el par, el pedido está
 *   mal formado, o lo que dio el portero no se comprueba). Así una recarga sigue con la MISMA passkey en vez de registrar
 *   otra. Lleva la credencial, la llave pública, la etiqueta, la hora, los datos del registro (lo que la ruta 5 pide para
 *   repetir el pedido) y el resumen de la cuenta de Google que la empezó (`sujeto`, un SHA-256): nada secreto, ni el token
 *   de Google, ni la sesión, ni el `sub` en claro. Con más de 7 días se descarta.
 * - `tinkazo.llave.<red>.huerfana`: las passkeys que quedaron en este aparato sin cuenta (el navegador la creó y lo que
 *   devolvió no pasó la revisión, sobró, llegó tarde, o su creación no tuvo arreglo). Una lista, hasta 3 por persona y 8 en
 *   total: la hora, el código, lo que distingue a la passkey (cuándo se creó y el final de su credencial) y el resumen de la
 *   cuenta de Google de quien la registró (`sujeto`, el mismo de la creación). Ni el nombre, ni el `sub` en claro, ni el
 *   correo. El aviso se le muestra solo a quien tiene ese mismo sujeto, de a una y la más vieja primero, y mientras tenga
 *   alguna no se le registra otra sin que la pantalla le haya pedido borrarla. A otra persona en el mismo navegador no se le
 *   muestra ni se le pide nada, y su anotación no pisa la de la otra. Una anotación de antes, sin sujeto, no se le muestra a
 *   nadie y queda hasta que vence. Con más de 7 días cada una se descarta.
 * - `tinkazo.llave.<red>.unidas`: de cada Google que el portero dijo que abre la cuenta de un correo, el resumen de ese Google y el de la
 *   cuenta. Solo los dos resúmenes (`sujeto`), hasta 12. Con un token recién salido de Google, el sitio sabe así de qué cuenta es antes
 *   de mandarlo, y no toma por ajena una creación a medias de la misma persona.
 * - `tinkazo.llave.<red>.preparando`: que una pestaña está preparando el aparato (el RP ID, la hora y un id al azar de esa
 *   preparación). Se escribe antes de pedir el registro, se renueva con un latido y se borra al terminar o al dejar la página:
 *   otra pestaña no arranca otra ceremonia mientras tanto. Una de más de un minuto no cuenta. El mismo id va al almacén de
 *   la pestaña (`sessionStorage`, misma clave): después de una recarga, la marca con ese id es de esta pestaña y se sigue.
 * - `tinkazo.llave.<red>.sesion`: la sesión del portero, solo en el almacén de la pestaña (`sessionStorage`) y nunca acá
 *   (`sesion.ts`).
 *
 * Síncrono a propósito: el toque de Sellar lee esto sin esperar nada antes de pedir el desbloqueo. El almacén entra como
 * argumento (por defecto `localStorage`) y todo lo que se lee se valida: una entrada rota se ignora, no tumba nada.
 */
import { ETIQUETAS, LARGO_LLAVE, MAX_CREDENCIAL_BYTES, deBase64url, esBase64url, esCuentaC, esHash, type Etiqueta } from "./contrato-portero";
import { esDe, esMarca } from "./dueno";
import { esPuntoP256 } from "./firma";
import type { NombreDeRed } from "./red-base";

export interface AlmacenLocal {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

/** Cuánto vale la confianza en el nacimiento: plena si una fuente fuera del portero lo confirmó (`confirmarNacimiento`). */
export type ConfianzaGuardada = "plena" | "reducida";

/** Una cuenta de sellar sembrada en este aparato. */
export interface LlaveDelAparato {
  /** La credencial, en base64url. */
  credentialId: string;
  /** La llave pública P-256 sin comprimir (65 bytes), en base64url. */
  publicKey: string;
  /** La cuenta de contrato (C…). */
  cuenta: string;
  rpId: string;
  etiqueta: Etiqueta;
  nacimiento: { hash: string; ledger: number; confianza: ConfianzaGuardada };
  /** Cuándo se sembró, en milisegundos. */
  sembrada: number;
  /** De quién es (`marcaPara` de `dueno.ts`). Sin ella (una de antes) no es de nadie, y la página no la usa. */
  dueno?: string;
}

/** Cuántas cuentas por red se guardan como mucho: una por persona, y en una compu compartida entran varias. */
export const MAX_CUENTAS_GUARDADAS = 12;
/** Desde cuántos milisegundos un desbloqueo cuenta como lento. */
export const DESBLOQUEO_LENTO_MS = 20_000;
/** Cuánto vale una creación a medias guardada: después se descarta y el aparato se prepara de cero. */
export const VIDA_DE_LA_CREACION_MS = 7 * 24 * 60 * 60 * 1000;
/** Cuánto en el futuro puede estar la hora de algo guardado (un reloj que se corrió) antes de tomarlo por roto. */
const ADELANTO_TOLERADO_MS = 24 * 60 * 60 * 1000;

export const claveDe = (red: NombreDeRed, que: "cuentas" | "desbloqueo" | "ahora-no" | "creacion" | "huerfana" | "preparando" | "sesion" | "unidas"): string => `tinkazo.llave.${red}.${que}`;

const almacenDelNavegador = (): AlmacenLocal | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

function leer(almacen: AlmacenLocal | null, clave: string): string | null {
  try {
    return almacen?.getItem(clave) ?? null;
  } catch {
    return null;
  }
}

/** Escribe (o borra, con null) y dice si se pudo: sin almacén, o con el almacén bloqueado o lleno, no. */
function escribir(almacen: AlmacenLocal | null, clave: string, valor: string | null): boolean {
  try {
    if (!almacen) return false;
    if (valor === null) almacen.removeItem(clave);
    else almacen.setItem(clave, valor);
    return true;
  } catch {
    /* almacén bloqueado o lleno: quien llama decide qué hacer con el falso */
    return false;
  }
}

/** Una cuenta guardada, si tiene la forma entera y válida; si no, null. */
export function cuentaValida(x: unknown): LlaveDelAparato | null {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const credencial = deBase64url(o.credentialId);
  if (!credencial || credencial.length < 1 || credencial.length > MAX_CREDENCIAL_BYTES) return null;
  const llave = deBase64url(o.publicKey);
  if (!llave || llave.length !== LARGO_LLAVE || !esPuntoP256(llave)) return null;
  if (!esCuentaC(o.cuenta)) return null;
  if (typeof o.rpId !== "string" || !/^[a-z0-9.-]{1,253}$/.test(o.rpId)) return null;
  if (typeof o.etiqueta !== "string" || !(ETIQUETAS as readonly string[]).includes(o.etiqueta)) return null;
  const n = o.nacimiento;
  if (typeof n !== "object" || n === null) return null;
  const nac = n as Record<string, unknown>;
  if (!esHash(nac.hash) || typeof nac.ledger !== "number" || !Number.isSafeInteger(nac.ledger) || nac.ledger < 1) return null;
  if (nac.confianza !== "plena" && nac.confianza !== "reducida") return null;
  if (typeof o.sembrada !== "number" || !Number.isSafeInteger(o.sembrada) || o.sembrada < 0) return null;
  return {
    credentialId: o.credentialId as string,
    publicKey: o.publicKey as string,
    cuenta: o.cuenta,
    rpId: o.rpId,
    etiqueta: o.etiqueta as Etiqueta,
    nacimiento: { hash: nac.hash, ledger: nac.ledger, confianza: nac.confianza },
    sembrada: o.sembrada,
    ...(esMarca(o.dueno) ? { dueno: o.dueno } : {}),
  };
}

/** Las cuentas sembradas en este aparato para `red`. Lo que no tiene la forma se ignora. */
export function cuentasDelAparato(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador()): LlaveDelAparato[] {
  const texto = leer(almacen, claveDe(red, "cuentas"));
  if (!texto) return [];
  let lista: unknown;
  try {
    lista = JSON.parse(texto);
  } catch {
    return [];
  }
  if (!Array.isArray(lista)) return [];
  return lista.map(cuentaValida).filter((c): c is LlaveDelAparato => c !== null);
}

/**
 * Las cuentas sembradas en este aparato que son de `persona` (la dirección de la sesión de quien está adentro). Las de otra persona
 * y las que no dicen de quién son quedan afuera: nadie sella con la cuenta de otra persona ni gasta sus sorteos.
 */
export const cuentasDe = (red: NombreDeRed, persona: string | null, almacen: AlmacenLocal | null = almacenDelNavegador()): LlaveDelAparato[] => cuentasDelAparato(red, almacen).filter((c) => esDe(c.dueno, persona));

/** La cuenta de este aparato para un par credencial y llave, si está sembrada. */
export function cuentaDeLaLlave(red: NombreDeRed, credentialId: string, publicKey: string, almacen: AlmacenLocal | null = almacenDelNavegador()): LlaveDelAparato | null {
  return cuentasDelAparato(red, almacen).find((c) => c.credentialId === credentialId && c.publicKey === publicKey) ?? null;
}

/**
 * Siembra una cuenta ya comprobada en la lista de `red`. El par credencial y llave es la identidad: si ya estaba, se
 * reemplaza. Lanza si la cuenta no tiene la forma (nunca se guarda algo a medias). Dice si se pudo escribir: sin almacén, o
 * con el almacén lleno o bloqueado, no, y quien llama no la da por sembrada.
 */
export function sembrarCuenta(red: NombreDeRed, cuenta: LlaveDelAparato, almacen: AlmacenLocal | null = almacenDelNavegador()): boolean {
  const valida = cuentaValida(cuenta);
  if (!valida) throw new Error("llave-cuenta-mal-formada");
  const otras = cuentasDelAparato(red, almacen).filter((c) => !(c.credentialId === valida.credentialId && c.publicKey === valida.publicKey));
  const lista = [valida, ...otras].slice(0, MAX_CUENTAS_GUARDADAS);
  return escribir(almacen, claveDe(red, "cuentas"), JSON.stringify(lista));
}

/** Saca una cuenta de este aparato (marcada perdida, alterada o que dejó de usarse). */
export function olvidarCuenta(red: NombreDeRed, cuenta: string, almacen: AlmacenLocal | null = almacenDelNavegador()): void {
  const quedan = cuentasDelAparato(red, almacen).filter((c) => c.cuenta !== cuenta);
  escribir(almacen, claveDe(red, "cuentas"), quedan.length ? JSON.stringify(quedan) : null);
}

/** Una creación a medias: la passkey quedó registrada en este aparato y su cuenta todavía no está sembrada. */
export interface CreacionGuardada {
  /** La credencial, en base64url. */
  credentialId: string;
  /** La llave pública P-256 sin comprimir (65 bytes), en base64url. */
  publicKey: string;
  etiqueta: Etiqueta;
  /** Los datos del registro, en base64url: lo que la ruta 5 pide para repetir el pedido con un token nuevo. */
  clientDataJSON: string;
  authenticatorData: string;
  /** Cuándo terminó el registro, en milisegundos. */
  hora: number;
  /**
   * Quién empezó la preparación: el resumen de su cuenta de Google (SHA-256 de un prefijo fijo y el `sub` del token, en hex,
   * `sujetoDelToken`). Nunca el `sub` en claro ni el correo. Antes de seguirla se compara con la cuenta de quien está usando
   * la página: si no coincide, o si falta (una creación de antes), es de otra persona y no se sigue.
   */
  sujeto?: string;
  /** Quién estaba adentro del sitio al empezarla (`marcaPara` de `dueno.ts`): la cuenta se siembra a su nombre, y solo esa persona la sigue. */
  dueno?: string;
}

/** Un resumen del sujeto con su forma: 32 bytes en hex minúscula. */
const esSujeto = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);

/**
 * Una creación guardada, si tiene la forma entera y válida (con los topes de la ruta 5); si no, null. Un `sujeto` sin su
 * forma se deja afuera sin perder la creación: así se toma por de otra persona, en vez de registrar otra passkey encima.
 */
export function creacionValida(x: unknown): CreacionGuardada | null {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const credencial = deBase64url(o.credentialId);
  if (!credencial || credencial.length < 1 || credencial.length > MAX_CREDENCIAL_BYTES) return null;
  const llave = deBase64url(o.publicKey);
  if (!llave || llave.length !== LARGO_LLAVE || !esPuntoP256(llave)) return null;
  if (typeof o.etiqueta !== "string" || !(ETIQUETAS as readonly string[]).includes(o.etiqueta)) return null;
  if (!esBase64url(o.clientDataJSON, 1, 4096) || !esBase64url(o.authenticatorData, 37, 4096)) return null;
  if (typeof o.hora !== "number" || !Number.isSafeInteger(o.hora) || o.hora < 0) return null;
  return {
    credentialId: o.credentialId as string,
    publicKey: o.publicKey as string,
    etiqueta: o.etiqueta as Etiqueta,
    clientDataJSON: o.clientDataJSON,
    authenticatorData: o.authenticatorData,
    hora: o.hora,
    ...(esSujeto(o.sujeto) ? { sujeto: o.sujeto } : {}),
    ...(esMarca(o.dueno) ? { dueno: o.dueno } : {}),
  };
}

/** Cuántas uniones de un Google con la cuenta de un correo se recuerdan por red: con más, se deja la más vieja. */
const MAX_UNIDAS = 12;

function unidasEscritas(red: NombreDeRed, almacen: AlmacenLocal | null): Array<[google: string, cuenta: string]> {
  try {
    const o: unknown = JSON.parse(leer(almacen, claveDe(red, "unidas")) ?? "[]");
    return Array.isArray(o) ? o.filter((x): x is [string, string] => Array.isArray(x) && x.length === 2 && x.every(esSujeto)) : [];
  } catch {
    return [];
  }
}

/**
 * Lo que dijo el portero al aceptar un Google: el sujeto de la cuenta que abre, si se unió a la de un correo, o nada, y entonces abre la
 * suya. Lo de antes de ese Google se reemplaza: una unión también se deshace.
 */
export function anotarUnida(red: NombreDeRed, google: string | null, cuenta: string | undefined, almacen: AlmacenLocal | null = almacenDelNavegador()): void {
  if (!esSujeto(google)) return;
  const antes = unidasEscritas(red, almacen);
  const otras = antes.filter(([g]) => g !== google);
  const quedan = (esSujeto(cuenta) && cuenta !== google ? [...otras, [google, cuenta] as [string, string]] : otras).slice(-MAX_UNIDAS);
  if (antes.length > 0 || quedan.length > 0) escribir(almacen, claveDe(red, "unidas"), quedan.length ? JSON.stringify(quedan) : null);
}

/**
 * El portero dijo `falta-codigo`: ese Google ya no abre la cuenta de un correo. Se borra la marca y, si con él se estaba siguiendo una
 * creación, queda a nombre de ese Google: con el de la cuenta de antes nadie la volvería a reconocer.
 */
export function olvidarUnida(red: NombreDeRed, google: string | null, almacen: AlmacenLocal | null = almacenDelNavegador(), creacion?: CreacionGuardada): void {
  anotarUnida(red, google, undefined, almacen);
  if (google !== null && creacion && creacion.sujeto !== google) guardarCreacion(red, { ...creacion, sujeto: google }, almacen);
}

/** El sujeto de la cuenta que abre ese Google, según lo último que dijo el portero en este aparato: el de la cuenta de un correo o el suyo. */
export function sujetoDeLaCuenta(red: NombreDeRed, google: string | null, almacen: AlmacenLocal | null = almacenDelNavegador()): string | null {
  return unidasEscritas(red, almacen).find(([g]) => g === google)?.[1] ?? google;
}

/** De cuántas personas se guarda su creación a medias, por red: con más, se deja la más vieja. */
export const MAX_CREACIONES = 6;

/**
 * Guarda la creación a medias de `red`, una por persona (su `sujeto`): la nueva reemplaza a la de esa misma persona, y las de
 * otras quedan como estaban, así la preparación que una dejó a medias no le cierra el aparato a nadie. Lanza si no tiene la
 * forma. Dice si se pudo escribir: sin almacén, o con el almacén lleno o bloqueado, no, y quien llama no manda crear (una recarga
 * no podría seguir con ese par).
 */
export function guardarCreacion(red: NombreDeRed, creacion: CreacionGuardada, almacen: AlmacenLocal | null = almacenDelNavegador()): boolean {
  const valida = creacionValida(creacion);
  if (!valida) throw new Error("llave-creacion-mal-formada");
  const otras = creacionesEscritas(red, almacen).filter((c) => !(c.credentialId === valida.credentialId && c.publicKey === valida.publicKey));
  const quedan = [...otras.filter((c) => c.sujeto !== valida.sujeto), valida].slice(-MAX_CREACIONES);
  const sobran = otras.filter((c) => !quedan.includes(c));
  if (!escribirCreaciones(red, quedan, almacen)) return false;
  // La que se deja de guardar tiene su passkey en el aparato, sin cuenta: su persona se entera la próxima vez que prepare.
  for (const c of sobran) anotarHuerfana(red, { hora: valida.hora, codigo: "reemplazada", creada: c.hora, fin: c.credentialId.slice(-4), ...(c.sujeto ? { sujeto: c.sujeto } : {}) }, almacen);
  return true;
}

/**
 * Las creaciones a medias de `red`, válidas y vigentes, de la más vieja a la más nueva. Una de más de 7 días (o con la hora en
 * el futuro) se descarta: se borra y el aparato se prepara de cero.
 */
export function creacionesGuardadas(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador(), ahora: number = Date.now()): CreacionGuardada[] {
  const leidas = creacionesEscritas(red, almacen);
  const vence = (c: CreacionGuardada): boolean => ahora - c.hora > VIDA_DE_LA_CREACION_MS || c.hora - ahora > ADELANTO_TOLERADO_MS;
  const vencidas = leidas.filter(vence);
  if (vencidas.length === 0) return leidas;
  const vigentes = leidas.filter((c) => !vence(c));
  escribirCreaciones(red, vigentes, almacen);
  // Su passkey sigue en el aparato, sin cuenta: queda anotada, a nombre de quien la empezó, para que la pantalla le pida
  // borrarla a esa persona.
  for (const c of vencidas) anotarHuerfana(red, { hora: ahora, codigo: c.hora > ahora ? "hora-futura" : "vencida", creada: c.hora, fin: c.credentialId.slice(-4), ...(c.sujeto ? { sujeto: c.sujeto } : {}) }, almacen);
  return vigentes;
}

/** La última creación a medias que se guardó en `red`, de quien sea, si hay una vigente. */
export function creacionGuardada(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador(), ahora: number = Date.now()): CreacionGuardada | null {
  return creacionesGuardadas(red, almacen, ahora).at(-1) ?? null;
}

/** Las creaciones escritas que tienen la forma, sin mirar su hora. Una sola, como se guardaba antes, también vale. */
function creacionesEscritas(red: NombreDeRed, almacen: AlmacenLocal | null): CreacionGuardada[] {
  const texto = leer(almacen, claveDe(red, "creacion"));
  if (!texto) return [];
  let o: unknown;
  try {
    o = JSON.parse(texto);
  } catch {
    return [];
  }
  return (Array.isArray(o) ? o : [o]).map(creacionValida).filter((c): c is CreacionGuardada => c !== null);
}

/** Escribe las creaciones de `red` (ninguna, borra la clave). Dice si se pudo. */
const escribirCreaciones = (red: NombreDeRed, lista: readonly CreacionGuardada[], almacen: AlmacenLocal | null): boolean => escribir(almacen, claveDe(red, "creacion"), lista.length ? JSON.stringify(lista) : null);

/**
 * Borra la creación a medias de ese par credencial y llave en `red`; sin `par`, todas. Devuelve la que borró, o null si no
 * había una de ese par: quien llama sabe así si una passkey quedó en el aparato sin cuenta, y de quién es.
 */
export function olvidarCreacion(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador(), par?: { credentialId: string; publicKey: string }): CreacionGuardada | null {
  const todas = creacionesEscritas(red, almacen);
  const es = (c: CreacionGuardada): boolean => !par || (c.credentialId === par.credentialId && c.publicKey === par.publicKey);
  const borrada = todas.filter(es).at(-1) ?? null;
  if (borrada) escribirCreaciones(red, todas.filter((c) => !es(c)), almacen);
  return borrada;
}

/** El almacén que usan las funciones de este archivo cuando no se pasa ninguno: `localStorage`, si se puede. */
export const almacenEnUso = (almacen?: AlmacenLocal | null): AlmacenLocal | null => (almacen === undefined ? almacenDelNavegador() : almacen);

/**
 * Que una pestaña está preparando el aparato en una red: para qué RP ID, cuándo se escribió por última vez (el último latido),
 * con qué id de esa preparación y desde qué página (el id de la pestaña que vive solo en memoria).
 */
export interface MarcaDePreparacion {
  rpId: string;
  hora: number;
  id: string;
  pestana: string;
}

/** La marca de preparación de `red`, si hay una con la forma. La vigencia la decide quien la lee. */
export function marcaDePreparacion(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador()): MarcaDePreparacion | null {
  const texto = leer(almacen, claveDe(red, "preparando"));
  if (!texto) return null;
  let o: unknown;
  try {
    o = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof o !== "object" || o === null) return null;
  const { rpId, hora, id, pestana } = o as Record<string, unknown>;
  if (typeof rpId !== "string" || !/^[a-z0-9.-]{1,253}$/.test(rpId) || typeof hora !== "number" || !Number.isSafeInteger(hora)) return null;
  if (typeof id !== "string" || !/^[0-9a-f]{16}$/.test(id) || typeof pestana !== "string" || !/^[0-9a-f]{16}$/.test(pestana)) return null;
  return { rpId, hora, id, pestana };
}

/**
 * Escribe la marca de preparación de `red` (sincrónico: va antes de pedir el registro). Dice si se pudo escribir: sin
 * almacén, o con el almacén lleno o bloqueado (Safari privado, una cuota llena), no.
 */
export function marcarPreparacion(red: NombreDeRed, m: MarcaDePreparacion, almacen: AlmacenLocal | null = almacenDelNavegador()): boolean {
  return escribir(almacen, claveDe(red, "preparando"), JSON.stringify({ rpId: m.rpId, hora: m.hora, id: m.id, pestana: m.pestana }));
}

/** Borra la marca de preparación de `red` solo si es la de esa preparación (otra pestaña pudo escribir la suya). */
export function soltarPreparacion(red: NombreDeRed, id: string, almacen: AlmacenLocal | null = almacenDelNavegador()): void {
  if (marcaDePreparacion(red, almacen)?.id === id) escribir(almacen, claveDe(red, "preparando"), null);
}

const pestanaDelNavegador = (): AlmacenLocal | null => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
};

/**
 * El almacén de esta pestaña (`sessionStorage`), cuando no se pasa ninguno. Sobrevive a una recarga de la misma pestaña y no
 * lo ven las otras: ahí va el id de la preparación de esta pestaña.
 */
export const pestanaEnUso = (pestana?: AlmacenLocal | null): AlmacenLocal | null => (pestana === undefined ? pestanaDelNavegador() : pestana);

/** El id de la preparación que empezó esta pestaña en `red`, si hay uno (aunque la pestaña se haya recargado). */
export function idDePreparacionDeLaPestana(red: NombreDeRed, pestana: AlmacenLocal | null = pestanaDelNavegador()): string | null {
  const id = leer(pestana, claveDe(red, "preparando"));
  return id !== null && /^[0-9a-f]{16}$/.test(id) ? id : null;
}

/** Anota en esta pestaña el id de la preparación que empieza. */
export function anotarIdDePreparacion(red: NombreDeRed, id: string, pestana: AlmacenLocal | null = pestanaDelNavegador()): void {
  escribir(pestana, claveDe(red, "preparando"), id);
}

/** Olvida en esta pestaña el id de su preparación; con `id`, solo si es ese. */
export function olvidarIdDePreparacion(red: NombreDeRed, pestana: AlmacenLocal | null = pestanaDelNavegador(), id?: string): void {
  if (id !== undefined && idDePreparacionDeLaPestana(red, pestana) !== id) return;
  escribir(pestana, claveDe(red, "preparando"), null);
}

/**
 * Una passkey que quedó en este aparato sin cuenta: cuándo se anotó y con qué código. Ni el nombre ni la credencial entera.
 * Cuando se sabe, también cuándo se creó (`creada`) y los últimos 4 caracteres de su credencial en base64url (`fin`): lo
 * que la distingue de otra passkey con el mismo nombre visible, para que la persona no borre la buena. `sujeto` dice de quién
 * es (el resumen de su cuenta de Google, el mismo de la creación): el aviso se le muestra solo a esa persona.
 */
export interface HuerfanaAnotada {
  hora: number;
  codigo: string;
  creada?: number;
  fin?: string;
  sujeto?: string;
}

/** Cuántas passkeys sin cuenta se recuerdan por red, entre todas las personas: con más, se deja de recordar la más vieja. */
export const MAX_HUERFANAS = 8;
/** Cuántas passkeys sin cuenta se recuerdan por persona (dentro de las 8): con más, se deja de recordar su más vieja. */
export const MAX_HUERFANAS_POR_PERSONA = 3;

const esCreada = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const esFin = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{4}$/.test(x);

/** Lo que distingue a la passkey y de quién es, con la forma que tiene que tener (lo que no la tiene no se guarda ni se lee). */
const detalleDe = (creada: unknown, fin: unknown, sujeto: unknown): Pick<HuerfanaAnotada, "creada" | "fin" | "sujeto"> => ({
  ...(esCreada(creada) ? { creada } : {}),
  ...(esFin(fin) ? { fin } : {}),
  ...(esSujeto(sujeto) ? { sujeto } : {}),
});

/** Una anotación con su forma: la hora y un código de letras y guiones (nunca un nombre); si no, null. */
function huerfanaValida(x: unknown): HuerfanaAnotada | null {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
  const { hora, codigo, creada, fin, sujeto } = x as Record<string, unknown>;
  if (typeof hora !== "number" || !Number.isSafeInteger(hora) || hora < 0 || typeof codigo !== "string" || !/^[a-z-]{1,40}$/.test(codigo)) return null;
  return { hora, codigo, ...detalleDe(creada, fin, sujeto) };
}

/** Escribe la lista de anotaciones de `red` (vacía, la borra). */
function escribirHuerfanas(red: NombreDeRed, lista: readonly HuerfanaAnotada[], almacen: AlmacenLocal | null): void {
  escribir(almacen, claveDe(red, "huerfana"), lista.length ? JSON.stringify(lista.map((h) => ({ hora: h.hora, codigo: h.codigo, ...detalleDe(h.creada, h.fin, h.sujeto) }))) : null);
}

/**
 * Las anotaciones escritas para `red`, con su forma y sin mirar su hora. Una anotación de antes (un solo objeto, sin sujeto)
 * se lee como una más de la lista, y lo que no tiene la forma se ignora.
 */
function huerfanasEscritas(red: NombreDeRed, almacen: AlmacenLocal | null): HuerfanaAnotada[] {
  const texto = leer(almacen, claveDe(red, "huerfana"));
  if (!texto) return [];
  let o: unknown;
  try {
    o = JSON.parse(texto);
  } catch {
    return [];
  }
  return (Array.isArray(o) ? o : [o]).map(huerfanaValida).filter((h): h is HuerfanaAnotada => h !== null);
}

/**
 * Las passkeys sin cuenta anotadas para `red`, de cualquier persona y vigentes (7 días, como la creación a medias), de la más
 * vieja a la más nueva. Las vencidas se borran.
 */
export function huerfanasAnotadas(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador(), ahora: number = Date.now()): HuerfanaAnotada[] {
  const leidas = huerfanasEscritas(red, almacen);
  const vigentes = leidas.filter((h) => ahora - h.hora <= VIDA_DE_LA_CREACION_MS && h.hora - ahora <= ADELANTO_TOLERADO_MS);
  if (vigentes.length !== leidas.length) escribirHuerfanas(red, vigentes, almacen);
  return vigentes;
}

/**
 * Lo que identifica a una passkey sin cuenta, sin datos personales: cuándo se creó y los últimos 4 caracteres de su
 * credencial. Sin ninguno de los dos (una anotación de antes), la hora en que se anotó.
 */
export function idDeHuerfana(h: HuerfanaAnotada): string {
  return h.creada === undefined && h.fin === undefined ? `h${h.hora}` : `${h.creada ?? ""}.${h.fin ?? ""}`;
}

/** Si dos anotaciones son de la misma passkey de la misma persona. */
const mismaPasskey = (a: HuerfanaAnotada, b: HuerfanaAnotada): boolean => a.sujeto === b.sujeto && idDeHuerfana(a) === idDeHuerfana(b);

/**
 * Anota que una passkey quedó sin cuenta en este aparato, para `red`, a nombre de `h.sujeto`. Si ya estaba anotada (la misma
 * passkey de la misma persona), se reemplaza en su lugar. Si no, se suma: cada persona puede tener varias, hasta 3, y con
 * más se deja de recordar su más vieja. Las de otras personas quedan como estaban, dentro del tope de 8 entre todas.
 */
export function anotarHuerfana(red: NombreDeRed, h: HuerfanaAnotada, almacen: AlmacenLocal | null = almacenDelNavegador()): void {
  const nueva = huerfanaValida(h);
  if (!nueva) return;
  const lista = huerfanasAnotadas(red, almacen, nueva.hora);
  const donde = lista.findIndex((x) => mismaPasskey(x, nueva));
  if (donde >= 0) {
    escribirHuerfanas(red, lista.map((x, i) => (i === donde ? nueva : x)), almacen);
    return;
  }
  const deLaPersona = lista.filter((x) => x.sujeto === nueva.sujeto);
  const sobran = new Set(deLaPersona.slice(0, Math.max(0, deLaPersona.length - (MAX_HUERFANAS_POR_PERSONA - 1))));
  escribirHuerfanas(red, [...lista.filter((x) => !sobran.has(x)), nueva].slice(-MAX_HUERFANAS), almacen);
}

/**
 * La passkey sin cuenta que se le avisa a `sujeto` en `red`: la más vieja de las suyas que siguen vigentes. Se avisan de a
 * una. Una anotación sin sujeto (de antes) o de otro sujeto nunca sale. Sin `sujeto`, la más nueva de cualquiera: solo para
 * mirar el aparato, nunca para avisarle a alguien.
 */
export function huerfanaAnotada(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador(), ahora: number = Date.now(), sujeto?: string): HuerfanaAnotada | null {
  const lista = huerfanasAnotadas(red, almacen, ahora);
  if (sujeto === undefined) return lista[lista.length - 1] ?? null;
  return lista.find((h) => h.sujeto === sujeto) ?? null;
}

/**
 * Olvida passkeys sin cuenta anotadas para `red` a nombre de `sujeto` (la pantalla ya le pidió a esa persona borrarlas): con
 * `id` (`idDeHuerfana`), solo esa; sin `id`, todas las de esa persona. Las de otras personas quedan. Sin `sujeto`, las olvida
 * todas.
 */
export function olvidarHuerfana(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador(), sujeto?: string, id?: string): void {
  if (sujeto === undefined) {
    escribir(almacen, claveDe(red, "huerfana"), null);
    return;
  }
  // Sin mirar la hora: olvidar la de una persona nunca borra la de otra.
  const lista = huerfanasEscritas(red, almacen);
  const quedan = lista.filter((h) => !(h.sujeto === sujeto && (id === undefined || idDeHuerfana(h) === id)));
  if (quedan.length !== lista.length) escribirHuerfanas(red, quedan, almacen);
}

/** Anota cuánto tardó el último desbloqueo (solo el tiempo, redondeado al décimo de segundo). */
export function anotarDesbloqueo(red: NombreDeRed, ms: number, almacen: AlmacenLocal | null = almacenDelNavegador()): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  escribir(almacen, claveDe(red, "desbloqueo"), String(Math.round(ms / 100) * 100));
}

/** Si el último desbloqueo en este aparato tardó más de 20 s. */
export function ultimoDesbloqueoLento(red: NombreDeRed, almacen: AlmacenLocal | null = almacenDelNavegador()): boolean {
  const ms = Number(leer(almacen, claveDe(red, "desbloqueo")));
  return Number.isFinite(ms) && ms > DESBLOQUEO_LENTO_MS;
}
