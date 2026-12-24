/**
 * Las campañas ya sorteadas que todavía esperan mandar un premio, a un costado de la que está en curso (issue 848).
 *
 * El premio espera a su persona hasta 7 días. Si la campaña siguiera a la vista todo ese tiempo, la empresa no podría hacer otro sorteo en
 * esa compu sin dejarla, y dejarla era perder de vista a quién le falta su premio. Por eso se aparta sin borrar nada: la sala, su token y su
 * clave siguen en este navegador, en la misma memoria que la sala en curso (`sala/campana-org.ts`), y una línea la trae de vuelta con un
 * toque (`ui/premios-sin-mandar.ts`).
 *
 * El primer día no se aparta sola: ahí la empresa está mandando los premios. Sale con Hacer otro sorteo, o sola al día siguiente.
 *
 * Este archivo lo traen la página de siempre y la memoria de quien organiza: no importa nada pesado.
 */
import { seVeDesde } from "./de-quien";

/** La misma clave de `sala/campana-org.ts`. Una prueba comprueba que sigan siendo iguales, con el nombre de las de otras cuentas. */
export const CLAVE_DE_LA_MEMORIA = "tinkazo.campana.org";
export const LAS_DE_OTRAS_CUENTAS = "otras";
const LAS_QUE_ESPERAN = "esperan";
/** Hasta cuántas se recuerdan por red. Si sobran, salen las que vencen primero. */
const MAX_QUE_ESPERAN = 10;

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Objeto = Record<string, unknown>;

const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);
const salaDe = (m: unknown): Objeto => (esObjeto(m) && esObjeto(m.sala) ? m.sala : {});
const cuentaDe = (m: unknown): string | null => (esObjeto(m) && typeof m.cuenta === "string" ? m.cuenta : null);
const viva = (m: unknown, ahora: number): boolean => typeof salaDe(m).id === "string" && Number(salaDe(m).vence) > ahora;
const sorteada = (m: unknown): boolean => esObjeto(m) && m.fase === "sorteada";

/** Ya sorteó y pasó su primer día: lo que queda es un premio que espera a su persona, y no estorba al próximo sorteo. */
export function soloEsperaPremios(m: unknown, ahora: number): boolean {
  const { venceSinEspera } = salaDe(m);
  return sorteada(m) && typeof venceSinEspera === "number" && venceSinEspera <= ahora;
}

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

/** Mueve a un costado las que cumplan, de la que está en curso y de las de otras cuentas. Si no hay ninguna no escribe nada. */
function apartar(a: Almacen | null, red: string, cual: (m: unknown) => boolean, ahora: number): boolean {
  const todo = leer(a);
  const otras = lista(todo, LAS_DE_OTRAS_CUENTAS, red);
  const salen = [...(todo[red] === undefined ? [] : [todo[red]]), ...otras].filter(cual);
  if (salen.length === 0) return false;
  if (salen.includes(todo[red])) delete todo[red];
  ponerLista(todo, LAS_DE_OTRAS_CUENTAS, red, otras.filter((m) => !salen.includes(m)));
  const ids = new Set(salen.map((m) => salaDe(m).id));
  const juntas = [...lista(todo, LAS_QUE_ESPERAN, red).filter((m) => !ids.has(salaDe(m).id)), ...salen].filter((m) => viva(m, ahora));
  const quedan = new Set([...juntas].sort((p, q) => Number(salaDe(q).vence) - Number(salaDe(p).vence)).slice(0, MAX_QUE_ESPERAN));
  ponerLista(todo, LAS_QUE_ESPERAN, red, juntas.filter((m) => quedan.has(m)));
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
export function lasQueEsperan(a: Almacen | null, red: string, ahora: number, cuenta: string | null): string[] {
  return lista(leer(a), LAS_QUE_ESPERAN, red)
    .filter((m) => viva(m, ahora) && seVeDesde(cuentaDe(m), cuenta))
    .map((m) => String(salaDe(m).id));
}

/** La campaña que esta compu tiene en curso, sorteada o no, si se ve desde la cuenta conectada. */
const laEnCurso = (todo: Objeto, red: string, ahora: number, cuenta: string | null): unknown =>
  [todo[red], ...lista(todo, LAS_DE_OTRAS_CUENTAS, red)].find((m) => viva(m, ahora) && seVeDesde(cuentaDe(m), cuenta));
export const hayUnaEnCurso = (a: Almacen | null, red: string, ahora: number, cuenta: string | null): boolean => laEnCurso(leer(a), red, ahora, cuenta) !== undefined;

/**
 * Trae una de vuelta como la campaña en curso. Si en su lugar hay otra ya sorteada, se intercambian. Con una que todavía no sorteó no se
 * toca nada y contesta `false`: esa tiene gente anotándose o esperando.
 */
export function traerLaQueEspera(a: Almacen | null, red: string, id: string, ahora: number, cuenta: string | null): boolean {
  const antes = leer(a);
  const enCurso = laEnCurso(antes, red, ahora, cuenta);
  if (enCurso !== undefined && !sorteada(enCurso)) return false;
  if (!lista(antes, LAS_QUE_ESPERAN, red).some((m) => salaDe(m).id === id)) return false;
  if (enCurso !== undefined && !apartarLaSorteada(a, red, String(salaDe(enCurso).id), ahora)) return false;
  const todo = leer(a);
  const vuelve = lista(todo, LAS_QUE_ESPERAN, red).find((m) => salaDe(m).id === id);
  if (vuelve === undefined) return false;
  // La que queda en el lugar es de otra cuenta: espera con las demás de otras cuentas, como cuando se crea una campaña.
  if (viva(todo[red], ahora)) ponerLista(todo, LAS_DE_OTRAS_CUENTAS, red, [todo[red], ...lista(todo, LAS_DE_OTRAS_CUENTAS, red)]);
  todo[red] = vuelve;
  sinLaQueEspera(todo, red, id);
  return escribir(a, todo);
}

/** Esa sala vuelve a estar en curso: su copia apartada ya no vale (al tomarla de nuevo, la sala cambia el token). */
export function sinLaQueEspera(todo: Objeto, red: string, id: string): void {
  if (todo[LAS_QUE_ESPERAN] !== undefined) ponerLista(todo, LAS_QUE_ESPERAN, red, lista(todo, LAS_QUE_ESPERAN, red).filter((m) => salaDe(m).id !== id));
}
