import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { lineaDePrueba } from "../campana/cuentas-de-prueba";
import { olvidarMemoria } from "../enlace-corto";
import { EVENTO_PRESUPUESTO_CARACTERES, decodeEvento, encodeEvento, eventoUrl, type SorteoDelEvento } from "../protocol/evento";
import { OTRAS_PARTES_MAX } from "../protocol/noche";
import { decodeFragment, encodeFragment, PROOF_VERSION, type Proof } from "../protocol/proof";
import { mensajeDeSorteo } from "../modos/mensajes";
import { imagenDe } from "../premios-vivos/imagen";
import { altDeLaFoto, fotoDeEvento, fotoDeSorteo, nombresALaVista, paqueteDeEvento, prepararEvento, prepararSorteo } from "./compartir";

// Con el servicio caído, el sitio avisa de la falla con un archivo que baja aparte: acá no hay a quién avisarle, y podía terminar de
// bajar cuando las pruebas ya cerraron.
vi.mock("../errores/aviso", () => ({ avisarError: () => undefined }));

const enlace = "https://tinkazo.app/verificar.html#rEJEMPLO";
const corto = "https://tinkazo.app/c/Ab3dE6gH#AAAAAAAAAAAAAAAAAAAAAA";
const BASE = "https://tinkazo.app";
const lista = (lang: "es" | "en", nombres: string[]): string =>
  new Intl.ListFormat(lang === "es" ? "es" : "en", { type: "conjunction" }).format(nombres);

