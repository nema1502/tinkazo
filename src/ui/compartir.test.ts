import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { olvidarMemoria } from "../enlace-corto";
import { EVENTO_PRESUPUESTO_CARACTERES, decodeEvento, encodeEvento, eventoUrl, type SorteoDelEvento } from "../protocol/evento";
import { OTRAS_PARTES_MAX } from "../protocol/noche";
import { decodeFragment, PROOF_VERSION, type Proof } from "../protocol/proof";
import { fotoDeEvento, fotoDeSorteo, lineasDeEvento, mensajeDeEvento, mensajeDeSorteo, paqueteDeEvento, prepararEvento } from "./compartir";

const enlace = "https://tinkazo.app/verificar.html#rEJEMPLO";
const corto = "https://tinkazo.app/c/Ab3dE6gH#AAAAAAAAAAAAAAAAAAAAAA";
const BASE = "https://tinkazo.app";
const lista = (lang: "es" | "en", nombres: string[]): string =>
  new Intl.ListFormat(lang === "es" ? "es" : "en", { type: "conjunction" }).format(nombres);

describe("mensaje del sorteo: el mismo que el de la pantalla del sorteo", () => {
  const casos = [
    { ganadores: ["Ana"], premio: "Pizza" },
    { ganadores: ["Ana"], premio: "" },
    { ganadores: ["Ana", "Beto"], premio: "Pizza" },
    { ganadores: ["Ana", "Beto", "Carla"], premio: "" },
  ];
  for (const lang of ["es", "en"] as const) {
    for (const c of casos) {
      it(`${lang}: ${c.ganadores.length} ganador(es), premio "${c.premio}", palabra por palabra igual a T.${lang}.summary`, () => {
        const varios = c.ganadores.length > 1;
        const esperado = T[lang].summary(lista(lang, c.ganadores), 12, c.premio, enlace, varios);
        expect(mensajeDeSorteo(lang, { ganadores: c.ganadores, total: 12, premio: c.premio, enlace })).toBe(esperado);
      });
    }
  }

  it("con el enlace corto, el mensaje lleva el corto y no el largo", () => {
    const m = mensajeDeSorteo("es", { ganadores: ["Ana"], total: 12, premio: "Pizza", enlace: corto });
    expect(m).toContain(`entrá acá: ${corto}`);
    expect(m).not.toContain("verificar.html");
  });
});

describe("con varias participaciones por persona, el mensaje y la foto dicen las dos cuentas", () => {
  // Lo que sale de una lista sellada de 2 personas y 5 participaciones.
  const d = { ganadores: ["Ana"], total: 5, personas: 2, premio: "Pizza", enlace };

  it("es: la cabeza, palabra por palabra igual a T.es.summary con las dos cuentas", () => {
    expect(mensajeDeSorteo("es", d)).toBe(T.es.summary(lista("es", ["Ana"]), 5, "Pizza", enlace, false, undefined, 2));
  });

  it("en: igual a T.en.summary con las dos cuentas", () => {
    expect(mensajeDeSorteo("en", d)).toBe(T.en.summary(lista("en", ["Ana"]), 5, "Pizza", enlace, false, undefined, 2));
  });

  it("la foto también dice las dos cuentas, y sin premio o con varios ganadores también", () => {
    expect(fotoDeSorteo("es", d, enlace).lineas).toContain("Salió entre 5 participaciones de 2 personas");
    expect(fotoDeSorteo("en", d, enlace).lineas).toContain("Drawn from 5 entries from 2 people");
    const varios = { ganadores: ["Ana", "Beto"], total: 5, personas: 2, premio: "", enlace };
    expect(fotoDeSorteo("es", varios, enlace).lineas).toContain("Salieron entre 5 participaciones de 2 personas");
  });

  it("una participación por persona, nada nuevo: la cabeza y la foto de siempre", () => {
    const igual = { ganadores: ["Ana"], total: 5, personas: 5, premio: "Pizza", enlace };
    expect(mensajeDeSorteo("es", igual)).toBe(mensajeDeSorteo("es", { ganadores: ["Ana"], total: 5, premio: "Pizza", enlace }));
    expect(fotoDeSorteo("es", igual, enlace).lineas).toContain("Salió entre 5 personas");
    expect(fotoDeSorteo("es", igual, enlace).lineas).not.toContain("participaciones de");
  });
});

