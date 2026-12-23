// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { JUEGOS } from "../games/pixi/kit/catalogo";
import { T, setLang, t } from "../i18n";
import type { Game } from "../state";
import { NOMBRE, REGLA, claveReglaDelSorteo, showGameCard } from "./gamecard";
import { SELECTOR } from "./recomendar";

const motor = vi.hoisted(() => ({ webgl: true }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => motor.webgl }));

/**
 * La tarjeta de cómo se juega con uno, dos y cinco premios, en los dos idiomas y para cada juego: lo que la sala lee
 * nunca puede ser una clave cruda ("gcRaceMany" en letra grande). La carrera, que es del catálogo del kit, traía la
 * clave de varios premios por convención y no tenía su texto: con dos premios o más la tarjeta la mostraba tal cual.
 */

/** Los ocho del selector, y los que salieron el 8 de diciembre de 2026 y siguen abriendo con `?demo=` (la demo y los auditores los abren). */
const OCHO: readonly Game[] = ["race", "trompo", "pinata", "wheel", "sapo", "guajojo", "toborochi", "bolillas"];
const FUERA: readonly Game[] = ["chovena", "teleferico", "oruro"];
const TODOS: readonly Game[] = [...new Set<Game>([...OCHO, ...FUERA, ...SELECTOR, ...(Object.keys(NOMBRE) as Game[]), ...JUEGOS.map((j) => j.id)])];

/** Una clave cruda: empieza con gc o jg y no tiene un solo espacio. */
const esCruda = (texto: string): boolean => /^(gc|jg)\S*$/.test(texto);

interface Leido {
  nombre: string;
  regla: string;
  extras: string[];
}

/** Abre la tarjeta de verdad, lee lo que se ve y la cierra. */
function leer(juego: Game, premios: number): Leido {
  const tarjeta = showGameCard(juego, 18, premios);
  try {
    const texto = (css: string): string => document.querySelector(css)?.textContent ?? "";
    return { nombre: texto(".gc-nombre"), regla: texto(".gc-regla"), extras: [...document.querySelectorAll(".gc-extra")].map((e) => e.textContent ?? "") };
  } finally {
    tarjeta.hide();
    document.querySelectorAll(".game-card").forEach((e) => e.remove());
  }
}

afterEach(() => {
  setLang("es");
  motor.webgl = true;
  history.replaceState(null, "", "/");
  document.body.style.overflow = "";
  document.querySelectorAll(".game-card").forEach((e) => e.remove());
});

describe("la tarjeta de cómo se juega no muestra una clave cruda", () => {
  it("los ocho del selector están entre los que se recorren, y también los que salieron", () => {
    for (const juego of OCHO) {
      expect(SELECTOR, juego).toContain(juego);
      expect(TODOS, juego).toContain(juego);
    }
    for (const juego of FUERA) {
      expect(SELECTOR, juego).not.toContain(juego);
      expect(TODOS, juego).toContain(juego);
    }
  });

  for (const lang of ["es", "en"] as const) {
    for (const premios of [1, 2, 5]) {
      it(`${lang}, ${premios} ${premios === 1 ? "premio" : "premios"}: el nombre, la regla y lo que se suma son texto de verdad`, () => {
        setLang(lang);
        const mal: string[] = [];
        for (const juego of TODOS) {
          const v = leer(juego, premios);
          for (const [que, texto] of [["nombre", v.nombre], ["regla", v.regla], ...v.extras.map((e) => ["extra", e])] as Array<[string, string]>) {
            if (texto.trim() === "" || esCruda(texto.trim())) mal.push(`${juego} ${que}: "${texto}"`);
          }
        }
        expect(mal).toEqual([]);
      });
    }
  }
});

