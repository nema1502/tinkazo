import { describe, expect, it } from "vitest";
import { groupOf, groupsByLine, repeatNotices, resolveAbsences, type EventV3 } from "../protocol/v3";
import { azar } from "./ayuda-de-pruebas";
import { cuantasPersonas, leerAusencias, personaDe, resolverTanda, type Elegidas, type ResultadoDeLaTanda } from "./personas";

/** Ana tiene tres líneas y Beto dos. */
const LISTA = ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto (1/2)", "Beto (2/2)", "Nora", "Luz", "Iván", "Rosa"];
const [ANA1, ANA2, ANA3, BETO1, BETO2, NORA, LUZ, IVAN] = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const nombreDe = (linea: number): string => LISTA[linea] ?? "";
const tanda = (premios: number, ...elegidas: number[]): { premios: number; suplentes: number; elegidas: number[] } => ({ premios, suplentes: elegidas.length - premios, elegidas });
const motivos = (r: ReturnType<typeof resolverTanda>): string[] => (r?.ausencias ?? []).map((a) => `${a.lugar}:${a.motivo}`);

describe("de quién es cada línea", () => {
  it("lee las participaciones con la regla del protocolo", () => {
    expect(personaDe("Ana Quispe (2/3)")).toBe("Ana Quispe");
    for (const otra of ["Ana Quispe", "Ana Quispe(2/3)", "Ana Quispe (0/3)", "Ana Quispe (1/11)"]) expect(personaDe(otra)).toBe(otra);
    expect(cuantasPersonas(LISTA)).toBe(6);
  });

  it("un nombre solo y el mismo con participaciones son la misma persona, como en el protocolo", () => {
    expect([groupOf("Ana"), groupOf("Ana (1/2)")]).toEqual([null, "Ana"]);
    expect(groupsByLine(["Ana", "Ana (1/2)", "Nora"])).toEqual(["Ana", "Ana", null]);
    expect(cuantasPersonas(["Ana", "Ana (1/2)", "Ana (2/2)"])).toBe(1);
    const r = resolverTanda(tanda(2, 0, 1, 2), (linea) => ["Ana", "Ana (1/2)", "Nora"][linea] ?? "", []);
    expect(motivos(r)).toEqual(["1:otro-premio"]);
    expect(r?.duenos).toEqual([0, 2]);
  });
});

