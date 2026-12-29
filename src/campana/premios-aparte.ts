/**
 * Las campañas que esperan a un costado de la que está en curso (issue 848).
 *
 * Una ya sorteada puede esperar hasta 7 días para mandar un premio. Si siguiera a la vista todo ese tiempo, la empresa no podría hacer otro
 * sorteo en esa compu sin dejarla, y dejarla era perder de vista a quién le falta su premio. Por eso se aparta sin borrar nada: la sala, su
 * token y su clave siguen en este navegador, en la misma memoria que la sala en curso (`sala/campana-org.ts`), y una línea la trae de vuelta
 * con un toque (`ui/premios-sin-mandar.ts`). El primer día no se aparta sola: ahí la empresa está mandando los premios. Sale con Hacer otro
 * sorteo, o sola al día siguiente.
 *
 * Con otra campaña en curso también se puede ir a mandar esos premios: mientras tanto la que no terminó espera acá, entera, y vuelve con un
 * toque o sola al abrir la página, salvo que ya haya otra por activar. La única que no se mueve de su lugar es la que se está sorteando.
 */
import { seVeDesde } from "./de-quien";

/** La misma clave de `sala/campana-org.ts`. Una prueba comprueba que sigan siendo iguales, con el nombre de las de otras cuentas. */
export const CLAVE_DE_LA_MEMORIA = "tinkazo.campana.org";
export const LAS_DE_OTRAS_CUENTAS = "otras";
const LAS_QUE_ESPERAN = "esperan";

type Objeto = Record<string, unknown>;
type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);
const salaDe = (m: unknown): Objeto => (esObjeto(m) && esObjeto(m.sala) ? m.sala : {});
const sorteada = (m: unknown): boolean => esObjeto(m) && m.fase === "sorteada";
const cuentaDe = (m: unknown): string | null => (esObjeto(m) && typeof m.cuenta === "string" ? m.cuenta : null);
const viva = (m: unknown, ahora: number): boolean => typeof salaDe(m).id === "string" && Number(salaDe(m).vence) > ahora;

function leer(a: Almacen | null): Objeto {
  try {
    const x: unknown = JSON.parse(a?.getItem(CLAVE_DE_LA_MEMORIA) ?? "{}");
    return esObjeto(x) ? x : {};
  } catch {
    return {};
  }
}

function escribir(a: Almacen | null, todo: Objeto): boolean {
  try {
    if (Object.keys(todo).length === 0) a?.removeItem(CLAVE_DE_LA_MEMORIA);
    else a?.setItem(CLAVE_DE_LA_MEMORIA, JSON.stringify(todo));
    return a !== null;
  } catch {
    // Sin lugar no se aparta nada, y la campaña sigue donde estaba.
    return false;
  }
}

/**
 * Ya sorteó y pasó su primer día: lo que queda es un premio que espera a su persona, y no estorba al próximo sorteo. `en-curso.ts` pregunta lo
 * mismo en una línea, porque la página de siempre no trae este archivo.
 */
const soloEsperaPremios = (m: unknown, ahora: number): boolean => sorteada(m) && Number(salaDe(m).venceSinEspera) <= ahora;

/** Las listas de esa memoria van por red. */
function lista(todo: Objeto, cual: string, red: string): unknown[] {
  const x = esObjeto(todo[cual]) ? todo[cual][red] : undefined;
  return Array.isArray(x) ? x : [];
}
function ponerLista(todo: Objeto, cual: string, red: string, l: unknown[]): void {
  const todas: Objeto = { ...(esObjeto(todo[cual]) ? todo[cual] : {}), [red]: l };
  if (l.length === 0) delete todas[red];
  if (Object.keys(todas).length === 0) delete todo[cual];
  else todo[cual] = todas;
}

/**
 * Las suma a las que esperan. No hay un tope de cuántas: a cada una le falta algo, su gente o un premio, y ninguna sale para hacerle lugar a
 * otra. Se van solas al vencer, a los 7 días como mucho.
 */