describe("quien salió más de una vez, junto por persona", () => {
  // Lo que llega de la herramienta y de la verificación: los nombres ya sin la marca de la línea sellada.
  const d = { ganadores: ["Ana", "Beto", "Ana"], total: 3, personas: 2, premio: "Pizza", enlace };
  const lineas = ["Ana (1/2)", "Beto (1/1)", "Ana (2/2)"];

  it("el mensaje no dice «Ana y Ana»: la nombra una vez, con su cuenta, en los dos idiomas", () => {
    expect(mensajeDeSorteo("es", d)).toContain("Ana (2 veces) y Beto");
    expect(mensajeDeSorteo("es", d)).not.toContain("Ana, Beto y Ana");
    expect(mensajeDeSorteo("en", d)).toContain("Ana (2 times) and Beto");
  });

  it("la foto lleva un renglón por persona, con su cuenta, y la cara sale del nombre limpio", () => {
    const f = fotoDeSorteo("es", d, enlace);
    expect(f.personas).toEqual(["Ana (2 veces)", "Beto"]);
    expect(f.caras).toEqual(["Ana", "Beto"]);
  });

  it("cada renglón de la foto lleva los números de sus premios, los mismos de la herramienta", () => {
    // Ana se lleva el #1 y el #2, Beto el #3 y Carla el #4: juntar a Ana no le cambia el número a nadie.
    const f = fotoDeSorteo("es", { ganadores: ["Ana", "Ana", "Beto", "Carla"], total: 5, personas: 4, premio: "Polera", enlace }, enlace);
    expect(f.personas).toEqual(["Ana (2 veces)", "Beto", "Carla"]);
    expect(f.numeros).toEqual(["#1 #2", "#3", "#4"]);
    const g = fotoDeSorteo("es", { ganadores: ["Ana", "Beto", "Ana", "Carla"], total: 5, personas: 4, premio: "Polera", enlace }, enlace);
    expect(g.numeros).toEqual(["#1 #3", "#2", "#4"]);
    // Sin nadie junto, la foto no lleva números aparte: cada renglón es su premio.
    expect(fotoDeSorteo("es", { ganadores: ["Ana", "Beto"], total: 5, premio: "", enlace }, enlace).numeros).toBeUndefined();
  });

  it("si una sola persona se lleva todo, el mensaje y la foto van en singular", () => {
    const sola = { ganadores: ["Ana", "Ana"], total: 5, personas: 3, premio: "Polera", enlace };
    expect(mensajeDeSorteo("es", sola)).toContain("Sorteo de Polera: ganó Ana (2 veces), entre 5 participaciones de 3 personas.");
    expect(mensajeDeSorteo("es", sola)).toContain("Nadie eligió este nombre.");
    expect(mensajeDeSorteo("en", sola)).toContain("the winner is Ana (2 times)");
    expect(mensajeDeSorteo("es", sola)).toBe(T.es.summary("Ana (2 veces)", 5, "Polera", enlace, false, undefined, 3));
    expect(fotoDeSorteo("es", sola, enlace).titulo).toBe(T.es.imgGano);
  });

  it("las líneas y la foto del evento hacen lo mismo con un reparto entero", () => {
    const sorteo = { prize: "Polera", ganadores: lineas, names: ["Ana (1/2)", "Ana (2/2)", "Beto (1/1)"] };
    expect(lineasDeEvento("es", [sorteo])).toEqual(["Polera: Ana (2 veces) y Beto"]);
    expect(fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(1, 3), prize: "Polera", ganadores: sorteo.ganadores, names: sorteo.names }], corto).filas?.[0]?.ganadores).toBe("Ana (2 veces) y Beto");
  });

  it("la marca se quita una sola vez: un nombre que ya termina en «(1/2)» no la pierde otra vez", () => {
    // «Grupo (1/2)» con tres participaciones se selló como «Grupo (1/2) (1/3)»; quien llama ya dejó «Grupo (1/2)».
    const doble = { ganadores: ["Grupo (1/2)", "Beto"], total: 5, personas: 3, premio: "Pizza", enlace };
    expect(mensajeDeSorteo("es", doble)).toContain("Grupo (1/2) y Beto");
    expect(fotoDeSorteo("es", doble, enlace).personas).toEqual(["Grupo (1/2)", "Beto"]);
  });

  it("sin lectura por persona los nombres no se tocan: «Ana y Ana» queda como salió", () => {
    const comun = { ganadores: ["Ana", "Beto", "Ana"], total: 12, premio: "Pizza", enlace };
    expect(mensajeDeSorteo("es", comun)).toContain("Ana, Beto y Ana");
    expect(fotoDeSorteo("es", comun, enlace).personas).toEqual(["Ana", "Beto", "Ana"]);
  });
});

/** Dos sorteos del evento: uno con premio y otro sin, con dos ganadores. */
const deEvento = [
  { prize: "Polera", ganadores: ["Gabriela Flores"] },
  { prize: "", ganadores: ["Ana", "Beto"] },
];

