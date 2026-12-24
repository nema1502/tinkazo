import { beforeEach, describe, expect, it } from "vitest";
import { CLAVE_DE_LAS_OTRAS_SALAS, CLAVE_ORG, type FaseDeSala, type MemoriaDeOrg, borrarOrg, guardarOrg, leerOrg } from "../sala/campana-org";
import { cuentaDePrueba } from "./cuentas-de-prueba";
import { CLAVE_DE_LA_MEMORIA, LAS_DE_OTRAS_CUENTAS, apartarLaSorteada, hayUnaEnCurso, lasQueEsperan, plegarLasQueEsperan, traerLaQueEspera } from "./premios-aparte";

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

  it("no saca de su lugar a una campaña que todavía no sorteó", () => {
    poner(memoria("A"));
    plegar();
    poner(memoria("B", { fase: "lista" }));
    expect(hayUnaEnCurso(almacen, RED, AHORA, null)).toBe(true);
    expect(traerLaQueEspera(almacen, RED, id("A"), AHORA, null)).toBe(false);
    expect([enCurso(), esperan()]).toEqual([id("B"), [id("A")]]);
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
