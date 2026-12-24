import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { TEXTOS_DE_LA_NOCHE, TEXTOS_SIN_LA_NOCHE } from "./noche-textos";
import { conLosDelEnlace, conOtrasPartes, NOCHE_HORAS, revisarNoche, type SelloDeLaNoche } from "./noche";
import { CLAVES_DE_LA_NOCHE, horaDelSello, htmlDeLaNoche, lineasDeLaNoche, textoDeTanda, textoEntreTandas } from "./noche-vista";

/**
 * Lo que dicen la página del evento y Comprobar de la noche: una línea por cosa, con
 * su color. Verde si están todos, amarillo solo si falta un sorteo que se hizo, y lo
 * demás sin acusar. En los dos idiomas, con las reglas de escritura.
 */

const ANA = "GANA2NEENDLM6ZATXKFJ4DM5J63BCOUAY2XAFQQUSNVRIKESRYL7VEYH";
const T0 = 1_797_000_000;
const sello = (id: number, en: number, extra: Partial<SelloDeLaNoche> = {}): SelloDeLaNoche => ({
  id: String(id),
  organizer: ANA,
  listHash: id.toString(16).padStart(64, "0"),
  round: 30_000_000 + id,
  count: 40,
  sealedAt: T0 + en,
  drawn: true,
  ...extra,
});
const seis = (): SelloDeLaNoche[] => [1, 2, 3, 4, 5, 6].map((id, i) => sello(id, i * 600));
// Los textos de la noche viven aparte del diccionario de la herramienta (`noche-textos.ts`).
const es = (k: string): string => (TEXTOS_DE_LA_NOCHE.es[k] ?? T.es[k]) as string;
const en = (k: string): string => (TEXTOS_DE_LA_NOCHE.en[k] ?? T.en[k]) as string;
const hora = (s: number): string => `h${s - T0}`;

/** Lo que se lee de la cadena son las 12 horas de antes y de después (`noche.ts`), que no es un día: decir "ese día" afirmaba algo que nadie miró. */
describe("lo que dicen es lo que se miró", () => {
  const todos = [TEXTOS_DE_LA_NOCHE, TEXTOS_SIN_LA_NOCHE].flatMap((x) => (["es", "en"] as const).flatMap((l) => Object.entries(x[l]).map(([k, v]) => [`${l}.${k}`, v] as const)));

  it("ningún texto habla del día ni de la noche entera", () => {
    for (const [k, v] of todos) expect(v, k).not.toMatch(/es[ae] (?:día|noche)|todo el día|toda la noche|(?:that|whole) (?:day|night)/i);
  });

  it("los que afirman cuántos hubo dicen cuántas horas se miraron", () => {
    for (const k of ["nocheCompleta", "nocheUno", "nocheDeUnEvento"]) for (const t of [es, en]) expect(t(k), k).toMatch(new RegExp(`\\b${NOCHE_HORAS}\\b`));
  });
});

describe("los estilos de la noche", () => {
  it("van en su propia hoja, que baja con el código de la noche y no con la hoja de todo el sitio", () => {
    const sitio = readFileSync("src/styles.css", "utf8");
    expect(sitio).not.toContain(".check.falta");
    expect(sitio).not.toContain(".ev-noche");
    expect(readFileSync("src/noche.css", "utf8")).toContain(".check.falta b::before");
    expect(readFileSync("src/noche-vista.ts", "utf8")).toContain('import "./noche.css";');
    // La cara nueva ya dibuja un cuadro por línea: ahí el signo va adentro del cuadro y no escrito delante de la frase.
    const cara = readFileSync("src/sitio/evento.css", "utf8");
    expect(cara).toContain(".ev-noche .check.falta::before { background-image:");
    expect(cara).toContain(".ev-noche .check.falta b::before { content: none; }");
  });
});