describe("mensaje del evento: dice quién ganó qué (D15), igual que summaryEvento", () => {
  it("un renglón por sorteo: el premio, o Sorteo, y quién ganó", () => {
    expect(lineasDeEvento("es", deEvento)).toEqual(["Polera: Gabriela Flores", "Sorteo: Ana y Beto"]);
    expect(lineasDeEvento("en", deEvento)).toEqual(["Polera: Gabriela Flores", "Draw: Ana and Beto"]);
  });

  it("un orden de turnos no lista a nadie: dice cuántas personas hay en el orden", () => {
    const names = ["Ana", "Beto", "Carla"];
    const turnos = [{ prize: "Turnos de limpieza", ganadores: names.slice(), names }];
    expect(lineasDeEvento("es", turnos)).toEqual(["Turnos de limpieza: 3 personas"]);
    expect(lineasDeEvento("en", turnos)).toEqual(["Turnos de limpieza: 3 people"]);
    // Un sorteo común con las mismas tres personas sigue listando quién ganó.
    const comun = [{ prize: "Polera", ganadores: names.slice(), names }];
    expect(lineasDeEvento("es", comun)).toEqual([`Polera: ${lista("es", names)}`]);
  });

  it("es: con el nombre por defecto y uno o varios sorteos, igual a summaryEvento", () => {
    for (const n of [1, 3]) {
      const lineas = lineasDeEvento("es", deEvento.slice(0, Math.min(n, 2)));
      expect(mensajeDeEvento("es", { titulo: "Sorteos del 20 de octubre de 2026", sorteos: n, enlaces: enlace, lineas })).toBe(
        T.es.summaryEvento("20 de octubre de 2026", n, enlace, lineas),
      );
    }
  });

  it("en: igual a summaryEvento", () => {
    for (const n of [1, 3]) {
      const lineas = lineasDeEvento("en", deEvento.slice(0, Math.min(n, 2)));
      expect(mensajeDeEvento("en", { titulo: "Draws from October 20, 2026", sorteos: n, enlaces: enlace, lineas })).toBe(
        T.en.summaryEvento("October 20, 2026", n, enlace, lineas),
      );
    }
  });

  it("en el orden en que salieron, no en el que se sumaron (hallazgo 10)", () => {
    const sumados = [
      { prize: "Libro", ganadores: ["Carla Choque"], id: "753", sealedAt: 2 },
      { prize: "Termo", ganadores: ["Inés Gutiérrez"], id: "750", sealedAt: 1 },
    ];
    expect(lineasDeEvento("es", sumados)).toEqual(["Termo: Inés Gutiérrez", "Libro: Carla Choque"]);
    const f = fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(2, 3), id: "753" }, { ...sorteoGrande(1, 3), id: "750" }], corto);
    expect(f.filas?.map((x) => x.premio)).toEqual(["Premio 1", "Premio 2"]);
  });

  it("los renglones van entre la cabecera y el enlace", () => {
    const m = mensajeDeEvento("es", { titulo: "Meetup Cochabamba", sorteos: 2, enlaces: enlace, lineas: lineasDeEvento("es", deEvento) });
    expect(m).toBe(
      `Meetup Cochabamba (2 sorteos), todos verificables.\nPolera: Gabriela Flores\nSorteo: Ana y Beto\nSi querés verificarlos, entrá acá:\n${enlace}\n\nSorteado con Tinkazo: https://tinkazo.app`,
    );
  });

  it("con un solo sorteo dice verificable, no todos, y verificarlo", () => {
    const es = mensajeDeEvento("es", { titulo: "Meetup", sorteos: 1, enlaces: enlace, lineas: ["Polera: Ana"] });
    expect(es.startsWith("Meetup (1 sorteo), verificable.\nPolera: Ana\nSi querés verificarlo, entrá acá:\n")).toBe(true);
    const en = mensajeDeEvento("en", { titulo: "Meetup", sorteos: 1, enlaces: enlace, lineas: ["Polera: Ana"] });
    expect(en.startsWith("Meetup (1 draw), verifiable.\nPolera: Ana\nIf you want to verify it, open this link:\n")).toBe(true);
  });
});

/**
 * Un comprobante de tamaño real. Los nombres salen de letras pseudoaleatorias
 * (fijas, para que la prueba sea reproducible): con secuencias numéricas el
 * enlace comprime demasiado y no pasa el presupuesto de una parte.
 */
function sorteoGrande(i: number, personas: number): SorteoDelEvento {
  let x = 7919 * (i + 1);
  const letra = (): string => {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    return "abcdefghijklmnopqrstuvwxyz"[(x >>> 16) % 26] as string;
  };
  const names = Array.from({ length: personas }, () => Array.from({ length: 12 }, letra).join(""));
  const comprobante: Proof = { v: PROOF_VERSION, names, round: 32_000_000 + i, prize: `Premio ${i}`, signature: "ab".repeat(48), sealedAt: 1_792_500_000 + i };
  return { ...comprobante, ganadores: [names[0] as string] };
}

/** Las pruebas que arman enlaces comprimen; bajo carga de la suite entera pasan de los cinco segundos por defecto. */
const LENTA = 30_000;

