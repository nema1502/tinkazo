import { describe, expect, it } from "vitest";
import { CENTAVO } from "../campana/comision";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { campanaDeEjemplo } from "../campana/ejemplo";
import type { Campana } from "../campana/modelo";
import { HASTA_MS } from "../campana/precio-de-antes";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import { type ControlDeComision, claveDeLoPagado, crearControlDeComision } from "./campana-comision";

/**
 * El panel de quien pagó con el precio de antes y abre su campaña con el sitio ya cambiado: no le pide nada más, con la misma regla que la
 * sala (`activar-precio-de-antes.test.ts`). El mismo monto pagado después de la fecha no alcanza.
 */
const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const AHORA = HASTA_MS + 3_600_000;
const ORIGEN = cuentaDePrueba(5);
const COBRO = { precio: d(6.99), personas: 250 };

const conDolares: Partial<Campana> = { premios: [d(40), d(40), d(40)], aforo: 250 };
const enMano: Partial<Campana> = { premios: [0n, 0n], premioEnMano: { es: "Auriculares", en: "Headphones" }, aforo: 150 };

interface Pago {
  llego: number;
  cuandoMs: number;
}

/** El almacén de un aparato, con lo que se anotó en él. */
function aparato(umbral?: bigint): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const m = new Map<string, string>();
  if (umbral !== undefined) m.set(claveDeLoPagado(campanaDeEjemplo(AHORA).evento), JSON.stringify({ pagada: "", umbral: String(umbral), pagos: [] }));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/** El estado del panel con esos pagos en la red, y cuántas veces la miró. Con `"caida"`, la red no contesta. */
async function estadoCon(campana: Partial<Campana>, pagos: readonly Pago[] | "caida", almacen: ReturnType<typeof aparato> | null = null): Promise<{ tipo: string; miradas: number }> {
  const { control, miradas } = controlCon(campana, pagos, almacen, true);
  await control.mirar();
  return { tipo: control.estado().tipo, miradas: miradas() };
}

function controlCon(campana: Partial<Campana>, pagos: readonly Pago[] | "caida", almacen: ReturnType<typeof aparato> | null, enPrevia: boolean): { control: ControlDeComision; miradas: () => number } {
  let miradas = 0;
  const suya: Campana = { ...campanaDeEjemplo(AHORA), identidad: "persona", ...campana };
  const control = crearControlDeComision(
    {
      comision: () => ({ ...COBRO, cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1), costoPremio: d(1.99) }),
      evento: () => COBRO,
      billetera: async () => "google",
      mirarRed: async (b, umbral) => {
        miradas++;
        if (pagos === "caida") return { tipo: "sin-consulta" };
        const suma = pagos.filter((p) => b.hasta === undefined || p.cuandoMs / 1000 <= b.hasta).reduce((a, p) => a + d(p.llego), 0n);
        return { tipo: suma >= umbral ? "pagada" : "no-pagada", suma };
      },
      saldo: async () => d(5_000),
      portero: async () => "atiende",
      pagar: async () => ({ tipo: "listo", hash: null }),
      confirmar: async () => null,
      puedeVolverALista: async () => true,
      cargar: () => undefined,
      candado: (_nombre, f) => f(),
    },
    {
      campana: () => suya,
      pide: () => null,
      cuenta: () => ORIGEN,
      enPrevia: () => enPrevia,
      crearSala: async () => null,
      alCambiar: () => undefined,
      aviso: () => undefined,
      tx: (clave) => TEXTOS_SALA_CAMPANA.es[clave] ?? clave,
      idioma: () => "es",
      ahora: () => AHORA,
      esperar: () => () => undefined,
      almacen,
      puedeEntrar: () => true,
      conBorrador: () => true,
      porActivar: () => true,
    },
  );
  return { control, miradas: () => miradas };
}

describe("el panel con un pago del precio de antes", () => {
  // Lo que llegaba: 2,40 de tres premios de 40, o 3 de un evento de hasta 150, menos el costo del retiro.
  it.each<[string, Partial<Campana>, number]>([
    ["premios en dólares", conDolares, 1.9],
    ["premio en mano", enMano, 2.5],
    ["premio en mano, con el tamaño que le puso el armador de ahora", { ...enMano, aforo: 250 }, 2.5],
  ])("%s: pagado a tiempo está pagado, y un segundo después no", async (_como, campana, llego) => {
    expect((await estadoCon(campana, [{ llego, cuandoMs: HASTA_MS }])).tipo).toBe("pagada");
    expect((await estadoCon(campana, [{ llego, cuandoMs: HASTA_MS + 1_000 }])).tipo).toBe("lista");
  });

  it("uno que tampoco alcanzaba antes no está pagado, y la red se mira una sola vez", async () => {
    expect(await estadoCon(conDolares, [{ llego: 1.89, cuandoMs: HASTA_MS }])).toEqual({ tipo: "lista", miradas: 1 });
  });

  it("lo que este aparato ya vio pagado se recuerda: la próxima vez abre sin la red, también lo que anotó la página de antes", async () => {
    for (const [campana, llego] of [[conDolares, 1.9], [enMano, 2.5]] as const) {
      const a = aparato();
      expect((await estadoCon(campana, [{ llego, cuandoMs: HASTA_MS }], a)).tipo).toBe("pagada");
      expect(await estadoCon(campana, "caida", a)).toEqual({ tipo: "pagada", miradas: 0 });
      // La página de antes anotaba lo que tenía que llegar ese día, que es menos que lo de ahora.
      expect(await estadoCon(campana, "caida", aparato(d(llego)))).toEqual({ tipo: "pagada", miradas: 0 });
    }
  });

  it("lo anotado no alcanza si es menos que lo de antes, o si después se agrandaron los premios", async () => {
    expect((await estadoCon(conDolares, "caida", aparato(d(1.89)))).tipo).toBe("sin-mirar");
    expect((await estadoCon({ ...conDolares, premios: [d(80), d(80), d(80)] }, "caida", aparato(d(1.9)))).tipo).toBe("sin-mirar");
    // Con premios grandes lo de antes era más que el precio de ahora: lo pagado con el de ahora se sigue recordando.
    expect(await estadoCon({ ...conDolares, premios: [d(900)] }, "caida", aparato(d(6.49)))).toEqual({ tipo: "pagada", miradas: 0 });
  });

  it("con el precio de ahora está pagado, sin mirar el de antes", async () => {
    expect(await estadoCon(conDolares, [{ llego: 6.49, cuandoMs: AHORA }])).toEqual({ tipo: "pagada", miradas: 1 });
  });
});