describe("quién se lleva cada premio", () => {
  it("sin nada que cambiar, cada premio es de quien salió", () => {
    const r = resolverTanda(tanda(2, NORA, ANA1, LUZ), nombreDe, []);
    expect(r).toMatchObject({ ausencias: [], duenos: [NORA, ANA1], usadas: [NORA, ANA1], sinDueno: [], suplentesLibres: 1 });
  });

  it("la misma persona sale dos veces: se queda con el premio mayor y el otro pasa al suplente", () => {
    const r = resolverTanda(tanda(3, ANA2, NORA, ANA1, LUZ, IVAN), nombreDe, []);
    expect(motivos(r)).toEqual(["2:otro-premio"]);
    expect(r?.duenos).toEqual([ANA2, NORA, LUZ]);
    expect(r?.usadas).toEqual([ANA2, NORA, ANA1, LUZ]);
    expect(r?.suplentesLibres).toBe(1);
  });

  it("al salir los nombres cada persona se queda con su premio más alto, también si le llega como suplente", () => {
    // El segundo premio de Ana pasa a Beto, que además había salido tercero: se queda con el segundo, y el tercero sigue de largo.
    const r = resolverTanda(tanda(3, ANA1, ANA2, BETO1, BETO2, NORA), nombreDe, []);
    expect(motivos(r)).toEqual(["1:otro-premio", "2:otro-premio"]);
    expect(r?.duenos).toEqual([ANA1, BETO2, NORA]);
    // Si no alcanzan los suplentes, el que queda sin dueño es el premio menor.
    expect(resolverTanda(tanda(3, ANA1, ANA2, BETO1, BETO2), nombreDe, [])?.duenos).toEqual([ANA1, BETO2, null]);
  });

  it("gana Ana, no está, y la suplente es otra línea de Ana: se saltea", () => {
    const r = resolverTanda(tanda(1, ANA1, ANA3, NORA), nombreDe, [0]);
    expect(motivos(r)).toEqual(["0:no-estaba", "1:misma-persona"]);
    expect(r?.duenos).toEqual([NORA]);
    expect(r?.ausencias.map((a) => a.para)).toEqual([ANA3, NORA]);
  });

  it("el suplente ya tiene un premio de esa tanda: se saltea y nadie pierde el suyo", () => {
    // Beto ya tiene el segundo premio. Al faltar Nora, el suplente es la otra línea de Beto.
    const r = resolverTanda(tanda(2, NORA, BETO1, BETO2, LUZ), nombreDe, [0]);
    expect(motivos(r)).toEqual(["0:no-estaba", "2:otro-premio"]);
    expect(r?.duenos).toEqual([LUZ, BETO1]);
  });

  it("falta quien había quedado con un solo premio de los dos que le salieron", () => {
    const r = resolverTanda(tanda(2, ANA1, ANA2, NORA, ANA3, LUZ), nombreDe, [0]);
    expect(motivos(r)).toEqual(["1:otro-premio", "0:no-estaba", "3:misma-persona"]);
    expect(r?.duenos).toEqual([LUZ, NORA]);
  });

  it("si no quedan suplentes, el premio queda sin dueño", () => {
    const r = resolverTanda(tanda(1, ANA1, ANA2, ANA3), nombreDe, [0]);
    expect(motivos(r)).toEqual(["0:no-estaba", "1:misma-persona", "2:misma-persona"]);
    expect(r).toMatchObject({ duenos: [null], lugares: [null], sinDueno: [0], suplentesLibres: 0 });
  });

  it("sigue el orden del toque", () => {
    const t = tanda(2, NORA, LUZ, IVAN, 8);
    expect(resolverTanda(t, nombreDe, [1, 0])?.duenos).toEqual([8, IVAN]);
    expect(resolverTanda(t, nombreDe, [0, 1])?.duenos).toEqual([IVAN, 8]);
    // El suplente que cubrió un premio tampoco está.
    expect(resolverTanda(t, nombreDe, [0, 2])?.duenos).toEqual([8, LUZ]);
  });

  it("tocar un lugar que no tiene ningún premio no vale", () => {
    const t = tanda(1, NORA, LUZ);
    expect(resolverTanda(t, nombreDe, [1])).toBeNull();
    expect(resolverTanda(t, nombreDe, [0, 0])).toBeNull();
    expect(resolverTanda(t, nombreDe, [7])).toBeNull();
    // El segundo lugar de Ana ya cedió solo: no lo tiene nadie.
    expect(resolverTanda(tanda(2, ANA1, ANA2, NORA), nombreDe, [1])).toBeNull();
  });

  it("quien solo tiene lo declarado lee los mismos motivos y los mismos dueños", () => {
    const casos = [
      { t: tanda(3, ANA2, NORA, ANA1, LUZ, IVAN), tocadas: [1, 0] },
      { t: tanda(2, ANA1, ANA2, NORA, ANA3, LUZ), tocadas: [0] },
      { t: tanda(2, NORA, BETO1, BETO2, LUZ), tocadas: [0, 1] },
    ];
    for (const { t, tocadas } of casos) {
      const r = resolverTanda(t, nombreDe, tocadas);
      const declaradas = r?.ausencias.map((a) => a.lugar) ?? [];
      expect(leerAusencias(t, nombreDe, declaradas)).toEqual(r);
      expect(resolveAbsences(t.premios, t.suplentes, declaradas)?.owners).toEqual(r?.lugares);
    }
  });

  it("una declaración que no sigue la regla del protocolo no se lee", () => {
    expect(leerAusencias(tanda(1, NORA, LUZ), nombreDe, [1])).toBeNull();
    expect(() => leerAusencias({ premios: 1, suplentes: 1, elegidas: [NORA] }, nombreDe, [])).toThrow(RangeError);
  });
});