describe("la marca de la línea sellada en el evento, con los modos apagados a propósito", () => {
  const nombres = ["Grupo 4 (1/2)", "Grupo 4 (2/2)", "Ana", "Beto"];
  const sorteo = { prize: "Polera", ganadores: ["Grupo 4 (1/2)", "Grupo 4 (2/2)"], names: nombres };

  it("sin modo, las líneas del mensaje muestran los nombres tal cual se sellaron", () => {
    vi.stubEnv("VITE_MODOS", "0");
    expect(lineasDeEvento("es", [sorteo])).toEqual(["Polera: Grupo 4 (1/2) y Grupo 4 (2/2)"]);
    expect(lineasDeEvento("en", [sorteo])).toEqual(["Polera: Grupo 4 (1/2) and Grupo 4 (2/2)"]);
  });

  it("sin modo, la foto del evento muestra los nombres tal cual se sellaron", () => {
    vi.stubEnv("VITE_MODOS", "0");
    const f = fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(1, 3), prize: "Polera", ganadores: sorteo.ganadores, names: nombres }], corto);
    expect(f.filas?.[0]?.ganadores).toBe("Grupo 4 (1/2) y Grupo 4 (2/2)");
  });

  it("con el modo de varias participaciones a la vista y un reparto, muestra a la persona", () => {
    vi.stubGlobal("location", { search: "?modo=varias" });
    try {
      const reparto = { prize: "Polera", ganadores: ["Ana (1/2)", "Beto"], names: ["Ana (1/2)", "Ana (2/2)", "Beto"] };
      expect(lineasDeEvento("es", [reparto])).toEqual(["Polera: Ana y Beto"]);
      const f = fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(1, 3), prize: "Polera", ganadores: reparto.ganadores, names: reparto.names }], corto);
      expect(f.filas?.[0]?.ganadores).toBe("Ana y Beto");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("evento en las partes de siempre: títulos, enlaces y mensaje", () => {
  // Doce sorteos de 120 personas pasan de sobra el presupuesto de un enlace: se parten en varias partes.
  const sorteos = Array.from({ length: 12 }, (_, i) => sorteoGrande(i + 1, 120));

  it("es: cada parte dice cuál es, y el mensaje trae todos los enlaces y quién ganó qué", async () => {
    const r = await paqueteDeEvento("Meetup", sorteos, "es", BASE);
    expect(r).not.toBeNull();
    const partes = r?.partes ?? [];
    expect(partes.length).toBeGreaterThan(1);
    partes.forEach((p, i) => {
      expect(p.titulo).toBe(`Meetup: Parte ${i + 1} de ${partes.length}`);
      expect(p.enlace.startsWith(`${BASE}/evento.html#`)).toBe(true);
      expect(r?.mensaje).toContain(`Parte ${i + 1} de ${partes.length}: ${p.enlace}`);
    });
    // Cada parte lleva sus sorteos, y entre todas, todos.
    expect(partes.flatMap((p) => p.sorteos)).toEqual(sorteos);
    expect(r?.mensaje.startsWith(`Meetup (${sorteos.length} sorteos), todos verificables.\nPremio 1: `)).toBe(true);
    expect(r?.mensaje).toContain(`Premio 12: ${sorteos[11]?.ganadores[0]}`);
  }, LENTA);

  it("en: el título de cada parte dice Part x of y", async () => {
    const r = await paqueteDeEvento("Meetup", sorteos, "en", BASE);
    const n = r?.partes.length ?? 0;
    expect(n).toBeGreaterThan(1);
    expect(r?.partes[0]?.titulo).toBe(`Meetup: Part 1 of ${n}`);
    expect(r?.mensaje).toContain(`Part ${n} of ${n}: `);
  }, LENTA);

  it("un evento chico es un solo enlace, con el nombre tal cual y sin 'Parte'", async () => {
    const r = await paqueteDeEvento("Meetup", [sorteoGrande(1, 3)], "es", BASE);
    expect(r?.partes).toHaveLength(1);
    expect(r?.partes[0]?.titulo).toBe("Meetup");
    expect(r?.mensaje).not.toContain("Parte");
    expect(r?.mensaje).toContain(r?.partes[0]?.enlace ?? "");
  }, LENTA);

  it("sin sorteos no hay paquete", async () => {
    expect(await paqueteDeEvento("Meetup", [], "es", BASE)).toBeNull();
  });

  const contrato = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
  const anclados = sorteos.map((s, i): SorteoDelEvento => ({ ...s, net: "testnet", contract: contrato, id: String(i + 1) }));

  it("con la noche a la vista, cada parte nombra los sorteos anclados de las otras, así su página no los da por escondidos", async () => {
    const r = await paqueteDeEvento("Meetup", anclados, "es", BASE, true);
    const partes = r?.partes ?? [];
    expect(partes.length).toBeGreaterThan(1);
    for (const p of partes) {
      const ev = await decodeEvento(p.enlace.slice(p.enlace.indexOf("#") + 1), true);
      const propios = new Set(p.sorteos.map((s) => s.id));
      const esperadas = anclados.filter((s) => !propios.has(s.id)).map((s) => ({ contract: contrato, id: s.id }));
      expect(ev.otras).toEqual(esperadas);
    }
    // Un evento de un solo enlace no nombra otras partes.
    const solo = await paqueteDeEvento("Meetup", anclados.slice(0, 1), "es", BASE, true);
    const ev = await decodeEvento(solo?.partes[0]?.enlace.split("#")[1] ?? "", true);
    expect(ev.otras).toBeUndefined();
  }, LENTA);

  /** 64 caracteres hexadecimales que casi no se comprimen, como el hash del sello de cada sorteo. */
  const hashDe = (i: number): string => {
    let x = 2_654_435_761 * (i + 1);
    let s = "";
    for (let k = 0; k < 64; k++) {
      x = (Math.imul(x, 1103515245) + 12345) >>> 0;
      s += (x >>> 28).toString(16);
    }
    return s;
  };

  it("con la noche a la vista y sorteos con el hash de su sello, ninguna parte pasa el tamaño de un enlace", async () => {
    const conSello = sorteos.concat(Array.from({ length: 4 }, (_, i) => sorteoGrande(i + 13, 120))).map(
      (s, i): SorteoDelEvento => ({ ...s, net: "testnet", contract: contrato, id: String(i + 1), stx: hashDe(i) }),
    );
    const r = await paqueteDeEvento("Meetup", conSello, "es", BASE, true);
    const partes = r?.partes ?? [];
    expect(partes.length).toBeGreaterThan(1);
    expect(r?.sinOtras).toBeUndefined();
    for (const p of partes) {
      const fragmento = p.enlace.slice(p.enlace.indexOf("#") + 1);
      // Medido como viaja: con el nombre de la parte en el título y con los sorteos de las otras. Sin holgura.
      expect(fragmento.length, p.titulo).toBeLessThanOrEqual(EVENTO_PRESUPUESTO_CARACTERES);
      const ev = await decodeEvento(fragmento, true);
      expect(ev.otras).toHaveLength(conSello.length - p.sorteos.length);
    }
  }, LENTA);

  it("con la noche a la vista, una parte de un solo sorteo tampoco pasa el tamaño por nombrar a las otras", async () => {
    // Sorteos chicos con el hash de su sello: nombrarlos pesa. Y uno grande que entra solo en un enlace, pero no con ellos.
    const chicos = Array.from({ length: 30 }, (_, i): SorteoDelEvento => ({
      ...sorteoGrande(i + 1, 40),
      net: "testnet",
      contract: contrato,
      id: String(i + 1),
      stx: hashDe(i),
    }));
    const otrasDeTodos = chicos.map((s) => ({ contract: contrato, id: s.id, stx: s.stx }));
    const nombrar = (await encodeEvento("", [], otrasDeTodos)).length - (await encodeEvento("", [])).length;
    const titulo = "Meetup: Parte 9 de 9";
    let grande: SorteoDelEvento | null = null;
    for (let personas = 400; personas <= 1200 && !grande; personas += 10) {
      const s: SorteoDelEvento = { ...sorteoGrande(99, personas), net: "testnet", contract: contrato, id: "99", stx: hashDe(99) };
      const solo = (await encodeEvento(titulo, [s])).length;
      if (solo > EVENTO_PRESUPUESTO_CARACTERES - nombrar + 100 && solo < EVENTO_PRESUPUESTO_CARACTERES - 100) grande = s;
    }
    if (!grande) throw new Error("no se pudo armar un sorteo del tamaño justo");
    const todos = [...chicos.slice(0, 15), grande, ...chicos.slice(15)];
    const r = await paqueteDeEvento("Meetup", todos, "es", BASE, true);
    const partes = r?.partes ?? [];
    expect(partes.length).toBeGreaterThan(1);
    const suya = partes.find((p) => p.sorteos.includes(grande as SorteoDelEvento));
    expect(suya?.sorteos).toHaveLength(1);
    for (const p of partes) expect(p.enlace.slice(p.enlace.indexOf("#") + 1).length, p.titulo).toBeLessThanOrEqual(EVENTO_PRESUPUESTO_CARACTERES);
    // No entra nombrando a las otras: las partes van sin nombrarse, y se le avisa a quien comparte.
    expect(r?.sinOtras).toBe(true);
  }, LENTA * 2);

  it("con la noche a la vista y más sorteos anclados de los que un enlace puede nombrar, se avisa a quien comparte", async () => {
    const muchos = Array.from({ length: OTRAS_PARTES_MAX + 1 }, (_, i): SorteoDelEvento => ({
      ...sorteoGrande(i + 1, 3),
      net: "testnet",
      contract: contrato,
      id: String(i + 1),
    }));
    vi.stubGlobal("location", { search: "?noche=1" });
    try {
      const r = await paqueteDeEvento("Meetup", muchos, "es", BASE);
      expect(r?.partes.length).toBeGreaterThan(1);
      expect(r?.sinOtras).toBe(true);
      for (const p of r?.partes ?? []) expect((await decodeEvento(p.enlace.split("#")[1] ?? "", true)).otras).toBeUndefined();
      const listo = await prepararEvento("Meetup", muchos, "es", { corto: false, base: BASE });
      expect(listo.nota).toContain(T.es.evAvisoPartesSinOtras as string);
      const en = await prepararEvento("Meetup", muchos, "en", { corto: false, base: BASE });
      expect(en.nota).toContain(T.en.evAvisoPartesSinOtras as string);
    } finally {
      vi.unstubAllGlobals();
    }
  }, LENTA * 2);

  it("con la noche a la vista, si el código de la noche no baja, el evento se comparte en las partes de siempre y se avisa", async () => {
    vi.resetModules();
    vi.doMock("../protocol/noche", () => {
      throw new Error("no bajó");
    });
    try {
      const { paqueteDeEvento: paquete } = await import("./compartir");
      const r = await paquete("Meetup", anclados, "es", BASE, true);
      expect(r?.partes.length).toBeGreaterThan(1);
      expect(r?.sinOtras).toBe(true);
    } finally {
      vi.doUnmock("../protocol/noche");
      vi.resetModules();
    }
  }, LENTA);

  it("sin la bandera ninguna parte nombra a las otras: cada enlace es el de siempre, sin un carácter de más", async () => {
    const r = await paqueteDeEvento("Meetup", anclados, "es", BASE);
    const partes = r?.partes ?? [];
    expect(partes.length).toBeGreaterThan(1);
    for (const p of partes) {
      expect((await decodeEvento(p.enlace.slice(p.enlace.indexOf("#") + 1), true)).otras).toBeUndefined();
      expect(p.enlace).toBe(await eventoUrl(p.titulo, p.sorteos, BASE));
      // Lo que viaja de verdad, sin la limpieza de la lectura: solo lo de siempre, y ningún sorteo con `noche`.
      const crudo = (await decodeFragment(p.enlace.slice(p.enlace.indexOf("#") + 1))) as { sorteos: object[] };
      expect(Object.keys(crudo).sort()).toEqual(["kind", "sorteos", "titulo", "v"]);
      for (const s of crudo.sorteos) expect(s).not.toHaveProperty("noche");
    }
    // La bandera sale de la dirección de la herramienta: con `?noche=1`, las nombra.
    vi.stubGlobal("location", { search: "?noche=1" });
    try {
      const prendida = await paqueteDeEvento("Meetup", anclados, "es", BASE);
      const ev = await decodeEvento(prendida?.partes[0]?.enlace.split("#")[1] ?? "", true);
      expect(ev.otras?.length).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  }, LENTA);
});

/** Un `localStorage` de mentira, y el servicio de enlaces cortos en memoria. */
function conServicio(responde: "bien" | "caido"): { posts: () => number } {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
  vi.stubGlobal("location", { origin: BASE });
  let posts = 0;
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (responde === "caido") throw new TypeError("Failed to fetch");
    if (init?.method === "POST") posts++;
    return new Response(JSON.stringify({ id: `Ev${String(posts).padStart(6, "0")}`, borrar: "permiso" }), { status: 201 });
  });
  olvidarMemoria();
  return { posts: () => posts };
}