/** Con el sorteo ya hecho, lo que dice el pago sobre el precio que vio quien organiza. */
describe("con qué precio se pagó", () => {
  const ochoGrandes: Partial<Campana> = { premios: Array<bigint>(8).fill(d(500)), aforo: 250 };
  const con = (campana: Partial<Campana>, pagos: readonly Pago[] | "caida", a: ReturnType<typeof aparato> | null = null): Promise<boolean | null> =>
    controlCon(campana, pagos, a, false).control.pagadaConElDeAntes();

  it("lo dice el pago, tenga o no tamaño la campaña, y desde cualquier aparato", async () => {
    for (const aforo of [undefined, 250]) {
      const { premios } = conDolares;
      const campana: Partial<Campana> = { ...(premios ? { premios } : {}), ...(aforo === undefined ? {} : { aforo }) };
      expect(await con(campana, [{ llego: 1.9, cuandoMs: HASTA_MS }])).toBe(true);
      expect(await con(campana, [{ llego: 6.49, cuandoMs: HASTA_MS }])).toBe(false);
      expect(await con(campana, [{ llego: 1.9, cuandoMs: HASTA_MS + 1_000 }])).toBe(false);
      expect(await con(campana, [])).toBe(false);
    }
  });

  it("con premios grandes el de antes era más caro que el de ahora: también se distinguen", async () => {
    expect(await con(ochoGrandes, [{ llego: 79.5, cuandoMs: HASTA_MS }])).toBe(true);
    expect(await con(ochoGrandes, [{ llego: 6.49, cuandoMs: HASTA_MS }])).toBe(false);
  });

  it("lo que anotó este aparato alcanza sin la red, y sin nada que ver no dice que no", async () => {
    expect(await con(conDolares, "caida", aparato(d(1.9)))).toBe(true);
    expect(await con(conDolares, "caida", aparato(d(6.49)))).toBe(false);
    expect(await con(conDolares, "caida")).toBeNull();
    expect(await con(ochoGrandes, "caida", aparato(d(6.49)))).toBeNull();
  });

  it("con el pago del precio nuevo anotado en este aparato no se mira la red, y se sabe en el momento", async () => {
    for (const campana of [conDolares, { ...enMano, aforo: 250 }]) {
      const { control, miradas } = controlCon(campana, [{ llego: 6.49, cuandoMs: HASTA_MS }], aparato(d(6.49)), false);
      expect(control.seSabeSiEsDeAntes()).toBe(false);
      expect(await control.pagadaConElDeAntes()).toBe(false);
      expect(miradas()).toBe(0);
    }
  });

  it("quien lo acaba de pagar acá tampoco la espera, también con premios grandes y después de recargar", async () => {
    const a = aparato();
    const { control, miradas } = controlCon(ochoGrandes, [], a, true);
    await control.mirar();
    await control.pagar();
    expect(control.estado().tipo).toBe("pagada");
    const antes = miradas();
    expect(await control.pagadaConElDeAntes()).toBe(false);
    expect(miradas()).toBe(antes);
    const otraVez = controlCon(ochoGrandes, "caida", a, false);
    expect(await otraVez.control.pagadaConElDeAntes()).toBe(false);
    expect(otraVez.miradas()).toBe(0);
  });

  it("lo que se sabe en el momento: nada hasta que la red contesta, y después eso", async () => {
    const { control } = controlCon(conDolares, [{ llego: 1.9, cuandoMs: HASTA_MS }], null, false);
    expect(control.seSabeSiEsDeAntes()).toBeNull();
    await control.pagadaConElDeAntes();
    expect(control.seSabeSiEsDeAntes()).toBe(true);
  });

  it("la red se pregunta una sola vez", async () => {
    const { control, miradas } = controlCon(conDolares, [{ llego: 1.9, cuandoMs: HASTA_MS }], null, false);
    expect([await control.pagadaConElDeAntes(), await control.pagadaConElDeAntes()]).toEqual([true, true]);
    expect(miradas()).toBe(1);
  });

  it("quien pregunta con la respuesta todavía en camino espera esa misma, y una que falló se vuelve a pedir", async () => {
    const { control, miradas } = controlCon(conDolares, [{ llego: 1.9, cuandoMs: HASTA_MS }], null, false);
    expect(await Promise.all([control.pagadaConElDeAntes(), control.pagadaConElDeAntes()])).toEqual([true, true]);
    expect(miradas()).toBe(1);
    const sinRed = controlCon(conDolares, "caida", null, false);
    expect([await sinRed.control.pagadaConElDeAntes(), await sinRed.control.pagadaConElDeAntes()]).toEqual([null, null]);
    expect(sinRed.miradas()).toBe(2);
  });
});
