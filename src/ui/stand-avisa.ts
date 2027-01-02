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
 * Mientras no se haya sumado ningún celular solo sale que hay una ronda en marcha, sin ningún nombre: el primero que llegue tarde lo sabe
 * apenas entra. Los escritos a mano no tienen por qué salir de esta pantalla. Lo que ven los celulares está dicho en los términos (`tmMoreSala`).
 */

/** Quien se sumó con su celular: su número en la sala, si ya está en la lista de la ronda, y si su nombre espera que alguien lo mire. */
export interface DelCelular {
  n: number;
  nombre: string;
  puesta: boolean;
  revisar?: boolean;
  /** Lo que dice hoy su renglón, corregido o no. Sin esto, lo borraron o no se lo pudo seguir. */
  renglon?: string;
  /** Cuando llegó, ese mismo nombre ya estaba escrito a mano en la lista: puede ser esa persona o dos que se llaman igual, en un solo renglón. */
  aMano?: boolean;
  /** Lo borraron de la lista a mano. Con la ronda cerrada no cuenta: ahí vale la lista que se cerró. */
  borrada?: boolean;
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
  /** Los de quienes no se sabe si juegan: en su renglón escribieron algo que puede ser su nombre corregido o el de otra persona. Su celular no le dice ni que está ni que no: que mire la pantalla grande y avise. */
  quizas?: number[];
  /** Los de quienes se llaman igual que alguien escrito a mano. Su celular se lo dice, para que sume el apellido, y si sale ese nombre no le dice que salió él: van en `quizas`. */
  igual?: number[];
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
/** Y en `quizas` y en `igual`. */
const QUIZAS = 20;
/** Cuánto se espera para volver a probar: cada vez el doble, hasta el tope. No se abandona: con el resultado a la vista no llega otro aviso que lo vuelva a intentar. */
const OTRA_VEZ_MS = 3_000, TOPE_MS = 30_000;

/**
 * Lo último que se dijo de una ronda, por si la pantalla se recarga: si estaba en marcha, los celulares no se quedan esperando una que ya no
 * está, y si ya había salido alguien, su celular lo sigue diciendo hasta que empiece otra.
 */
const LO_ULTIMO = "tinkazo.sala.corre";
interface Dicho {
  id: string;
  /** Lo que salió. Sin esto, la ronda estaba en marcha. */
  salio?: Anuncio;
  /** Quienes no estaban en la lista de esa ronda. */
  sinLugar?: number[];
}
function guardarLoDicho(x: Dicho | null): void {
  try {
    if (x) sessionStorage.setItem(LO_ULTIMO, JSON.stringify(x));
    else sessionStorage.removeItem(LO_ULTIMO);
  } catch {
    /* sin almacenamiento, solo se pierde esa cortesía */
  }
}
function leerLoDicho(id: string): Dicho | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(LO_ULTIMO) ?? "null") as Dicho | null;
    return x?.id === id ? x : null;
  } catch {
    return null;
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
  const antes = leerLoDicho(sala.id);
  let ronda: { de: object; numeros: Map<string, number[]>; sinLugar: number[]; quizas: number[]; iguales: Set<number> } | null = null;
  let ultimo: Anuncio | null = antes?.salio ? { ...antes.salio, no: undefined, igual: undefined } : null;
  let dicho = "", porDecir = "", mandando = false, parado = false, cortada = antes !== null && !antes.salio;
  let despertar = (): void => undefined;

  /** El resultado que la pantalla ya mostró: el cartel de la ronda anterior no vale para la que sigue. */
  let mostrado: object | null = null;

  /** Qué hay que decir ahora. Entre una ronda y la otra sigue valiendo el último resultado. */
  function mirar(): Anuncio | null {
    const f = app.frozen, desde = op.desde();
    if (f && ronda?.de !== f) {
      // La lista de una ronda no cambia: quién es cada número se anota al empezar, y sigue valiendo si después corrige su nombre.
      // Dos con el mismo nombre son un solo renglón de la lista: los dos están adentro.
      // Si corrigieron su renglón a mano es el mismo renglón (`renglonDe`). Si no se sabe si lo corrigieron o escribieron a otra persona
      // encima, su celular no dice ni que está ni que no está.
      const numeros = new Map<string, number[]>(f.names.map((x) => [x, []])), sinLugar: number[] = [], quizas: number[] = [];
      const estan = op.quienes().filter((q) => q.puesta && !q.revisar);
      for (const q of estan) {
        const suyo = numeros.get(f.names[renglonDe(q, f.names, estan.filter((x) => x !== q))] ?? "");
        if (suyo) suyo.push(q.n);
        else if (quizas.length < QUIZAS && q.renglon !== undefined && numeros.has(q.renglon) && puedeSerSuyo(q.nombre, q.renglon)) quizas.push(q.n);
        else sinLugar.push(q.n);
      }
      ronda = { de: f, numeros, sinLugar, quizas, iguales: new Set(estan.filter((q) => q.aMano).map((q) => q.n)) };
      ultimo = null;
    }
    if (f && ronda && ultimo?.e !== "salio") {
      const { numeros, iguales } = ronda, van = [...numeros.values()].flat(), conQuizas = (mas: number[] = []): Pick<Anuncio, "quizas"> => (ronda && ronda.quizas.length + mas.length > 0 ? { quizas: [...ronda.quizas, ...mas] } : {});
      if (app.drawn && (mostrado === app.drawn || enLaPagina())) {
        const salieron = app.drawn.winners.map((i) => f.names[i] ?? "").filter(Boolean);
        const salen = salieron.flatMap((x) => numeros.get(x) ?? []);
        // Los nombres se acortan mirando la lista entera: a quien no salió no se le escribe una forma que también es la suya.
        const breves = salieron.length > 1 ? nombresBreves(f.names) : f.names, dicen = app.drawn.winners.slice(0, NOMBRES).flatMap((i) => breves[i] || []);
        ultimo = { e: "salio", van, salen: salen.filter((n) => !iguales.has(n)), ...conQuizas(salen.filter((n) => iguales.has(n))), dicen: dicen.map(acortarSinCortarPalabras), k: salieron.length };
      } else ultimo = { e: "corre", van, ...conQuizas() };
    }
    // Se volvió a la lista antes de que saliera nadie: esa ronda no fue.
    if (!f && ultimo?.e === "corre") ultimo = null;
    // Nunca se sumó nadie con el QR: ni antes de Empezar con gente nueva, ni a quien después quitaron.
    if (!cortada && desde === 0 && op.quienes().length === 0 && [...op.quitados()].length === 0) return ultimo?.e === "corre" ? ultimo : porDecir ? { e: "espera", van: [] } : null;
    const afuera = new Set([...op.quitados(), ...op.quienes().filter((q) => q.revisar || (q.borrada && !f)).map((q) => q.n), ...(ultimo ? (ronda?.sinLugar ?? antes?.sinLugar ?? []) : [])]);
    const no = [...afuera].filter((n) => n >= desde).sort((a, b) => a - b).slice(-AFUERA);
    const igual = op.quienes().filter((q) => q.aMano && !q.revisar && !q.borrada && q.n >= desde).map((q) => q.n).slice(-QUIZAS);
    if (!ultimo && desde === 0 && no.length === 0 && igual.length === 0 && !porDecir && !cortada) return null;
    cortada = false;
    return { ...(ultimo ?? { e: "espera", van: [] }), ...(no.length > 0 ? { no } : {}), ...(igual.length > 0 ? { igual } : {}), ...(desde > 0 ? { desde } : {}) };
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
    guardarLoDicho(hay.e === "espera" ? null : { id: sala.id, ...(hay.e === "salio" ? { salio: hay, sinLugar: ronda?.sinLugar ?? antes?.sinLugar } : {}) });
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