describe("evento con enlace corto: entero, en un solo enlace y una sola foto", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    olvidarMemoria();
  });
  const sorteos = Array.from({ length: 12 }, (_, i) => sorteoGrande(i + 1, 120));

  it("si sale el corto, un solo enlace corto, sin partes, con quién ganó qué y una sola foto con ese QR", async () => {
    const s = conServicio("bien");
    const r = await prepararEvento("Meetup", sorteos, "es", { base: BASE });
    expect(s.posts()).toBe(1);
    expect(r.corto).toBe(true);
    expect(r.fotos).toHaveLength(1);
    expect(r.nota).toBeUndefined();
    expect(r.fotos[0]?.enlace).toMatch(/^https:\/\/tinkazo\.app\/c\/Ev\d{6}#[A-Za-z0-9_-]{22}$/);
    expect(r.mensaje).toContain(`entrá acá:\n${r.fotos[0]?.enlace}\n`);
    expect(r.mensaje).not.toContain("Parte");
    expect(r.mensaje).not.toContain("evento.html");
    expect(r.mensaje).toContain("Premio 3: ");
  }, LENTA);

  it("si el servicio no contesta, las partes de siempre, una foto por parte y la nota", async () => {
    conServicio("caido");
    const r = await prepararEvento("Meetup", sorteos, "es", { base: BASE });
    expect(r.corto).toBe(false);
    expect(r.fotos.length).toBeGreaterThan(1);
    expect(r.nota).toContain(`${r.fotos.length} enlaces`);
    r.fotos.forEach((f, i) => expect(f.titulo).toBe(`Meetup: Parte ${i + 1} de ${r.fotos.length}`));
    expect(r.mensaje).toContain("Parte 1 de");
  }, LENTA);

  it("sin corto pedido (la demo), ni siquiera lo intenta", async () => {
    const s = conServicio("bien");
    const r = await prepararEvento("Meetup", [sorteoGrande(1, 3)], "es", { base: BASE, corto: false });
    expect(s.posts()).toBe(0);
    expect(r.corto).toBe(false);
    expect(r.fotos[0]?.enlace.startsWith(`${BASE}/evento.html#`)).toBe(true);
  }, LENTA);
});