function ponerAparte(todo: Objeto, red: string, salen: readonly unknown[], ahora: number): void {
  const ids = new Set(salen.map((m) => salaDe(m).id));
  const juntas = [...lista(todo, LAS_QUE_ESPERAN, red).filter((m) => !ids.has(salaDe(m).id)), ...salen];
  ponerLista(todo, LAS_QUE_ESPERAN, red, juntas.filter((m) => viva(m, ahora)));
}

/** Mueve a un costado las que cumplan, de la que está en curso y de las de otras cuentas. Si no hay ninguna no escribe nada. */
function apartar(a: Almacen | null, red: string, cual: (m: unknown) => boolean, ahora: number): boolean {
  const todo = leer(a);
  const otras = lista(todo, LAS_DE_OTRAS_CUENTAS, red);
  const salen = [...(todo[red] === undefined ? [] : [todo[red]]), ...otras].filter(cual);
  if (salen.length === 0) return false;
  if (salen.includes(todo[red])) delete todo[red];
  ponerLista(todo, LAS_DE_OTRAS_CUENTAS, red, otras.filter((m) => !salen.includes(m)));
  ponerAparte(todo, red, salen, ahora);
  return escribir(a, todo);
}

/** Al abrir la página: las que solo esperan premios dejan libre el lugar de la campaña en curso. */
export function plegarLasQueEsperan(a: Almacen | null, red: string, ahora: number): void {
  apartar(a, red, (m) => soloEsperaPremios(m, ahora), ahora);
}

/** Hacer otro sorteo: esa campaña sorteada pasa a un costado. `false` si no se pudo guardar así, y entonces no cambió nada. */
export function apartarLaSorteada(a: Almacen | null, red: string, id: string, ahora: number): boolean {
  return apartar(a, red, (m) => sorteada(m) && salaDe(m).id === id, ahora);
}

/** Las salas apartadas que se ven desde la cuenta conectada, la que hace más que se apartó primero. */
const aparte = (a: Almacen | null, red: string, ahora: number, cuenta: string | null, cuales: (m: unknown) => boolean): string[] =>
  lista(leer(a), LAS_QUE_ESPERAN, red)
    .filter((m) => viva(m, ahora) && seVeDesde(cuentaDe(m), cuenta) && cuales(m))
    .map((m) => String(salaDe(m).id));
/** Las que ya sortearon y esperan mandar un premio. */
export const lasQueEsperan = (a: Almacen | null, red: string, ahora: number, cuenta: string | null): string[] => aparte(a, red, ahora, cuenta, sorteada);
/** La que quedó sin terminar mientras se mandan los premios de otra. */
export const laSinTerminar = (a: Almacen | null, red: string, ahora: number, cuenta: string | null): string | undefined => aparte(a, red, ahora, cuenta, (m) => !sorteada(m))[0];

/** La campaña que esta compu tiene en curso, sorteada o no, si se ve desde la cuenta conectada. */
const laEnCurso = (todo: Objeto, red: string, ahora: number, cuenta: string | null): unknown =>
  [todo[red], ...lista(todo, LAS_DE_OTRAS_CUENTAS, red)].find((m) => viva(m, ahora) && seVeDesde(cuentaDe(m), cuenta));
/** En qué va, o `null` si no hay ninguna. */
export function faseEnCurso(a: Almacen | null, red: string, ahora: number, cuenta: string | null): string | null {
  const m = laEnCurso(leer(a), red, ahora, cuenta);
  return m === undefined ? null : String((m as Objeto).fase);
}

/**
 * Trae una de vuelta como la campaña en curso. Si en su lugar hay otra, se intercambian: la que estaba queda a un costado, entera. Con una
 * que se está sorteando no se toca nada y contesta `false`.
 */
