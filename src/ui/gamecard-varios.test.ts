// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { JUEGOS } from "../games/pixi/kit/catalogo";
import { T, setLang } from "../i18n";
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

/** Los siete del selector, y los que salieron el 8 de diciembre de 2026 y siguen abriendo con `?demo=` (la demo y los auditores los abren). */
const SIETE: readonly Game[] = ["race", "trompo", "pinata", "wheel", "sapo", "guajojo", "toborochi"];
const FUERA: readonly Game[] = ["chovena", "teleferico", "oruro"];
const TODOS: readonly Game[] = [...new Set<Game>([...SIETE, ...FUERA, ...SELECTOR, ...(Object.keys(NOMBRE) as Game[]), ...JUEGOS.map((j) => j.id)])];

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
  it("los siete del selector están entre los que se recorren, y también los que salieron", () => {
    for (const juego of SIETE) {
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
    expect(leer("chovena", 2).regla).toBe(T.es.gcChovenaMany);
    expect(leer("teleferico", 2).regla).toBe(T.es.gcTelefericoMany);
    expect(leer("guajojo", 2).regla).toBe(T.es.gcGuajojoMany);
    expect(leer("toborochi", 2).regla).toBe(T.es.gcToborochiMany);
  });

  it("los que no tienen texto de varios premios dicen la regla y la nota general", () => {
    setLang("es");
    for (const juego of ["trompo", "pinata", "oruro"] as const) {
      const v = leer(juego, 5);
      expect(v.regla, juego).toBe(T.es[REGLA[juego] as string]);
      expect(v.extras, juego).toEqual([T.es.gcPrizesNote(5)]);
    }
  });

  it("con los premios de a uno, la tarjeta del show de un lugar dice la regla de un ganador y su rótulo Premio N de M", () => {
    setLang("es");
    const abrir = (juego: Game, lugar: number, total: number, motorNuevo = true): Leido & { premio: string } => {
      const placa = { lugar, total, yaGanaron: ["Ana Rojas"] };
      const t = showGameCard(juego, 18, 1, 0, undefined, "Parlante", undefined, false, undefined, false, motorNuevo, true, placa);
      try {
        const texto = (css: string): string => document.querySelector(css)?.textContent ?? "";
        const extras = [...document.querySelectorAll(".gc-extra")].map((e) => e.textContent ?? "");
        return { nombre: texto(".gc-nombre"), regla: texto(".gc-regla"), extras, premio: texto(".gc-premio") };
      } finally {
        t.hide();
        document.querySelectorAll(".game-card").forEach((e) => e.remove());
      }
    };
    // La carrera con el lugar 2 y el 3: la regla de un ganador, no la de todos los premios juntos.
    for (const lugar of [2, 3]) {
      const v = abrir("race", lugar, 3);
      expect(v.regla, `lugar ${lugar}`).toBe(T.es.gcRace);
      expect(v.premio, `lugar ${lugar}`).toBe(`Premio ${lugar} de 3 Parlante`);
      expect(v.extras, `lugar ${lugar}`).toEqual([]);
    }
    // El sapo y la ruleta tampoco prometen los premios de todo el sorteo en un show de un lugar.
    expect(abrir("sapo", 2, 3).regla).toBe(T.es.gcSapo);
    expect(abrir("wheel", 2, 3).regla).toBe(T.es.gcWheel);
    expect(abrir("wheel", 2, 5).regla).toBe(T.es.gcWheel);
    // Un juego sin texto propio de varios premios sigue con su regla de siempre.
    expect(abrir("trompo", 3, 3)).toMatchObject({ regla: T.es.gcTrompo, extras: [] });
  });

  it("la regla de la ruleta de la vitrina mira el motor: WebGL y ?motor=clasico, como la herramienta", () => {
    motor.webgl = true;
    history.replaceState(null, "", "/");
    expect(claveReglaDelSorteo("wheel", 18, 3, false)).toBe("gcWheelMany");
    expect(claveReglaDelSorteo("wheel", 18, 5, false)).toBe("gcWheelPodio");
    history.replaceState(null, "", "/?motor=clasico");
    expect(claveReglaDelSorteo("wheel", 18, 3, false)).toBe("gcWheel");
    expect(claveReglaDelSorteo("wheel", 18, 5, false)).toBe("gcWheel");
    history.replaceState(null, "", "/");
    motor.webgl = false;
    expect(claveReglaDelSorteo("wheel", 18, 3, false)).toBe("gcWheel");
    motor.webgl = true;
    // Un orden de turnos no mira el motor.
    expect(claveReglaDelSorteo("wheel", 5, 5, true)).toBe("gcWheelOrden");
  });
});