/** Cómo se llama el modo de prueba en la foto: «modo prueba» hoy, «Prueba» con el modo Oficial (`i18n-modo-oficial.ts`). */
const PRUEBA = String(T.es.fotoPrueba);

describe("lo que va en la foto", () => {
  it("un sorteo anclado en modo prueba: número, red y fecha arriba; ganó, el premio y entre cuántos", () => {
    const f = fotoDeSorteo("es", { enlace, ganadores: ["Ana"], total: 18, premio: "Polera", fecha: 1_792_600_000, numero: "278", red: "testnet" }, corto);
    expect(f.rotulo).toMatch(new RegExp(`^Sorteo #278, ${PRUEBA}, \\d{1,2} de [a-z]+ de 2026$`));
    expect(f.titulo).toBe("Ganó");
    expect(f.personas).toEqual(["Ana"]);
    expect(f.lineas).toEqual(["Se lleva: Polera", "Salió entre 18 personas"]);
    expect(f.enlace).toBe(corto);
    expect(f.escanear).toBe("Escaneá para comprobarlo");
  });

  it("en inglés, varios ganadores y sin anclar: el rótulo es el de siempre", () => {
    const f = fotoDeSorteo("en", { enlace, ganadores: ["Ana", "Beto", "Carla"], total: 50, premio: "" }, enlace);
    expect(f.rotulo).toBe("Draw result");
    expect(f.titulo).toBe("Winners");
    expect(f.lineas).toEqual(["Drawn from 50 people"]);
    expect(f.escanear).toBe("Scan to check it");
    expect(f.mas).toBe("and {n} more");
  });

  it("un sorteo comprobado con el historial de Stellar no trae número, pero en testnet sigue diciendo modo prueba", () => {
    const f = fotoDeSorteo("es", { enlace, ganadores: ["Ana"], total: 18, premio: "", fecha: 1_792_600_000, red: "testnet" }, enlace);
    expect(f.rotulo).toMatch(new RegExp(`^Resultado del sorteo, ${PRUEBA}, \\d{1,2} de [a-z]+ de 2026$`));
    expect(fotoDeSorteo("es", { enlace, ganadores: ["Ana"], total: 18, premio: "", red: "mainnet" }, enlace).rotulo).toBe("Resultado del sorteo");
  });

  it("en la red principal no dice modo prueba", () => {
    const f = fotoDeSorteo("es", { enlace, ganadores: ["Ana"], total: 5, premio: "", numero: "9", red: "mainnet" }, enlace);
    expect(f.rotulo).toBe("Sorteo #9");
  });

  it("un evento: su nombre, cuántos sorteos y un renglón por sorteo", () => {
    const f = fotoDeEvento("es", "Meetup", [sorteoGrande(1, 3), { ...sorteoGrande(2, 3), prize: "" }], corto);
    expect(f.titulo).toBe("Meetup");
    expect(f.sub).toBe("2 sorteos");
    expect(f.filas?.[0]?.premio).toBe("Premio 1");
    expect(f.filas?.[1]?.premio).toBe("Sorteo");
    expect(f.rotulo.startsWith("Evento, ")).toBe(true);
  });

  it("un evento: si no entran todos los ganadores, la foto tiene los primeros enteros y cuántos más, nunca un nombre a medias", () => {
    const tres = { ...sorteoGrande(1, 3), ganadores: ["Elena Condori", "Sofía Aguilar", "Pablo Gutiérrez"] };
    const es = fotoDeEvento("es", "Meetup", [tres], corto);
    expect(es.filas?.[0]?.ganadores).toBe("Elena Condori, Sofía Aguilar y Pablo Gutiérrez");
    expect(es.filas?.[0]?.cortos).toEqual(["Elena Condori, Sofía Aguilar y 1 más", "Elena Condori y 2 más"]);
    const en = fotoDeEvento("en", "Meetup", [tres], corto);
    expect(en.filas?.[0]?.cortos).toEqual(["Elena Condori, Sofía Aguilar, and 1 more", "Elena Condori and 2 more"]);
    // Con uno solo no hay nada que acortar.
    expect(fotoDeEvento("es", "Meetup", [sorteoGrande(2, 3)], corto).filas?.[0]?.cortos).toEqual([]);
  });

  it("un evento: un orden de turnos no lista a nadie en la foto, dice cuántas personas hay, como el mensaje", () => {
    const base = sorteoGrande(1, 3);
    const turnos = { ...base, prize: "Turnos de limpieza", ganadores: [...base.names] };
    const es = fotoDeEvento("es", "Meetup", [turnos], corto);
    expect(es.filas?.[0]?.ganadores).toBe("3 personas");
    expect(es.filas?.[0]?.cortos).toEqual([]);
    expect(lineasDeEvento("es", [turnos])).toEqual([`Turnos de limpieza: ${es.filas?.[0]?.ganadores}`]);
    expect(fotoDeEvento("en", "Meetup", [turnos], corto).filas?.[0]?.ganadores).toBe("3 people");
    // Un sorteo común en el que ganan los tres sigue listando a los tres.
    const comun = fotoDeEvento("es", "Meetup", [{ ...turnos, prize: "Polera" }], corto);
    expect(comun.filas?.[0]?.ganadores).toBe(lista("es", [...base.names]));
  });
});

