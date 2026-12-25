/**
 * Soltar las notas que ya sonaron.
 *
 * Cada nota de la música y de los efectos arma sus nodos de audio (un rasgueo de charango son 30) y, cuando termina, esos nodos
 * quedaban conectados hasta que pasaba el recolector del navegador. El hilo de audio los recorre igual, suenen o no: en una carrera se
 * juntaban miles, y en un celular con poca batería no llega a tiempo y el parlante cruje. Acá se anota la salida de cada nota (el nodo que
 * va al bus, a la sala o a la cadena de los efectos) con la hora en que para, y un rato después se desconecta.
 *
 * Una nota que ya paró da silencio, así que soltarla no cambia lo que suena: lo comprueba `scripts/audit-musica-identica.mjs`, que resta
 * muestra por muestra. Todo lo que arma una fuente de audio pasa por acá: lo vigila `suelta-todo.test.ts`.
 */

/** Cuánto después de su última parada se suelta una nota, en segundos del reloj del audio. Cubre la cola de los filtros. */
export const SUELTA_TRAS_S = 0.25;
/** Cada cuánto se barre, como mucho, en segundos del audio: un paso de música anota decenas de notas en el mismo instante. */
const CADA_S = 0.1;
/** Cuándo se barre lo que quedó si no suena nada más, en ms. */
const REPASO_MS = 1000;

export interface Registro {
  /** Las salidas que siguen conectadas y, a la par, la hora en que para la última fuente de cada una. */
  readonly nodos: AudioNode[];
  readonly fines: number[];
  /** Cuántas se soltaron. */
  soltadas: number;
  readonly margen: number;
  /** La hora del audio del último barrido. */
  barrido: number;
  repaso: ReturnType<typeof setTimeout> | null;
}

const registros = new WeakMap<BaseAudioContext, Registro>();

const sinParlante = (ctx: BaseAudioContext): boolean => "startRendering" in ctx;

/**
 * El registro de un contexto. El de la página se abre solo con su primera nota. Uno sin parlante (lo que se graba a un archivo o a la
 * memoria) no lleva, salvo que se lo abra a mano, como hace el auditor. Con un `margen` negativo corta las notas: es para comprobar que
 * la resta lo ve.
 */
export function abrirRegistro(ctx: BaseAudioContext, margen = SUELTA_TRAS_S): Registro {
  let r = registros.get(ctx);
  if (!r) registros.set(ctx, (r = { nodos: [], fines: [], soltadas: 0, margen, barrido: -Infinity, repaso: null }));
  return r;
}

/** Suelta las salidas que pararon hace más que el margen. Las demás quedan en su orden, sin armar arreglos nuevos. */
export function barrer(r: Registro, ahora: number): void {
  const { nodos, fines } = r;
  let j = 0;
  for (let i = 0; i < nodos.length; i++) {
    const nodo = nodos[i] as AudioNode, fin = fines[i] as number;
    if (fin + r.margen < ahora) {
      nodo.disconnect();
      r.soltadas++;
    } else {
      nodos[j] = nodo;
      fines[j++] = fin;
    }
  }
  nodos.length = fines.length = j;
  r.barrido = ahora;
}

/** Anota una salida ya conectada y la hora del contexto en que para la última de sus fuentes. */
export function soltarAlTerminar(ctx: BaseAudioContext, salida: AudioNode, fin: number): void {
  const r = registros.get(ctx) ?? (sinParlante(ctx) ? null : abrirRegistro(ctx));
  if (!r) return;
  // Se barre al anotar: mientras suena algo no hace falta ningún reloj.
  if (ctx.currentTime - r.barrido >= CADA_S) barrer(r, ctx.currentTime);
  r.nodos.push(salida);
  r.fines.push(fin);
  if (!r.repaso && !sinParlante(ctx)) repasar(ctx, r);
}

/** Lo último que sonó no tiene a nadie detrás que lo barra. Con el audio parado su hora no avanza y no se insiste: lo barre la próxima nota. */
function repasar(ctx: BaseAudioContext, r: Registro): void {
  const antes = ctx.currentTime;
  r.repaso = setTimeout(() => {
    r.repaso = null;
    barrer(r, ctx.currentTime);
    if (r.nodos.length && ctx.currentTime > antes) repasar(ctx, r);
  }, REPASO_MS);
}