export function traerLaQueEspera(a: Almacen | null, red: string, id: string, ahora: number, cuenta: string | null): boolean {
  const antes = leer(a);
  const enCurso = laEnCurso(antes, red, ahora, cuenta);
  if ((enCurso as Objeto | undefined)?.fase === "sellada") return false;
  if (!lista(antes, LAS_QUE_ESPERAN, red).some((m) => salaDe(m).id === id)) return false;
  if (enCurso !== undefined && !apartar(a, red, (m) => salaDe(m).id === salaDe(enCurso).id, ahora)) return false;
  const todo = leer(a);
  const vuelve = lista(todo, LAS_QUE_ESPERAN, red).find((m) => salaDe(m).id === id);
  if (vuelve === undefined) return false;
  // La que queda en el lugar es de otra cuenta: espera con las demás de otras cuentas, como cuando se crea una campaña.
  if (viva(todo[red], ahora)) ponerLista(todo, LAS_DE_OTRAS_CUENTAS, red, [todo[red], ...lista(todo, LAS_DE_OTRAS_CUENTAS, red)]);
  todo[red] = vuelve;
  sinLaQueEspera(todo, red, id);
  return escribir(a, todo);
}

/** Sin ninguna en curso, la que había quedado sin terminar vuelve sola a su lugar. */
export function volverALaSinTerminar(a: Almacen | null, red: string, ahora: number): void {
  const id = laSinTerminar(a, red, ahora, null);
  if (id !== undefined && faseEnCurso(a, red, ahora, null) === null) traerLaQueEspera(a, red, id, ahora, null);
}

/** Para ir a una campaña por activar: la ya sorteada que ocupa el lugar pasa a un costado. */
export function dejarLibreElLugar(a: Almacen | null, red: string, ahora: number, cuenta: string | null): boolean {
  const m = laEnCurso(leer(a), red, ahora, cuenta);
  return m === undefined || apartarLaSorteada(a, red, String(salaDe(m).id), ahora);
}

/**
 * Otra campaña va a guardarse en el lugar de estas, por ejemplo desde una pestaña que quedó abierta. La que espera mandar un premio no se
 * pisa, y la que no terminó tampoco si ya abrió su inscripción, porque puede tener gente anotada, o si la que entra ya sorteó: quedan a un
 * costado. Una sala anterior del mismo evento sí se va: la sala de cada evento es una sola, y la que entra la reemplazó.
 */
export function noPisar(todo: Objeto, red: string, estaban: readonly unknown[], entra: unknown, ahora: number): void {
  const nueva = salaDe(entra);
  const seAparta = (m: unknown): boolean => {
    if (!viva(m, ahora) || salaDe(m).id === nueva.id) return false;
    if (sorteada(m)) return salaDe(m).venceSinEspera !== undefined;
    return sorteada(entra) || ((m as Objeto).fase !== "lista" && salaDe(m).evento !== nueva.evento);
  };
  const salen = estaban.filter(seAparta);
  if (salen.length > 0) ponerAparte(todo, red, salen, ahora);
}

/** Si esa sala está a un costado. */
export const estaAparte = (todo: Objeto, red: string, id: string): boolean => lista(todo, LAS_QUE_ESPERAN, red).some((m) => salaDe(m).id === id);

/** Las que están a un costado en esa red, tal como están guardadas. */
export const lasDeUnCostado = (todo: Objeto, red: string): unknown[] => lista(todo, LAS_QUE_ESPERAN, red);
/** Deja a un costado solo las que cumplan. */
export function dejarAUnCostado(todo: Objeto, red: string, queda: (m: unknown) => boolean): void {
  if (todo[LAS_QUE_ESPERAN] !== undefined) ponerLista(todo, LAS_QUE_ESPERAN, red, lista(todo, LAS_QUE_ESPERAN, red).filter(queda));
}

/** Esa sala vuelve a estar en curso: su copia apartada ya no vale (al tomarla de nuevo, la sala cambia el token). */
export function sinLaQueEspera(todo: Objeto, red: string, id: string): void {
  dejarAUnCostado(todo, red, (m) => salaDe(m).id !== id);
}