/** Los textos de la página del enlace corto (c.html). */
const DE_C = ["cTitulo", "cDesc", "cKicker", "cAbriendo", "cAbriendoB", "cRedT", "cRedB", "cNoExisteT", "cNoExisteB", "cRotoT", "cRotoB", "cOtraVez", "cPortada"];

describe("textos nuevos de compartir y de eventos", () => {
  const codigo = readFileSync("src/ui/compartir.ts", "utf8");
  const usadas = [...codigo.matchAll(/cad\(\s*\w+,\s*"(\w+)"\s*\)/g)].map((m) => m[1] as string);
  const marcas = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();

  it("cada clave que pide compartir.ts existe en español y en inglés", () => {
    expect(usadas.length).toBeGreaterThan(15);
    const faltan = usadas.filter((k) => typeof T.es[k] !== "string" || typeof T.en[k] !== "string");
    expect(faltan).toEqual([]);
  });

  it("las claves de los dos lados de un ternario también existen en los dos idiomas", () => {
    const ternarias = [...codigo.matchAll(/\?\s*"(\w+)"\s*:\s*"(\w+)"/g)].flatMap((m) => [m[1] as string, m[2] as string]);
    expect(ternarias.length).toBeGreaterThan(5);
    const faltan = ternarias.filter((k) => /^[a-z]+[A-Z]/.test(k) && (typeof T.es[k] !== "string" || typeof T.en[k] !== "string"));
    expect(faltan).toEqual([]);
  });

  it("los textos de compartir, de la foto y de Mis eventos tienen las mismas marcas en los dos idiomas", () => {
    const claves = Object.keys(T.es).filter((k) => /^(cmp|evn|foto)/.test(k) || DE_C.includes(k) || k === "vCompartir");
    expect(claves.length).toBeGreaterThan(50);
    const distintas = claves.filter((k) => JSON.stringify(marcas(String(T.es[k]))) !== JSON.stringify(marcas(String(T.en[k]))));
    expect(distintas).toEqual([]);
  });

  it("ningún texto nuevo para la sala dice rifa, boleto, lotería, hash ni cifrado", () => {
    const claves = Object.keys(T.es).filter((k) => /^(cmp|evn|foto)/.test(k) || DE_C.includes(k));
    const prohibidas = /rifa|boleto|lotería|loteria|casino|hash|firma|drand|cifra|encrypt|aes\b|raffle|ticket/i;
    for (const k of claves) {
      expect(String(T.es[k])).not.toMatch(prohibidas);
      expect(String(T.en[k])).not.toMatch(prohibidas);
    }
  });

  it("la página del enlace corto y el texto de la foto no prometen un ganador: valen para un orden de turnos", () => {
    for (const k of [...DE_C, "cmpFotoAlt"]) {
      expect(String(T.es[k]), k).not.toMatch(/ganó|ganador|ganadora|gana\b/i);
      expect(String(T.en[k]), k).not.toMatch(/who won|winner|wins\b/i);
    }
    expect(T.es.cDesc).toBe("Abrilo para ver el resultado y comprobarlo vos mismo, desde tu celular.");
    expect(T.es.cAbriendoB).toBe("En un momento ves el resultado y lo comprobás vos.");
    expect(T.es.cmpFotoAlt).toBe("La foto con el resultado y el QR para comprobarlo");
    expect(T.en.cDesc).toBe("Open it to see the result and check it yourself, from your phone.");
    expect(T.en.cAbriendoB).toBe("In a moment you'll see the result and check it yourself.");
    expect(T.en.cmpFotoAlt).toBe("The photo with the result and the QR code to check it");
  });
});