describe("la ruleta que gira una vez por premio (issue 424)", () => {
  /** Abre la tarjeta con todo lo que puede cambiar su regla, lee lo que se ve y la cierra. */
  function tarjeta(o: { personas?: number; premios: number; orden?: boolean; stand?: boolean; motorNuevo?: boolean; encadena?: boolean; cambiar?: boolean; repintarConMotor?: boolean }): Leido {
    const t = showGameCard("wheel", o.personas ?? 18, o.premios, 0, undefined, "", undefined, o.orden ?? false, undefined, o.stand ?? false, o.motorNuevo ?? true, o.encadena ?? true);
    try {
      // El motor nuevo no arrancó: el de respaldo repinta la tarjeta con el mismo juego.
      if (o.cambiar) t.update("wheel", false);
      // Al revés: arrancó con el motor anterior y se repinta con el nuevo. Ahí la regla sí mira la cadena.
      if (o.repintarConMotor) t.update("wheel", true);
      const texto = (css: string): string => document.querySelector(css)?.textContent ?? "";
      return { nombre: texto(".gc-nombre"), regla: texto(".gc-regla"), extras: [...document.querySelectorAll(".gc-extra")].map((e) => e.textContent ?? "") };
    } finally {
      t.hide();
      document.querySelectorAll(".game-card").forEach((e) => e.remove());
    }
  }

  it("con dos o tres premios dice que gira por cada uno, y con más, que gira para los tres primeros, sin la nota general", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      for (const premios of [2, 3]) {
        const v = tarjeta({ premios });
        expect(v.regla, `${lang} ${premios}`).toBe(T[lang].gcWheelMany);
        expect(v.extras).toEqual([]);
      }
      for (const premios of [4, 5, 12]) {
        const v = tarjeta({ premios });
        expect(v.regla, `${lang} ${premios}`).toBe(T[lang].gcWheelPodio);
        expect(v.extras).toEqual([]);
      }
    }
  });

  it("con tantos premios como personas, en un orden, en el stand y con el motor anterior, la tarjeta de siempre", () => {
    setLang("es");
    // Ganan todos: gira una vez.
    expect(tarjeta({ personas: 3, premios: 3 })).toMatchObject({ regla: T.es.gcWheel, extras: [T.es.gcPrizesNote(3)] });
    // Un orden de turnos.
    expect(tarjeta({ premios: 18, orden: true }).regla).toBe(T.es.gcWheelOrden);
    // El stand: dice quién sale.
    expect(tarjeta({ premios: 3, stand: true })).toMatchObject({ regla: T.es.gcStandWheel, extras: [T.es.gcStandNota(3)] });
    // El motor anterior gira una vez: la regla de un giro con la nota de siempre.
    expect(tarjeta({ premios: 3, motorNuevo: false })).toMatchObject({ regla: T.es.gcWheel, extras: [T.es.gcPrizesNote(3)] });
    // Y si el motor nuevo no arranca, la tarjeta se repinta con la de un giro.
    expect(tarjeta({ premios: 3, cambiar: true })).toMatchObject({ regla: T.es.gcWheel, extras: [T.es.gcPrizesNote(3)] });
    // Con un premio, la de siempre.
    expect(tarjeta({ premios: 1 })).toMatchObject({ regla: T.es.gcWheel, extras: [] });
  });

  it("sin la cadena en el show (el celular del sorteo normal) dice la regla de un giro, con tres premios y con más, y también al repintarla", () => {
    for (const lang of ["es", "en"] as const) {
      setLang(lang);
      for (const premios of [2, 3, 4, 12]) {
        expect(tarjeta({ premios, encadena: false }), `${lang} ${premios}`).toMatchObject({ regla: T[lang].gcWheel, extras: [T[lang].gcPrizesNote(premios)] });
        expect(tarjeta({ premios, encadena: false, cambiar: true }), `${lang} ${premios} repintada`).toMatchObject({ regla: T[lang].gcWheel });
      }
      // Se abre con el motor anterior (la regla no mira la cadena) y se repinta con el nuevo: sin la cadena
      // sigue diciendo un giro. Si update olvidara pasarle la cadena a la caja, diría los de varios giros.
      for (const premios of [3, 12]) {
        expect(tarjeta({ premios, motorNuevo: false, encadena: false, repintarConMotor: true }).regla, `${lang} ${premios} del motor anterior al nuevo`).toBe(T[lang].gcWheel);
      }
      // Con la cadena (la sala de una campaña o un ensayo, o Ver de nuevo), la de varios giros.
      expect(tarjeta({ premios: 3, encadena: true }).regla).toBe(T[lang].gcWheelMany);
      expect(tarjeta({ premios: 4, encadena: true }).regla).toBe(T[lang].gcWheelPodio);
    }
  });
});
