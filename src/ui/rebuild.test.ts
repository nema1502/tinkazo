import { describe, expect, it, vi } from "vitest";
import { MARCA_DE_ANTES, quitarNumeracion } from "./csv";
import { motivoTexto, nombresParaMostrar, rearmar } from "./rebuild";
import { textosDeRearmar } from "./rebuild-textos";
import { comasPorJuntar } from "../comas";
import { ajustarAlTope, repartir } from "../participaciones";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/drand";
import { decodeProof } from "../protocol/proof";
import { network } from "../stellar/config";
import type { Entry } from "./history";
import { leerLista, separarPersonas } from "./lista-pegada";
import { buildList, initialState } from "./quienes-entran";

// Rearmar arma la lista de una planilla como la ventana de importar (`importer.ts`). Esa ventana dibuja las caras con
// `avatar`, de un módulo que lee la dirección de la página al cargarse, y acá no hay página.
vi.mock("../state", () => ({ avatar: () => "" }));

const LISTA = "María Quispe\nJorge Mamani\nLucía Flores";
const BASE = "https://tinkazo.app";

/** Una planilla como la de Luma: todos los inscritos, con el estado y la hora de entrada de los que fueron. */
const LUMA =
  "name,email,approval_status,checked_in_at\n" +
  "María Quispe,maria@example.org,approved,2026-12-01T19:05:00Z\n" +
  "Jorge Mamani,jorge@example.org,approved,2026-12-01T19:10:00Z\n" +
  "Ana Vargas,ana@example.org,approved,\n" +
  "Lucía Flores,lucia@example.org,approved,2026-12-01T19:20:00Z\n" +
  "Diego Rojas,diego@example.org,declined,";

const fila = (over: Partial<Entry> = {}): Entry => ({
  id: "7",
  organizer: "GBZ3H2GDQV73TUPY4DFGQYPUXWUUPVJHP77VXSRF6N5P66DWPDR35KWW",
  listHash: bytesToHex(listHash(canonicalList(LISTA))),
  count: 3,
  numWinners: 1,
  round: 32_430_533,
  sealedAt: 1_789_957_797,
  prize: "Un libro",
  fromChain: true,
  ...over,
});

describe("rearmar el comprobante", () => {
  it("con la lista de verdad devuelve un comprobante que se puede abrir", async () => {
    const r = await rearmar(fila(), LISTA, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.url.startsWith(`${BASE}/verificar.html#`)).toBe(true);
    const proof = await decodeProof(r.url.slice(r.url.indexOf("#")));
    expect(proof.names).toEqual(canonicalList(LISTA));
    expect(proof.round).toBe(32_430_533);
    expect(proof.prize).toBe("Un libro");
    expect(proof.id).toBe("7");
  });

  it("con otra lista del mismo tamaño no arma nada: la huella no coincide", async () => {
    const r = await rearmar(fila(), "María Quispe\nJorge Mamani\nAna Vargas", BASE);
    expect(r).toEqual({ ok: false, motivo: "huella" });
  });

  it("un nombre de más se avisa como lo que es, y dice cuántos había", async () => {
    const r = await rearmar(fila(), `${LISTA}\nDiego Rojas`, BASE);
    expect(r).toEqual({ ok: false, motivo: "cantidad", cuantos: 4 });
  });

  it("el orden importa: es la lista canónica, no un conjunto", async () => {
    const r = await rearmar(fila(), "Jorge Mamani\nMaría Quispe\nLucía Flores", BASE);
    expect(r).toEqual({ ok: false, motivo: "huella" });
  });

  it("con la planilla de siempre, de apellido, coma y nombre, encuentra la lista que se selló sin las comas", async () => {
    const sellada = ["Mamani Quispe Juan", "Mamani Quispe Rosa"];
    const r = await rearmar(fila({ listHash: bytesToHex(listHash(sellada)), count: 2 }), "Mamani Quispe, Juan\nMamani Quispe, Rosa", BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(sellada);
  });

  it("con la misma planilla, si quien selló dijo que no iban juntos, también la encuentra", async () => {
    const texto = "Ana Quispe, Entregado\nBeto Rojas, Listo";
    const r = await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(texto))), count: 2 }), texto, BASE);
    expect(r.ok).toBe(true);
  });

  it("si a unos renglones se les dijo que sí y a otros que no, también la encuentra", async () => {
    const texto = "Mamani Quispe, Juan\nMamani Quispe, Rosa\nAna Quispe, Entregado\nBeto Rojas, Listo";
    const sellada = canonicalList("Mamani Quispe Juan\nMamani Quispe Rosa\nAna Quispe, Entregado\nBeto Rojas, Listo");
    const r = await rearmar(fila({ listHash: bytesToHex(listHash(sellada)), count: sellada.length }), texto, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(sellada);
  });

  it("las líneas vacías y los espacios de más no rompen nada", async () => {
    const r = await rearmar(fila(), `  María Quispe  \n\nJorge Mamani\n  Lucía Flores\n\n`, BASE);
    expect(r.ok).toBe(true);
  });
});

