import { enStand, sinGrabar } from "../ensayo-modo";
import { app, type Frozen } from "../state";
import { type Anotado, type DeAhora, loAnotado, PAUSA_MS, seLlama, seLlamaba } from "./anotado";

/**
 * El evento de ahora (#854): el nombre que se puso arriba de la herramienta. Mientras está, cada sorteo que termina se junta en su página,
 * hasta que se toca Otro evento. Es opcional: sin nombre, todo es como siempre.
 *
 * Los sorteos y el nombre viven en los eventos de Mis sorteos (`../ui/eventos.ts`). Acá queda anotado cuál es el de ahora, uno por red. Es de
 * la cuenta con la que se empezó: con otra en el mismo aparato no se ve ni se le suma nada. El que se empezó sin cuenta sigue con la que entre.
 *
 * Este archivo es lo poco que necesita la herramienta para saber el nombre. Lo que se toca baja aparte (`./cinta.ts`). La espera también lo
 * pide, y la espera viaja al celular de quien mira: por eso no importa nada de la cuenta, y la herramienta le dice quién organiza.
 */
export { anotar, CAMBIO_EL_EVENTO, type Anotado, type DeAhora, loAnotado, PAUSA_MS, seLlama } from "./anotado";

let quien: (() => string) | null = null;
/** La herramienta dice con qué cuenta se organiza (vacío, sin cuenta). Donde nadie lo dijo no hay evento: el celular de quien mira. */
export const conQuienOrganiza = (cuenta: () => string): void => void (quien = cuenta);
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
export const enPausa = (e: DeAhora): boolean => Math.abs(Date.now() - e.t) > PAUSA_MS;
/** El de ahora, si se está usando. En pausa es como si no hubiera: no le pone el nombre a nada ni se le suma nada hasta que se toca Sigue. */
export function eventoEnUso(): DeAhora | null {
  const e = eventoDeAhora();
  return e && !enPausa(e) ? e : null;
}

/** De qué evento es cada sorteo, por su id. Queda dicho al sellar: que otra pestaña cambie de evento no lo mueve. */
const deCual = new WeakMap<Frozen, string>();
/** Cómo se llama el evento de este sorteo, o el de ahora. Vacío si no hay. */
export function nombreDelEvento(f: Frozen | null = null): string {
  if (sinEvento()) return "";
  const id = f && deCual.get(f), e = eventoEnUso();
  if (id) return [eventoDeAhora(), eventoDeAntes()].find((x) => x?.id === id)?.nombre ?? seLlamaba(id);
  if (e && f && f === app.frozen && !app.drawn) {
    deCual.set(f, e.id);
    seLlama(e.id, e.nombre);
  }
  return e?.nombre ?? "";
}

type Terminado = [f: Frozen, enlace: string, ganadores: string[]];
let ultimo: Terminado | null = null;
/** Un evento pasó a ser el de ahora con un toque: el sorteo que terminó y sigue a la vista, si no era de ninguno, también es de este. */
export function sumarElQueSeVe(): void {
  if (ultimo && ultimo[0] === app.frozen && !deCual.has(ultimo[0])) juntarAlEvento(...ultimo);
}

/** Un sorteo terminó y se vio entero: se junta con los de su evento, si hay uno. No hace esperar a nadie. */
export function juntarAlEvento(...sorteo: Terminado): void {
  const [f, enlace, ganadores] = sorteo;
  ultimo = sinEvento() ? null : sorteo;
  // Lo que ya se juntó con otro evento se queda en ese, también si se vuelve a armar su comprobante.
  const id = deCual.get(f) ?? eventoEnUso()?.id;
  // En pausa no se suma, pero si ya estaba en uno queda con su comprobante más nuevo.
  if (sinEvento() || (!id && !eventoDeAhora())) return;
  if (id) deCual.set(f, id);
  void import("./juntar").then((m) => m.juntar({ enlace, ganadores }, id ?? "")).then((en) => void (en && deCual.set(f, en))).catch(() => undefined);
}
