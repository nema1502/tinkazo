import { describe, expect, it } from "vitest";
import { EVENTO_COMO_UNO_DESDE_S } from "./evento-desde";
import {
  MARGEN_DEL_EVENTO_S,
  NOCHE_SEGUNDOS,
  cambiosEntreTandas,
  cercanosDe,
  conHermanas,
  conLosDelEnlace,
  conOtrasPartes,
  esUnaParte,
  limpiarNombreDelEvento,
  sinAcusarSinLasOtras,
  sellosDeLaNoche,
  nochesQueEntran,
  revisarNoche,
  tandaDelComprobante,
  tandasDelEvento,
  veredictoDeLaNoche,
  type SelloDeLaNoche,
} from "./noche";

/**
 * La noche completa a la vista: los sellos de la misma cuenta en las 12 horas del
 * evento, leídos del contrato o del historial, comparados con los que trae el enlace.
 * Amarillo solo si falta un sorteo que se hizo. Un sello que nunca se sorteó se dice
 * sin acusar, y lo que no se sabe se dice como eso.
 */

const ANA = "GANA2NEENDLM6ZATXKFJ4DM5J63BCOUAY2XAFQQUSNVRIKESRYL7VEYH";
const BETO = "GBETOH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU";
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const T0 = 1_797_000_000;

const huella = (n: number): string => n.toString(16).padStart(64, "0");

const sello = (id: number, enSegundos: number, extra: Partial<SelloDeLaNoche> = {}): SelloDeLaNoche => ({
  id: String(id),
  contract: CONTRATO,
  organizer: ANA,
  listHash: huella(id),
  round: 30_000_000 + id * 10,
  count: 50 - id % 7,
  sealedAt: T0 + enSegundos,
  drawn: true,
  ...extra,
});

/** La noche honesta del 19-dic: seis tandas, una cada diez minutos, todas en el enlace. */
const seis = (): SelloDeLaNoche[] => [101, 102, 103, 104, 105, 106].map((id, i) => sello(id, i * 600));
/** Lo que hay en el contrato esa noche: las seis y los sellos de otra cuenta. */
const delContrato = (...mas: SelloDeLaNoche[]): SelloDeLaNoche[] => [
  ...seis(),
  sello(200, 900, { organizer: BETO }),
  sello(201, 1800, { organizer: BETO, drawn: false }),
  ...mas,
];