describe("rearmar el comprobante con un archivo elegido", () => {
  it("un CSV con encabezado y una columna de nombres coincide con lo sellado", async () => {
    const csv = "Nombre\nMaría Quispe\nJorge Mamani\nLucía Flores";
    const r = await rearmar(fila(), csv, BASE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(canonicalList(LISTA));
  });

  it("un CSV de tres columnas con el nombre en la segunda coincide con lo sellado", async () => {
    const csv =
      "Correo,Nombre,Estado\n" +
      "ana@example.org,María Quispe,ok\n" +
      "jorge@example.org,Jorge Mamani,ok\n" +
      "lucia@example.org,Lucía Flores,ok";
    const r = await rearmar(fila(), csv, BASE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(canonicalList(LISTA));
  });

  it("una lista numerada de WhatsApp coincide con lo sellado", async () => {
    const wa = "1. María Quispe\n2. Jorge Mamani\n3. Lucía Flores";
    const r = await rearmar(fila(), wa, BASE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(canonicalList(LISTA));
  });

  it("pegado, el mismo CSV con encabezado coincide: la herramienta también le saca el encabezado a lo pegado", async () => {
    const csv = "Nombre\nMaría Quispe\nJorge Mamani\nLucía Flores";
    const r = await rearmar(fila(), csv, BASE);
    expect(r.ok).toBe(true);
  });

  it("pegada, una lista numerada de WhatsApp coincide: pasa por la misma limpieza que lo pegado en la herramienta", async () => {
    const r = await rearmar(fila(), "1. María Quispe\n2. Jorge Mamani\n3. Lucía Flores", BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(canonicalList(LISTA));
  });
});

describe("rearmar con lo que se pegó sin acomodar", () => {
  const CHAT = "[10:21, 24/12/2026] María Quispe: yo quiero\n[10:22, 24/12/2026] Jorge Mamani: yo\n[10:23, 24/12/2026] Lucía Flores: anotame";
  it.each([
    ["los nombres en un renglón", "María Quispe, Jorge Mamani y Lucía Flores"],
    ["un chat", CHAT],
    ["el texto de una página", `Leer más\n${LISTA}\nhttps://example.org`],
    ["lo que se separó con un toque", "María Quispe, Jorge Mamani\nLucía Flores"],
    ["un texto de una página con el apellido detrás de la coma", "Leer más\nMaría, Quispe\nJorge, Mamani\nLucía Flores"],
    ["un texto de una página con varias personas en un renglón", "Leer más\nMaría Quispe, Jorge Mamani\nLucía Flores"],
    ["una persona en cada columna", "María Quispe;Jorge Mamani\nLucía Flores;"],
    ["el rótulo en el mismo renglón", "Participantes María Quispe, Jorge Mamani\nLucía Flores"],
    ["un saludo con los nombres al lado", "Buenas, anoten a María Quispe, Jorge Mamani\nLucía Flores"],
    ["los nombres con su dirección", "\"María Quispe\" <maria@example.org>, Jorge Mamani <jorge@example.org>\nLucía Flores"],
    ["los apellidos numerados", "1. María, Quispe\n2. Jorge, Mamani\n3. Lucía, Flores"],
    ["un texto en minúsculas con el arreglo prendido", "Leer más\nmaría quispe\njorge mamani\nlucía flores"],
  ])("%s coincide con lo sellado, pegado o en un archivo", async (_que, texto) => {
    expect((await rearmar(fila(), texto, BASE)).ok).toBe(true);
    expect((await rearmar(fila(), texto, BASE, true)).ok).toBe(true);
  });

  it.each<[string, string, string[]]>([
    ["con título y «(yo)», que al pegar se lee dos veces", "Participantes: Ana Paz (yo), Beto Luna, Carla Roca", ["Ana Paz", "Beto Luna", "Carla Roca"]],
    ["con título y «(yo)», elegida de un archivo", "Participantes: Ana Paz (yo), Beto Luna, Carla Roca", ["Ana Paz (yo)", "Beto Luna", "Carla Roca"]],
    ["dos con su dato en un renglón, debajo de lo que parecía un encabezado", "Ana Paz, Ventas; Beto Luna, 5to", ["Ana Paz", "Beto Luna"]],
    ["un renglón con «y» debajo de su título, separado con un toque", "Lista para el sorteo:\nRojas y Beto y Juan", ["Rojas", "Beto", "Juan"]],
  ])("%s", async (_que, texto, nombres) => {
    expect((await rearmar(fila({ listHash: bytesToHex(listHash(nombres)), count: nombres.length }), texto, BASE)).ok).toBe(true);
  });

  it("de unos equipos con su gente se encuentra lo sellado, sean las personas o los equipos", async () => {
    const texto = "Los Tigres: Ana Paz, Beto Luna\nLos Pumas: Carla Roca, Dani Flores";
    for (const nombres of [["Ana Paz", "Beto Luna", "Carla Roca", "Dani Flores"], ["Los Tigres", "Los Pumas"]]) {
      expect((await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))), count: nombres.length }), texto, BASE)).ok, nombres.join()).toBe(true);
    }
  });

  it("si se sumó lo que había quedado aparte, también la encuentra", async () => {
    const nombres = [...canonicalList(LISTA), "+591 700 12345"];
    const r = await rearmar(fila({ listHash: bytesToHex(listHash(nombres)), count: 4 }), `${CHAT}\n[10:24, 24/12/2026] +591 700 12345: yo`, BASE);
    expect(r.ok).toBe(true);
    // Con Sumar el teléfono entra él, y la lista de premios sigue aparte.
    const conPremios = await rearmar(fila({ listHash: bytesToHex(listHash(nombres)), count: 4 }), `${CHAT}\n[10:24, 24/12/2026] +591 700 12345: Premios:\n1. Licuadora\n2. Plancha`, BASE);
    expect(conPremios.ok).toBe(true);
  });

  it("si se marcó a mano solo uno de los apartados, o se destildó a alguien, también la encuentra", async () => {
    const texto = `${CHAT}\n[10:24, 24/12/2026] Dani: ganaron ayer\nAna Paz\nCarla Roca`;
    const sellada = (nombres: string[]): Entry => fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))), count: nombres.length });
    const propuestos = [...LISTA.split("\n"), "Dani"];
    expect((await rearmar(sellada([...propuestos, "Ana Paz"]), texto, BASE)).ok).toBe(true);
    expect((await rearmar(sellada([...propuestos, "Carla Roca"]), texto, BASE)).ok).toBe(true);
    expect((await rearmar(sellada(propuestos.slice(1)), texto, BASE)).ok).toBe(true);
  });

  describe("si en la ventana se tocó a alguien y después se respondió por las comas", () => {
    const sellada = (nombres: string[]): Entry => fila({ listHash: bytesToHex(listHash(nombres)), count: nombres.length });
    const PREMIOS = "Participantes:\nQuispe, María\nMamani, Jorge\nCarla Roca\nPremios:\nLicuadora\nWayra";
    it("se marcó a un apartado", async () => {
      expect([...(leerLista(PREMIOS).tabla?.aparte?.values() ?? [])]).toContain("otraLista");
      for (const nombres of [
        ["Quispe María", "Mamani Jorge", "Carla Roca", "Wayra"],
        ["Quispe", "Mamani", "Carla Roca", "Wayra"],
        ["Quispe", "María", "Mamani", "Jorge", "Carla Roca", "Wayra"],
        // Que sí a un renglón y que no al otro.
        ["Quispe María", "Mamani", "Carla Roca", "Wayra"],
      ]) expect((await rearmar(sellada(nombres), PREMIOS, BASE)).ok, nombres.join()).toBe(true);
    });
    it("se destildó a uno de los propuestos", async () => {
      for (const nombres of [["Quispe María", "Mamani Jorge"], ["Quispe", "Mamani"], ["Quispe", "María", "Mamani", "Jorge"]]) expect((await rearmar(sellada(nombres), PREMIOS, BASE)).ok, nombres.join()).toBe(true);
    });
    it("con el toque que suma a quienes escribieron, aunque sean muchos", async () => {
      const autores = "Ana Paz,Beto Luna,Dani Flores,Eva Vega,Fito Soria,Gabi Rojas,Hugo Paz,Inés Luna,Juan Roca,Karen Vega,Luis Soria,Mario Rojas".split(",");
      const texto = [`[10:00, 24/12/2026] ${autores[0]}: Participantes:\n1. Quispe, María\n2. Mamani, Jorge\n3. Choque, Lucía`, ...autores.slice(1).map((a, i) => `[10:${10 + i}, 24/12/2026] ${a}: jajaja`)].join("\n");
      expect([...(leerLista(texto).tabla?.aparte?.values() ?? [])]).toEqual(autores.map(() => "autor"));
      expect((await rearmar(sellada(["Quispe María", "Mamani Jorge", "Choque Lucía", ...autores]), texto, BASE)).ok).toBe(true);
    });
    describe("con mil personas con coma", () => {
      const mil = Array.from({ length: 1000 }, (_, i) => ["Mamani", "Quispe", "Choque", "Rojas"][i % 4] + " Q" + [...String(i)].map((c) => "abcdefghij"[Number(c)]).join("") + ", " + ["Ana", "Beto", "Carla", "Dani"][i % 4]);
      const texto = `Hola a todos, les paso la lista\n${mil.join("\n")}\nhttps://example.org/x`, juntas = mil.map((r) => r.replace(",", ""));
      it("si es otra lista contesta en segundos, y no dice que es otra sin haberlo probado todo", async () => {
        const desde = performance.now();
        expect(await rearmar(sellada(["Otra Persona", ...juntas.slice(1)]), texto, BASE)).toEqual({ ok: false, motivo: "sinComprobar" });
        expect(performance.now() - desde).toBeLessThan(12_000);
      });
      it("si se destildó a una sola se encuentra, con sí y con no a la coma", async () => {
        for (const n of [0, 997]) for (const nombres of [juntas, mil.map((r) => r.split(",")[0] ?? "")]) expect((await rearmar(sellada(nombres.filter((_, i) => i !== n)), texto, BASE)).ok).toBe(true);
      });
    });
    it("con otra lista sigue diciendo cuántos nombres trae", async () => {
      expect(await rearmar(fila({ count: 12 }), PREMIOS, BASE)).toMatchObject({ ok: false, motivo: "cantidad" });
    });
  });

  it("con muchos apartados también encuentra a los dos que se marcaron", async () => {
    const texto = `${CHAT}\n[10:24, 24/12/2026] Dani: ganaron ayer\n${"ABCDEFGHIJKL".split("").map((l) => `Ana ${l}${l.toLowerCase()}`).join("\n")}`;
    const nombres = [...LISTA.split("\n"), "Dani", "Ana Aa", "Ana Cc"];
    expect((await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))), count: nombres.length }), texto, BASE)).ok).toBe(true);
  });

  describe("lo que se selló desde la ventana, tocando a uno o a dos y respondiendo lo que pregunta el cuadro", () => {
    const sellada = (nombres: string[]): Entry => fila({ listHash: bytesToHex(listHash(nombres)), count: nombres.length });
    it.each<[string, string, string[]]>([
      ["destildada una y separadas las comas", "Lista de la rifa:\nEva, Eva\nMamani, Eva 4\nJuan, María, Eva\nGracias a todos", ["Mamani", "Eva 4", "Juan", "María", "Eva"]],
      ["con un enlace que nadie marcó", "Hola a todos, les paso la lista\nMaría Choque x2\nJosé y José\nJosé, Carla, María\nRojas, María 3\nhttps://example.org/x", ["José y José", "José", "Carla", "María", "Rojas"]],
      ["separadas, con quienes ya estaban en su renglón", "Leer más\nAna Paz, Beto Luna, Carla Roca\nAna Paz\nBeto Luna\nDani Soria", ["Ana Paz", "Beto Luna", "Carla Roca"]],
    ])("%s", async (_que, texto, nombres) => expect((await rearmar(sellada(nombres), texto, BASE)).ok).toBe(true));

    // Cada lista sale de una semilla, y lo que se sella, de las funciones que usan la ventana y el cuadro.
    it.each(Array.from({ length: 20 }, (_, i) => [i]))("al azar, de la semilla %i: nunca dice que es otra", async (semilla) => {
      let x = semilla * 7919 + 17;
      const azar = (n: number): number => (x = (x * 48271) % 2147483647) % n, uno = <T,>(de: readonly T[]): T => de[azar(de.length)] as T;
      const nombre = (): string => uno(["Ana", "Beto", "Eva", "Juan", "María", "José", "Wayra", "Ana Paz", "Beto Luna", "Mamani", "Rojas", "ana paz", "Inti"]);
      const renglon = (): string => uno([nombre, nombre, (): string => `${nombre()}, ${nombre()}`, (): string => `${nombre()}, ${nombre()}, ${nombre()}`, (): string => `${nombre()}, ${1 + azar(4)}`, (): string => `${nombre()} y ${nombre()}`, (): string => `${nombre()} ${1 + azar(4)}`])();
      for (let vez = 0; vez < 12; vez++) {
        const texto = [uno(["Hola a todos", "Lista para el sorteo:", "Buenas, para el sorteo somos Wayra", "Leer más"]), ...Array.from({ length: 3 + azar(4) }, renglon), uno(["https://example.org/x", "Gracias a todos", ""])].join("\n");
        const { tabla } = leerLista(texto);
        if (!tabla) continue;
        const s = initialState(tabla, ""), nameCol = uno([tabla.suggested, tabla.unida ?? tabla.suggested]), cambian = Array.from({ length: azar(3) }, () => azar(tabla.rows.length));
        const cuadro = buildList(tabla, nameCol, s.picked.map((si, i) => si !== cambian.includes(i)), { fixCase: uno([true, false]), numberDupes: uno([true, false, false]) }).names.join("\n");
        const comas = comasPorJuntar(cuadro).renglones, si = new Set(comas.filter(() => azar(2)));
        for (const sello of [cuadro, comasPorJuntar(cuadro).texto, comasPorJuntar(cuadro, (r) => !si.has(r)).texto, separarPersonas(cuadro), repartir(ajustarAlTope(cuadro)) ?? cuadro]) {
          const nombres = canonicalList(sello);
          if (nombres.length) expect((await rearmar(sellada(nombres), texto, BASE)).ok, `${JSON.stringify(texto)} tocando ${cambian.join()}: ${nombres.join(" / ")}`).toBe(true);
        }
      }
    });
    it("de una planilla donde se destildó a mano, y quedaron tantos como los que fueron, tampoco", async () => {
      const planilla = "name,email,checked_in_at\nAna Paz,a@example.org,1\nBeto Luna,b@example.org,1\nCarla Roca,c@example.org,\nDani Soria,d@example.org,";
      expect((await rearmar(sellada(["Ana Paz", "Carla Roca"]), planilla, BASE, true)).ok).toBe(true);
    });
  });

  it("un sorteo de antes con una lista de turnos, donde la hora perdía sus primeras cifras, también", async () => {
    const texto = "10:30 - Ana Paz\n11:00 - Beto Luna\n12:15 - Carla Roca", deEntonces = ["30 - Ana Paz", "00 - Beto Luna", "15 - Carla Roca"], ahora = texto.split("\n");
    for (const nombres of [deEntonces, ahora]) expect((await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))), count: 3 }), texto, BASE)).ok).toBe(true);
  });

  it("un sorteo de antes que se selló con el título y con los dibujos de cada nombre también, y uno de ahora", async () => {
    const texto = "*Sorteo del barrio* 🎁\n1. Ana Paz 🎉\n2. Beto Luna ✅\n3. Carla Roca", deEntonces = ["*Sorteo del barrio* 🎁", "Ana Paz 🎉", "Beto Luna ✅", "Carla Roca"], ahora = ["Ana Paz", "Beto Luna ✅", "Carla Roca"];
    for (const nombres of [deEntonces, ahora]) expect((await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))), count: nombres.length }), texto, BASE)).ok).toBe(true);
  });

  it("un texto en minúsculas que entró tal cual también", async () => {
    const nombres = ["ana paz", "beto luna"];
    expect((await rearmar(fila({ listHash: bytesToHex(listHash(nombres)), count: 2 }), "Leer más\nana paz\nbeto luna", BASE)).ok).toBe(true);
  });

  it("los renglones de nombres con distinta cantidad, separados con un toque, también", async () => {
    const nombres = ["Ana Paz", "Beto Rojas", "Eva Vega", "Carla", "Dani"];
    expect((await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))), count: 5 }), "Ana Paz, Beto Rojas, Eva Vega\nCarla, Dani", BASE)).ok).toBe(true);
  });
});