it("si la presentación sola hace pasar el tope de un evento indivisible, conserva todo el sorteo sin ella", async () => {
  vi.stubGlobal("CompressionStream", undefined);
  try {
    const names = Array.from({ length: 301 }, (_, i) => String(i));
    const s = { v: 2, names, round: 45, ganadores: names.slice(0, 300) };
    const show = "1:" + s.ganadores.map((_, i) => "toborochi." + i).join(":");
    const sin = await eventoUrl("Sala", [s], BASE);
    expect(sin.length).toBeLessThan(EVENTO_PRESUPUESTO_CARACTERES);
    const con = { ...s, show };
    const r = await paqueteDeEvento("Sala", [con], "es", BASE);
    expect(r?.enlaces.length).toBeLessThanOrEqual(EVENTO_PRESUPUESTO_CARACTERES);
    expect(r?.enlaces).toBe(sin);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("un evento que entra justo en un enlace no se parte en dos por la presentación, y si le entra la lleva", async () => {
  vi.stubGlobal("CompressionStream", undefined);
  try {
    const de = (cuantos: number, id: string) => {
      const names = Array.from({ length: cuantos }, (_, i) => `Persona ${id} ${i}`);
      return { v: 2, names, round: 45, ganadores: names.slice(0, 40), show: "1:" + names.slice(0, 40).map((_, i) => "toborochi." + i).join(":") };
    };
    const largo = async (n: number, conShow: boolean): Promise<number> =>
      (await eventoUrl("Sala", ["a", "b"].map((id) => { const { show, ...s } = de(n, id); return conShow ? { ...s, show } : s; }), BASE)).length;
    let n = 40;
    while ((await largo(n + 1, false)) <= EVENTO_PRESUPUESTO_CARACTERES) n++;
    expect(await largo(n, true)).toBeGreaterThan(EVENTO_PRESUPUESTO_CARACTERES);
    for (const noche of [false, true]) {
      const justo = await paqueteDeEvento("Sala", [de(n, "a"), de(n, "b")], "es", BASE, noche);
      expect(justo?.partes).toHaveLength(1);
      expect(justo?.enlaces.length).toBeLessThanOrEqual(EVENTO_PRESUPUESTO_CARACTERES);
      const chico = await paqueteDeEvento("Sala", [de(40, "a"), de(40, "b")], "es", BASE, noche);
      expect(chico?.partes).toHaveLength(1);
      expect(chico?.partes[0]?.sorteos.every((s) => "show" in s)).toBe(true);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("lo que se dibuja en la foto", () => {
  it("empieza a bajar mientras se arma el enlace, sin que nadie pida la foto todavía", async () => {
    const pedidas: string[] = [];
    vi.stubGlobal("Image", class { src = ""; decode(): Promise<void> { pedidas.push(this.src); return Promise.resolve(); } });
    try {
      await prepararSorteo({ ganadores: ["Ana"], total: 5, personas: 5, premio: "Una taza", enlace }, "es", { corto: false });
      await vi.waitFor(() => expect(pedidas).toEqual([imagenDe("taza").src]), { timeout: 20_000 });
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30_000);

  it("en un evento, igual: quien lo abre desde Mis sorteos no tiene ninguna bajada", async () => {
    const pedidas: string[] = [];
    vi.stubGlobal("Image", class { src = ""; decode(): Promise<void> { pedidas.push(this.src); return Promise.resolve(); } });
    try {
      const uno: SorteoDelEvento = { v: PROOF_VERSION, names: ["Ana", "Beto"], round: 32_000_000, prize: "Una bici", signature: "ab".repeat(48), ganadores: ["Ana"] };
      await prepararEvento("Meetup", [uno], "es", { corto: false, base: BASE });
      await vi.waitFor(() => expect(pedidas).toEqual([imagenDe("bici").src]), { timeout: 20_000 });
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30_000);
});

describe("desde la página de un evento ya abierto", () => {
  const uno: SorteoDelEvento = { v: PROOF_VERSION, names: ["Ana", "Beto"], round: 32_000_000, prize: "Una bici", signature: "ab".repeat(48), ganadores: ["Ana"] };

  it("manda el mismo enlace, sin armar otro", async () => {
    const abierto = `${BASE}/evento.html#rABIERTO`, l = await prepararEvento("Meetup", [uno], "es", { corto: false, base: BASE, enlace: abierto });
    expect([l.enlace, l.conQr]).toEqual([abierto, true]);
    expect(l.mensaje).toContain(abierto);
  });

  it("su corto es el que ya se abrió, con el logo de quien organiza: no se guarda otra copia", async () => {
    const s = conServicio("bien");
    try {
      const abierto = await eventoUrl("Meetup", [uno], BASE), primero = await prepararEvento("Meetup", [uno], "es", { base: BASE, enlace: abierto }), otra = await prepararEvento("Meetup", [{ ...uno, sealedAt: 9 }], "es", { base: BASE, enlace: abierto });
      expect(otra.enlace).toBe(primero.enlace);
      expect(primero.enlace).toContain("/c/Ev000001#");
      expect(s.posts()).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      olvidarMemoria();
    }
  });

  it("si hay que armar otro, sigue diciendo qué sorteos van en las otras partes", async () => {
    const otras = [{ contract: `C${"A".repeat(55)}`, id: "4" }], l = await prepararEvento("Meetup: Parte 1 de 2", [uno], "es", { corto: false, base: BASE, otras });
    expect((await decodeEvento(new URL(l.enlace).hash, true)).otras).toEqual(otras);
  });
});

describe("con varias participaciones por persona, la foto dice cuántas personas", () => {
  // Lo que sale de una lista sellada de 2 personas y 5 participaciones.
  const d = { ganadores: ["Ana"], total: 5, personas: 2, premio: "Pizza", enlace };

  it("entre cuántas personas salió, que es la cuenta que se entiende de una", () => {
    expect(fotoDeSorteo("es", d).entre).toBe("entre 2 personas");
    expect(fotoDeSorteo("en", d).entre).toBe("out of 2 people");
  });

  it("una participación por persona, nada nuevo: la foto de siempre", () => {
    expect(fotoDeSorteo("es", { ganadores: ["Ana"], total: 5, personas: 5, premio: "Pizza", enlace }).entre).toBe("entre 5 personas");
  });
});

describe("el nombre del evento en la foto (#854)", () => {
  const d = { ganadores: ["Ana"], total: 5, premio: "Pizza", enlace, fecha: Date.UTC(2026, 11, 23, 16) / 1000 };
  const foto = (mas: object) => fotoDeSorteo("es", { ...d, ...mas });

  it("va entero y aparte, y la fecha es la de siempre", () => {
    const larga = "Feria de ciencias del colegio San Martin de los Andes";
    expect(foto({ evento: ` ${larga.replace(" ", "  ")} ` })).toEqual({ ...foto({}), evento: larga });
    expect(foto({ evento: "  " })).toEqual(foto({}));
  });

  it("con el logo de una empresa no va", () => {
    const empresa = { nombre: "Cafe Nora", color: null, logo: null };
    expect(foto({ evento: "Feria", empresa })).toEqual(foto({ empresa }));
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

  it("la foto lleva un renglón por persona, con su cuenta y los premios de sus lugares", () => {
    const premio = "1.er premio: Polera, 2.º premio: Termo, 3.er premio: Libro";
    const f = fotoDeSorteo("es", { ...d, premio });
    expect(f.filas).toMatchObject([{ nombre: "Ana (2 veces)", breves: [], premio: "Polera y Libro" }, { nombre: "Beto", breves: [], premio: "Termo" }]);
    // Cada personaje sale del nombre solo, y levanta el primero de sus premios.
    expect(f.filas.map((x) => x.quienes)).toEqual([[{ nombre: "Ana", premio: "Polera" }], [{ nombre: "Beto", premio: "Termo" }]]);
    expect(f.titulo).toBe("Ganaron");
    expect(f.tituloDeMuchos).toBe("Ganaron 2 personas");
  });

  it("con un solo texto que no dice de quién es, cada lugar va en su renglón con su número", () => {
    const f = fotoDeSorteo("es", { ganadores: ["Ana", "Ana", "Beto"], total: 5, personas: 4, premio: "Polera", enlace });
    expect(f.numeradas).toBe(true);
    expect(f.filas.map((x) => x.nombre)).toEqual(["Ana", "Ana", "Beto"]);
    expect(f.premio).toBe("Polera");
  });

  it("si una sola persona se lleva todo, el mensaje y la foto van en singular, y la foto lleva la cuenta en el rótulo", () => {
    const sola = { ganadores: ["Ana", "Ana"], total: 5, personas: 3, premio: "Polera", enlace };
    expect(mensajeDeSorteo("es", sola)).toBe(`Ganó Ana (2 veces)\n${enlace}`);
    expect(mensajeDeSorteo("en", sola)).toBe(`Ana (2 times) won\n${enlace}`);
    expect(fotoDeSorteo("es", sola)).toMatchObject({ titulo: "Ganó 2 veces", filas: [{ nombre: "Ana", breves: [] }], premio: "Polera" });
    expect(fotoDeSorteo("en", sola)).toMatchObject({ titulo: "Won twice", filas: [{ nombre: "Ana", breves: [] }] });
    expect(fotoDeSorteo("en", { ...sola, ganadores: ["Ana", "Ana", "Ana"], total: 6 }).titulo).toBe("Won 3 times");
  });

  it("la foto del evento hace lo mismo con un reparto entero", () => {
    const sorteo = { prize: "Polera", ganadores: lineas, names: ["Ana (1/2)", "Ana (2/2)", "Beto (1/1)"] };
    expect(fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(1, 3), prize: "Polera", ganadores: sorteo.ganadores, names: sorteo.names }]).filas[0]?.nombre).toBe("Ana (2 veces) y Beto");
  });

  it("en la foto del evento cada persona se busca en la lista por su nombre solo: es el mismo dibujo del show, y no el de otra línea", () => {
    const names = ["Ana (1/2)", "Ana (2/2)", "Beto (1/2)", "Beto (2/2)"], uno = { ...sorteoGrande(1, 3), prize: "Polera", ganadores: ["Ana (2/2)"], names };
    const f = fotoDeEvento("es", "Meetup", [uno]), gente = ["Ana", "Ana", "Beto", "Beto"];
    expect(f.gente).toEqual(gente);
    expect(f.filas[0]?.quienes).toEqual([{ nombre: "Ana", premio: "Polera", gente }]);
    // Una lista que no es un reparto va tal cual.
    expect(fotoDeEvento("es", "Meetup", [{ ...uno, ganadores: ["Ana"], names: ["Ana", "Beto (1/2)", "Nora"] }]).gente).toEqual(["Ana", "Beto (1/2)", "Nora"]);
  });

  it("la marca se quita una sola vez: un nombre que ya termina en «(1/2)» no la pierde otra vez", () => {
    // «Grupo (1/2)» con tres participaciones se selló como «Grupo (1/2) (1/3)»; quien llama ya dejó «Grupo (1/2)».
    const doble = { ganadores: ["Grupo (1/2)", "Beto"], total: 5, personas: 3, premio: "", enlace };
    expect(mensajeDeSorteo("es", doble)).toContain("Grupo (1/2) y Beto");
    expect(fotoDeSorteo("es", doble).filas.map((x) => x.nombre)).toEqual(["Grupo (1/2)", "Beto"]);
  });

  it("sin lectura por persona los nombres no se tocan: «Ana y Ana» queda como salió", () => {
    const comun = { ganadores: ["Ana", "Beto", "Ana"], total: 12, premio: "Pizza", enlace };
    expect(mensajeDeSorteo("es", comun)).toContain("Ana, Beto y Ana");
    expect(fotoDeSorteo("es", comun).filas.map((x) => x.nombre)).toEqual(["Ana", "Beto", "Ana"]);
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

describe("la foto de un evento con suplentes", () => {
  const names = ["Ana", "Beto", "Nora", "Dani"], premios = "1.er premio: Bici, 2.º premio: Termo";
  const con = (prize: string, ganadores: string[]): SorteoDelEvento => ({ ...sorteoGrande(1, 4), names, prize, ganadores });

  it("pone solo a quienes ganaron, según la regla del texto sellado", () => {
    const f = fotoDeEvento("es", "Feria", [con("Termo (gana la primera persona, la siguiente es suplente)", ["Beto", "Nora"])]);
    expect([f.rotulo, f.filas.map((x) => x.nombre)]).toEqual(["Ganó", ["Beto"]]);
    const distintos = fotoDeEvento("es", "Feria", [con(`${premios} (ganan las primeras 2 personas distintas, la siguiente es suplente)`, ["Beto", "Nora", "Ana"])]);
    expect([...distintos.filas.map((x) => x.nombre)].sort()).toEqual(["Beto", "Nora"]);
    expect(distintos.porSorteo?.[0]?.nombre).not.toContain("Ana");
  });

  it("sin suplentes en el texto, siguen todos", () => {
    expect(fotoDeEvento("es", "Feria", [con("Termo", ["Beto", "Nora"])]).filas[0]?.nombre).toBe("Beto y Nora");
  });

  it("un Amigo secreto no se recorta aunque su texto termine como una regla: no nombra a nadie", () => {
    const f = fotoDeEvento("es", "Feria", [con("Amigo secreto (ganan las primeras 2 personas distintas, las 2 siguientes son suplentes)", ["Beto", "Nora", "Ana", "Dani"])]);
    expect(f.filas.map((x) => x.nombre)).toEqual(["4 personas"]);
  });
});

/** Las pruebas que arman enlaces comprimen; bajo carga de la suite entera pasan de los cinco segundos por defecto. */
const LENTA = 30_000;

describe("la marca de la línea sellada en el evento, con los modos apagados a propósito", () => {
  const nombres = ["Grupo 4 (1/2)", "Grupo 4 (2/2)", "Ana", "Beto"];
  const sorteo = { prize: "Polera", ganadores: ["Grupo 4 (1/2)", "Grupo 4 (2/2)"], names: nombres };

  it("sin modo, la foto del evento muestra los nombres tal cual se sellaron", () => {
    vi.stubEnv("VITE_MODOS", "0");
    const f = fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(1, 3), prize: "Polera", ganadores: sorteo.ganadores, names: nombres }]);
    expect(f.filas[0]?.nombre).toBe("Grupo 4 (1/2) y Grupo 4 (2/2)");
  });

  it("con el modo de varias participaciones a la vista y un reparto, muestra a la persona", () => {
    vi.stubGlobal("location", { search: "?modo=varias" });
    try {
      const reparto = { prize: "Polera", ganadores: ["Ana (1/2)", "Beto"], names: ["Ana (1/2)", "Ana (2/2)", "Beto"] };
      const f = fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(1, 3), prize: "Polera", ganadores: reparto.ganadores, names: reparto.names }]);
      expect(f.filas[0]?.nombre).toBe("Ana y Beto");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("evento en las partes de siempre: títulos, enlaces y mensaje", () => {
  // Doce sorteos de 120 personas pasan de sobra el presupuesto de un enlace: se parten en varias partes.
  const sorteos = Array.from({ length: 12 }, (_, i) => sorteoGrande(i + 1, 120));

  it("es: cada parte dice cuál es, y el mensaje trae todos los enlaces, cada uno en su renglón", async () => {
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
    expect(r?.mensaje).toBe(`Meetup: ${sorteos.length} sorteos\n${r?.enlaces}`);
    expect(r?.enlaces.split("\n")).toHaveLength(partes.length);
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
    expect(r?.mensaje).toBe(`Meetup: 1 sorteo\n${r?.partes[0]?.enlace}`);
  }, LENTA);

  it("sin sorteos no hay paquete", async () => {
    expect(await paqueteDeEvento("Meetup", [], "es", BASE)).toBeNull();
  });

  const contrato = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
  const anclados = sorteos.map((s, i): SorteoDelEvento => ({ ...s, net: "testnet", contract: contrato, id: String(i + 1) }));

  it("la indicación opcional no desplaza las referencias a las otras partes de la noche", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    try {
      const names = Array.from({ length: 301 }, (_, i) => String(i));
      const s = { v: 2, names, round: 45, ganadores: names.slice(0, 300), contract: contrato, net: "testnet" };
      const show = "1:" + s.ganadores.map((_, i) => "toborochi." + i).join(":");
      const r = await paqueteDeEvento("Sala", ["1", "2"].map(id => ({ ...s, id, show })), "es", BASE, true);
      expect(r?.sinOtras).toBeUndefined();
      expect(r?.partes).toHaveLength(2);
      for (const p of r!.partes) {
        expect(p.enlace.length).toBeLessThanOrEqual(EVENTO_PRESUPUESTO_CARACTERES);
        const ev = await decodeEvento(new URL(p.enlace).hash, true);
        expect(ev.otras).toEqual([{ contract: contrato, id: p.sorteos[0]?.id === "1" ? "2" : "1" }]);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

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
    // No entra nombrando a las otras: las partes van sin nombrarse.
    expect(r?.sinOtras).toBe(true);
  }, LENTA * 2);

  it("con la noche a la vista y más sorteos anclados de los que un enlace puede nombrar, lo que se manda y lo que se copia lleva todas las partes", async () => {
    const muchos = Array.from({ length: OTRAS_PARTES_MAX + 1 }, (_, i): SorteoDelEvento => ({
      ...sorteoGrande(i + 1, 3),
      net: "testnet",
      contract: contrato,
      id: String(i + 1),
    }));
    vi.stubGlobal("location", { search: "" });
    try {
      const r = await paqueteDeEvento("Meetup", muchos, "es", BASE);
      expect(r?.partes.length).toBeGreaterThan(1);
      expect(r?.sinOtras).toBe(true);
      for (const p of r?.partes ?? []) expect((await decodeEvento(p.enlace.split("#")[1] ?? "", true)).otras).toBeUndefined();
      const listo = await prepararEvento("Meetup", muchos, "es", { corto: false, base: BASE });
      for (const p of r?.partes ?? []) {
        expect(listo.mensaje).toContain(p.enlace);
        expect(listo.enlaces).toContain(p.enlace);
      }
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

  it("con `?noche=0` ninguna parte nombra a las otras: cada enlace es el de siempre, sin un carácter de más", async () => {
    vi.stubGlobal("location", { search: "?noche=0" });
    let r: Awaited<ReturnType<typeof paqueteDeEvento>>;
    try {
      r = await paqueteDeEvento("Meetup", anclados, "es", BASE);
    } finally {
      vi.unstubAllGlobals();
    }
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
    // La forma de apagarla sale de la dirección de la herramienta: sin nada en ella, las nombra.
    vi.stubGlobal("location", { search: "" });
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

  it("si sale el corto, un solo enlace corto, sin partes, y una sola foto con ese QR", async () => {
    const s = conServicio("bien");
    const r = await prepararEvento("Meetup", sorteos, "es", { base: BASE });
    expect(s.posts()).toBe(1);
    expect(r.conQr).toBe(true);
    expect(r.enlaces).toBeUndefined();
    expect(r.enlace).toMatch(/^https:\/\/tinkazo\.app\/c\/Ev\d{6}#[A-Za-z0-9_-]{22}$/);
    expect(r.mensaje).toBe(`Meetup: 12 sorteos\n${r.enlace}`);
  }, LENTA);

  it("si el servicio no contesta, las partes de siempre, y Copiar enlace las copia todas: la foto es una sola, con todos los sorteos y sin QR", async () => {
    conServicio("caido");
    const r = await prepararEvento("Meetup", sorteos, "es", { base: BASE });
    expect(r.enlaces?.split("\n").length).toBeGreaterThan(1);
    expect(r.foto.titulo).toBe("Meetup");
    expect(r.foto.filas).toHaveLength(12);
    // El QR abre un solo enlace: mostraría algunos sorteos y no todos.
    expect(r.conQr).toBe(false);
    expect(r.mensaje).toContain("Parte 1 de");
  }, LENTA);

  it("sin corto pedido (la demo), ni siquiera lo intenta", async () => {
    const s = conServicio("bien");
    const r = await prepararEvento("Meetup", [sorteoGrande(1, 3)], "es", { base: BASE, corto: false });
    expect(s.posts()).toBe(0);
    expect(r.enlace.startsWith(`${BASE}/evento.html#`)).toBe(true);
  }, LENTA);
});

describe("lo que va en la foto", () => {
  // 16 de diciembre de 2026, al mediodía en Bolivia.
  const fecha = Date.UTC(2026, 11, 16, 16) / 1000;
  const uno = { enlace, ganadores: ["Ana"], total: 18, premio: "Polera", fecha };
  const tres = { ...uno, ganadores: ["Ana Quispe", "Beto Mamani", "Nora Paz"] };
  const lugares = (...premios: string[]): string => premios.map((p, i) => `${i + 1}.${i ? "º" : "er"} premio: ${p}`).join(", ");

  it("un sorteo: quién ganó, el premio, la fecha con el año y entre cuántos", () => {
    expect(fotoDeSorteo("es", uno)).toEqual({
      titulo: "Ganó", frase: "Ganó Polera", filas: [{ nombre: "Ana", breves: [], quienes: [{ nombre: "Ana", premio: "Polera" }] }], premio: "Polera",
      mas: "y {n} más", fecha: "16 dic 2026", entre: "entre 18 personas", idioma: "es",
    });
    expect(fotoDeSorteo("en", uno)).toMatchObject({ titulo: "Winner", frase: "Won Polera", fecha: "Dec 16, 2026", entre: "out of 18 people", mas: "and {n} more" });
  });

  it("el mes va siempre en tres letras, también septiembre", () => {
    const mes = (m: number): string => fotoDeSorteo("es", { ...uno, fecha: Date.UTC(2026, m, 16, 16) / 1000 }).fecha;
    expect(Array.from({ length: 12 }, (_, m) => mes(m).split(" ")[1])).toEqual(["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]);
  });

  it("qué ganó va en una frase, y un premio que no empieza con un artículo o un número no se toca", () => {
    const dice = (premio: string, lang: "es" | "en" = "es"): string | undefined => fotoDeSorteo(lang, { ...uno, premio }).frase;
    expect(dice("Una mochila")).toBe("Ganó una mochila");
    expect(dice("40 dólares digitales")).toBe("Ganó 40 dólares digitales");
    expect(dice("iPhone 17")).toBe("Ganó iPhone 17");
    expect(dice("Unión de tazas")).toBe("Ganó Unión de tazas");
    expect(dice("A backpack", "en")).toBe("Won a backpack");
    expect(dice("Two tickets", "en")).toBe("Won two tickets");
    expect(dice("Android phone", "en")).toBe("Won Android phone");
    expect(dice("")).toBeUndefined();
  });

  it("la lista de nombres en inglés lleva las mismas comas en la foto que en el mensaje", () => {
    const d = { ...uno, ganadores: ["Ana", "Ana", "Ana"], total: 9, personas: 3, premio: lugares("Bici", "Termo", "Libro") };
    expect(fotoDeSorteo("en", d).frase).toBe("Won 3 times: Bici, Termo and Libro");
    expect(mensajeDeSorteo("en", tres)).toContain("Ana Quispe, Beto Mamani and Nora Paz");
  });

  it("para quien no ve la foto: quién ganó qué, cuándo, si es de prueba y qué hay en el dibujo", () => {
    expect(altDeLaFoto("es", fotoDeSorteo("es", { ...uno, premio: "Una mochila", red: "testnet" }))).toBe(
      "Foto: Ganó una mochila: Ana. 16 dic 2026, entre 18 personas. De prueba. En el dibujo, su personaje levanta el premio con los dos brazos.",
    );
    expect(altDeLaFoto("en", fotoDeSorteo("en", { ...tres, premio: lugares("TV", "Mug", "Book") }))).toBe(
      "Photo: Winners: Ana Quispe (TV), Beto Mamani (Mug), Nora Paz (Book). Dec 16, 2026, out of 18 people. In the drawing, their characters lift the prizes with both arms.",
    );
    // El nombre del evento va arriba en la foto: también se dice, y primero.
    expect(altDeLaFoto("es", fotoDeSorteo("es", { ...uno, premio: "Una mochila", evento: "Feria de ciencias" }))).toMatch(/^Foto: Feria de ciencias\. Ganó una mochila: Ana\. /);
    const muchos = Array.from({ length: 24 }, (_, i) => `Persona ${i + 1}`);
    expect(altDeLaFoto("es", fotoDeSorteo("es", { ...uno, ganadores: muchos, total: 600 }))).toMatch(/^Foto: Ganaron 24 personas: Persona 1, .*Persona 10 y 14 más\. Polera\./);
    expect(altDeLaFoto("es", fotoDeSorteo("es", { ...uno, ganadores: ["Ana", "Beto"], total: 2, premio: "Turnos" }))).toMatch(/^Foto: Orden de turnos: Ana, Beto\. .* sus personajes saludan\.$/);
  });

  it("varios con un premio distinto por lugar: cada uno con el suyo", () => {
    const f = fotoDeSorteo("es", { ...tres, premio: lugares("Televisor", "Termo", "Libro") });
    expect(f.filas.map((x) => `${x.nombre}: ${x.premio}`)).toEqual(["Ana Quispe: Televisor", "Beto Mamani: Termo", "Nora Paz: Libro"]);
    expect(f.premio).toBeUndefined();
    // Un lugar sin premio escrito va sin él, y nunca con el de otro.
    expect(fotoDeSorteo("es", { ...tres, premio: lugares("Televisor", "Termo") }).filas.map((x) => x.premio)).toEqual(["Televisor", "Termo", undefined]);
  });

  it("varios con el mismo premio en cada lugar: una sola vez, para cada uno", () => {
    const premio = lugares("Una mochila", "Una mochila", "Una mochila");
    const f = fotoDeSorteo("es", { ...tres, premio });
    expect(f.premio).toBe("Una mochila para cada uno");
    expect(f.filas.some((x) => x.premio)).toBe(false);
    expect(fotoDeSorteo("en", { ...tres, premio }).premio).toBe("Una mochila each");
  });

  it("varios y un solo texto que no dice de quién es: los nombres con su número y el texto como se escribió", () => {
    expect(fotoDeSorteo("es", tres)).toMatchObject({ numeradas: true, premio: "Polera" });
    // Sin premio no hay nada que numerar.
    expect(fotoDeSorteo("es", { ...tres, premio: "" }).numeradas).toBeUndefined();
  });

  it("el sorteo de una empresa lleva su marca y no el logo de una comunidad, y sus premios son todos iguales", () => {
    const empresa = { nombre: "Café del Centro", color: "verde" as const, logo: null };
    const f = fotoDeSorteo("es", { ...tres, premio: "40 dólares digitales", empresa, logo: { t: "image/png", b: "" } });
    expect(f.empresa).toEqual(empresa);
    expect(f.logo).toBeUndefined();
    expect(f.premio).toBe("40 dólares digitales para cada uno");
    expect(f.numeradas).toBeUndefined();
  });

  it("uno de Prueba lo dice, también sin número, y uno de la red principal no", () => {
    // De prueba, y no Prueba sola: al lado de Ganó se leería como la prueba de que ganó.
    expect(fotoDeSorteo("es", { ...uno, numero: "278", red: "testnet" }).etiqueta).toBe("De prueba");
    expect(fotoDeSorteo("en", { ...uno, red: "testnet" }).etiqueta).toBe("Test");
    expect(fotoDeSorteo("es", { ...uno, numero: "9", red: "mainnet" })).not.toHaveProperty("etiqueta");
  });

  it("la forma breve de un nombre va aparte, y el de un equipo no se acorta", () => {
    const largos = { ...uno, premio: "", ganadores: ["María José Gutiérrez Paz", "Beto Mamani"] };
    expect(fotoDeSorteo("es", largos).filas).toMatchObject([{ nombre: "María José Gutiérrez Paz", breves: ["María Gutiérrez"] }, { nombre: "Beto Mamani", breves: [] }]);
    expect(fotoDeSorteo("es", { ...largos, equipos: true }).filas.flatMap((x) => x.breves)).toEqual([]);
  });

  it("un evento: su nombre, un renglón por sorteo con su premio, y cuántos sorteos", () => {
    const f = fotoDeEvento("es", "Meetup", [sorteoGrande(1, 3), { ...sorteoGrande(2, 3), prize: "" }]);
    expect(f.titulo).toBe("Meetup");
    expect(f.rotulo).toBe("Ganaron");
    expect(f.entre).toBe("2 sorteos");
    expect(f.fecha).toMatch(/^\d{1,2} [a-z]{3} 2026$/);
    expect(f.filas.map((x) => x.premio)).toEqual(["Premio 1", "Sorteo"]);
    expect(f.tituloDeMuchos).toBeUndefined();
  });

  it("un evento: con un premio por lugar, cada persona va con el suyo, en el orden en que salieron", () => {
    const de3 = { ...sorteoGrande(1, 3), prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo" };
    const con3 = { ...de3, ganadores: de3.names.slice(0, 3) }, [a, b, c] = con3.ganadores;
    const f = fotoDeEvento("es", "Meetup", [con3]);
    expect(f.filas.map((x) => [x.nombre, x.premio])).toEqual([[c, "Termo"], [b, "Polera"], [a, "Bici"]]);
    expect(f.filas.map((x) => x.quienes?.map((q) => q.premio))).toEqual([["Termo"], ["Polera"], ["Bici"]]);
    // Si no entran todos, un renglón por sorteo, y cada quien igual levanta lo suyo.
    const muchos = fotoDeEvento("es", "Meetup", [con3, ...Array.from({ length: 12 }, (_, i) => sorteoGrande(i + 2, 3))]);
    expect(muchos.filas[0]?.premio).toBe("Termo, Polera y Bici");
    expect(muchos.filas[0]?.quienes?.map((q) => q.premio)).toEqual(["Termo", "Polera", "Bici"]);
  });

  it("un evento con un renglón por sorteo: cada nombre queda en el lugar de su premio, y también quien lo levanta", () => {
    const de2 = { ...sorteoGrande(1, 3), prize: "1.er premio: Bicicleta, 2.º premio: Termo", ganadores: ["Ana Quispe", "Beto Mamani"], names: ["Ana Quispe", "Beto Mamani", "Nora Paz"] };
    // Los dos casos en que sale ese renglón: el evento tiene más premios de los que entran, y la foto no llega a mostrar a todos.
    const muchos = fotoDeEvento("es", "Meetup", [de2, ...Array.from({ length: 12 }, (_, i) => sorteoGrande(i + 2, 3))]).filas[0], reserva = fotoDeEvento("es", "Meetup", [de2]).porSorteo?.[0];
    for (const fila of [muchos, reserva]) {
      expect(fila).toMatchObject({ nombre: "Beto Mamani y Ana Quispe", premio: "Termo y Bicicleta" });
      expect(fila?.quienes?.map((q) => [q.nombre, q.premio])).toEqual([["Beto Mamani", "Termo"], ["Ana Quispe", "Bicicleta"]]);
    }
    expect(fotoDeEvento("en", "Meetup", [de2]).porSorteo?.[0]).toMatchObject({ nombre: "Beto Mamani and Ana Quispe", premio: "Termo and Bicicleta" });
    // Con el mismo premio para los dos no hay nada que emparejar: van como siempre.
    expect(fotoDeEvento("es", "Meetup", [{ ...de2, prize: "Polera" }]).filas[0]?.nombre).toBe("Ana Quispe y Beto Mamani");
  });

  it("con cuatro premios distintos se dibuja a quienes tienen los tres primeros lugares, y el mayor nunca falta", () => {
    const names = ["Ana", "Beto", "Nora", "Zoe", "Ema"], de4 = { ...sorteoGrande(1, 5), names, ganadores: names.slice(0, 4), prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo, 4.º premio: Taza" };
    expect(fotoDeEvento("es", "Meetup", [de4]).porSorteo?.[0]?.quienes?.map((q) => [q.nombre, q.premio])).toEqual([["Nora", "Termo"], ["Beto", "Polera"], ["Ana", "Bici"]]);
  });

  it("un evento: dos personas distintas nunca quedan escritas igual, cada una en su renglón y también en otro sorteo", () => {
    const base = sorteoGrande(1, 3), names = ["María José Gutiérrez Paz", "María Elena Gutiérrez Rojas", "Juan Carlos Condori Quispe"];
    const de3 = { ...base, names, ganadores: names, prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo" };
    const breves = (s: SorteoDelEvento[]): (readonly string[])[] => fotoDeEvento("es", "Meetup", s).filas.map((x) => x.breves);
    expect(breves([de3])).toEqual([["Juan Condori"], [], []]);
    // Sin otra que se escriba igual, sí se acorta.
    const de2 = { ...de3, ganadores: [names[0] as string, names[2] as string], prize: "1.er premio: Bici, 2.º premio: Polera" };
    expect(breves([de2])).toEqual([["Juan Condori"], ["María Gutiérrez"]]);
    expect(breves([de2, { ...sorteoGrande(2, 3), names, ganadores: [names[1] as string] }]).slice(0, 2)).toEqual([["Juan Condori"], []]);
  });

  it("un evento con un renglón por sorteo: dos personas distintas de dos sorteos tampoco quedan escritas igual, y la cuenta de quien se repite sigue", () => {
    const names = ["Ana Quispe Mamani", "Bruno Choque Condori", "Ana Quispe Flores", "Carla Rojas Vargas"], [mamani, bruno, flores, carla] = names as [string, string, string, string];
    const uno = { ...sorteoGrande(1, 3), names, ganadores: [mamani, bruno], prize: "Bici" }, otro = { ...sorteoGrande(2, 3), names, ganadores: [flores, carla], prize: "Termo" };
    expect(fotoDeEvento("es", "Meetup", [uno, otro]).filas.map((x) => x.breves[0])).toEqual(["Ana Quispe Mamani y Bruno Choque", "Ana Quispe Flores y Carla Rojas"]);
    // Sin la otra Ana, sí se acorta.
    expect(fotoDeEvento("es", "Meetup", [uno]).filas[0]?.breves[0]).toBe("Ana Quispe y Bruno Choque");
    const deVarias = { ...uno, names: names.flatMap((n) => [`${n} (1/2)`, `${n} (2/2)`]), ganadores: [`${mamani} (1/2)`, `${bruno} (1/2)`, `${mamani} (2/2)`] };
    expect(fotoDeEvento("es", "Meetup", [deVarias]).filas[0]).toMatchObject({ nombre: `${mamani} (2 veces) y ${bruno}`, breves: ["Ana Quispe (2 veces) y Bruno Choque", "2 personas"] });
  });

  /** Ana ganó el primer premio y el tercero, y Beto, el segundo. */
  const conRepetida = { ...sorteoGrande(1, 3), names: ["Ana (1/2)", "Ana (2/2)", "Beto (1/2)", "Beto (2/2)"], ganadores: ["Ana (1/2)", "Beto (1/2)", "Ana (2/2)"], prize: "1.er premio: Bici, 2.º premio: Libro, 3.er premio: Termo" };

  it("un evento: quien ganó dos premios levanta el de su lugar más alto, y cada renglón sigue diciendo el suyo", () => {
    const filas = fotoDeEvento("es", "Meetup", [conRepetida]).filas;
    expect(filas.map((x) => [x.nombre, x.premio])).toEqual([["Ana", "Termo"], ["Beto", "Libro"], ["Ana", "Bici"]]);
    expect(filas.map((x) => x.quienes?.map((q) => q.premio))).toEqual([["Bici"], ["Libro"], ["Bici"]]);
    // El dibujo de adelante es el del renglón, y los dólares digitales, su moneda.
    expect(filas.map((x) => x.icono)).toEqual(["Termo", undefined, undefined]);
    expect(fotoDeEvento("es", "Meetup", [{ ...conRepetida, prize: "1.er premio: Bici, 2.º premio: Libro, 3.er premio: 20 dólares digitales" }]).filas[0]?.icono).toBe("USDC");
  });

  it("un evento con un renglón por sorteo: si alguien ganó dos premios, dice cuántas personas en vez de dos nombres frente a tres premios", () => {
    const fila = fotoDeEvento("es", "Meetup", [conRepetida]).porSorteo?.[0];
    expect(fila).toMatchObject({ nombre: "2 personas", breves: [], premio: "Termo, Libro y Bici" });
    expect(fila?.quienes?.map((q) => [q.nombre, q.premio])).toEqual([["Ana", "Bici"], ["Beto", "Libro"]]);
    // Una sola persona con los dos premios no se confunde con nadie: va con su nombre.
    const sola = { ...conRepetida, ganadores: ["Ana (1/2)", "Ana (2/2)"], prize: "1.er premio: Bici, 2.º premio: Libro" };
    expect(fotoDeEvento("es", "Meetup", [sola]).porSorteo?.[0]?.nombre).toBe("Ana (2 veces)");
  });

  it("un evento: los sorteos van en el orden en que salieron, no en el que se sumaron", () => {
    const f = fotoDeEvento("es", "Meetup", [{ ...sorteoGrande(2, 3), id: "753" }, { ...sorteoGrande(1, 3), id: "750" }]);
    expect(f.filas.map((x) => x.premio)).toEqual(["Premio 1", "Premio 2"]);
  });

  it("un evento: si no entran los dos ganadores de un sorteo, la foto dice cuántos ganaron, nunca una lista cortada", () => {
    const de2 = { ...sorteoGrande(1, 3), ganadores: ["Elena Condori", "Sofía Aguilar"] };
    expect(fotoDeEvento("es", "Meetup", [de2]).filas[0]).toMatchObject({ nombre: "Elena Condori y Sofía Aguilar", breves: ["2 personas"] });
    expect(fotoDeEvento("en", "Meetup", [de2]).filas[0]?.breves).toEqual(["2 people"]);
    const largos = { ...de2, ganadores: ["María José Gutiérrez Paz", "Beto Mamani"] };
    expect(fotoDeEvento("es", "Meetup", [largos]).filas[0]?.breves).toEqual(["María Gutiérrez y Beto Mamani", "2 personas"]);
  });

  it("un evento: un sorteo con tres ganadores o más dice cuántos, sin comas y en los dos idiomas igual", () => {
    const de3 = { ...sorteoGrande(1, 4), ganadores: ["Elena Condori", "Sofía Aguilar", "Pablo Gutiérrez"] };
    // Debajo del rótulo Ganaron: cuántas personas, sin repetir que ganaron.
    expect(fotoDeEvento("es", "Meetup", [de3])).toMatchObject({ rotulo: "Ganaron", filas: [{ nombre: "3 personas", breves: [] }] });
    expect(fotoDeEvento("en", "Meetup", [de3])).toMatchObject({ rotulo: "Winners", filas: [{ nombre: "3 people", breves: [] }] });
    expect(fotoDeEvento("es", "Meetup", [de3]).mas).toBe("y {n} sorteos más");
  });

  it("un evento: un orden de turnos no lista a nadie en la foto, dice cuántas personas hay", () => {
    const grande = sorteoGrande(1, 3);
    const turnos = { ...grande, prize: "Turnos de limpieza", ganadores: [...grande.names] };
    const es = fotoDeEvento("es", "Meetup", [turnos]);
    expect(es.filas[0]).toMatchObject({ nombre: "3 personas", breves: [] });
    // En un orden de turnos nadie ganó: sin el rótulo.
    expect(es.rotulo).toBeUndefined();
    expect(fotoDeEvento("en", "Meetup", [turnos]).filas[0]?.nombre).toBe("3 people");
    // Un sorteo común en el que ganan los tres dice cuántos ganaron: el rótulo Ganaron y cuántas personas.
    expect(fotoDeEvento("es", "Meetup", [{ ...turnos, prize: "Polera" }])).toMatchObject({ rotulo: "Ganaron", filas: [{ nombre: "3 personas" }] });
    // Con un orden de turnos y un sorteo común, el rótulo va: hay quien ganó.
    expect(fotoDeEvento("es", "Meetup", [turnos, sorteoGrande(2, 3)]).rotulo).toBe("Ganaron");
  });

  it("un evento dice que son quienes ganaron, aunque la foto llegue sola: Ganó con una persona, Ganaron con más", () => {
    expect(fotoDeEvento("es", "Meetup", [sorteoGrande(1, 3)]).rotulo).toBe("Ganó");
    expect(fotoDeEvento("en", "Meetup", [sorteoGrande(1, 3)]).rotulo).toBe("Winner");
    const dos = { ...sorteoGrande(1, 4), ganadores: ["Elena Condori", "Sofía Aguilar"] };
    expect(fotoDeEvento("es", "Meetup", [dos]).rotulo).toBe("Ganaron");
    expect(fotoDeEvento("es", "Meetup", [sorteoGrande(1, 3), sorteoGrande(2, 3)]).rotulo).toBe("Ganaron");
    expect(fotoDeEvento("en", "Meetup", [sorteoGrande(1, 3), sorteoGrande(2, 3)]).rotulo).toBe("Winners");
  });
});

describe("cuántos nombres muestra el enlace a quien lo abre", () => {
  it("cuenta los nombres, y no las cuentas ni los códigos de una campaña, que no dicen quién es nadie", () => {
    expect(nombresALaVista(["Ana Quispe", "Beto Mamani", "Mesa 4"])).toBe(3);
    expect(nombresALaVista(["G".padEnd(56, "A"), "G".padEnd(56, "B")])).toBe(0);
    expect(nombresALaVista([lineaDePrueba(1), lineaDePrueba(2)])).toBe(0);
  });

  it("con varias participaciones por persona cuenta personas, no renglones", () => {
    const reparto = ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto (1/1)", "Nora (1/2)", "Nora (2/2)"];
    expect(nombresALaVista(reparto)).toBe(3);
  });

  it("un evento cuenta a cada persona una vez, aunque esté en varios sorteos", async () => {
    const uno = sorteoGrande(1, 3);
    expect((await prepararEvento("Meetup", [uno, { ...uno, prize: "Otro" }], "es", { base: BASE, corto: false })).nombres).toBe(3);
  }, LENTA);
});

describe("lo que se comparte de un sorteo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    olvidarMemoria();
  });
  const names = ["Ana Quispe", "Beto Mamani", "Carla Choque"];
  const largo = async (premio = "Polera"): Promise<string> =>
    `${BASE}/verificar.html#${await encodeFragment({ v: PROOF_VERSION, names, round: 32_000_001, prize: premio, signature: "ab".repeat(48), sealedAt: 1_792_500_000 })}`;
  const datos = async (): Promise<Parameters<typeof prepararSorteo>[0]> => ({ enlace: await largo(), ganadores: ["Ana Quispe"], total: 3, premio: "Polera", numero: "278", red: "mainnet" });

  it("con el enlace corto: va en el mensaje, en el QR y en Copiar enlace, y dice cuántos nombres muestra", async () => {
    conServicio("bien");
    const r = await prepararSorteo(await datos(), "es");
    expect(r.enlace).toMatch(/^https:\/\/tinkazo\.app\/c\//);
    expect(r).toMatchObject({ mensaje: `Ganó Ana Quispe\n${r.enlace}`, conQr: true, nombres: 3, archivo: "tinkazo-sorteo-278" });
  });

  it("si el servicio no contesta, o si no se pide el corto, el largo", async () => {
    const s = conServicio("caido");
    const d = await datos();
    expect((await prepararSorteo(d, "es")).enlace).toBe(d.enlace);
    expect((await prepararSorteo(d, "es", { corto: false })).enlace).toBe(d.enlace);
    expect(s.posts()).toBe(0);
  });

  it("el de una campaña nombra a la empresa y lleva su premio en el idioma de la página. Si no contesta, sale sin ella", async () => {
    const empresa = { nombre: "Café del Centro", color: null, logo: null };
    const r = await prepararSorteo(await datos(), "en", { corto: false, campana: async () => ({ empresa, premio: "40 digital dollars" }) });
    expect(r.mensaje).toMatch(/^Café del Centro: Ana Quispe won\n/);
    expect(r.foto).toMatchObject({ empresa, premio: "40 digital dollars" });
    expect((await prepararSorteo(await datos(), "es", { corto: false, campana: () => Promise.reject(new Error("sin red")) })).mensaje).toMatch(/^Ganó Ana Quispe\n/);
  });

  it("sin sello va el enlace y la foto sin QR. Un orden de turnos no avisa de la lista, y sin sello va sin enlace", async () => {
    const d = await datos();
    expect(await prepararSorteo({ ...d, sinSello: true }, "es", { corto: false })).toMatchObject({ enlace: d.enlace, conQr: false, nombres: 3 });
    const turnos = { ...d, ganadores: names, premio: "Turnos" };
    expect(await prepararSorteo(turnos, "es", { corto: false })).toMatchObject({ enlace: d.enlace, conQr: true, nombres: 0 });
    expect(await prepararSorteo({ ...turnos, sinSello: true }, "es", { corto: false })).toMatchObject({ enlace: "", conQr: false, nombres: 0 });
  });

  it("un Amigo secreto nunca lleva el reparto: ni el orden en el mensaje, ni el enlace, ni el QR", async () => {
    const d = await datos();
    const l = await prepararSorteo({ ...d, ganadores: [...names].reverse(), premio: "Amigo secreto" }, "es", { corto: false });
    expect(l).toMatchObject({ enlace: "", conQr: false, nombres: 0, mensaje: "Ya salió el amigo secreto: cada quien recibe su enlace y no se lo muestra a nadie" });
    expect(l.foto.filas.map((x) => x.nombre)).toEqual([...names].sort((a, b) => a.localeCompare(b, "es")));
  });

  it("los suplentes se dicen aparte, después de quienes ganaron y antes del enlace, en los dos idiomas", async () => {
    const d = { ...(await datos()), ganadores: ["Ana Quispe", "Beto Mamani"], suplentes: ["Carla Choque"] };
    expect((await prepararSorteo(d, "es", { corto: false })).mensaje).toBe(`Ganaron Ana Quispe y Beto Mamani. Suplente: Carla Choque.\n${d.enlace}`);
    const dos = { ...d, ganadores: ["Ana Quispe"], suplentes: ["Beto Mamani", "Carla Choque"] };
    expect((await prepararSorteo(dos, "en", { corto: false })).mensaje).toBe(`Ana Quispe won. Alternates: Beto Mamani and Carla Choque.\n${d.enlace}`);
    // Con más de tres, cuántos son, como con quienes ganaron.
    const muchos = { ...dos, suplentes: ["Beto Mamani", "Carla Choque", "Dani Flores", "Eva Luna"] };
    expect((await prepararSorteo(muchos, "es", { corto: false })).mensaje).toBe(`Ganó Ana Quispe. 4 suplentes.\n${d.enlace}`);
    expect((await prepararSorteo(muchos, "en", { corto: false })).mensaje).toBe(`Ana Quispe won. 4 alternates.\n${d.enlace}`);
    const { suplentes: _sin, ...sinSuplentes } = d;
    expect((await prepararSorteo(sinSuplentes, "es", { corto: false })).mensaje).toBe(`Ganaron Ana Quispe y Beto Mamani\n${d.enlace}`);
  });

  it("un enlace que no trae un comprobante no muestra ninguna lista", async () => {
    expect((await prepararSorteo({ ...(await datos()), enlace: "https://api.drand.sh/public/1" }, "es", { corto: false })).nombres).toBe(0);
  });
});

/** Los textos de la página del enlace corto (c.html). */
const DE_C = ["cTitulo", "cDesc", "cKicker", "cAbriendo", "cAbriendoB", "cRedT", "cRedB", "cNoExisteT", "cNoExisteB", "cRotoT", "cRotoB", "cOtraVez", "cPortada"];

describe("textos nuevos de compartir y de eventos", () => {
  const codigo = ["src/ui/compartir.ts", "src/ui/pantalla-compartir.ts", "src/modos/mensajes.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
  const usadas = [...codigo.matchAll(/cad\(\s*\w+,\s*"(\w+)"\s*\)/g)].map((m) => m[1] as string);
  const marcas = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();

  it("cada clave que pide lo que se comparte existe en español y en inglés", () => {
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
    const claves = Object.keys(T.es).filter((k) => /^(cmp|msg[A-Z]|evn|foto)/.test(k) || DE_C.includes(k) || k === "vCompartir");
    expect(claves.length).toBeGreaterThan(50);
    const distintas = claves.filter((k) => JSON.stringify(marcas(String(T.es[k]))) !== JSON.stringify(marcas(String(T.en[k]))));
    expect(distintas).toEqual([]);
  });

  it("ningún texto nuevo para la sala dice rifa, boleto, lotería, hash ni cifrado", () => {
    const claves = Object.keys(T.es).filter((k) => /^(cmp|msg[A-Z]|evn|foto)/.test(k) || DE_C.includes(k));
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
    expect(T.en.cDesc).toBe("Open it to see the result and check it yourself, from your phone.");
    expect(T.en.cAbriendoB).toBe("In a moment you'll see the result and check it yourself.");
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

  it.each(["histWhy", "cfG5b", "tmCortoB", "sgLimitCorto", "clasePrivB"])(
    "%s dice a quién pedirle que lo borre, en los dos idiomas",
    (clave) => {
      expect(T.es[clave]).toContain("hola@tinkazo.app");
      expect(T.en[clave]).toContain("hola@tinkazo.app");
    },
  );
});