describe("la noche de una cuenta", () => {
  it("una noche honesta de 6 tandas queda completa", () => {
    const n = revisarNoche(ANA, seis(), delContrato());
    expect(n.enElEvento.map((s) => s.id)).toEqual(["101", "102", "103", "104", "105", "106"]);
    expect(n.escondidos).toEqual([]);
    expect(n.sinSortear).toEqual([]);
    expect(n.sinSaber).toEqual([]);
    expect(veredictoDeLaNoche([n])).toBe("completa");
  });

  it("un sello que nunca se sorteó se dice aparte y no cambia el veredicto", () => {
    const n = revisarNoche(ANA, seis(), delContrato(sello(107, 4000, { drawn: false })));
    expect(n.sinSortear.map((s) => s.id)).toEqual(["107"]);
    expect(n.escondidos).toEqual([]);
    expect(veredictoDeLaNoche([n])).toBe("completa");
  });

  it("un sorteo que se hizo y no está en el enlace deja la noche en amarillo, también si fue antes del primero", () => {
    const n = revisarNoche(ANA, seis(), delContrato(sello(99, -300), sello(110, 5000)));
    expect(n.escondidos.map((s) => s.id)).toEqual(["99", "110"]);
    expect(veredictoDeLaNoche([n])).toBe("falta");
  });

  it("mira de 12 horas antes del primer sello a 12 horas después del último, y el amarillo hasta 12 horas después del primero", () => {
    const antes = sello(50, -NOCHE_SEGUNDOS - 1);
    const justo = sello(51, NOCHE_SEGUNDOS);
    const despues = sello(52, NOCHE_SEGUNDOS + 1);
    const n = revisarNoche(ANA, seis(), delContrato(antes, justo, despues));
    expect(n.escondidos.map((s) => s.id)).toEqual(["51"]);
    // Pasadas las 12 horas del primero se ve igual, sin color: puede ser otro evento de la cuenta.
    expect(n.fuera.map((s) => s.id)).toEqual(["52"]);
    expect(n.desde).toBe(T0 - NOCHE_SEGUNDOS);
    expect(n.hasta).toBe(T0 + 3000 + NOCHE_SEGUNDOS);
  });

  it("un evento de más de 12 horas: el sorteo escondido entre dos tandas lejanas es amarillo", () => {
    // Tres tandas encadenadas con pausas de 8 horas: para el sitio son un solo evento (ui/agrupar.ts).
    const HORA = 3600;
    const tandas = [sello(101, 0), sello(102, 8 * HORA), sello(103, 16 * HORA)];
    const entre = sello(150, 14 * HORA);
    const tarde = sello(151, 16 * HORA + 600);
    const n = revisarNoche(ANA, tandas, [...tandas, entre, tarde]);
    expect(n.escondidos.map((s) => s.id)).toEqual(["150", "151"]);
    expect(veredictoDeLaNoche([n])).toBe("falta");
    expect(n.hasta).toBe(T0 + 28 * HORA);
  });

  it("en un evento de cuando cada sello costaba el suyo, un sorteo de horas antes de la primera tanda se ve sin color, y uno de minutos antes es amarillo", () => {
    expect(T0).toBeLessThan(EVENTO_COMO_UNO_DESDE_S);
    const deManana = sello(90, -3 * 3600);
    const justoAntes = sello(91, -MARGEN_DEL_EVENTO_S + 60);
    const lejos = revisarNoche(ANA, seis(), delContrato(deManana));
    expect(lejos.escondidos).toEqual([]);
    expect(lejos.fuera.map((s) => s.id)).toEqual(["90"]);
    expect(veredictoDeLaNoche([lejos])).toBe("completa");
    const cerca = revisarNoche(ANA, seis(), delContrato(justoAntes));
    expect(cerca.escondidos.map((s) => s.id)).toEqual(["91"]);
    expect(veredictoDeLaNoche([cerca])).toBe("falta");
  });

  describe("desde que un evento entero cuenta como uno, el tramo empieza 12 horas antes", () => {
    const MINUTO = 60;
    const HORA = 3600;
    /** Un evento con la primera tanda a esa hora (y otra diez minutos después), y otro sorteo de la misma cuenta tantos segundos antes. */
    const conUnoDeAntes = (primera: number, antes: number): ReturnType<typeof revisarNoche> => {
      const a = (id: number, hora: number): SelloDeLaNoche => sello(id, hora - T0);
      const tandas = [a(101, primera), a(102, primera + 10 * MINUTO)];
      return revisarNoche(ANA, tandas, [...tandas, a(90, primera - antes)]);
    };

    it("un minuto antes de esa hora vale la media hora de siempre: su enlace dice lo mismo que decía", () => {
      const n = conUnoDeAntes(EVENTO_COMO_UNO_DESDE_S - MINUTO, 3 * HORA);
      expect(n.escondidos).toEqual([]);
      expect(n.fuera.map((s) => s.id)).toEqual(["90"]);
      expect(veredictoDeLaNoche([n])).toBe("completa");
      expect(veredictoDeLaNoche([conUnoDeAntes(EVENTO_COMO_UNO_DESDE_S - MINUTO, MARGEN_DEL_EVENTO_S)])).toBe("falta");
    });

    it("en punto y un minuto después, las 12 horas: el sorteo de horas antes es amarillo, aunque se haya sellado antes de esa hora", () => {
      for (const primera of [EVENTO_COMO_UNO_DESDE_S, EVENTO_COMO_UNO_DESDE_S + MINUTO]) {
        const n = conUnoDeAntes(primera, 3 * HORA);
        expect(n.escondidos.map((s) => s.id)).toEqual(["90"]);
        expect(n.fuera).toEqual([]);
        expect(veredictoDeLaNoche([n])).toBe("falta");
      }
    });

    it("el borde son las 12 horas justas: un segundo más ya no es de esa noche", () => {
      const primera = EVENTO_COMO_UNO_DESDE_S + 5 * HORA;
      expect(conUnoDeAntes(primera, NOCHE_SEGUNDOS).escondidos.map((s) => s.id)).toEqual(["90"]);
      const afuera = conUnoDeAntes(primera, NOCHE_SEGUNDOS + 1);
      expect([...afuera.escondidos, ...afuera.fuera]).toEqual([]);
    });

    it("lo decide la primera tanda que se muestra: un evento que arrancó antes y siguió después no cambia", () => {
      const primera = EVENTO_COMO_UNO_DESDE_S - HORA;
      const tandas = [sello(101, primera - T0), sello(102, primera + 2 * HORA - T0)];
      const n = revisarNoche(ANA, tandas, [...tandas, sello(90, primera - 3 * HORA - T0)]);
      expect(n.escondidos).toEqual([]);
      expect(n.fuera.map((s) => s.id)).toEqual(["90"]);
    });

    it("lo de después no cambia: hasta 12 horas de la primera es amarillo, y pasado eso va sin color", () => {
      const primera = EVENTO_COMO_UNO_DESDE_S + HORA;
      const tandas = [sello(101, primera - T0)];
      const n = revisarNoche(ANA, tandas, [...tandas, sello(110, primera + NOCHE_SEGUNDOS - T0)]);
      expect(n.escondidos.map((s) => s.id)).toEqual(["110"]);
    });
  });

  it("del historial, sin número: se reconoce por la huella y la ronda o por la transacción, y lo que no se sabe va aparte", () => {
    const sinNumero = (s: SelloDeLaNoche, extra: Partial<SelloDeLaNoche> = {}): SelloDeLaNoche => {
      const { id: _id, contract: _c, ...resto } = s;
      return { ...resto, drawn: null, ...extra };
    };
    const delEvento = seis().map((s, i) => (i === 0 ? { ...s, stx: "c".repeat(64) } : s));
    const historial = [
      ...seis().map((s, i) => sinNumero(s, i === 0 ? { stx: "c".repeat(64), listHash: huella(999) } : {})),
      sinNumero(sello(108, 3000)),
      sinNumero(sello(109, 3100), { drawn: true }),
    ];
    const n = revisarNoche(ANA, delEvento, historial);
    expect(n.enElEvento).toHaveLength(6);
    expect(n.sinSaber.map((s) => s.listHash)).toEqual([huella(108)]);
    expect(n.escondidos.map((s) => s.listHash)).toEqual([huella(109)]);
    expect(veredictoDeLaNoche([n])).toBe("falta");
  });

  it("la lista de ejemplo del sitio no cuenta como un sorteo de la noche", () => {
    const ejemplo = huella(777);
    const n = revisarNoche(ANA, seis(), delContrato(sello(111, 2000, { listHash: ejemplo })), { ignorar: new Set([ejemplo]) });
    expect(n.escondidos).toEqual([]);
  });

  it("otra cuenta con la misma cantidad de gente casi a la misma hora sale como aviso", () => {
    const propio = sello(103, 1200);
    const parecido = sello(300, 1300, { organizer: BETO, count: propio.count, round: propio.round + 50 });
    const otraCantidad = sello(301, 1300, { organizer: BETO, count: propio.count + 1, round: propio.round + 50 });
    const lejos = sello(302, 1300, { organizer: BETO, count: propio.count, round: propio.round + 201 });
    const mismaCuenta = sello(303, 1300, { count: propio.count, round: propio.round + 10 });
    const enElEnlace = sello(304, 1300, { organizer: BETO, count: propio.count, round: propio.round + 5 });
    const fuera = (s: SelloDeLaNoche): boolean => s.id !== "304";
    expect(cercanosDe(propio, [propio, parecido, otraCantidad, lejos, mismaCuenta, enElEnlace], fuera).map((s) => s.id)).toEqual(["300"]);
  });

  it("sin haber podido mirar no se afirma nada", () => {
    expect(veredictoDeLaNoche([])).toBe("sin-mirar");
    expect(veredictoDeLaNoche([revisarNoche(ANA, seis(), delContrato())], { sinMirar: 1 })).toBe("sin-mirar");
  });
});