describe("la regla de varios premios", () => {
  it("la carrera cuenta sus varios premios con texto propio, sin la nota general", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      const v = leer("race", 5);
      expect(v.regla).toBe(T[lang].gcRaceMany);
      expect(v.extras).toEqual([]);
      // Con un solo premio, la regla de siempre.
      expect(leer("race", 1).regla).toBe(T[lang].gcRace);
    }
  });

  it("un juego sin su texto de varios premios usa la regla de siempre y la nota general", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      const texto = T[lang].gcRaceMany;
      delete T[lang].gcRaceMany;
      try {
        const v = leer("race", 5);
        expect(v.regla).toBe(T[lang].gcRace);
        expect(v.extras).toEqual([T[lang].gcPrizesNote(5)]);
      } finally {
        T[lang].gcRaceMany = texto as string;
      }
    }
  });

  it("los que tienen su texto de varios premios lo siguen usando", () => {
    setLang("es");
    expect(leer("sapo", 2).regla).toBe(T.es.gcSapoMany);
    expect(leer("pinata", 2).regla).toBe(T.es.gcPinataMany);
    expect(leer("chovena", 2).regla).toBe(T.es.gcChovenaMany);
    expect(leer("teleferico", 2).regla).toBe(T.es.gcTelefericoMany);
    expect(leer("trompo", 2).regla).toBe(T.es.gcTrompoMany);
    expect(leer("guajojo", 2).regla).toBe(T.es.gcGuajojoMany);
    expect(leer("toborochi", 2).regla).toBe(T.es.gcToborochiMany);
  });

  it("con tantos premios como personas, la del Guajojó no dice que solo gana quien se queda en vela", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      // La tarjeta de la prueba es para 18 personas.
      for (const premios of [18, 20]) expect(leer("guajojo", premios).regla).toBe(T[lang].gcGuajojoTodos);
      expect(leer("guajojo", 17).regla).toBe(T[lang].gcGuajojoMany);
      expect(claveReglaDelSorteo("guajojo", 3, 3, false)).toBe("gcGuajojoTodos");
      expect(claveReglaDelSorteo("guajojo", 4, 3, false)).toBe("gcGuajojoMany");
      expect(claveReglaDelSorteo("guajojo", 3, 1, false)).toBe("gcGuajojo");
      expect(claveReglaDelSorteo("sapo", 3, 3, false)).toBe("gcSapoMany");
    }
  });

  it("los que no tienen texto de varios premios dicen la regla y la nota general", () => {
    setLang("es");
    for (const juego of ["oruro"] as const) {
      const v = leer(juego, 5);
      expect(v.regla, juego).toBe(T.es[REGLA[juego] as string]);
      expect(v.extras, juego).toEqual([T.es.gcPrizesNote(5)]);
    }
  });

  // El show de un lugar con los premios de a uno (Premio 2 de 3) se prueba por el camino de verdad, con lo que le pasa
  // draw.ts a la tarjeta: draw-tarjeta-de-un-lugar.test.ts.

  it("en el stand, la regla de la vitrina es la misma que dice la tarjeta de la ronda, para cada juego, con uno, dos y cinco", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      const distintas: string[] = [];
      for (const juego of TODOS) {
        for (const quienes of [1, 2, 5]) {
          const tarjeta = showGameCard(juego, 18, quienes, 0, undefined, "", undefined, false, undefined, true);
          try {
            const regla = document.querySelector(".gc-regla")?.textContent ?? "";
            const vitrina = t(claveReglaDelSorteo(juego, 18, quienes, false, true));
            if (vitrina !== regla) distintas.push(`${lang} ${juego} ${quienes}: vitrina "${vitrina}", tarjeta "${regla}"`);
          } finally {
            tarjeta.hide();
            document.querySelectorAll(".game-card").forEach((e) => e.remove());
          }
        }
      }
      expect(distintas).toEqual([]);
    }
    // Lo que dice en concreto: el sapo, el trompo y la piñata cuentan a cada uno que sale, y un juego sin texto del stand,
    // la línea general. Un orden de turnos en el stand sigue siendo un orden, como en la tarjeta.
    expect(claveReglaDelSorteo("sapo", 18, 3, false, true)).toBe("gcStandSapoMany");
    expect(claveReglaDelSorteo("sapo", 18, 1, false, true)).toBe("gcStandSapo");
    expect(claveReglaDelSorteo("trompo", 18, 3, false, true)).toBe("gcStandTrompoMany");
    expect(claveReglaDelSorteo("pinata", 18, 3, false, true)).toBe("gcStandPinataMany");
    expect(claveReglaDelSorteo("pinata", 18, 1, false, true)).toBe("gcStandPinata");
    expect(claveReglaDelSorteo("wheel", 18, 3, false, true)).toBe("gcStandWheel");
    expect(claveReglaDelSorteo("luz", 18, 1, false, true)).toBe("gcStandGeneral");
    expect(claveReglaDelSorteo("wheel", 5, 5, true, true)).toBe("gcWheelOrden");
  });

  it("la regla de la ruleta de la vitrina mira el motor: WebGL y ?motor=clasico, como la herramienta", () => {
    motor.webgl = true;
    history.replaceState(null, "", "/");
    expect(claveReglaDelSorteo("wheel", 18, 3, false)).toBe("gcWheelMany");
    expect(claveReglaDelSorteo("wheel", 18, 5, false)).toBe("gcWheelMany");
    expect(claveReglaDelSorteo("wheel", 18, 12, false)).toBe("gcWheelPodio");
    history.replaceState(null, "", "/?motor=clasico");
    expect(claveReglaDelSorteo("wheel", 18, 3, false)).toBe("gcWheel");
    expect(claveReglaDelSorteo("wheel", 18, 5, false)).toBe("gcWheel");
    history.replaceState(null, "", "/");
    // Sin WebGL el show es el mundo en una imagen, sin rueda ni luz: la regla dice lo que se ve.
    motor.webgl = false;
    expect(claveReglaDelSorteo("wheel", 18, 3, false)).toBe("gcWheelMundoMany");
    expect(claveReglaDelSorteo("wheel", 18, 1, false)).toBe("gcWheelMundo");
    expect(claveReglaDelSorteo("wheel", 18, 1, false, true)).toBe("gcStandWheel");
    expect(claveReglaDelSorteo("sapo", 18, 1, false)).toBe("gcSapo");
    motor.webgl = true;
    // Un orden de turnos no mira el motor.
    expect(claveReglaDelSorteo("wheel", 5, 5, true)).toBe("gcWheelOrden");
  });
});

