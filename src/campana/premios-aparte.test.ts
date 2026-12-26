import { beforeEach, describe, expect, it } from "vitest";
import { CLAVE_DE_LAS_OTRAS_SALAS, CLAVE_ORG, type FaseDeSala, type MemoriaDeOrg, borrarOrg, guardarOrg, leerOrg } from "../sala/campana-org";
import { cuentaDePrueba } from "./cuentas-de-prueba";
import {
  CLAVE_DE_LA_MEMORIA,
  LAS_DE_OTRAS_CUENTAS,
  apartarLaSorteada,
  dejarLibreElLugar,
  faseEnCurso,
  laSinTerminar,
  lasQueEsperan,
  plegarLasQueEsperan,
  traerLaQueEspera,
  volverALaSinTerminar,
} from "./premios-aparte";

/** La campaña ya sorteada que todavía espera mandar un premio se aparta sin borrar nada, y vuelve entera (issue 848). */
const AHORA = 1_800_000_000_000;
const DIA = 24 * 3_600_000;
const RED = "mainnet";
const A = cuentaDePrueba(1);
const B = cuentaDePrueba(2);

let guardado: Map<string, string>;
let lleno: boolean;
const almacen: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => {
    if (lleno) throw new Error("sin lugar");
    guardado.set(k, v);
  },
  removeItem: (k) => void guardado.delete(k),
};
const id = (letra: string): string => letra.repeat(8);
/** Una campaña en este navegador. Sorteada hace dos días, salvo que se diga otra cosa: su primer día ya pasó. */
const memoria = (letra: string, x: { fase?: FaseDeSala; cuenta?: string; primerDia?: number; vence?: number } = {}): MemoriaDeOrg => ({
  sala: {
    id: id(letra),
    token: letra.repeat(22),
    clave: "C".repeat(22),
    vence: x.vence ?? AHORA + 5 * DIA,
    venceSinEspera: x.primerDia ?? AHORA - DIA,
    servicio: "https://s.tinkazo.app",
    evento: `evento-${letra.toLowerCase()}`,
    red: RED,
  },
  fase: x.fase ?? "sorteada",
  ...(x.cuenta === undefined ? {} : { cuenta: x.cuenta }),
});
const poner = (m: MemoriaDeOrg): void => guardarOrg(almacen, m, AHORA);
const enCurso = (cuenta: string | null = null): string | null => leerOrg(almacen, AHORA, RED, cuenta)?.sala.id ?? null;
const esperan = (cuenta: string | null = null): string[] => lasQueEsperan(almacen, RED, AHORA, cuenta);
const plegar = (): void => plegarLasQueEsperan(almacen, RED, AHORA);

beforeEach(() => {
  guardado = new Map();
  lleno = false;
});