describe("las tandas, una por una", () => {
  it("el evento numera las tandas de cada cuenta por la hora del sello", () => {
    const tandas = tandasDelEvento([
      { organizer: ANA, sealedAt: T0 + 600 },
      { organizer: ANA, sealedAt: T0 },
      { organizer: BETO, sealedAt: T0 + 100 },
      { organizer: undefined, sealedAt: T0 },
      { organizer: ANA, sealedAt: T0 + 1200 },
    ]);
    expect(tandas).toEqual([{ i: 2, n: 3 }, { i: 1, n: 3 }, null, null, { i: 3, n: 3 }]);
  });

  it("Comprobar cuenta solo las tandas hermanas que de verdad son de la misma cuenta", () => {
    const cuenta = seis();
    const propio = cuenta[2] as SelloDeLaNoche;
    const hermanas = cuenta.map((s) => ({ id: s.id as string }));
    expect(tandaDelComprobante(propio, CONTRATO, hermanas, cuenta)).toEqual({ i: 3, n: 6, ajenas: 0 });
    // Una que el enlace dice hermana y es de otra cuenta (o no existe) no suma.
    expect(tandaDelComprobante(propio, CONTRATO, [...hermanas, { id: "200" }], cuenta)).toEqual({ i: 3, n: 6, ajenas: 1 });
    // Si el comprobante no está entre sus propias hermanas, no es tanda de esa noche.
    expect(tandaDelComprobante(propio, CONTRATO, hermanas.filter((h) => h.id !== "103"), cuenta)).toBeNull();
    // Por la transacción del sello, cuando el número no está.
    const conStx = cuenta.map((s, i) => ({ ...s, stx: String(i).repeat(64) }));
    const { id: _id, ...propioSinNumero } = conStx[1] as SelloDeLaNoche;
    expect(tandaDelComprobante(propioSinNumero, CONTRATO, conStx.map((s) => ({ stx: s.stx as string })), conStx)).toEqual({ i: 2, n: 6, ajenas: 0 });
  });

  it("un comprobante con sus hermanas: las que nombra y son de la cuenta pasan al evento, y la que no nombra sigue faltando", () => {
    const propio = seis()[2] as SelloDeLaNoche;
    const sola = revisarNoche(ANA, [propio], delContrato(sello(99, -300)));
    expect(sola.escondidos).toHaveLength(6);
    const hermanas = seis().map((s) => ({ id: s.id as string }));
    const n = conHermanas(sola, CONTRATO, hermanas);
    expect(n.enElEvento.map((s) => s.id)).toEqual(["101", "102", "103", "104", "105", "106"]);
    expect(n.escondidos.map((s) => s.id)).toEqual(["99"]);
    expect(veredictoDeLaNoche([n])).toBe("falta");
    // Un número de otro contrato no es la misma tanda.
    expect(conHermanas(sola, "OTRO", hermanas).enElEvento.map((s) => s.id)).toEqual(["103"]);
  });

  it("una tanda hermana que cae lejos de las demás también pasa al evento", () => {
    const propio = sello(103, 0);
    const lejana = sello(104, -3 * 3600);
    const sola = revisarNoche(ANA, [propio], [propio, lejana]);
    expect(sola.fuera.map((s) => s.id)).toEqual(["104"]);
    const n = conHermanas(sola, CONTRATO, [{ id: "103" }, { id: "104" }]);
    expect(n.fuera).toEqual([]);
    expect(n.enElEvento.map((s) => s.id)).toEqual(["104", "103"]);
  });

  it("del historial, una hermana que no se pudo buscar no se cuenta como ajena: se dice que no se vio", () => {
    const cuenta = seis().map((s, i) => ({ ...s, stx: String(i).repeat(64) }));
    const propio = cuenta[2] as SelloDeLaNoche;
    // Del historial llegaron solo tres; una hermana viene sin hash (no se puede pedir) y otra se pidió y es de otra cuenta.
    const leidas = cuenta.slice(0, 3);
    const hermanas = [...leidas.map((s) => ({ stx: s.stx as string })), { id: "104" }, { stx: "f".repeat(64) }];
    const vista = (h: { stx?: string }): boolean => !!h.stx;
    expect(tandaDelComprobante(propio, CONTRATO, hermanas, leidas, { vista })).toEqual({ i: 3, n: 3, ajenas: 1, sinVer: 1 });
    // Sin `vista` (lo leído del contrato), todo lo que no aparece es ajeno, como siempre.
    expect(tandaDelComprobante(propio, CONTRATO, hermanas, leidas)).toEqual({ i: 3, n: 3, ajenas: 2 });
  });

  it("un grupo de más tandas de las que Comprobar lee no viaja en los enlaces, y se avisa", () => {
    const t = (n: number) => ({ t: Array.from({ length: n }, (_, i) => ({ id: String(i + 1) })) });
    expect(nochesQueEntran([t(3), null, t(3)])).toEqual({ noches: [t(3), null, t(3)], largas: false });
    expect(nochesQueEntran([t(50)]).largas).toBe(false);
    expect(nochesQueEntran([t(51), t(2)])).toEqual({ noches: [null, t(2)], largas: true });
  });

  it("dice quién entró y quién salió entre una tanda y la siguiente", () => {
    expect(cambiosEntreTandas(["Ana", "Beto", "Nora"], ["Ana", "Nora", "Luz", "Teo"])).toEqual({ entraron: ["Luz", "Teo"], salieron: ["Beto"] });
    expect(cambiosEntreTandas(["Ana", "Ana (2/2)", "Beto"], ["Ana", "Beto"])).toEqual({ entraron: [], salieron: ["Ana (2/2)"] });
    expect(cambiosEntreTandas(["Ana", "Ana"], ["Ana"])).toEqual({ entraron: [], salieron: ["Ana"] });
    expect(cambiosEntreTandas(["Ana"], ["Ana"])).toEqual({ entraron: [], salieron: [] });
  });
});