describe("el enlace corto no se borra desde la interfaz (21 de octubre de 2026)", () => {
  // Borrarlo cortaba la verificación de todos los que ya lo tenían (el grupo, la
  // foto, el proyector), podía parecer que se escondía un resultado y se tocaba
  // sin querer. Si hace falta, se pide a hola@tinkazo.app y lo borra Tinkazo.
  const cadenas = (l: "es" | "en"): string[] => Object.values(T[l]).filter((v): v is string => typeof v === "string");

  it("Mis sorteos no tiene botones para borrar enlaces cortos", () => {
    expect(readFileSync("index.html", "utf8")).not.toMatch(/btn-hist-cortos/);
    expect(readFileSync("src/ui/history.ts", "utf8")).not.toMatch(/data-borrar-corto|borrarCorto|borrarTodos/);
  });

  it("ningún texto promete borrarlo por cuenta propia", () => {
    expect(cadenas("es").filter((v) => /Borrar (el|los) enlaces? cortos?|La borrás|borres desde Mis sorteos/.test(v))).toEqual([]);
    expect(cadenas("en").filter((v) => /Delete the short links?|delete it from My draws/i.test(v))).toEqual([]);
  });

  it.each(["cmpPrivBorrar", "histWhy", "cfG5b", "tmCortoB", "sgLimitCorto", "clasePrivB"])(
    "%s dice a quién pedirle que lo borre, en los dos idiomas",
    (clave) => {
      expect(T.es[clave]).toContain("hola@tinkazo.app");
      expect(T.en[clave]).toContain("hola@tinkazo.app");
    },
  );
});
