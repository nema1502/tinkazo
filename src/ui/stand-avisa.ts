import { nombresBreves } from "../foto/nombres";
import { cifrarNombre } from "../sala/cifra";
import { anunciarEnSala, type Sala } from "../sala/cliente";
import { acortarSinCortarPalabras } from "../sala/nombre-de-sala";
import { app } from "../state";
import { momentoDelShow } from "./show/momentos";
import { puedeSerSuyo, renglonDe } from "./stand-renglon";

/**
 * Lo que la pantalla del stand les dice a los celulares que se sumaron con el QR (issue 593): que la ronda empezó y con quiénes, y quién
 * salió. Antes el celular se quedaba en Listo, ya estás en la ronda, también para quien llegaba tarde y para quien salía.
 *
 * Va a la sala cifrado con la clave del QR, como los nombres, y ahí lo lee la página del celular (`workers/sala/src/pagina.ts`). Quién
 * salió se dice recién cuando la pantalla ya lo mostró: ningún celular se adelanta. Si no se puede avisar, la ronda sigue igual.
 *
 * Mientras no se haya sumado ningún celular no sale nada: no hay a quién avisarle, y los nombres escritos a mano no tienen por qué salir
 * de esta pantalla. Lo que ven los celulares está dicho en los términos (`tmMoreSala`).
 */

/** Quien se sumó con su celular: su número en la sala, si ya está en la lista de la ronda, y si su nombre espera que alguien lo mire. */
export interface DelCelular {
  n: number;
  nombre: string;
  puesta: boolean;
  revisar?: boolean;
}

/** El anuncio, antes de cifrarlo. Las claves son cortas porque viaja a todos los celulares. */
export interface Anuncio {
  e: "espera" | "corre" | "salio";
  /** Los números de quienes entraron a esta ronda. */
  van: number[];
  /** Los de quienes no están en la lista ni van a entrar solos: esperan que alguien los mire, los quitaron o los borraron a mano. El celular no lo adivina: el que no está acá ni en `van` llegó con la ronda andando. */
  no?: number[];
  /** Los de quienes salieron, si se sumaron con su celular. */
  salen?: number[];
  /** Los de quienes quizás salieron: corrigieron su renglón a mano y no se sabe de quién es. Su celular le pide que avise si es él. */
  quizas?: number[];
  /** Cómo se llaman quienes salieron, también los escritos a mano, y cuántos son. */
  dicen?: string[];
  k?: number;
  /** El primer número que cuenta: los de antes eran de otra gente (Empezar con gente nueva). */
  desde?: number;
}

/** Hasta cuántos nombres se escriben: en el celular se leen de un vistazo y el anuncio entra siempre en la sala. */
const NOMBRES = 8;
/** Hasta cuántos números van en `no`: los últimos, para que el anuncio entre siempre en la sala. */
const AFUERA = 200;
/** Y en `quizas`. */
const QUIZAS = 20;
/** Cuánto se espera para volver a probar: cada vez el doble, hasta el tope. No se abandona: con el resultado a la vista no llega otro aviso que lo vuelva a intentar. */
const OTRA_VEZ_MS = 3_000, TOPE_MS = 30_000;

/** La ronda que quedó en marcha si la pantalla se recarga a la mitad: los celulares no se quedan esperando una que ya no está. */
const EN_MARCHA = "tinkazo.sala.corre";
function anotarSiCorre(id: string | null): void {
  try {
    if (id) sessionStorage.setItem(EN_MARCHA, id);
    else sessionStorage.removeItem(EN_MARCHA);
  } catch {
    /* sin almacenamiento, solo se pierde esa cortesía */
  }
}
function habiaUnaEnMarcha(id: string): boolean {
  try {
    return sessionStorage.getItem(EN_MARCHA) === id;
  } catch {
    return false;
  }
}

/** Los nombres de quienes salieron están en grande. El golpe del juego no alcanza: el cartel sale hasta tres segundos después, y si son varios pueden ir de a uno. */
const enElCartel = (): boolean => momentoDelShow() === "gano" || momentoDelShow() === "ganaron";
/** Sin el show, con menos movimiento o si no se pudo dibujar, el resultado está en la página. */
const enLaPagina = (): boolean => momentoDelShow() === "fuera" && document.getElementById("winner-box")?.style.display === "block";

export interface AvisaALosCelulares {
  /** Cambió algo: se mira qué hay que decir, y si es lo mismo de antes no sale nada. */
  alDia(): void;
  parar(): void;
}