describe("un evento partido en varios enlaces", () => {
  it("los sorteos de las otras partes no dejan la noche en amarillo: van en otra parte", () => {
    // La parte 1 trae las tres primeras tandas. Las otras tres van en la parte 2, que esta nombra.
    const parte1 = seis().slice(0, 3);
    const sola = revisarNoche(ANA, parte1, delContrato());
    expect(veredictoDeLaNoche([sola])).toBe("falta");
    const otras = seis()
      .slice(3)
      .map((s) => ({ contract: CONTRATO, id: s.id as string }));
    const n = conOtrasPartes(sola, otras);
    expect(veredictoDeLaNoche([n])).toBe("completa");
    expect(n.escondidos).toEqual([]);
    expect(n.enOtraParte?.map((s) => s.id)).toEqual(["104", "105", "106"]);
    expect(n.enElEvento.map((s) => s.id)).toEqual(["101", "102", "103"]);
    expect(sellosDeLaNoche(n)).toHaveLength(6);
  });

  it("un sorteo escondido que ninguna parte nombra sigue faltando, y un número de otro contrato no cuenta", () => {
    const parte1 = seis().slice(0, 3);
    const sola = revisarNoche(ANA, parte1, delContrato(sello(99, 700)));
    const otras = seis()
      .slice(3)
      .map((s) => ({ contract: CONTRATO, id: s.id as string }));
    const n = conOtrasPartes(sola, otras);
    expect(n.escondidos.map((s) => s.id)).toEqual(["99"]);
    expect(veredictoDeLaNoche([n])).toBe("falta");
    const otroContrato = conOtrasPartes(sola, [{ contract: "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH", id: "104" }]);
    expect(otroContrato.escondidos.map((s) => s.id)).toContain("104");
    // Del historial, sin número: por el hash del sello.
    const delHistorial = revisarNoche(ANA, parte1, [...parte1, sello(104, 1800, { id: undefined, stx: "e".repeat(64) })]);
    expect(conOtrasPartes(delHistorial, [{ stx: "e".repeat(64) }]).escondidos).toEqual([]);
  });

  it("del historial, un sorteo de otra parte nombrado solo por su número sale del amarillo si el sello trae su número", () => {
    const parte1 = seis().slice(0, 3).map((s) => ({ ...s, stx: `${s.id}`.padStart(64, "a") }));
    // Así llega del historial: con la transacción, el contrato y el número que escribe su sobre, sin saber si se sorteó.
    const otra = sello(104, 1800, { stx: "e".repeat(64), drawn: true });
    const n = revisarNoche(ANA, parte1, [...parte1, otra]);
    expect(n.escondidos.map((s) => s.id)).toEqual(["104"]);
    const conOtras = conOtrasPartes(n, [{ contract: CONTRATO, id: "104" }]);
    expect(conOtras.escondidos).toEqual([]);
    expect(veredictoDeLaNoche([conOtras])).toBe("completa");
  });

  it("una parte que no nombra a las otras no acusa: lo que faltaría pasa a decirse sin color", () => {
    const sola = revisarNoche(ANA, seis().slice(0, 3), delContrato());
    expect(veredictoDeLaNoche([sola])).toBe("falta");
    const { noche, movidos } = sinAcusarSinLasOtras(sola);
    expect(movidos).toBe(3);
    expect(noche.escondidos).toEqual([]);
    expect(noche.fuera.map((s) => s.id)).toEqual(["104", "105", "106"]);
    expect(veredictoDeLaNoche([noche])).toBe("completa");
    // Sin nada que mover, queda igual.
    const completa = revisarNoche(ANA, seis(), delContrato());
    expect(sinAcusarSinLasOtras(completa)).toEqual({ noche: completa, movidos: 0 });
  });

  it("reconoce el nombre de una parte que pone la herramienta, en los dos idiomas, y nada más", () => {
    expect(esUnaParte("Meetup: Parte 2 de 3")).toBe(true);
    expect(esUnaParte("Meetup: Part 1 of 4")).toBe(true);
    expect(esUnaParte("Feria: 2025: Parte 3 de 3")).toBe(true);
    for (const no of ["Meetup", "Meetup: Parte 4 de 3", "Meetup: Parte 1 de 1", "Meetup: Parte 0 de 2", "Meetup: Parte uno de dos", "Parte 1", ""]) {
      expect(esUnaParte(no), no).toBe(false);
    }
  });
});

