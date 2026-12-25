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
import { codigoDe, conCodigo, enchufe, limpiar, VERSION, type Enchufe } from "./codigo";
import { ACA, GUARDADO, type Cuenta } from "./puesto";

/** Cambió el personaje de quien está adentro: quien muestre su cara la vuelve a pintar. */
export const CAMBIO = "tinkazo:personaje";
/** Cuántas cuentas se recuerdan en un aparato, y cuántas salas donde alguien se anotó sin cuenta (`enEstaSala`). Van aparte: anotarse en muchos eventos no borra el personaje de la cuenta. */
const CUENTAS = 12, SALAS = 8;
const deUnaSala = ([de]: readonly [string, string]): boolean => de.startsWith("sala.");

/** Lo guardado, cuenta por cuenta. Lo que esté roto o no sea un código nuestro es como si no estuviera. */
function guardados(): Map<string, string> {
  try {
    const van: unknown = JSON.parse(localStorage.getItem(GUARDADO) ?? "null");
    if (typeof van !== "object" || van === null || Array.isArray(van)) return new Map();
    return new Map(Object.entries(van).flatMap(([de, codigo]): [string, string][] => {
      const limpio = limpiar(codigo);
      return limpio || codigo === VERSION ? [[de, limpio]] : [];
    }));
  } catch {
    return new Map();
  }
}
/** El código que eligió esa cuenta en este aparato, o nada. */
export const codigoDeLaCuenta = (address: string): string => guardados().get(address) ?? "";
/** Si eligió y después volvió al de su nombre. No es lo mismo que no haber elegido: la sala donde se anotó puede tener todavía el de antes. */
export const volvioAlSuyo = (address: string): boolean => guardados().get(address) === "";

/** Guarda lo que eligió esa cuenta. Sin código, vuelve al de su nombre. `siempre`: anota ese también si no había elegido. Devuelve si quedó guardado. */
export function guardarEl(address: string, codigo: string, siempre = false): boolean {
  const van = guardados();
  // Quien había elegido y vuelve al de su nombre queda anotado, con un código sin nada.
  if (van.delete(address) || codigo || siempre) van.set(address, codigo);
  return escribir(van);
}
/** Olvida lo guardado de ahí. Devuelve si había algo. */
export function olvidarEl(address: string): boolean {
  const van = guardados();
  return van.delete(address) && escribir(van);
}
function escribir(van: ReadonlyMap<string, string>): boolean {
  try {
    const quedan = [...[...van].filter((x) => !deUnaSala(x)).slice(-CUENTAS), ...[...van].filter(deUnaSala).slice(-SALAS)];
    if (van.size) localStorage.setItem(GUARDADO, JSON.stringify(Object.fromEntries(quedan.map(([de, c]) => [de, c || VERSION]))));
    else localStorage.removeItem(GUARDADO);
    return true;
  } catch {
    return false;
  }
}

/** De quién es la figura de una cuenta: de su nombre, o de su dirección si no trae uno. */
export const solaDe = (c: Cuenta): Clave | null => claveSola(c.name?.trim() || c.address);

/** Lo puesto ahora: de quién y qué. */
let puesto = "";
/** Pone el personaje de esa cuenta, o ninguno. Sin nadie, las claves con código igual se visten: es lo que mira el vestidor. */
export function poner(c: Cuenta | null, codigo = c ? codigoDeLaCuenta(c.address) : ""): void {
  const sola = codigo && c ? solaDe(c) : null, ahora = sola ? conCodigo(sola, codigo) : "";
  elDeAca = enchufe(sola ?? "", sola ? codigo : "");
  Object.assign(VESTIDOR, deLaLista ? conLosDeLaLista(elDeAca, deLaLista) : elDeAca);
  if (ahora === puesto) return;
  puesto = ahora;
  olvidarLaGente();
  repintar();
}
/** El código puesto ahora, o nada. Sirve también donde el navegador no deja guardar. */
export const elPuesto = (): string => codigoDe(puesto);
/** Lo que tiene esa cuenta: lo guardado o, si este aparato no deja guardar, lo que se puso hace un rato. Lo puesto de otra persona no cuenta. */
export function elDeLaCuenta(c: Cuenta): string {
  const codigo = elPuesto(), sola = solaDe(c);
  return codigoDeLaCuenta(c.address) || (codigo && sola && puesto === conCodigo(sola, codigo) ? codigo : "");
}

/** Por cada nombre, tal como se muestra, el código que eligió esa persona en su celular. Vacío: se anotó y no eligió, así que va con el de su nombre. */
export type LosDeLaLista = () => ReadonlyMap<string, string>;
let elDeAca: Enchufe = enchufe("", ""), deLaLista: LosDeLaLista | null = null;
/**
 * Pone los personajes que eligieron quienes se anotaron, además del de la cuenta de este aparato. Cada uno es de un nombre letra por letra,
 * como en el sello: quien se anota con el nombre de otra persona escrito distinto no la viste, y quien organiza no viste con lo suyo a alguien
 * que se anotó y se llama igual. Se pregunta de quién es cada código cada vez que se
 * arma una lista, así que en una lista pegada no queda nada de la de antes. `seNota`: si a alguien le cambia algo. Si no, no se dibuja nada de nuevo.
 */
export function vestirALaLista(cuales: LosDeLaLista | null, seNota = true): void {
  deLaLista = cuales;
  Object.assign(VESTIDOR, cuales ? conLosDeLaLista(elDeAca, cuales) : elDeAca);
  if (!seNota) return;
  olvidarLaGente();
  repintar();
}
function conLosDeLaLista(base: Enchufe, cuales: LosDeLaLista): Enchufe {
  /** Para quien pide a alguien por su nombre suelto: solo si en la lista hay una persona sola que se llama así. */
  const sueltos = new Map<string, Clave>();
  /** El nombre de la cuenta de este aparato es de ella: su botón y Tu cuenta no llevan lo que eligió alguien que se llama igual. */
  const esDeAca = (sola: string): boolean => { const c = ACA.cuenta(); return c !== null && solaDe(c) === sola; };
  return {
    viste: (loSuyo, clave) => ((typeof loSuyo === "string" && sueltos.size > 0 && !esDeAca(loSuyo) && sueltos.get(loSuyo)) || base.viste(loSuyo, clave)) as typeof loSuyo,
    lista(van, nombres = []) {
      const codigos = cuales(), solas = van.map((k) => k?.split(SEPARADOR)[0] ?? ""), conElDeAca = base.lista(van);
      sueltos.clear();
      return van.map((k, i) => {
        const codigo = codigos.get(nombres[i] as string), sola = solas[i];
        if (codigo === undefined || !k || !sola) return conElDeAca[i] ?? null;
        if (!codigo) return k;
        const suya = conCodigo(k, codigo);
        if (solas.indexOf(sola) === solas.lastIndexOf(sola)) sueltos.set(sola, suya);
        return suya;
      });
    },
  };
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