describe("las líneas de la noche", () => {
  it("una noche honesta de 6 tandas: una línea verde y nada más", () => {
    const l = lineasDeLaNoche(revisarNoche(ANA, seis(), seis()), { conEvento: true, hora, t: es });
    expect(l).toEqual([{ tipo: "ok", texto: "Contando 12 horas antes y después, esta cuenta hizo 6 sorteos y están todos acá." }]);
  });

  it("un sello sin sortear: línea neutra, sin la palabra falta", () => {
    const l = lineasDeLaNoche(revisarNoche(ANA, seis(), [...seis(), sello(7, 4000, { drawn: false })]), { conEvento: true, hora, t: es });
    expect(l.map((x) => x.tipo)).toEqual(["ok", "neutral"]);
    expect(l[1]?.texto).toBe("La misma cuenta selló otra lista a las h4000 y no la sorteó.");
    expect(l.some((x) => /falta/i.test(x.texto))).toBe(false);
  });

  it("un sorteo del enlace que no se pudo comprobar: línea sin color que dice que está y no se comprobó, nunca que falta", () => {
    const anclas = seis().filter((s) => s.id !== "4");
    const n = conLosDelEnlace(revisarNoche(ANA, anclas, seis()), seis().map((s) => ({ listHash: s.listHash, round: s.round })));
    for (const t of [es, en]) {
      const l = lineasDeLaNoche(n, { conEvento: true, hora, t });
      expect(l).toEqual([{ tipo: "neutral", texto: t("nocheSinComprobar").replace("{h}", "h1800") }]);
    }
    expect(es("nocheSinComprobar")).not.toMatch(/falta/i);
  });

  it("un sorteo escondido: línea amarilla con su número y su hora", () => {
    const l = lineasDeLaNoche(revisarNoche(ANA, seis(), [...seis(), sello(9, -300)]), { conEvento: true, hora, t: es });
    expect(l).toEqual([{ tipo: "falta", texto: "El sorteo #9 no está en este evento: lo hizo la misma cuenta a las h-300. Puede ser de otro evento." }]);
  });

  it("la hora que termina en p. m. cierra la oración con un solo punto, y sin punto propio lo conserva", () => {
    const { id: _a, ...sinNumero } = sello(9, 50);
    const noche = revisarNoche(ANA, seis(), [...seis(), sello(10, -300), sinNumero, sello(8, 60, { drawn: null }), sello(7, 70, { drawn: false })]);
    const tarde = lineasDeLaNoche(noche, { conEvento: true, hora: () => "05:49 p. m.", t: es }).map((x) => x.texto);
    expect(tarde).toContain("El sorteo #10 no está en este evento: lo hizo la misma cuenta a las 05:49 p. m. Puede ser de otro evento.");
    expect(tarde).toContain("La misma cuenta selló otra lista a las 05:49 p. m. No pudimos saber si se sorteó.");
    expect(tarde).toContain("La misma cuenta selló otra lista a las 05:49 p. m. y no la sorteó.");
    expect(tarde.join(" ")).not.toContain("..");
    const suelto = lineasDeLaNoche(noche, { conEvento: false, hora: () => "05:49 p. m.", t: es }).map((x) => x.texto);
    expect(suelto).toContain("La misma cuenta hizo otro sorteo, el #10, a las 05:49 p. m.");
    const ingles = lineasDeLaNoche(noche, { conEvento: true, hora: () => "05:49 PM", t: en }).map((x) => x.texto);
    expect(ingles).toContain("Draw #10 isn't in this event: the same account ran it at 05:49 PM. It may belong to another event.");
  });

  it("sin el evento en el enlace, los otros sorteos de la noche se cuentan sin amarillo", () => {
    const l = lineasDeLaNoche(revisarNoche(ANA, seis().slice(0, 1), [...seis()]), { conEvento: false, hora, t: es });
    expect(l.every((x) => x.tipo === "neutral")).toBe(true);
    expect(l[0]?.texto).toBe("La misma cuenta hizo otro sorteo, el #2, a las h600.");
  });

  it("del historial: sin número, y lo que no se pudo saber", () => {
    const { id: _a, ...escondido } = sello(9, 50);
    const { id: _b, ...dudoso } = sello(8, 60, { drawn: null });
    const l = lineasDeLaNoche(revisarNoche(ANA, seis(), [...seis(), escondido, dudoso]), { conEvento: true, hora, t: en });
    expect(l).toEqual([
      { tipo: "falta", texto: "A draw the same account ran at h50 isn't in this event. It may belong to another event." },
      { tipo: "neutral", texto: "The same account sealed another list at h60. We couldn't tell whether it was drawn." },
    ]);
  });

  it("el HTML escapa todo y marca el color de cada línea", () => {
    const html = htmlDeLaNoche([{ tipo: "falta", texto: "<b>x</b>" }, { tipo: "ok", texto: "bien" }], "Esa noche");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain('class="check pending falta"');
    expect(html).toContain('class="check ok"');
    expect(htmlDeLaNoche([], "Esa noche")).toBe("");
  });

  it("el estado no va solo en el color: el verde y la falta llevan su signo en negrita, y la falta dice Ojo al lector", () => {
    const html = htmlDeLaNoche(
      [
        { tipo: "falta", texto: "El sorteo #9 no está acá" },
        { tipo: "ok", texto: "Todos" },
        { tipo: "neutral", texto: "Otro" },
      ],
      "Esa noche",
      es("nocheOjo"),
    );
    // Los signos los pone la hoja de estilos en el <b> de cada línea (.check.ok b::before y .check.falta b::before).
    expect(html).toContain('<li class="check pending falta"><b><span class="sr-only">Ojo: </span>El sorteo #9 no está acá</b></li>');
    expect(html).toContain('<li class="check ok"><b>Todos</b></li>');
    expect(html).toContain('<li class="check"><span>Otro</span></li>');
  });

  it("en Comprobar, que muestra un solo sorteo, nunca dice en verde que están todos", () => {
    const l = lineasDeLaNoche(revisarNoche(ANA, seis(), seis()), { conEvento: true, comprobante: true, hora, t: es });
    expect(l).toEqual([{ tipo: "neutral", texto: "Contando 12 horas antes y después, esta cuenta hizo 6 sorteos y este es uno de ellos. Para ver los otros, pedí el enlace del evento." }]);
    expect(l.some((x) => x.texto.includes("todos acá"))).toBe(false);
  });

  it("en Comprobar, con una sola tanda encontrada, dice que la cuenta hizo un solo sorteo y no habla de los otros", () => {
    const l = lineasDeLaNoche(revisarNoche(ANA, seis().slice(0, 1), seis().slice(0, 1)), { conEvento: true, comprobante: true, hora, t: es });
    expect(l).toEqual([{ tipo: "neutral", texto: es("nocheUno") }]);
    const enIngles = lineasDeLaNoche(revisarNoche(ANA, seis().slice(0, 1), seis().slice(0, 1)), { conEvento: true, comprobante: true, hora, t: en });
    expect(enIngles.some((x) => x.texto.includes("ran 1 draws"))).toBe(false);
  });

  it("en Comprobar, aunque el enlace diga ser un evento, un sorteo que falta va sin color: nadie ata las tandas del enlace", () => {
    const n = revisarNoche(ANA, seis(), [...seis(), sello(9, 300)]);
    const l = lineasDeLaNoche(n, { conEvento: true, comprobante: true, hora, t: es });
    expect(l.every((x) => x.tipo === "neutral")).toBe(true);
    expect(l).toContainEqual({ tipo: "neutral", texto: "La misma cuenta hizo otro sorteo, el #9, a las h300." });
    // La página del evento, con los sorteos a la vista, sí lo marca.
    expect(lineasDeLaNoche(n, { conEvento: true, hora, t: es }).map((x) => x.tipo)).toEqual(["falta"]);
  });

  it("un sorteo de horas antes, que puede ser otro evento, va sin color y sin verde de noche completa", () => {
    const l = lineasDeLaNoche(revisarNoche(ANA, seis(), [...seis(), sello(9, -3 * 3600)]), { conEvento: true, hora, t: es });
    expect(l).toEqual([{ tipo: "neutral", texto: "La misma cuenta hizo otro sorteo, el #9, a las h-10800." }]);
  });

  it("con un sello del que no se supo si se sorteó, la noche no se da por completa en verde", () => {
    const { id: _b, ...dudoso } = sello(8, 60, { drawn: null });
    const l = lineasDeLaNoche(revisarNoche(ANA, seis(), [...seis(), dudoso]), { conEvento: true, hora, t: es });
    expect(l.map((x) => x.tipo)).toEqual(["neutral"]);
    expect(l[0]?.texto).toBe("La misma cuenta selló otra lista a las h60. No pudimos saber si se sorteó.");
    const suelto = lineasDeLaNoche(revisarNoche(ANA, seis().slice(0, 1), [sello(1, 0), dudoso]), { conEvento: false, hora, t: es });
    expect(suelto.some((x) => x.texto === es("nocheUno"))).toBe(false);
  });
});