describe("los sorteos del enlace que no se pudieron comprobar", () => {
  it("un sorteo que está en el enlace no falta, aunque no se haya comprobado: se dice aparte y sin color", () => {
    // El evento trae 101 a 106, pero la 104 no se pudo comprobar: no es un ancla, y la lectura de la noche la encuentra.
    const anclas = seis().filter((s) => s.id !== "104");
    const n = revisarNoche(ANA, anclas, delContrato());
    expect(n.escondidos.map((s) => s.id)).toEqual(["104"]);
    const delEnlace = seis().map((s) => ({ listHash: s.listHash, round: s.round, id: s.id as string, contract: CONTRATO }));
    const con = conLosDelEnlace(n, delEnlace);
    expect(con.escondidos).toEqual([]);
    expect(con.sinComprobar?.map((s) => s.id)).toEqual(["104"]);
    // No pasa a estar en el evento: no da verde por sí sola.
    expect(con.enElEvento.map((s) => s.id)).toEqual(["101", "102", "103", "105", "106"]);
    expect(veredictoDeLaNoche([con])).toBe("completa");
  });

  it("se reconoce por la huella con la ronda o por la transacción, sin número", () => {
    const anclas = seis().filter((s) => s.id !== "104");
    const otra = sello(104, 1800, { id: undefined, stx: "f".repeat(64) });
    const n = revisarNoche(ANA, anclas, [...anclas, otra]);
    expect(n.escondidos).toHaveLength(1);
    expect(conLosDelEnlace(n, [{ listHash: otra.listHash.toUpperCase(), round: otra.round }]).escondidos).toEqual([]);
    expect(conLosDelEnlace(n, [{ listHash: huella(1), round: 1, stx: "f".repeat(64) }]).escondidos).toEqual([]);
    // Otra lista con la misma ronda no es el mismo sorteo: sigue faltando.
    expect(conLosDelEnlace(n, [{ listHash: huella(777), round: otra.round }]).escondidos).toHaveLength(1);
  });
});

