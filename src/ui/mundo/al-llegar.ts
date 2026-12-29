import { cargaOpcional } from "../../carga-opcional";
import { app } from "../../state";
import { alSalirDelMomento } from "../al-salir-del-momento";
import { alNoBajar } from "../no-bajo";
import { CLAVE_DE_LA_NOCHE } from "../noche-guardada";
import { aLoSumo } from "../show/enganche";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import { laSalaMira } from "../tapa-la-sala";
import type { Parada } from "./parada";
import type { OpDeSalieron, Salieron } from "./salieron";
import type { Ventana } from "./ventana";
import { ofrecerVolverACargar } from "./volver-a-cargar";

/**
 * Lo que el lugar suma recién con la lista sellada (`al-sellar.ts`) baja aparte (#854), junto con el lugar y
 * sin frenarlo, y se suma solo. **Nada de lo que hace falta para sortear depende de esto**: la tecla que sigue, el guardado y Ver a todos llegan con el
 * lugar (`despues.ts`). Si no bajó, la gente espera de pie en vez de en el micro, y en vez de la fila de quienes salieron siguen los premios. Se pide otra vez,
 * nunca con el juego o la espera a la vista, y lo que llega con la lista ya sellada espera al resultado: en el medio la gente saltaría
 * al micro y la escena se correría.
 */
type Parte = typeof import("./al-sellar");

/** Cuánto se espera para pedirla otra vez si no bajó. Después, cuando vuelve internet. */
export const OTRA_VEZ_MS = [4_000, 20_000];
/**
 * Lo más que la espera un lugar que nace con la lista sellada. Se pidió a la vez que el lugar (`conLoDeAlSellar`), así que casi siempre ya está:
 * es solo para terminar de recibirla. Quien recargó en plena espera, con la sala mirando, no puede quedar esperando esto.
 */
export const TOPE_AL_ABRIR_MS = 300;

let parte: Parte | null = null, pedida: Promise<void> | null = null, fallo = 0;
/** Las que todavía no se montaron: cómo montarlas, y a quién avisarle para que se pinten. */
const esperan = new Map<(p: Parte) => void, () => void>();
const seMira = (): boolean => sorteoEnMarcha() || laSalaMira();

export const bajarLoDeAlSellar = (): Promise<void> =>
  (pedida ??= cargaOpcional(import("./al-sellar")).then((m) => {
    if (m) {
      parte = m;
      return montarLasQueEsperan();
    }
    pedida = null;
    const falta = OTRA_VEZ_MS[fallo++], otra = (): void => void bajarLoDeAlSellar();
    if (falta !== undefined) return void alSalirDelMomento(seMira, otra, falta);
    addEventListener("online", () => (seMira() ? alSalirDelMomento(seMira, otra) : otra()), { once: true });
    void ofrecerVolverACargar(() => parte === null);
  }));
alNoBajar((falta) => void ofrecerVolverACargar(falta));

/** Un sorteo que vuelve a su lugar al recargar, y el ejemplo: el lugar ya nace con algo de esto a la vista. */
function seVeDeEntrada(): boolean {
  if (new URLSearchParams(location.search).has("demo")) return true;
  try {
    return sessionStorage.getItem(CLAVE_DE_LA_NOCHE) !== null;
  } catch {
    return false;
  }
}
/** Antes de armar el lugar por primera vez: la pide, y solo si algo suyo se ve de entrada la espera un momento. */
export function conLoQueSeVeYa(): Promise<void> {
  const viene = bajarLoDeAlSellar();
  return seVeDeEntrada() ? aLoSumo(viene, TOPE_AL_ABRIR_MS) : Promise.resolve();
}

/** Sellada y sin que haya salido nadie: el lugar queda como estaba en el toque. */
const seEspera = (): boolean => app.frozen !== null && app.drawn === null;

/** Apenas llegan, o en la primera pintada sin un sorteo en marcha ni nadie mirándolo. Todas juntas: la parada se pinta recién con la lista sellada. */
function montarLasQueEsperan(): void {
  if (!parte || seMira() || seEspera()) return;
  const estas = [...esperan];
  esperan.clear();
  for (const [montar, pedir] of estas) {
    montar(parte);
    pedir();
  }
}
function alLlegar<T extends { soltar(): void }>(montar: (p: Parte) => T, pedir: () => void): { ya(): T | null; soltar(): void } {
  let puesta = parte ? montar(parte) : null;
  const luego = (p: Parte): void => void (puesta = montar(p));
  if (!puesta) {
    esperan.set(luego, pedir);
    void bajarLoDeAlSellar();
  }
  return {
    ya() {
      montarLasQueEsperan();
      return puesta;
    },
    soltar() {
      esperan.delete(luego);
      puesta?.soltar();
    },
  };
}

/** La parada (`parada.ts`). Sin ella nadie subió todavía: van todos de pie. */
export function montarParada(lugar: HTMLElement, op: { seVe: () => boolean; pedir: () => void }): Parada {
  const parada = alLlegar((p) => p.montarParada(lugar, op), op.pedir);
  return { pintar: (personas) => parada.ya()?.pintar(personas) ?? 0, soltar: parada.soltar };
}

/** La fila de quienes salieron (`salieron.ts`). `sumar` recibe su ventana cuando está. */
export function montarSalieron(op: OpDeSalieron & { pedir: () => void }, sumar: (suya: Ventana) => void): Omit<Salieron, "ventana"> {
  const fila = alLlegar((p) => {
    const suya = p.montarSalieron(op);
    sumar(suya.ventana);
    return suya;
  }, op.pedir);
  return { pintar: (ya) => fila.ya()?.pintar(ya) ?? 0, soltar: fila.soltar };
}