describe("rearmar con otra lista", () => {
  it("dice cuántos nombres tiene, también si trae un título y cosas aparte, y enseguida", async () => {
    const gente = Array.from({ length: 400 }, (_, i) => `Persona ${String.fromCharCode(97 + (i % 26))}${i}`);
    const texto = ["Lista para el sorteo", "Hola a todos", ...gente, ...Array.from({ length: 7 }, (_, i) => `https://example.org/${i}`), "Gracias"].join("\n");
    const desde = performance.now(), r = await rearmar(fila({ count: 20 }), texto, BASE);
    expect(r).toMatchObject({ ok: false, motivo: "cantidad" });
    expect(performance.now() - desde).toBeLessThan(5000);
  });

  it("la que se selló sin sacarle las marcas se encuentra igual, con todas o con ninguna", async () => {
    const texto = "1. Ana Paz ✅\n2. Beto Luna ✅\n3. Carla Roca ✅";
    for (const nombres of [["Ana Paz", "Beto Luna", "Carla Roca"], ["Ana Paz ✅", "Beto Luna ✅", "Carla Roca ✅"]]) expect((await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))) }), texto, BASE)).ok).toBe(true);
  });

  it("un sorteo de antes donde entró el título con coma también", async () => {
    for (const nombres of [["Sorteo de Navidad", "Ana Paz", "Beto Luna", "Carla"], ["Ana Paz", "Beto Luna", "Carla"]]) {
      expect((await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(nombres.join("\n")))), count: nombres.length }), "Sorteo de Navidad, 24 de diciembre\nAna Paz\nBeto Luna\nCarla", BASE)).ok).toBe(true);
    }
  });
});