describe("el nombre del evento", () => {
  it("se limpia de emojis, de signos de verificación y de la palabra cuadra", () => {
    expect(limpiarNombreDelEvento("\u2705 DevFest 2026 cuadra \u{1F389}")).toBe("DevFest 2026 \u{1F389}");
    expect(limpiarNombreDelEvento("Todo CUADRA \u2714\ufe0f")).toBe("Todo");
    expect(limpiarNombreDelEvento("Verified \u2713 Meetup")).toBe("Meetup");
    expect(limpiarNombreDelEvento("Sorteos verificados: Nodo Cero \u2611")).toBe("Sorteos Nodo Cero");
    expect(limpiarNombreDelEvento("All draws add up")).toBe("All draws");
    // Dos seguidas, y pegadas a un signo que se queda.
    expect(limpiarNombreDelEvento("Verified verified, comprobado (cuadra) Meetup")).toBe("( ) Meetup");
    expect(limpiarNombreDelEvento("   ")).toBe("");
  });

  it("no toca un nombre de verdad", () => {
    expect(limpiarNombreDelEvento("Nodo Cero")).toBe("Nodo Cero");
    expect(limpiarNombreDelEvento("Cuadrado de amigos, Tarija")).toBe("Cuadrado de amigos, Tarija");
    expect(limpiarNombreDelEvento("DevFest Santa Cruz 2026: parte 1 de 2")).toBe("DevFest Santa Cruz 2026: parte 1 de 2");
    // Sin palabras del veredicto ni signos de visto, el nombre queda tal cual: emojis, guiones y signos incluidos.
    expect(limpiarNombreDelEvento("Sorteo 1 - Bolivia")).toBe("Sorteo 1 - Bolivia");
    expect(limpiarNombreDelEvento("Fiesta \u{1F389} A\u00f1o Nuevo")).toBe("Fiesta \u{1F389} A\u00f1o Nuevo");
    expect(limpiarNombreDelEvento("\u00a1Feliz Navidad!")).toBe("\u00a1Feliz Navidad!");
    expect(limpiarNombreDelEvento("Caf\u00e9 \u2615 \u00a9 Nodo\u2122")).toBe("Caf\u00e9 \u2615 \u00a9 Nodo\u2122");
  });
});