describe("un juego que no sortea el primer premio no lo nombra", () => {
  const regla = (juego: Game, premios: number, sinElPrimero: boolean, personas = 18): string => {
    const tarjeta = showGameCard(juego, personas, premios, 0, undefined, "", undefined, false, undefined, false, true, true,
      { lugar: 0, total: premios + 2, yaGanaron: [], premios: Array.from({ length: premios }, () => "Polera"), ...(sinElPrimero ? { sinElPrimero: true } : {}) });
    try {
      return document.querySelector(".gc-regla")?.textContent ?? "";
    } finally {
      tarjeta.hide();
      document.querySelectorAll(".game-card").forEach((e) => e.remove());
    }
  };

  it("el Guajojó, el Toborochi y las tres luces de la ruleta cambian su frase, en los dos idiomas", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      expect(regla("guajojo", 3, false, 3)).toBe(T[lang].gcGuajojoTodos);
      expect(regla("guajojo", 3, true, 3)).toBe(T[lang].gcGuajojoTodosSinPrimero);
      expect(regla("toborochi", 3, false)).toBe(T[lang].gcToborochiMany);
      expect(regla("toborochi", 3, true)).toBe(T[lang].gcToborochiManySinPrimero);
      expect(regla("wheel", 12, false)).toBe(T[lang].gcWheelPodio);
      expect(regla("wheel", 12, true)).toBe(T[lang].gcWheelPodioSinPrimero);
    }
  });

  it("ninguna regla de varios que queda para esos lugares habla del primero", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      // En los cohetes y en las balsas, que ya no están en el selector, el primero es quien llega antes, no un premio.
      for (const juego of TODOS.filter((j) => !["autos", "rockets", "totora"].includes(j))) {
        for (const [premios, personas] of [[3, 18], [3, 3], [12, 18]] as const) {
          expect(regla(juego, premios, true, personas), `${lang} ${juego} ${premios}`).not.toMatch(/primer premio|(el|al) primero|primeros\b|first prize|the first (one\b|goes)|to first\b|top three/i);
        }
      }
    }
  });
});