describe("rearmar una lista con varias participaciones por persona", () => {
  /** La fila de un sorteo sellado después de tocar Sí, usarlos con ese texto en el cuadro. */
  const selladaConSi = (cuadro: string): Entry => {
    const lista = canonicalList(repartir(ajustarAlTope(cuadro)) as string);
    return fila({ listHash: bytesToHex(listHash(lista)), count: lista.length });
  };

  it("una planilla Nombre, cuántas sellada con Sí, usarlos se rearma eligiendo el mismo archivo", async () => {
    const entry = selladaConSi("Ana Quispe, 3\nBeto Rojas, 2");
    expect(entry.count).toBe(5);
    const r = await rearmar(entry, "Nombre,Cuántas\nAna Quispe,3\nBeto Rojas,2", BASE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toContain("Ana Quispe (2/3)");
  });

  it("con un número mayor que el máximo por persona, lo corta igual que la herramienta", async () => {
    const entry = selladaConSi("Ana Quispe, 12\nBeto Rojas, 2");
    expect(entry.count).toBe(12);
    const r = await rearmar(entry, "Nombre,Cuántas\nAna Quispe,12\nBeto Rojas,2", BASE, true);
    expect(r.ok).toBe(true);
  });

  it("pegada, la misma lista con sus números también se rearma", async () => {
    const r = await rearmar(selladaConSi("Ana Quispe, 3\nBeto Rojas, 2"), "Ana Quispe, 3\nBeto Rojas, 2", BASE);
    expect(r.ok).toBe(true);
  });

  it("si se dijo que no a usar los números, sigue encontrando la lista de un nombre por persona", async () => {
    const lista = canonicalList("Ana Quispe\nBeto Rojas");
    const entry = fila({ listHash: bytesToHex(listHash(lista)), count: 2 });
    const r = await rearmar(entry, "Nombre,Cuántas\nAna Quispe,3\nBeto Rojas,2", BASE, true);
    expect(r.ok).toBe(true);
  });
});

describe("rearmar con la planilla de un evento", () => {
  /** La fila de un sorteo que se selló con estos nombres. */
  const selladaCon = (nombres: string): Entry => {
    const lista = canonicalList(nombres);
    return fila({ listHash: bytesToHex(listHash(lista)), count: lista.length });
  };

  it("con los que asistieron, como la propone de entrada la ventana de importar, coincide con lo sellado", async () => {
    const r = await rearmar(fila(), LUMA, BASE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(canonicalList(LISTA));
  });

  it("si quien selló eligió a todos los aprobados, también la encuentra", async () => {
    const r = await rearmar(selladaCon("María Quispe\nJorge Mamani\nAna Vargas\nLucía Flores"), LUMA, BASE, true);
    expect(r.ok).toBe(true);
  });

  it("si quien selló apagó el arreglo de mayúsculas, también la encuentra", async () => {
    const minusculas = LUMA.replace("María Quispe", "maría quispe").replace("Jorge Mamani", "jorge mamani");
    const r = await rearmar(selladaCon("maría quispe\njorge mamani\nLucía Flores"), minusculas, BASE, true);
    expect(r.ok).toBe(true);
  });

  it("con otra lista de la misma cantidad avisa que no es la sellada, sin contar los renglones de la planilla", async () => {
    const r = await rearmar(selladaCon("Ana Vargas\nOtra Persona\nLucía Flores"), LUMA, BASE, true);
    expect(r).toEqual({ ok: false, motivo: "huella" });
  });

  it("si en la ventana se dijo que dos con el mismo nombre son personas distintas, también la encuentra", async () => {
    const conDos =
      `${LUMA}\nDiego Rojas,otro@example.org,approved,2026-12-01T19:30:00Z\n` +
      "Diego Rojas,diego2@example.org,approved,2026-12-01T19:31:00Z";
    const r = await rearmar(selladaCon(`${LISTA}\nDiego Rojas\nDiego Rojas (2)`), conDos, BASE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toContain("Diego Rojas (2)");
  });

  it("si se numeraron solo unos repetidos y otros no, también la encuentra", async () => {
    const repetidos =
      "name,email\nAna Vargas,a1@example.org\nAna Vargas,a2@example.org\nLuis Mamani,l1@example.org\nLuis Mamani,l2@example.org\n" +
      "Rosa Choque,r@example.org";
    const r = await rearmar(selladaCon("Ana Vargas\nAna Vargas (2)\nLuis Mamani\nRosa Choque"), repetidos, BASE, true);
    expect(r.ok).toBe(true);
  });

  it("si en la ventana se eligió un filtro de Otro, por el tipo de entrada, también la encuentra", async () => {
    const entradas =
      "name,ticket_name\nMaría Quispe,General\nAna Vargas,VIP\nJorge Mamani,General\nDiego Rojas,VIP\nLucía Flores,General\n" +
      "Rosa Choque,Prensa";
    const r = await rearmar(fila(), entradas, BASE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(canonicalList(LISTA));
  });

  it("el cuadro muestra solo los nombres que se prueban primero, sin los correos de la planilla", () => {
    const mostrado = nombresParaMostrar(LUMA, 3);
    expect(mostrado).toBe(canonicalList(LISTA).join("\n"));
    expect(mostrado).not.toContain("@");
  });

  it("si cada fila empieza con una hora, tampoco muestra los teléfonos ni los correos", () => {
    const filas = ["Ana Paz", "Beto Luna", "Carla Roca"].map((n, i) => `1${i}:30,${n},7001234${i},p${i}@example.org`);
    for (const planilla of [filas.join("\n"), ["Hora,Nombre,Celular,Correo", ...filas].join("\n")]) {
      expect(nombresParaMostrar(planilla, 3)).toBe("Ana Paz\nBeto Luna\nCarla Roca");
    }
  });

  it("con una planilla ancha y grande que no es la sellada, cede el hilo y dice que está buscando antes de avisar", async () => {
    const columnas = Array.from({ length: 15 }, (_, c) => `col_${c}`);
    const filas = Array.from({ length: 300 }, (_, i) => [`Persona ${i}`, ...columnas.slice(1).map((_, c) => `v${(i + c) % 3}`)].join(","));
    const planilla = [["name", ...columnas.slice(1)].join(","), ...filas].join("\n");
    // El reloj avanza solo con cada consulta: la búsqueda cede por tiempo, y así cede siempre igual, sin depender de la máquina.
    let reloj = 0;
    const ahora = vi.spyOn(performance, "now").mockImplementation(() => (reloj += 10));
    try {
      // Una tarea anotada antes de buscar: solo corre si la búsqueda le devuelve el hilo a la página antes de terminar.
      let corrio = false;
      setTimeout(() => {
        corrio = true;
      }, 0);
      const enElAviso: boolean[] = [];
      const r = await rearmar(selladaCon(siete()), planilla, BASE, true, () => enElAviso.push(corrio));
      expect(r.ok).toBe(false);
      // Dijo que está buscando una sola vez, antes de ceder, y cedió antes de terminar.
      expect(enElAviso).toEqual([false]);
      expect(corrio).toBe(true);
    } finally {
      ahora.mockRestore();
    }
  });

  it("si se cancela, deja de buscar en ese momento y no avisa nada", async () => {
    let preguntas = 0;
    const r = await rearmar(selladaCon(siete()), LUMA, BASE, true, undefined, () => ++preguntas >= 3);
    expect(r).toEqual({ ok: false, motivo: "cancelado" });
    expect(preguntas).toBe(3);
  });

  it("con más repetidos de los que se prueban, no dice que la lista es otra: dice que no se pudo comprobar", async () => {
    const nombres = ["Ana Vargas", "Beto Rojas", "Carla Flores", "Diego Mamani", "Eva Choque", "Fito Soria", "Gabi Vega"];
    const planilla = ["name,email", ...nombres.flatMap((n, i) => [`${n},a${i}@example.org`, `${n},b${i}@example.org`])].join("\n");
    // En la ventana se dijo que cuatro de los siete repetidos son personas distintas.
    const sellada = nombres.flatMap((n, i) => (i < 4 ? [n, `${n} (2)`] : [n])).join("\n");
    const r = await rearmar(selladaCon(sellada), planilla, BASE, true);
    expect(r).toEqual({ ok: false, motivo: "sinComprobar" });
  });

  /** Siete nombres que no están en ninguna planilla de las pruebas. */
  const siete = (): string => "Uno Uno\nDos Dos\nTres Tres\nCuatro Cuatro\nCinco Cinco\nSeis Seis\nSiete Siete";

  it("si ninguna forma coincide, el aviso dice los nombres de la más cercana y no los renglones con el encabezado", async () => {
    const siete = "María Quispe\nJorge Mamani\nAna Vargas\nLucía Flores\nDiego Rojas\nRosa Choque\nLuis Condori";
    const r = await rearmar(selladaCon(siete), LUMA, BASE, true);
    // La planilla tiene seis renglones con el encabezado, pero cinco personas.
    expect(r).toEqual({ ok: false, motivo: "cantidad", cuantos: 5 });
  });
});

describe("rearmar lo que se pegó con un título, o de un chat (#593)", () => {
  const de = (nombres: string[]): Entry => fila({ count: nombres.length, listHash: bytesToHex(listHash(nombres)) });

  it.each(["Participantes Wayra, Inti", "Nombres Rifa Solidaria, Navidad", "Participantes Feria Navidad, Stand Central", "Nombre del Barrio, Ana"])("%s: el sorteo de antes, que sacaba ese renglón, se encuentra", async (titulo) => {
    expect((await rearmar(de(["Ana Quispe", "Luis Mamani", "Rosa Flores"]), `${titulo}\nAna Quispe\nLuis Mamani\nRosa Flores`, BASE)).ok).toBe(true);
  });

  it.each<[string, (i: number, quien: string) => string]>([
    ["con guion", (i, q) => `10:${10 + i} - ${q}: yo`], ["entre corchetes", (i, q) => `[10:${10 + i}] ${q}: yo`], ["el de una videollamada", (i, q) => `10:${10 + i}:12 From ${q} to Everyone: yo`],
  ])("un chat %s que se selló como antes, con la hora cortada, se encuentra", async (_como, renglon) => {
    const quienes = ["Ana Paz", "Beto Luna", "Carla Roca", "Dani Soria"], chat = quienes.map((q, i) => renglon(i, q)).join("\n");
    const deAntes = canonicalList(quitarNumeracion(chat, MARCA_DE_ANTES).text);
    expect(deAntes[0]).toMatch(/^\d\d/);
    expect((await rearmar(de(deAntes), chat, BASE)).ok).toBe(true);
  });

  it("una planilla de nombre y cuántas veces con su total se encuentra, sellada con él o sin él", async () => {
    const planilla = "Nombre, Boletos\nAna Paz, 2\nBeto Luna, 1\nTotal, 3", sinTotal = repartir("Ana Paz, 2\nBeto Luna, 1") ?? "";
    for (const nombres of [canonicalList(sinTotal), ["Ana Paz", "Beto Luna"], ["Ana Paz", "Beto Luna", "Total"]]) expect((await rearmar(de(nombres), planilla, BASE, true)).ok, nombres.join()).toBe(true);
  });

  it("si es otra lista, un chat dice cuántas personas tiene, y no cuántos minutos duró", async () => {
    const chat = Array.from({ length: 30 }, (_, i) => `[10:0${i % 8}, 24/12/2026] Persona ${String.fromCharCode(65 + i % 26)}${i}: yo`).join("\n");
    for (const n of [28, 20, 5]) expect(await rearmar(de(Array.from({ length: n }, (_, i) => `Otra ${i}`)), chat, BASE), String(n)).toEqual({ ok: false, motivo: "cantidad", cuantos: 30 });
  });
});

describe("rearmar el comprobante de un sorteo que está en un contrato anterior", () => {
  const ANTERIOR = "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH";

  it("el comprobante apunta al contrato donde está el sello, no al vigente", async () => {
    // El número 7 de un contrato anterior no es el 7 del vigente: apuntar al vigente sería mostrar un sorteo ajeno.
    expect(network.contractId).not.toBe(ANTERIOR);
    const r = await rearmar(fila({ contract: ANTERIOR }), LISTA, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const proof = await decodeProof(r.url.slice(r.url.indexOf("#")));
    expect(proof).toMatchObject({ net: network.name, contract: ANTERIOR, id: "7" });
  });

  it("una fila anotada antes de guardar el contrato sigue apuntando al vigente, como siempre", async () => {
    const r = await rearmar(fila(), LISTA, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const proof = await decodeProof(r.url.slice(r.url.indexOf("#")));
    expect(proof.contract).toBe(network.contractId);
    expect(proof.id).toBe("7");
  });
});

describe("el aviso de cuántos nombres tiene la lista", () => {
  it("dice nombre en singular cuando es uno, en los dos idiomas", () => {
    expect(textosDeRearmar("es").histRebuildCount(1, 3)).toBe("Esa lista tiene 1 nombre y ese sorteo tenía 3.");
    expect(textosDeRearmar("es").histRebuildCount(4, 1)).toBe("Esa lista tiene 4 nombres y ese sorteo tenía 1.");
    expect(textosDeRearmar("en").histRebuildCount(1, 3)).toBe("That list has 1 name and that draw had 3.");
    expect(textosDeRearmar("en").histRebuildCount(4, 1)).toBe("That list has 4 names and that draw had 1.");
  });

  it("la pantalla usa ese aviso, y el de no poder comprobar la lista", () => {
    const L = textosDeRearmar();
    expect(motivoTexto({ ok: false, motivo: "cantidad", cuantos: 1 }, 3)).toBe(L.histRebuildCount(1, 3));
    expect(motivoTexto({ ok: false, motivo: "sinComprobar" }, 3)).toBe(L.histRebuildNoSe);
    expect(motivoTexto({ ok: false, motivo: "cancelado" }, 3)).toBe("");
  });
});