export function avisarALosCelulares(sala: Sala, op: { quienes: () => readonly DelCelular[]; quitados: () => Iterable<number>; desde: () => number }): AvisaALosCelulares {
  const fuera = new AbortController();
  let ronda: { de: object; numeros: Map<string, number[]>; sinLugar: number[]; quizas: DelCelular[] } | null = null, ultimo: Anuncio | null = null;
  let dicho = "", porDecir = "", mandando = false, parado = false, cortada = habiaUnaEnMarcha(sala.id);
  let despertar = (): void => undefined;

  /** El resultado que la pantalla ya mostró: el cartel de la ronda anterior no vale para la que sigue. */
  let mostrado: object | null = null;

  /** Qué hay que decir ahora. Entre una ronda y la otra sigue valiendo el último resultado. */
  function mirar(): Anuncio | null {
    const f = app.frozen, desde = op.desde();
    if (f && ronda?.de !== f) {
      // La lista de una ronda no cambia: quién es cada número se anota al empezar, y sigue valiendo si después corrige su nombre.
      // Dos con el mismo nombre son un solo renglón de la lista: los dos están adentro.
      // Si corrigieron su renglón a mano es el mismo renglón (`renglonDe`). Cuando puede ser de más de uno no se sabe: juega, y no se le
      // dice que quedó afuera ni que salió, sino que avise si es él.
      const numeros = new Map<string, number[]>(f.names.map((x) => [x, []])), sinLugar: number[] = [], quizas: DelCelular[] = [];
      const estan = op.quienes().filter((q) => q.puesta && !q.revisar), suyos = new Set(estan.map((q) => q.nombre));
      for (const q of estan) {
        const suyo = numeros.get(f.names[renglonDe(q.nombre, f.names, suyos)] ?? "");
        if (suyo) suyo.push(q.n);
        else if (f.names.some((x) => !suyos.has(x) && puedeSerSuyo(q.nombre, x))) quizas.push(q);
        else sinLugar.push(q.n);
      }
      ronda = { de: f, numeros, sinLugar, quizas };
      ultimo = null;
    }
    if (f && ronda && ultimo?.e !== "salio") {
      const van = [...ronda.numeros.values(), ronda.quizas.map((q) => q.n)].flat();
      if (app.drawn && (mostrado === app.drawn || enLaPagina())) {
        const salieron = app.drawn.winners.map((i) => f.names[i] ?? "").filter(Boolean);
        // De los que salieron, los renglones que no son de ningún celular.
        const deNadie = salieron.filter((x) => ronda?.numeros.get(x)?.length === 0), quizas = ronda.quizas.filter((q) => deNadie.some((x) => puedeSerSuyo(q.nombre, x))).map((q) => q.n).slice(0, QUIZAS);
        ultimo = { e: "salio", van, salen: salieron.flatMap((x) => ronda?.numeros.get(x) ?? []), ...(quizas.length > 0 ? { quizas } : {}), dicen: (salieron.length > 1 ? nombresBreves(salieron) : salieron).slice(0, NOMBRES).map(acortarSinCortarPalabras), k: salieron.length };
      } else ultimo = { e: "corre", van };
    }
    // Se volvió a la lista antes de que saliera nadie: esa ronda no fue.
    if (!f && ultimo?.e === "corre") ultimo = null;
    // Nunca se sumó nadie con el QR: ni antes de Empezar con gente nueva, ni a quien después quitaron.
    if (!porDecir && !cortada && desde === 0 && op.quienes().length === 0 && [...op.quitados()].length === 0) return null;
    const afuera = new Set([...op.quitados(), ...op.quienes().filter((q) => q.revisar).map((q) => q.n), ...(ultimo ? (ronda?.sinLugar ?? []) : [])]);
    const no = [...afuera].filter((n) => n >= desde).sort((a, b) => a - b).slice(-AFUERA);
    if (!ultimo && desde === 0 && no.length === 0 && !porDecir && !cortada) return null;
    cortada = false;
    return { ...(ultimo ?? { e: "espera", van: [] }), ...(no.length > 0 ? { no } : {}), ...(desde > 0 ? { desde } : {}) };
  }

  async function mandar(): Promise<void> {
    if (mandando) return;
    mandando = true;
    for (let fallas = 0; !parado && porDecir !== dicho; ) {
      const este = porDecir;
      let bien: boolean | "no-existe" = false;
      try {
        bien = await anunciarEnSala(sala, await cifrarNombre(sala.clave, este));
      } catch {
        /* se vuelve a probar */
      }
      if (bien === true) {
        dicho = este;
        anotarSiCorre(este.startsWith('{"e":"corre"') ? sala.id : null);
        fallas = 0;
      } else if (bien === "no-existe") parado = true;
      else {
        const espera = Math.min(OTRA_VEZ_MS * 2 ** fallas++, TOPE_MS);
        await new Promise<void>((r) => {
          const reloj = setTimeout(r, espera);
          despertar = () => (clearTimeout(reloj), r());
        });
      }
    }
    mandando = false;
  }

  function alDia(): void {
    if (parado) return;
    const hay = mirar();
    if (!hay) return;
    const dice = JSON.stringify(hay);
    if (dice === porDecir) return;
    porDecir = dice;
    despertar();
    void mandar();
  }
  const alShow = (): void => {
    if (enElCartel()) mostrado = app.drawn;
    alDia();
  };
  document.addEventListener("tinkazo:paso", alDia, { signal: fuera.signal });
  document.addEventListener("tinkazo:show", alShow, { signal: fuera.signal });
  // Volvió la señal: no se espera lo que quede.
  addEventListener("online", () => despertar(), { signal: fuera.signal });
  alShow();
  return {
    alDia,
    parar() {
      parado = true;
      fuera.abort();
      despertar();
    },
  };
}