describe("los premios que esperan, a un costado", () => {
  it("usa la misma memoria que el panel de quien organiza", () => {
    expect([CLAVE_DE_LA_MEMORIA, LAS_DE_OTRAS_CUENTAS]).toEqual([CLAVE_ORG, CLAVE_DE_LAS_OTRAS_SALAS]);
  });

  it("al día siguiente se aparta sola, y al traerla vuelve igual que estaba", () => {
    const m = memoria("A", { cuenta: A });
    poner(m);
    plegar();
    expect(enCurso()).toBeNull();
    expect(esperan()).toEqual([id("A")]);
    expect(traerLaQueEspera(almacen, RED, id("A"), AHORA, A)).toBe(true);
    expect(leerOrg(almacen, AHORA, RED, A)).toEqual(m);
    expect(esperan()).toEqual([]);
  });

  it.each([
    ["en su primer día", { primerDia: AHORA + 3_600_000 }],
    ["sin sortear todavía", { fase: "cerrada" as const }],
  ])("%s sigue en su lugar", (_que, x) => {
    poner(memoria("A", x));
    plegar();
    expect(enCurso()).toBe(id("A"));
    expect(esperan()).toEqual([]);
  });

  it("una que no espera más que su día tampoco se aparta: se va con él, como siempre", () => {
    const m = memoria("A");
    delete m.sala.venceSinEspera;
    poner(m);
    plegar();
    expect(enCurso()).toBe(id("A"));
  });

  it("Hacer otro sorteo la aparta ya, y solo a una sorteada", () => {
    poner(memoria("A", { primerDia: AHORA + 3_600_000 }));
    expect(apartarLaSorteada(almacen, RED, id("A"), AHORA)).toBe(true);
    expect([enCurso(), esperan()]).toEqual([null, [id("A")]]);
    poner(memoria("B", { fase: "abierta" }));
    expect(apartarLaSorteada(almacen, RED, id("B"), AHORA)).toBe(false);
    expect(enCurso()).toBe(id("B"));
  });

  it("crear otra campaña no pisa a la que espera, ni dejar esa otra la borra", () => {
    poner(memoria("A"));
    plegar();
    poner(memoria("B", { fase: "abierta" }));
    expect([enCurso(), esperan()]).toEqual([id("B"), [id("A")]]);
    borrarOrg(almacen, RED, null, id("B"));
    expect([enCurso(), esperan()]).toEqual([null, [id("A")]]);
  });

  it.each(["lista", "abierta", "cerrada"] as const)("con otra %s se va a la que espera y se vuelve, y cada una sigue igual que estaba", (fase) => {
    const [a, b] = [memoria("A", { cuenta: A }), { ...memoria("B", { fase, cuenta: A }), mostradas: [3], pendientes: [{ n: 2, motivo: "pidio" as const }] }];
    poner(a);
    plegar();
    poner(b);
    expect(faseEnCurso(almacen, RED, AHORA, A)).toBe(fase);
    expect(traerLaQueEspera(almacen, RED, id("A"), AHORA, A)).toBe(true);
    expect(leerOrg(almacen, AHORA, RED, A)).toEqual(a);
    // La que no terminó no es una con premios sin mandar.
    expect([laSinTerminar(almacen, RED, AHORA, A), esperan(A)]).toEqual([id("B"), []]);
    expect(traerLaQueEspera(almacen, RED, id("B"), AHORA, A)).toBe(true);
    expect(leerOrg(almacen, AHORA, RED, A)).toEqual(b);
    expect([laSinTerminar(almacen, RED, AHORA, A), esperan(A)]).toEqual([undefined, [id("A")]]);
  });

  it("no saca de su lugar a la que se está sorteando", () => {
    poner(memoria("A"));
    plegar();
    poner(memoria("B", { fase: "sellada" }));
    expect(traerLaQueEspera(almacen, RED, id("A"), AHORA, null)).toBe(false);
    expect([enCurso(), esperan()]).toEqual([id("B"), [id("A")]]);
  });

  it("la que quedó sin terminar vuelve sola cuando el lugar queda libre, y no antes", () => {
    poner(memoria("A"));
    plegar();
    poner(memoria("B", { fase: "abierta" }));
    traerLaQueEspera(almacen, RED, id("A"), AHORA, null);
    volverALaSinTerminar(almacen, RED, AHORA);
    expect(enCurso()).toBe(id("A"));
    plegar();
    volverALaSinTerminar(almacen, RED, AHORA);
    expect([enCurso(), esperan()]).toEqual([id("B"), [id("A")]]);
  });

  it("ninguna se pierde aunque esperen muchas, ni la que no terminó ni una sorteada", () => {
    poner(memoria("A"));
    plegar();
    poner(memoria("B", { fase: "abierta", vence: AHORA + 3_600_000 }));
    traerLaQueEspera(almacen, RED, id("A"), AHORA, null);
    for (const l of "CDEFGHJKLMNP") {
      plegar();
      poner(memoria(l));
    }
    plegar();
    expect(laSinTerminar(almacen, RED, AHORA, null)).toBe(id("B"));
    expect(esperan()).toEqual([..."ACDEFGHJKLMNP"].map(id));
  });

  it("con muchas sin terminar a un costado, Hacer otro sorteo guarda igual la sorteada", () => {
    for (const l of "CDEFGHJKLMNP") poner(memoria(l, { fase: "abierta" }));
    poner(memoria("A", { primerDia: AHORA + 3_600_000 }));
    expect(apartarLaSorteada(almacen, RED, id("A"), AHORA)).toBe(true);
    expect([enCurso(), esperan()]).toEqual([null, [id("A")]]);
  });

  it("otra pestaña que guarda la suya no pisa a la que se trajo, para ningún lado", () => {
    const [a, b] = [memoria("A"), memoria("B", { fase: "abierta" })];
    poner(a);
    plegar();
    poner(b);
    traerLaQueEspera(almacen, RED, id("A"), AHORA, null);
    poner(b);
    expect([enCurso(), esperan()]).toEqual([id("B"), [id("A")]]);
    poner(a);
    expect([enCurso(), laSinTerminar(almacen, RED, AHORA, null)]).toEqual([id("A"), id("B")]);
    // Dejar la suya desde esa pestaña no se lleva a la que está en curso.
    borrarOrg(almacen, RED, null, id("B"));
    expect([enCurso(), laSinTerminar(almacen, RED, AHORA, null)]).toEqual([id("A"), undefined]);
  });

  it.each(["abierta", "cerrada", "sellada"] as const)("otra campaña nueva no pisa a una %s: puede tener gente, y espera a un costado", (fase) => {
    const a = memoria("A", { fase, cuenta: A });
    poner(a);
    poner(memoria("B", { fase: "lista", cuenta: A }));
    expect([enCurso(A), laSinTerminar(almacen, RED, AHORA, A)]).toEqual([id("B"), id("A")]);
    // Al dejar la nueva, la de antes vuelve entera.
    borrarOrg(almacen, RED, A, id("B"));
    volverALaSinTerminar(almacen, RED, AHORA);
    expect(leerOrg(almacen, AHORA, RED, A)).toEqual(a);
  });

  it("tampoco si estaba con las de otras cuentas porque después entró otra", () => {
    poner(memoria("A", { fase: "abierta", cuenta: A }));
    poner(memoria("B", { fase: "abierta", cuenta: B }));
    poner(memoria("C", { fase: "abierta", cuenta: A }));
    expect([enCurso(A), laSinTerminar(almacen, RED, AHORA, A)]).toEqual([id("C"), id("A")]);
    expect([enCurso(B), laSinTerminar(almacen, RED, AHORA, B)]).toEqual([id("B"), undefined]);
  });

  it("una sin abrir se reemplaza como siempre, y la sala anterior del mismo evento también", () => {
    poner(memoria("A", { fase: "lista" }));
    poner(memoria("B", { fase: "abierta" }));
    const deNuevo = memoria("C", { fase: "lista" });
    poner({ ...deNuevo, sala: { ...deNuevo.sala, evento: "evento-b" } });
    expect([enCurso(), laSinTerminar(almacen, RED, AHORA, null)]).toEqual([id("C"), undefined]);
  });

  it("para ir a la que está por activar, la ya sorteada deja libre el lugar, y una sin terminar no", () => {
    expect(dejarLibreElLugar(almacen, RED, AHORA, null)).toBe(true);
    poner(memoria("A", { primerDia: AHORA + 3_600_000 }));
    expect(dejarLibreElLugar(almacen, RED, AHORA, null)).toBe(true);
    expect([enCurso(), esperan()]).toEqual([null, [id("A")]]);
    poner(memoria("B", { fase: "abierta" }));
    expect(dejarLibreElLugar(almacen, RED, AHORA, null)).toBe(false);
    expect(enCurso()).toBe(id("B"));
  });

  it("con varias se van turnando: la que se aparta última queda última", () => {
    for (const l of ["A", "B"]) {
      poner(memoria(l));
      plegar();
    }
    expect(esperan()).toEqual([id("A"), id("B")]);
    traerLaQueEspera(almacen, RED, id("A"), AHORA, null);
    // Con una sorteada a la vista, se intercambian.
    expect(traerLaQueEspera(almacen, RED, id("B"), AHORA, null)).toBe(true);
    expect([enCurso(), esperan()]).toEqual([id("B"), [id("A")]]);
  });

  it("cada cuenta ve las suyas, y la de otra cuenta no pierde su lugar", () => {
    poner(memoria("A", { cuenta: A }));
    plegar();
    poner(memoria("B", { cuenta: B, fase: "abierta" }));
    expect([esperan(A), esperan(B)]).toEqual([[id("A")], []]);
    expect(traerLaQueEspera(almacen, RED, id("A"), AHORA, A)).toBe(true);
    expect([enCurso(A), enCurso(B)]).toEqual([id("A"), id("B")]);
  });

  it("al tomarla de nuevo desde Tus campañas, la copia de antes ya no espera: su llave cambió", () => {
    poner(memoria("A"));
    plegar();
    poner({ ...memoria("A"), sala: { ...memoria("A").sala, token: "N".repeat(22) } });
    expect(esperan()).toEqual([]);
  });

  it("pasado el último día ya no espera nadie", () => {
    poner(memoria("A"));
    plegar();
    expect(lasQueEsperan(almacen, RED, AHORA + 6 * DIA, null)).toEqual([]);
    expect(traerLaQueEspera(almacen, RED, id("Z"), AHORA, null)).toBe(false);
  });

  it("si el navegador no tiene lugar no se aparta nada, y una memoria que no se entiende no rompe", () => {
    poner(memoria("A"));
    lleno = true;
    expect(apartarLaSorteada(almacen, RED, id("A"), AHORA)).toBe(false);
    expect(enCurso()).toBe(id("A"));
    lleno = false;
    guardado.set(CLAVE_ORG, "{ no");
    expect(esperan()).toEqual([]);
    expect(lasQueEsperan(null, RED, AHORA, null)).toEqual([]);
    guardado.set(CLAVE_ORG, JSON.stringify({ esperan: { [RED]: [null, 3, { sala: 1 }] }, otras: 4 }));
    expect(esperan()).toEqual([]);
    expect(() => plegar()).not.toThrow();
  });
});