describe("la sala y la página de comprobación", () => {
  /** Quién se lleva cada premio para la página: lo que se declaró en la red y, después, quien salió dos veces (§8.5). */
  function enLaPagina(lista: readonly string[], t: Elegidas, declaradas: readonly number[]): (number | null)[] {
    const r = resolveAbsences(t.premios, t.suplentes, declaradas);
    if (r === null) throw new Error("la red no acepta esas ausencias");
    const duenos = r.owners.map((lugar) => (lugar === null ? null : (t.elegidas[lugar] as number)));
    const evento = { batches: [{ batch: 1, prizes: t.premios, selected: t.elegidas, owners: r.owners, consumed: r.consumed }] };
    for (const { prize, to } of repeatNotices(lista, evento as unknown as EventV3)) duenos[prize] = to;
    return duenos;
  }

  /** De 2 a 9 personas con hasta cinco líneas cada una, y a veces también con su nombre solo. */
  function alAzar(r: (tope: number) => number): { lista: string[]; t: Elegidas } {
    const lista = Array.from({ length: 2 + r(8) }, (_, i) => {
      const veces = r(6);
      const lineas = Array.from({ length: veces }, (_x, k) => `Persona ${i + 1} (${k + 1}/${veces})`);
      return veces === 0 || r(5) === 0 ? [`Persona ${i + 1}`, ...lineas] : lineas;
    }).flat();
    const mezcladas = lista.map((_, linea) => [r(1 << 30), linea] as const).sort(([x], [y]) => x - y).map(([, linea]) => linea);
    const premios = 1 + r(Math.min(6, lista.length));
    const suplentes = Math.min(r(premios + 4), lista.length - premios);
    return { lista, t: { premios, suplentes, elegidas: mezcladas.slice(0, premios + suplentes) } };
  }

  it("dan los mismos dueños en miles de tandas: sin declarar nada, y después de cada No está en cualquier orden", () => {
    const r = azar(763);
    const vistas = { conRepetidas: 0, toques: 0, cedeElSuplente: 0, otraLineaDelAusente: 0, sinDueno: 0 };
    const diferencias: object[] = [];
    const comparar = (que: string, sala: readonly (number | null)[], pagina: readonly (number | null)[], donde: object): void => {
      if (sala.join() !== pagina.join()) diferencias.push({ que, sala, pagina, ...donde });
    };
    for (let caso = 0; caso < 12_000; caso++) {
      const { lista, t } = alAzar(r);
      const quien = (linea: number): string => lista[linea] ?? "";
      const tocadas: number[] = [];
      let sala = resolverTanda(t, quien, tocadas) as ResultadoDeLaTanda;
      comparar("si nadie cierra el evento", sala.duenos, enLaPagina(lista, t, []), { lista, t });
      if (sala.ausencias.length > 0) vistas.conRepetidas++;
      for (let quedan = r(7); quedan > 0; quedan--) {
        const premio = r(t.premios);
        const lugar = sala.lugares[premio] ?? null;
        if (lugar === null) continue;
        const antes = sala;
        tocadas.push(lugar);
        sala = resolverTanda(t, quien, tocadas) as ResultadoDeLaTanda;
        comparar("con lo declarado", sala.duenos, enLaPagina(lista, t, sala.ausencias.map((a) => a.lugar)), { lista, t, tocadas: [...tocadas] });
        const losOtros = (x: ResultadoDeLaTanda): (number | null)[] => x.duenos.filter((_, p) => p !== premio);
        comparar("un premio que la sala ya vio cambió de manos", losOtros(antes), losOtros(sala), { lista, t, tocadas: [...tocadas] });
        const nuevas = sala.ausencias.slice(antes.ausencias.length).map((a) => a.motivo);
        vistas.toques++;
        if (nuevas.includes("otro-premio")) vistas.cedeElSuplente++;
        if (nuevas.includes("misma-persona")) vistas.otraLineaDelAusente++;
        if (sala.duenos[premio] === null) vistas.sinDueno++;
      }
    }
    expect(diferencias.slice(0, 2), `${diferencias.length} diferencias`).toEqual([]);
    // Que las tandas hayan pasado de verdad por cada cosa, muchas veces.
    for (const [que, cuantas] of Object.entries(vistas)) expect(cuantas, que).toBeGreaterThan(1_000);
  });

  it("al suplente que cede hay que declararlo: si no, la página le sacaría a alguien un premio que ya se mostró", () => {
    // Falta Nora, que tenía el primero. La suplente es la otra línea de Beto, que ya tiene el segundo.
    const t = tanda(2, NORA, BETO1, BETO2, LUZ);
    const sala = resolverTanda(t, nombreDe, [0]);
    expect(sala?.duenos).toEqual([LUZ, BETO1]);
    expect(enLaPagina(LISTA, t, sala?.ausencias.map((a) => a.lugar) ?? [])).toEqual([LUZ, BETO1]);
    // Declarando solo a Nora, Beto pasaría al primero y perdería el segundo.
    expect(enLaPagina(LISTA, t, [0])).toEqual([BETO2, LUZ]);
  });
});
