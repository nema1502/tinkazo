/**
 * Quién eligió su personaje en este aparato. Guarda un código por cuenta, y pone el de la cuenta que está adentro en el único lugar por
 * donde pasa todo lo que sale de un nombre (`VESTIDOR`, en `src/personajes/clave.ts`). Al salir de la cuenta se saca, y quien entra después
 * tiene el suyo o el de su nombre.
 *
 * El sorteo no pasa por acá: quién gana sale de los nombres sellados, y esto solo cambia cómo se dibuja uno.
 */
import { claveSola, SEPARADOR, VESTIDOR, type Clave } from "../personajes/clave";
import { olvidarLaGente } from "../quien-es-quien";
import { alSalirDelMomento } from "../ui/al-salir-del-momento";
import { CUENTA_TAPADA, laCuentaEstaTapada } from "../ui/cuenta-tapada";
import { enPlenoSorteo } from "../ui/show/en-pleno-sorteo";
import { enchufe, escribir, leer } from "./codigo";
import { GUARDADO, type Cuenta } from "./puesto";

/** Cambió el personaje de quien está adentro: quien muestre su cara la vuelve a pintar. */
export const CAMBIO = "tinkazo:personaje";
/** Cuántas cuentas se recuerdan en un aparato. */
const CUENTAS = 12;

/** Lo guardado, cuenta por cuenta. Lo que esté roto o no sea un código nuestro es como si no estuviera. */
function guardados(): Map<string, string> {
  try {
    const van: unknown = JSON.parse(localStorage.getItem(GUARDADO) ?? "null");
    if (typeof van !== "object" || van === null || Array.isArray(van)) return new Map();
    return new Map(Object.entries(van).flatMap(([de, codigo]): [string, string][] => {
      const p = leer(codigo), limpio = p && escribir(p);
      return limpio ? [[de, limpio]] : [];
    }));
  } catch {
    return new Map();
  }
}
/** El código que eligió esa cuenta en este aparato, o nada. */
export const codigoDeLaCuenta = (address: string): string => guardados().get(address) ?? "";

/** Guarda lo que eligió esa cuenta. Sin código, vuelve al de su nombre. Devuelve si quedó guardado. */
export function guardarEl(address: string, codigo: string): boolean {
  const van = guardados();
  van.delete(address);
  if (codigo) van.set(address, codigo);
  try {
    if (van.size) localStorage.setItem(GUARDADO, JSON.stringify(Object.fromEntries([...van].slice(-CUENTAS))));
    else localStorage.removeItem(GUARDADO);
    return true;
  } catch {
    return false;
  }
}

/** De quién es la figura de una cuenta: de su nombre, o de su dirección si no trae uno. */
export const solaDe = (c: Cuenta): Clave | null => claveSola(c.name?.trim() || c.address);
/** La clave de alguien con ese código puesto. */
export const conCodigo = (sola: Clave, codigo: string): Clave => (codigo ? ([sola, "", "", codigo].join(SEPARADOR) as Clave) : sola);

/** Lo puesto ahora: de quién y qué. */
let puesto = "";
/** Pone el personaje de esa cuenta, o ninguno. Sin nadie, las claves con código igual se visten: es lo que mira el vestidor. */
export function poner(c: Cuenta | null, codigo = c ? codigoDeLaCuenta(c.address) : ""): void {
  const sola = codigo && c ? solaDe(c) : null, ahora = sola ? conCodigo(sola, codigo) : "";
  Object.assign(VESTIDOR, enchufe(sola ?? "", sola ? codigo : ""));
  if (ahora === puesto) return;
  puesto = ahora;
  olvidarLaGente();
  repintar();
}

/** Lo que ya está a la vista con la cara de antes. Cada lugar se vuelve a armar solo cuando le falta su dibujo o cuando la página avisa. */
function repintar(): void {
  for (const x of document.querySelectorAll("#wallet-box .vn-cara, :is(.modal-back, .cuenta-lista) .vn-escena")) x.remove();
  const { vista } = document.body.dataset;
  if (vista) document.body.dataset.vista = vista;
  document.dispatchEvent(new Event(CAMBIO));
}

let empezado = false;
/**
 * Desde acá, el personaje sigue a la cuenta. En pleno sorteo nada cambia de cara: espera a que termine. La primera cuenta que aparece es
 * distinta: quien recarga con la lista ya sellada vuelve a verse como estaba, y solo espera si hay un juego o un resultado a la vista.
 */
export function empezar(cuenta: () => Cuenta | null, enElMomento: () => boolean): void {
  if (empezado) return;
  empezado = true;
  let yaHubo = false, yaNo = (): void => undefined;
  const ahoraNo = (): boolean => (yaHubo ? enElMomento() : enPlenoSorteo());
  const seguir = (): void => {
    const c = laCuentaEstaTapada() ? null : cuenta();
    yaHubo ||= c !== null;
    poner(c);
  };
  const mirar = (): void => {
    yaNo();
    if (ahoraNo()) yaNo = alSalirDelMomento(ahoraNo, seguir);
    else seguir();
  };
  for (const e of ["tinkazo:sesion", CUENTA_TAPADA]) document.addEventListener(e, mirar);
  // Lo cambió en otra pestaña.
  addEventListener("storage", (e) => {
    if (e.key === GUARDADO || e.key === null) mirar();
  });
  mirar();
}