describe("un evento partido en varios enlaces", () => {
  const otrasDe = (ids: number[]) => ids.map((id) => ({ contract: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", id: String(id) }));
  const conContrato = (): SelloDeLaNoche[] => seis().map((s) => ({ ...s, contract: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" }));

  it("los sorteos de las otras partes se dicen sin color, y no se dice que están todos acá", () => {
    const n = conOtrasPartes(revisarNoche(ANA, conContrato().slice(0, 3), conContrato()), otrasDe([4, 5, 6]));
    expect(lineasDeLaNoche(n, { conEvento: true, hora, t: es })).toEqual([
      { tipo: "neutral", texto: "3 sorteos de esta cuenta van en otras partes de este evento. Para verlos, pedí las otras partes." },
    ]);
    expect(lineasDeLaNoche(n, { conEvento: true, hora, t: en })).toEqual([
      { tipo: "neutral", texto: "3 draws by this account are in other parts of this event. To see them, ask for the other parts." },
    ]);
    const una = conOtrasPartes(revisarNoche(ANA, conContrato().slice(0, 5), conContrato()), otrasDe([6]));
    expect(lineasDeLaNoche(una, { conEvento: true, hora, t: es })).toEqual([{ tipo: "neutral", texto: es("nocheOtraParteUna") }]);
  });

  it("quien mira sabe que esos sorteos los nombra quien armó el enlace: se le pide buscarlos en las otras partes", () => {
    // `otras` lo escribe quien arma el enlace, y puede nombrar ahí un sorteo que escondió (protocolo, §7.4, Qué no prueba).
    expect(es("nocheOtraParteUna")).toContain("pedí las otras partes");
    expect(en("nocheOtraParteUna")).toContain("ask for the other parts");
    expect(es("nocheOtrasPartes")).toContain("pedí las otras partes");
    expect(en("nocheOtrasPartes")).toContain("ask for the other parts");
  });

  it("un sorteo que ninguna parte nombra sigue en amarillo", () => {
    const n = conOtrasPartes(revisarNoche(ANA, conContrato().slice(0, 3), [...conContrato(), sello(9, 700)]), otrasDe([4, 5, 6]));
    expect(lineasDeLaNoche(n, { conEvento: true, hora, t: es }).map((x) => x.tipo)).toEqual(["neutral", "falta"]);
  });
});

describe("la tanda y quién entró", () => {
  it("dice la tanda de este evento", () => {
    expect(textoDeTanda(2, 6, es)).toBe("Tanda 2 de 6 de este evento");
    expect(textoDeTanda(2, 6, en)).toBe("Draw 2 of 6 of this event");
  });

  it("en una parte de un evento dice que cuenta las de esta parte, no las del evento entero", () => {
    expect(textoDeTanda(2, 3, es, true)).toBe("Tanda 2 de 3 de esta parte del evento");
    expect(textoDeTanda(2, 3, en, true)).toBe("Draw 2 of 3 in this part of the event");
    expect(textoDeTanda(2, 3, es, false)).toBe(textoDeTanda(2, 3, es));
  });

  it("un sorteo de otro evento de la misma cuenta no se acusa: el amarillo dice que puede ser de otro evento", () => {
    for (const t of [es, en]) {
      expect(t("evDetalleNoche")).toMatch(t === es ? /otro evento de la misma cuenta/ : /another event of the same account/);
      expect(t("nocheFalta")).toMatch(t === es ? /Puede ser de otro evento/ : /may belong to another event/);
      expect(t("nocheFaltaSinNumero")).toMatch(t === es ? /Puede ser de otro evento/ : /may belong to another event/);
      expect(t("evTituloNoche")).not.toMatch(/falta|missing/i);
      // Se lee tranquilo: ni el titular ni el detalle dicen para qué lo habría hecho.
      expect(`${t("evTituloNoche")} ${t("evDetalleNoche")}`).not.toMatch(/conviene|escond|trampa|varias veces|\bpero\b|suits|hid|cheat|several times|\bbut\b/i);
      expect(t("evTituloNoche")).toMatch(t === es ? /hizo otro más/ : /ran another one/);
    }
  });

  it("una tanda del enlace que no se encontró entre las de la cuenta se dice como de otra cuenta, no como que no existe", () => {
    for (const t of [es, en]) {
      for (const k of ["nocheTandaAjenaUna", "nocheTandaAjenas"]) expect(t(k)).toMatch(t === es ? /otra cuenta/ : /another account/);
      expect(t("nocheTandaAjenaUna")).not.toMatch(/aparece|show up/);
    }
  });

  it("dice quién entró y quién salió, con un tope de nombres", () => {
    expect(textoEntreTandas({ entraron: [], salieron: [] }, es)).toBe("Misma lista que la tanda anterior.");
    expect(textoEntreTandas({ entraron: ["Luz"], salieron: ["Beto"] }, es)).toBe("Desde la tanda anterior entró Luz. Salió Beto.");
    expect(textoEntreTandas({ entraron: [], salieron: ["Beto"] }, es)).toBe("Desde la tanda anterior salió Beto.");
    expect(textoEntreTandas({ entraron: ["Luz"], salieron: [] }, en)).toBe("Since the previous draw, Luz joined.");
    expect(textoEntreTandas({ entraron: ["Luz", "Teo"], salieron: ["Beto", "Nora"] }, es)).toBe("Desde la tanda anterior entraron 2: Luz, Teo. Salieron 2: Beto, Nora.");
    const ocho = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8"];
    expect(textoEntreTandas({ entraron: ocho, salieron: [] }, en)).toBe("Since the previous draw, 8 joined: A1, A2, A3, A4, A5, A6 and 2 more.");
  });
});

describe("la hora de un sello", () => {
  // Mediodía en Greenwich: un minuto después cae el mismo día en cualquier zona de -11 a +11.
  const MEDIODIA = Date.UTC(2026, 11, 20, 12, 0, 0) / 1000;

  it("el mismo día que el primer sello del evento: solo la hora", () => {
    expect(horaDelSello(MEDIODIA + 60, MEDIODIA, "es", es)).not.toContain(" del ");
  });

  it("otro día: lleva también el día, en los dos idiomas", () => {
    const es1 = horaDelSello(MEDIODIA + 86_400, MEDIODIA, "es", es);
    expect(es1).toMatch(/ del \d{1,2} de diciembre$/);
    const en1 = horaDelSello(MEDIODIA - 86_400, MEDIODIA, "en", en);
    expect(en1).toMatch(/ on December \d{1,2}$/);
  });
});

describe("los textos de la noche", () => {
  it("están en los dos idiomas y siguen las reglas de escritura", () => {
    for (const k of CLAVES_DE_LA_NOCHE) {
      for (const l of ["es", "en"] as const) {
        const v = TEXTOS_DE_LA_NOCHE[l][k];
        expect(typeof v, `${l}.${k}`).toBe("string");
        const s = v as string;
        expect(s, `${l}.${k}`).not.toMatch(/[;«»·—→]/);
        expect(s, `${l}.${k}`).not.toMatch(/\b(rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet)\b/i);
        // eslint-disable-next-line no-control-regex
        if (l === "en") expect(s, `${l}.${k}`).toMatch(/^[\x20-\x7e]*$/);
      }
    }
  });
});