describe("la ruleta con varios premios en un solo giro", () => {
  /** Abre la tarjeta con todo lo que puede cambiar su regla, lee lo que se ve y la cierra. */
  function tarjeta(o: { personas?: number; premios: number; orden?: boolean; stand?: boolean; motorNuevo?: boolean; encadena?: boolean; cambiar?: boolean; repintarConMotor?: boolean }): Leido {
    const t = showGameCard("wheel", o.personas ?? 18, o.premios, 0, undefined, "", undefined, o.orden ?? false, undefined, o.stand ?? false, o.motorNuevo ?? true, o.encadena ?? true);
    try {
      // El motor nuevo no arrancó: el de respaldo repinta la tarjeta con el mismo juego.
      if (o.cambiar) t.update("wheel", false);
      // Al revés: arrancó con el motor anterior y se repinta con el nuevo. Ahí la regla sí mira si van juntos.
      if (o.repintarConMotor) t.update("wheel", true);
      const texto = (css: string): string => document.querySelector(css)?.textContent ?? "";
      return { nombre: texto(".gc-nombre"), regla: texto(".gc-regla"), extras: [...document.querySelectorAll(".gc-extra")].map((e) => e.textContent ?? "") };
    } finally {
      t.hide();
      document.querySelectorAll(".game-card").forEach((e) => e.remove());
    }
  }

  it("hasta diez premios dice que hay una luz por cada uno, y con más, o si gana más de la mitad, tres para los tres primeros, sin la nota general", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      for (const premios of [2, 3, 4, 9]) {
        const v = tarjeta({ premios });
        expect(v.regla, `${lang} ${premios}`).toBe(T[lang].gcWheelMany);
        expect(v.extras).toEqual([]);
      }
      for (const premios of [10, 11, 12]) {
        const v = tarjeta({ premios });
        expect(v.regla, `${lang} ${premios}`).toBe(T[lang].gcWheelPodio);
        expect(v.extras).toEqual([]);
      }
    }
  });

  it("con tantos premios como personas, en un orden, en el stand y con el motor anterior, la tarjeta de siempre", () => {
    setLang("es");
    // Ganan todos: una sola luz.
    expect(tarjeta({ personas: 3, premios: 3 })).toMatchObject({ regla: T.es.gcWheel, extras: [T.es.gcPrizesNote(3)] });
    // Un orden de turnos.
    expect(tarjeta({ premios: 18, orden: true }).regla).toBe(T.es.gcWheelOrden);
    // El stand: dice quién sale.
    expect(tarjeta({ premios: 3, stand: true })).toMatchObject({ regla: T.es.gcStandWheel, extras: [T.es.gcStandNota(3)] });
    // El motor anterior tiene una sola flecha: la regla de siempre con su nota.
    expect(tarjeta({ premios: 3, motorNuevo: false })).toMatchObject({ regla: T.es.gcWheel, extras: [T.es.gcPrizesNote(3)] });
    // Y si el motor nuevo no arranca, la tarjeta se repinta con la de siempre.
    expect(tarjeta({ premios: 3, cambiar: true })).toMatchObject({ regla: T.es.gcWheel, extras: [T.es.gcPrizesNote(3)] });
    // Sin WebGL no hay luz que mirar: la gente va saliendo, con un premio y con varios. En el stand y en un orden, la suya.
    motor.webgl = false;
    expect(tarjeta({ premios: 1 })).toMatchObject({ regla: "Van saliendo de a poco. Gana quien se queda.", extras: [] });
    expect(tarjeta({ premios: 3 })).toMatchObject({ regla: "Van saliendo de a poco. Ganan quienes se quedan.", extras: [] });
    expect(tarjeta({ premios: 3, stand: true }).regla).toBe(T.es.gcStandWheel);
    expect(tarjeta({ premios: 18, orden: true }).regla).toBe(T.es.gcWheelOrden);
    // Así la abre el show en ese aparato: sin WebGL no hay motor nuevo, y la regla sigue siendo la de lo que se ve.
    expect(tarjeta({ premios: 1, motorNuevo: false }).regla).toBe(T.es.gcWheelMundo);
    expect(tarjeta({ premios: 3, motorNuevo: false }).regla).toBe(T.es.gcWheelMundoMany);
    motor.webgl = true;
    // Con un premio, la de siempre.
    expect(tarjeta({ premios: 1 })).toMatchObject({ regla: T.es.gcWheel, extras: [] });
  });

  it("si la sala ve los premios de a uno (el celular del sorteo normal) dice la regla de siempre, con tres premios y con más, y también al repintarla", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      for (const premios of [2, 3, 4, 12]) {
        expect(tarjeta({ premios, encadena: false }), `${lang} ${premios}`).toMatchObject({ regla: T[lang].gcWheel, extras: [T[lang].gcPrizesNote(premios)] });
        expect(tarjeta({ premios, encadena: false, cambiar: true }), `${lang} ${premios} repintada`).toMatchObject({ regla: T[lang].gcWheel });
      }
      // Se abre con el motor anterior y se repinta con el nuevo: si van de a uno, sigue la de siempre. Si update olvidara
      // pasárselo a la caja, diría la de varios.
      for (const premios of [3, 12]) {
        expect(tarjeta({ premios, motorNuevo: false, encadena: false, repintarConMotor: true }).regla, `${lang} ${premios} del motor anterior al nuevo`).toBe(T[lang].gcWheel);
      }
      // Con todos juntos (la sala de una campaña o un ensayo, o Ver de nuevo), la de varios.
      expect(tarjeta({ premios: 3, encadena: true }).regla).toBe(T[lang].gcWheelMany);
      expect(tarjeta({ premios: 12, encadena: true }).regla).toBe(T[lang].gcWheelPodio);
    }
  });
});
