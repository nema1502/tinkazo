import { enStand, sinGrabar } from "../ensayo-modo";
import { app, type Frozen } from "../state";
import { type Anotado, type DeAhora, loAnotado, PAUSA_MS, seLlama, seLlamaba, SIN_USAR_MS } from "./anotado";
import { comoSeLlama } from "./nombre";

/**
 * El evento de ahora (#854): el nombre que se puso arriba de la herramienta. Mientras está, cada sorteo que termina se junta en su página,
 * hasta que se toca Otro evento. Es opcional: sin nombre, todo es como siempre.
 *
 * Los sorteos y el nombre viven en los eventos de Mis sorteos (`../ui/eventos.ts`). Acá queda anotado cuál es el de ahora, uno por red. Es de
 * la cuenta con la que se empezó: con otra en el mismo aparato no se ve ni se le suma nada. El que se empezó sin cuenta sigue con la que entre.
 *
 * Este archivo es lo poco que necesita la herramienta para saber el nombre. Lo que se toca baja aparte (`./cinta.ts`). No
 * importa nada de la cuenta ni de las campañas: la herramienta le dice quién organiza y qué sorteo es el de una empresa. La espera, que viaja
 * al celular de quien mira, pide el nombre por `./nombre.ts`.
 */
export { anotar, CAMBIO_EL_EVENTO, type Anotado, type DeAhora, loAnotado, PAUSA_MS, seLlama, SIN_USAR_MS } from "./anotado";

let quien: (() => string) | null = null, deEmpresa: (f: Frozen) => boolean = () => false;
/**
 * La herramienta dice con qué cuenta se organiza (vacío, sin cuenta) y qué sorteo es el de la campaña de una empresa, que tiene su propia
 * página. Donde nadie lo dijo no hay evento: el celular de quien mira.
 */
export function conQuienOrganiza(cuenta: () => string, campana: (f: Frozen) => boolean = () => false): void {
  quien = cuenta;
  deEmpresa = campana;
  comoSeLlama(nombreDelEvento);
}
export const laCuenta = (): string => quien?.() ?? "";
/** Un ejemplo, la demostración y el stand no son de ningún evento. */
export const sinEvento = (): boolean => !quien || sinGrabar() || enStand();
const esSuyo = (e: DeAhora | undefined): e is DeAhora => !!e && (e.cuenta === "" || e.cuenta === laCuenta());

/** El evento de ahora, o null. */
export function eventoDeAhora(): DeAhora | null {
  const { ahora } = sinEvento() ? {} as Anotado : loAnotado();
  return esSuyo(ahora) ? ahora : null;
}
/** El que se cerró y se puede retomar, o null. */
export function eventoDeAntes(): DeAhora | null {
  const { antes } = sinEvento() ? {} as Anotado : loAnotado();
  return esSuyo(antes) ? antes : null;
}
export const enPausa = (e: DeAhora): boolean => Math.abs(Date.now() - e.t) > (e.usado ? PAUSA_MS : SIN_USAR_MS);
/** El de ahora, si se está usando. En pausa es como si no hubiera: no le pone el nombre a nada ni se le suma nada hasta que se toca Sigue. */
export function eventoEnUso(): DeAhora | null {
  const e = eventoDeAhora();
  return e && !enPausa(e) ? e : null;
}

/**
 * De qué evento es un sorteo queda dicho en su sello (`Frozen.evento`), y así vale también al recargar y aunque otra pestaña cambie de
 * evento: su id, vacío si no había ninguno, o el id con un signo de pregunta adelante si estaba en pausa.
 */
const EN_PAUSA = "?";
/** Lo sacaron a mano de su evento en Mis sorteos: no vuelve solo a ninguno, tampoco a uno que se empiece con él a la vista. */
const SACADO = "-";
const elDeEsteMomento = (): string => {
  const e = eventoDeAhora();
  if (e) seLlama(e.id, e.nombre);
  return e ? (enPausa(e) ? EN_PAUSA : "") + e.id : "";
};
const esDeUno = (id: string | undefined): id is string => !!id && !id.startsWith(EN_PAUSA) && id !== SACADO;
/** Cómo se llama el evento de este sorteo, o el de ahora. Vacío si no hay. El primero que lo pide recién sellado lo deja dicho. */
export function nombreDelEvento(f: Frozen | null = null): string {
  if (sinEvento() || (f && deEmpresa(f))) return "";
  if (f && f === app.frozen && !app.drawn) f.evento ??= elDeEsteMomento();
  const id = f?.evento;
  if (id === undefined) return eventoEnUso()?.nombre ?? "";
  return esDeUno(id) ? ([eventoDeAhora(), eventoDeAntes()].find((x) => x?.id === id)?.nombre ?? seLlamaba(id)) : "";
}

type Terminado = [f: Frozen, enlace: string, ganadores: string[]];
let ultimo: Terminado | null = null;
/**
 * Un evento empezó con un toque: el sorteo que terminó y sigue a la vista, si no era de ninguno, también es de este. Con `esperaba`, el evento ya
 * estaba y se dijo que sigue: entra solo el que se selló con él en pausa.
 */
export function sumarElQueSeVe(esperaba = false): void {
  const e = eventoDeAhora(), era = ultimo?.[0].evento;
  if (!e || !ultimo || ultimo[0] !== app.frozen || esDeUno(era) || era === SACADO || (esperaba && era !== EN_PAUSA + e.id)) return;
  ultimo[0].evento = e.id;
  seLlama(e.id, e.nombre);
  juntarAlEvento(...ultimo);
}

/** Un sorteo terminó y se vio entero: se junta con los de su evento, si hay uno. No hace esperar a nadie. */
export function juntarAlEvento(...sorteo: Terminado): void {
  const [f, enlace, ganadores] = sorteo;
  ultimo = sinEvento() || deEmpresa(f) ? null : sorteo;
  if (!ultimo) return;
  // Lo que ya se juntó con otro evento se queda en ese, también si se vuelve a armar su comprobante. Con el suyo en pausa, espera a que se
  // diga si sigue. Si al sellar no había ninguno no entra solo en uno, pero si ya está en alguno queda con su comprobante más nuevo.
  const id = (f.evento ??= elDeEsteMomento());
  if (!id && !eventoDeAhora()) return;
  void import("./juntar")
    .then((m) => m.juntar({ enlace, ganadores }, id))
    .then((en) => {
      // Lo sacaron a mano: tampoco lleva su nombre.
      if (en === null) f.evento = SACADO;
      else if (en) f.evento = en;
    })
    .catch(() => undefined);
}
/** Lo sacaron de su evento en Mis sorteos. Si es el que está a la vista, deja de llevar su nombre. */
export function yaNoEsDeSuEvento(enlace: string): void {
  if (ultimo?.[1] === enlace) ultimo[0].evento = SACADO;
}

/** Lo que se grabó no coincide con lo que se vio: la página de su evento deja de mostrar ese sorteo (`elEnlace` en `./juntar.ts`). */
export function yaNoVaASuPagina({ evento: id }: Frozen): void {
  if (esDeUno(id)) void import("./juntar").then((m) => m.llevarSuPagina(id)).catch(() => undefined);
}
