// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Los premios en dólares en el panel (issue 584): la cuenta de quien ganó llega sola a su fila, y solo un premio libre según la
 * sala lleva Mandar. Con la sala de mentira y dos compus mirando la misma. Acá no se abre ninguna ventana ni se mueve plata.
 */
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { cuentaDelPremioActiva } from "../campana/cuenta-del-premio";
import { cuentaDePrueba, lineaDePrueba } from "../campana/cuentas-de-prueba";
import { leerCampana } from "../campana/modelo";
import { anotarPagos, pagosDeOtras } from "../campana/pagos-de-campanas";
import { ponerPaso, reiniciarElPuente } from "../campana/puente";
import { lasQueEsperan, traerLaQueEspera } from "../campana/premios-aparte";
import { guardarOrg, leerOrg } from "../sala/campana-org";
import type { PlazoDeLosPremios, PremioEnSala } from "../sala/campana-premios";
import { type PremioParaMandar, crearPremiosDelPanel } from "./campana-premios";
import { premiosEnSalaReal } from "./campana-premios-real";
import { SALA, type Mundo, type Panel, campanaDeArchivo, cerrarTodos, mundo, nuevoPanel, suelta, texto, vistaDe } from "./campana-sala-mundo";

const PREMIOS = ["400000000", "400000000"];
const TX = "ab".repeat(32);
const DE_ANA = cuentaDePrueba(7);

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  reiniciarElPuente();
});
afterEach(() => {
  cerrarTodos();
  reiniciarElPuente();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** La sala de mentira, con los premios que lee cada compu, y la red. */
interface SalaDeMentira {
  premios: PremioEnSala[];
  /** Desde cuándo existe y hasta cuándo esperan los premios, si lo dice. */
  plazo?: PlazoDeLosPremios;
  caida: boolean;
  /** Una sala de antes, sin los premios. */
  vieja?: boolean;
  enLaRed: Set<string>;
  /** Los pagos que entraron en la red y fallaron. */
  fallaron: Set<string>;
  asuntos: string[];
}
const salaDeMentira = (): SalaDeMentira => ({ premios: [{}, {}], caida: false, enLaRed: new Set(), fallaron: new Set(), asuntos: [] });

interface Compu {
  m: Mundo;
  p: Panel;
  abiertas: { para: string; enSala?: PremioParaMandar }[];
  /** La ventana que dijo cada paso de apartar y de soltar. */
  ventanas: string[];
}

async function compu(s: SalaDeMentira, bandera: { soloDecide?: boolean } = {}): Promise<Compu> {
  const m = mundo();
  const abiertas: Compu["abiertas"] = [];
  const ventanas: string[] = [];
  const liberar = (puesto: number, tx: string): boolean => {
    const p = s.premios[puesto] as PremioEnSala;
    if (p.estado !== "apartado" || p.tx !== tx) return false;
    delete p.estado;
    delete p.destino;
    delete p.tx;
    return true;
  };
  m.deps.mandarPremio = {
    puede: async () => true,
    abrir: async (premio) => {
      abiertas.push(premio);
      return "abierta";
    },
    enSala: {
      ...bandera,
      leer: async (_s, alSaber) => {
        if (s.plazo) alSaber(s.plazo);
        return s.caida ? "red" : s.vieja ? "sin-ruta" : structuredClone(s.premios);
      },
      apartar: async (_s, puesto, x) => {
        const p = s.premios[puesto] as PremioEnSala;
        if (p.estado) return p.estado === "mandado" ? "mandado" : "en-camino";
        if ((p.cuenta ?? null) !== x.cuenta) return "cambio";
        Object.assign(p, { estado: "apartado", destino: x.destino, tx: x.tx });
        ventanas.push(x.quien);
        return "ok";
      },
      anotar: async (_s, puesto, pago) => {
        Object.assign(s.premios[puesto] as PremioEnSala, { estado: "mandado", ...pago });
        return "ok";
      },
      descartar: async (_s, puesto, cuenta) => {
        const p = s.premios[puesto] as PremioEnSala;
        if (p.cuenta !== cuenta) return "cambio";
        delete p.cuenta;
        return "ok";
      },
      mandado: async (_s, puesto, tx) => {
        const p = s.premios[puesto] as PremioEnSala;
        if (p.tx === tx) p.estado = "mandado";
        return p.tx === tx;
      },
      soltar: async (_s, puesto, x) => {
        ventanas.push(x.quien);
        return liberar(puesto, x.tx);
      },
      fallo: async (_s, puesto, tx) => liberar(puesto, tx),
      // Una sala de antes, que no mira la red: la mira el panel. Con la que sí, en `campana-premio-en-camino.test.ts`.
      comprobar: async () => "sin-paso",
      enLaRed: async (tx) => (s.enLaRed.has(tx) ? "entro" : s.fallaron.has(tx) ? "fallo" : "duda"),
      ayuda: (asunto) => {
        s.asuntos.push(asunto);
        return "#";
      },
    },
  };
  const leida = leerCampana(JSON.parse(JSON.stringify(campanaDeArchivo({ identidad: "persona", premios: PREMIOS }))));
  if (!leida.ok) throw new Error(leida.campo);
  m.deps.campanaDeSala = async () => leida.campana;
  guardarOrg(m.almacen, { sala: SALA, fase: "sorteada" });
  m.sala.fase = "sorteada";
  const p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
  await suelta(3);
  ponerPaso({
    paso: "resultado",
    otraBilletera: false,
    enMano: true,
    filas: [
      { cuenta: lineaDePrueba(1), nombre: "Ana P.", avisada: true, alta: "esperando", codigo: "0421" },
      { cuenta: lineaDePrueba(2), nombre: "Beto R.", avisada: true, alta: "esperando", codigo: "7310" },
    ],
  });
  await suelta(6);
  return { m, p, abiertas, ventanas };
}

const fila = (c: Compu, n: number): HTMLElement => c.p.raiz.querySelectorAll<HTMLElement>("#cpo-ganadoras > li")[n] as HTMLElement;
const boton = (c: Compu, n: number, rotulo: string): HTMLButtonElement | undefined =>
  [...fila(c, n).querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === rotulo);
const dice = (c: Compu, n: number, t: string): Promise<void> => vi.waitFor(() => expect(fila(c, n).textContent).toContain(t));

describe("la cuenta de quien ganó en su fila", () => {
  it("la fila dice si llegó, y Mandar abre con la cuenta de esa fila", async () => {
    const s = salaDeMentira();
    s.premios[0] = { cuenta: DE_ANA };
    const c = await compu(s);
    // Con el principio y el final, para compararla con la que ve quien ganó en su celular.
    await dice(c, 0, `Cuenta lista: ${DE_ANA.slice(0, 4)}…${DE_ANA.slice(-4)}`);
    await dice(c, 1, "Falta su cuenta");
    expect(texto(c.p, "#cpo-linea")).toBe("Mirá el código en el celular de quien ganó, compará sus letras con las de su fila y tocá Mandar. Si falta su cuenta, pedile que toque Recibir mi premio.");
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas).toHaveLength(1));
    expect(c.abiertas[0]).toMatchObject({ para: "Ana P., lugar 1", enSala: { destino: DE_ANA } });
  });

  it("dice de dónde vino: la hora, en la zona de la campaña, y las letras que ve quien ganó, también en la ventana", async () => {
    const s = salaDeMentira();
    // 01:40 en hora universal son las 21:40 del día anterior en La Paz.
    s.premios[0] = { cuenta: DE_ANA, dejada: Date.UTC(2026, 11, 22, 1, 40), letras: "KXRP" };
    const c = await compu(s);
    const linea = "La dejó desde su celular, a las 21:40. Letras: KXRP";
    await dice(c, 0, linea);
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas[0]?.enSala?.deDonde).toBe(linea));
  });

  it("si la cambia con la ventana abierta, la ventana puede leer la nueva, y descartar saca la que se ve", async () => {
    const s = salaDeMentira();
    s.premios[0] = { cuenta: DE_ANA };
    const c = await compu(s);
    await dice(c, 0, "Cuenta lista");
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas).toHaveLength(1));
    const v = c.abiertas[0]?.enSala as PremioParaMandar;
    const nueva = cuentaDePrueba(8);
    s.premios[0] = { cuenta: nueva, dejada: Date.UTC(2026, 11, 22, 1, 52), letras: "TDHG" };
    expect(await v.apartar({ destino: DE_ANA, tx: TX, cuenta: DE_ANA, sobre: "ARMADO" })).toBe("cambio");
    expect(await v.releer()).toEqual({ destino: nueva, deDonde: "La dejó desde su celular, a las 21:52. Letras: TDHG" });
    expect(await v.descartar(DE_ANA)).toBe("cambio");
    expect(await v.descartar(nueva)).toBe("ok");
    await dice(c, 0, "Falta su cuenta");
    expect(await v.releer()).toEqual({});
  });

  it("la cuenta que llegó después de dibujar la fila también va puesta: Mandar lee de nuevo", async () => {
    const s = salaDeMentira();
    const c = await compu(s);
    await dice(c, 0, "Falta su cuenta");
    s.premios[0] = { cuenta: DE_ANA };
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas[0]?.enSala?.destino).toBe(DE_ANA));
  });

  it("nace apagado, y solo el 1 exacto lo prende", () => {
    expect(cuentaDelPremioActiva()).toBe(false);
    for (const [valor, si] of [["1", true], ["true", false], ["0", false], ["", false]] as const) {
      vi.stubEnv("VITE_CUENTA_DEL_PREMIO", valor);
      expect(cuentaDelPremioActiva(), valor).toBe(si);
    }
  });
});

describe("los premios que esperan más que la lista", () => {
  const DIA = 24 * 3_600_000;

  it("esta compu recuerda la campaña hasta el último día, y lo dice", async () => {
    const s = salaDeMentira();
    const hasta = SALA.vence + 6 * DIA;
    s.plazo = { desde: SALA.vence - DIA, hasta };
    const c = await compu(s);
    await vi.waitFor(() => expect(c.p.raiz.textContent).toContain("Los premios que faltan mandar esperan hasta el"));
    // Pasado el día de la sala, el panel sigue estando en este navegador. Al otro día del plazo, ya no.
    expect(leerOrg(c.m.almacen, SALA.vence + DIA, "testnet", null)).toMatchObject({ sala: { id: SALA.id, vence: hasta } });
    expect(leerOrg(c.m.almacen, hasta + 1, "testnet", null)).toBeNull();
  });

  it("desde cuándo mirar la red lo dice la sala, aunque venza días después", async () => {
    const s = salaDeMentira();
    const desde = SALA.vence - DIA + 5_000;
    s.premios[0] = { cuenta: DE_ANA };
    s.plazo = { desde, hasta: SALA.vence + 6 * DIA };
    const c = await compu(s);
    await dice(c, 0, "Cuenta lista");
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas[0]?.enSala?.desde).toBe(desde / 1000));
  });

  it("cuando la sala ya no los espera, vuelve el día de siempre, también después de recargar", async () => {
    const s = salaDeMentira();
    s.plazo = { desde: SALA.vence - DIA, hasta: SALA.vence + 6 * DIA };
    const una = await compu(s);
    await vi.waitFor(() => expect(una.p.raiz.textContent).toContain("Los premios que faltan mandar esperan hasta el"));
    // El último premio ya está en la red: la sala deja de decir hasta cuándo.
    s.plazo = { desde: SALA.vence - DIA };
    s.premios = [{ cuenta: DE_ANA, estado: "mandado", destino: DE_ANA }, {}];
    await una.m.correr(10_000);
    await vi.waitFor(() => expect(una.p.raiz.textContent).not.toContain("esperan hasta el"));
    expect(leerOrg(una.m.almacen, SALA.vence - 1, "testnet", null)?.sala.vence).toBe(SALA.vence);
    expect(leerOrg(una.m.almacen, SALA.vence + 1, "testnet", null)).toBeNull();
  });

  it("mandado el último después del primer día, no dice una hora que ya pasó", async () => {
    const s = salaDeMentira();
    s.plazo = { desde: SALA.vence - 3 * DIA, hasta: SALA.vence + 4 * DIA };
    const c = await compu(s);
    await vi.waitFor(() => expect(c.p.raiz.textContent).toContain("Los premios que faltan mandar esperan hasta el"));
    const pie = [...c.p.raiz.querySelectorAll<HTMLElement>("p")].find((p) => /esperan hasta el/.test(p.textContent ?? ""));
    expect(leerOrg(c.m.almacen, c.m.ahora, "testnet", null)?.sala.venceSinEspera).toBe(SALA.vence - 2 * DIA);
    c.m.ahora = SALA.vence - DIA;
    s.plazo = { desde: SALA.vence - 3 * DIA };
    s.premios = [{ cuenta: DE_ANA, estado: "mandado", destino: DE_ANA }, {}];
    await c.m.correr(10_000);
    await vi.waitFor(() => expect(pie?.hidden).toBe(true));
  });

  it("una sala que no dice desde cuándo existe se cuenta desde su día de siempre, aunque los premios esperen más", async () => {
    const s = salaDeMentira();
    s.premios[0] = { cuenta: DE_ANA };
    s.plazo = { hasta: SALA.vence + 6 * DIA };
    const c = await compu(s);
    await dice(c, 0, "Cuenta lista");
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas[0]?.enSala?.desde).toBe((SALA.vence - DIA) / 1000));
  });

  it("en la compu que tomó la campaña días después, el primer día se cuenta desde que existe la sala", async () => {
    const s = salaDeMentira();
    // Al tomarla, la sala ya decía el último día de los premios.
    const desde = SALA.vence - 3 * DIA;
    s.plazo = { desde, hasta: SALA.vence + 4 * DIA };
    const c = await compu(s);
    await vi.waitFor(() => expect(leerOrg(c.m.almacen, SALA.vence, "testnet", null)?.sala).toMatchObject({ vence: SALA.vence + 4 * DIA, venceSinEspera: desde + DIA }));
  });

  describe("hacer otro sorteo mientras tanto", () => {
    /** La campaña sorteada, con un premio sin mandar que espera varios días. */
    async function esperando(): Promise<{ c: Compu; s: ReturnType<typeof salaDeMentira>; idas: number[]; ultimos: () => string[] }> {
      const s = salaDeMentira();
      s.premios = [{ cuenta: DE_ANA, estado: "mandado", destino: DE_ANA }, {}];
      s.plazo = { desde: SALA.vence - DIA, hasta: SALA.vence + 6 * DIA };
      const c = await compu(s);
      const idas: number[] = [];
      c.m.deps.otroSorteo = () => void idas.push(c.m.ahora);
      c.p.pintar();
      const ultimos = (): string[] => [...c.p.raiz.querySelectorAll("#cpo-acciones button")].slice(-2).map((b) => b.textContent ?? "");
      return { c, s, idas, ultimos };
    }
    const tocar = (c: Compu, texto = "Hacer otro sorteo"): void => [...c.p.raiz.querySelectorAll<HTMLButtonElement>("#cpo-acciones button")].find((b) => b.textContent === texto)?.click();

    it("un toque la aparta entera, sin preguntar ni perder a quién le falta su premio, y otro la trae de vuelta", async () => {
      const { c, idas, ultimos } = await esperando();
      expect(ultimos()).toEqual(["Hacer otro sorteo", "Dejar esta campaña"]);
      const antes = leerOrg(c.m.almacen, c.m.ahora, "testnet", null);
      tocar(c);
      expect(idas).toHaveLength(1);
      expect(vistaDe(c.p)).toBe("elegir");
      expect(leerOrg(c.m.almacen, c.m.ahora, "testnet", null)).toBeNull();
      expect(lasQueEsperan(c.m.almacen, "testnet", c.m.ahora, null)).toEqual([SALA.id]);
      expect(traerLaQueEspera(c.m.almacen, "testnet", SALA.id, c.m.ahora, null)).toBe(true);
      expect(leerOrg(c.m.almacen, c.m.ahora, "testnet", null)).toEqual(antes);
    });

    it("con todos los premios mandados no queda nada que esperar: se deja como siempre", async () => {
      const { c, s, ultimos } = await esperando();
      s.premios[1] = { cuenta: DE_ANA, estado: "mandado", destino: DE_ANA };
      await c.m.correr(10_000);
      expect(ultimos().at(-1)).toBe("Elegir otro archivo");
      expect(ultimos()).not.toContain("Dejar esta campaña");
    });

    it("si ya lo entregó por otro lado la deja, con una pregunta antes, y ningún aviso la vuelve a traer", async () => {
      const { c, idas } = await esperando();
      const linea = c.p.raiz.querySelector("#cpo-linea") as HTMLElement;
      linea.scrollIntoView = vi.fn();
      tocar(c, "Dejar esta campaña");
      expect(vistaDe(c.p)).toBe("olvidar");
      // El botón está al final de una pantalla larga: la pregunta, que queda arriba, se trae a la vista.
      expect(linea.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
      expect(texto(c.p, "#cpo-linea")).toBe("Si la dejás ahora, ya no ves a quién le falta su premio.");
      expect(leerOrg(c.m.almacen, c.m.ahora, "testnet", null)).not.toBeNull();
      [...c.p.raiz.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Sí, dejarla")?.click();
      await suelta(4);
      expect(leerOrg(c.m.almacen, c.m.ahora, "testnet", null)).toBeNull();
      expect(lasQueEsperan(c.m.almacen, "testnet", c.m.ahora, null)).toEqual([]);
      expect(idas).toEqual([]);
    });

    it("si este navegador no la pudo guardar aparte, no se pierde: pregunta antes", async () => {
      const { c, idas } = await esperando();
      c.m.almacen.setItem = () => {
        throw new Error("sin lugar");
      };
      tocar(c);
      expect(idas).toEqual([]);
      expect(vistaDe(c.p)).toBe("olvidar");
    });
  });

  it("una sala que no lo dice queda como siempre", async () => {
    const c = await compu(salaDeMentira());
    await dice(c, 0, "Falta su cuenta");
    expect(c.p.raiz.textContent).not.toContain("esperan hasta el");
    expect(leerOrg(c.m.almacen, SALA.vence + 1, "testnet", null)).toBeNull();
  });
});

describe("solo un premio libre se manda", () => {
  it("apartado en una compu, la otra ya no abre la ventana, aunque su fila todavía muestre Mandar", async () => {
    const s = salaDeMentira();
    const una = await compu(s);
    await dice(una, 0, "Falta su cuenta");
    // La otra compu lo aparta justo después de que esta dibujó su fila.
    s.premios[0] = { estado: "apartado", tx: TX };
    boton(una, 0, "Mandar 40,00")?.click();
    await dice(una, 0, "Premio en camino");
    expect(una.abiertas).toHaveLength(0);
    expect(boton(una, 0, "Mandar 40,00")).toBeUndefined();
    // El premio de la otra persona sigue libre.
    expect(boton(una, 1, "Mandar 40,00")).toBeDefined();
  });

  it("en camino y mandado, la fila dice a qué cuenta va, aunque no sea la que dejó quien ganó", async () => {
    const s = salaDeMentira();
    const otra = cuentaDePrueba(9);
    s.premios = [{ cuenta: DE_ANA, estado: "apartado", destino: otra, tx: TX }, { estado: "mandado", destino: otra, tx: TX }];
    const c = await compu(s);
    const corta = `${otra.slice(0, 4)}…${otra.slice(-4)}`;
    await dice(c, 0, `Premio en camino: ${corta}`);
    await dice(c, 1, `Premio mandado: ${corta}`);
  });

  it("la ventana lleva desde cuándo mirar la red, los pagos que la sala ya conoce, y se identifica igual al apartar y al soltar", async () => {
    const s = salaDeMentira();
    s.premios[1] = { estado: "mandado", tx: TX };
    const c = await compu(s);
    await dice(c, 0, "Falta su cuenta");
    for (const n of [1, 2]) {
      boton(c, 0, "Mandar 40,00")?.click();
      await vi.waitFor(() => expect(c.abiertas).toHaveLength(n));
    }
    const [una, otra] = c.abiertas.map((a) => a.enSala as PremioParaMandar) as [PremioParaMandar, PremioParaMandar];
    // La sala vive 24 horas: desde que existe.
    expect(una.desde).toBe((SALA.vence - 24 * 3_600_000) / 1000);
    expect(una.sabidos()).toEqual([TX]);
    const pago = { destino: DE_ANA, tx: "cd".repeat(32), cuenta: null, sobre: "ARMADO" };
    for (const v of [una, otra]) {
      expect(await v.apartar(pago)).toBe("ok");
      await v.noSalio(pago.tx);
    }
    expect(c.ventanas[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(c.ventanas).toEqual([c.ventanas[0], c.ventanas[0], c.ventanas[2], c.ventanas[2]]);
    expect(c.ventanas[2]).not.toBe(c.ventanas[0]);
  });

  it("el pago de otra campaña de este navegador nunca se ofrece como el de este premio, y el de esta queda anotado para las demás", async () => {
    const s = salaDeMentira();
    s.premios[1] = { estado: "mandado", tx: TX };
    const c = await compu(s);
    const deOtra = "ef".repeat(32);
    anotarPagos(c.m.almacen, "la-otra-campana", [deOtra]);
    await dice(c, 0, "Falta su cuenta");
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas).toHaveLength(1));
    expect(c.abiertas[0]?.enSala?.sabidos()).toEqual([TX, deOtra]);
    expect(pagosDeOtras(c.m.almacen, "la-otra-campana")).toEqual([TX]);
  });

  it("un pago hecho por fuera que era el de este premio queda anotado como mandado", async () => {
    const s = salaDeMentira();
    const c = await compu(s);
    await dice(c, 0, "Falta su cuenta");
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas).toHaveLength(1));
    expect(await c.abiertas[0]?.enSala?.yaEsta({ destino: DE_ANA, tx: TX })).toBe("ok");
    expect(s.premios[0]).toEqual({ estado: "mandado", destino: DE_ANA, tx: TX });
    await dice(c, 0, "Premio mandado");
    expect(boton(c, 0, "Mandar 40,00")).toBeUndefined();
  });

  it("mandado: lo dice y no ofrece ninguna acción más que ver el código", async () => {
    const s = salaDeMentira();
    s.premios[0] = { cuenta: DE_ANA, estado: "mandado", tx: TX };
    const c = await compu(s);
    await dice(c, 0, "Premio mandado");
    expect([...fila(c, 0).querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Ver código"]);
  });

  it("sin saber cómo van los premios no se ofrece mandar ninguno, y Probar de nuevo los lee", async () => {
    const s = salaDeMentira();
    s.caida = true;
    const c = await compu(s);
    await dice(c, 0, "No pudimos ver cómo va este premio.");
    expect(c.p.raiz.textContent).not.toContain("Mandar 40,00");
    s.caida = false;
    boton(c, 0, "Probar de nuevo")?.click();
    await dice(c, 0, "Falta su cuenta");
    expect(boton(c, 0, "Mandar 40,00")).toBeDefined();
  });

  it("si la conexión se cae después, Mandar no abre nada y lo dice", async () => {
    const s = salaDeMentira();
    const c = await compu(s);
    await dice(c, 0, "Falta su cuenta");
    s.caida = true;
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(texto(c.p, "#cpo-aviso")).toBe("Sin conexión. Probá de nuevo."));
    expect(c.abiertas).toHaveLength(0);
  });
});

describe("con la bandera del sitio apagada", () => {
  it("la sala decide igual: un premio que otra compu apartó o mandó no se paga de nuevo, y se dice cómo va", async () => {
    const s = salaDeMentira();
    s.premios[0] = { estado: "mandado", destino: DE_ANA, tx: TX };
    const c = await compu(s, { soloDecide: true });
    await dice(c, 0, "Premio mandado");
    expect(boton(c, 0, "Mandar 40,00")).toBeUndefined();
    // La otra fila es la de siempre: no pide una cuenta que nadie puede dejar.
    expect(fila(c, 1).textContent).not.toContain("Falta su cuenta");
    expect(texto(c.p, "#cpo-linea")).not.toContain("Recibir mi premio");
    // Y si la apartan justo ahora, tocar Mandar no abre nada.
    s.premios[1] = { estado: "apartado", tx: "cd".repeat(32) };
    boton(c, 1, "Mandar 40,00")?.click();
    await dice(c, 1, "Premio en camino");
    expect(c.abiertas).toHaveLength(0);
  });

  it("un premio libre se manda apartándolo en la sala", async () => {
    const c = await compu(salaDeMentira(), { soloDecide: true });
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas[0]?.enSala).toBeDefined());
  });

  it("si la red muestra que el envío falló, la fila lo dice y vuelve a llevar Mandar", async () => {
    const s = salaDeMentira();
    s.premios[0] = { estado: "apartado", tx: TX };
    s.fallaron.add(TX);
    const c = await compu(s, { soloDecide: true });
    await dice(c, 0, "El envío falló y no se movió plata.");
    expect(boton(c, 0, "Mandar 40,00")).toBeDefined();
    expect(fila(c, 0).textContent).not.toContain("Falta su cuenta");
  });

  it("con una sala de antes se manda como siempre, y sin poder saberlo no se abre nada", async () => {
    const s = { ...salaDeMentira(), vieja: true };
    const c = await compu(s, { soloDecide: true });
    boton(c, 0, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(c.abiertas).toHaveLength(1));
    expect(c.abiertas[0]?.enSala).toBeUndefined();
    s.caida = true;
    boton(c, 1, "Mandar 40,00")?.click();
    await vi.waitFor(() => expect(texto(c.p, "#cpo-aviso")).toBe("Sin conexión. Probá de nuevo."));
    expect(c.abiertas).toHaveLength(1);
  });

  it("con la bandera prendida, una sala de antes es no saber: no se ofrece mandar", async () => {
    const c = await compu({ ...salaDeMentira(), vieja: true });
    await dice(c, 0, "No pudimos ver cómo va este premio.");
    expect(boton(c, 0, "Mandar 40,00")).toBeUndefined();
  });

  it("el sitio le pregunta siempre a la sala, y la bandera solo cambia lo que dice la fila", () => {
    expect(premiosEnSalaReal().soloDecide).toBe(true);
    vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
    expect(premiosEnSalaReal().soloDecide).toBe(false);
  });
});

describe("cuánto se le pregunta a la sala", () => {
  /** El panel de premios solo, con el reloj de la prueba. */
  function solo(premios: PremioEnSala[], soloDecide = false, leer: () => Promise<PremioEnSala[]> = async () => premios) {
    const t = { ahora: 1_000_000, lecturas: 0, proximo: null as { f: () => void; ms: number } | null };
    const p = crearPremiosDelPanel({
      sala: {
        soloDecide,
        leer: async () => {
          t.lecturas++;
          return leer();
        },
        apartar: async () => "red",
        anotar: async () => "red",
        descartar: async () => "red",
        mandado: async () => false,
        soltar: async () => false,
        fallo: async () => false,
        comprobar: async () => ({ como: "en-camino" }),
        enLaRed: async () => "duda",
        ayuda: () => "#",
      },
      tx: (k) => k,
      fmt: (k) => k,
      hora: () => "",
      boton: () => document.createElement("button"),
      ahora: () => t.ahora,
      esperar: (f, ms) => {
        t.proximo = { f, ms };
        return () => {
          t.proximo = null;
        };
      },
      alCambiar: () => undefined,
    });
    /** Corre las lecturas que se programaron hasta que no quede ninguna. */
    const correr = async (): Promise<void> => {
      for (let i = 0; i < 1000; i++) {
        await suelta(6);
        const x = t.proximo;
        if (!x) return;
        t.proximo = null;
        t.ahora += x.ms;
        x.f();
      }
      throw new Error("nunca dejó de preguntar");
    };
    return { t, p, correr };
  }
  const HORA = 3_600_000;

  it("la ventana usa lo que contestó su propia lectura, aunque haya otra más nueva sin contestar, y una vieja no la pisa", async () => {
    const respuestas: ((p: PremioEnSala[]) => void)[] = [];
    const { p } = solo([{}], false, () => new Promise((r) => respuestas.push(r)));
    p.mirar({ ...SALA, vence: 1_000_000 + 24 * HORA });
    const de = p.paraMandar(0);
    const otra = p.paraMandar(0);
    respuestas[1]?.([{ cuenta: DE_ANA }]);
    expect(await de).toMatchObject({ destino: DE_ANA });
    // La primera, pedida antes, contesta recién ahora: no trae de vuelta lo de antes.
    respuestas[0]?.([{ estado: "mandado" }]);
    await suelta(6);
    expect(p.fila(0, "Ana", true).libre).toBe(true);
    respuestas[2]?.([{ cuenta: DE_ANA }]);
    expect(await otra).toMatchObject({ destino: DE_ANA });
    p.detener();
  });

  it("con un premio libre que nadie manda deja de preguntar a las dos horas, y vuelve a leer al volver a la pestaña", async () => {
    const { t, p, correr } = solo([{}]);
    p.mirar({ ...SALA, vence: 1_000_000 + 24 * HORA });
    await correr();
    expect(t.ahora - 1_000_000).toBe(2 * HORA);
    const antes = t.lecturas;
    document.dispatchEvent(new Event("visibilitychange"));
    await suelta(6);
    expect(t.lecturas).toBe(antes + 1);
    expect(t.proximo).not.toBeNull();
    // Fuera del resultado ya no se lee, tampoco al volver.
    p.detener();
    document.dispatchEvent(new Event("visibilitychange"));
    await suelta(6);
    expect(t.lecturas).toBe(antes + 1);
  });

  it("con un código recién escrito vuelve a mirar seguido, también si pasaron horas desde el sorteo", async () => {
    const { t, p, correr } = solo([{ abierta: false }]);
    p.mirar({ ...SALA, vence: 1_000_000 + 24 * HORA });
    await correr();
    p.abrio(0);
    await suelta(6);
    expect((t.proximo as { ms: number } | null)?.ms).toBe(10_000);
    p.detener();
  });

  it("no pregunta más allá de la vida de la sala, ni con todos mandados", async () => {
    const corta = solo([{}]);
    corta.p.mirar({ ...SALA, vence: 1_000_000 + 60_000 });
    await corta.correr();
    expect(corta.t.ahora).toBe(1_060_000);
    corta.p.detener();
    const lista = solo([{ estado: "mandado" }]);
    lista.p.mirar({ ...SALA, vence: 1_000_000 + 24 * HORA });
    await lista.correr();
    expect(lista.t.lecturas).toBe(1);
    lista.p.detener();
  });

  it("con la bandera apagada lee una vez, y sigue solo si hay un premio en camino", async () => {
    const libre = solo([{}], true);
    libre.p.mirar({ ...SALA, vence: 1_000_000 + 24 * HORA });
    await libre.correr();
    expect(libre.t.lecturas).toBe(1);
    libre.p.detener();
    const enCamino = solo([{ estado: "apartado", tx: TX }], true);
    enCamino.p.mirar({ ...SALA, vence: 1_000_000 + 24 * HORA });
    await suelta(6);
    expect(enCamino.t.proximo).not.toBeNull();
    enCamino.p.detener();
  });
});

describe("un premio en camino se comprueba, no se vuelve a mandar", () => {
  it("si la red muestra ese pago, pasa a mandado solo", async () => {
    const s = salaDeMentira();
    s.premios[0] = { estado: "apartado", tx: TX };
    s.enLaRed.add(TX);
    const c = await compu(s);
    await dice(c, 0, "Premio mandado");
    expect(s.premios[0]).toEqual({ estado: "mandado", tx: TX });
  });

  it("si la red muestra que ese pago falló, el premio queda libre, la fila dice que no se movió plata y se puede mandar", async () => {
    const s = salaDeMentira();
    s.premios[0] = { cuenta: DE_ANA, estado: "apartado", tx: TX };
    s.fallaron.add(TX);
    const c = await compu(s);
    await dice(c, 0, "El envío falló y no se movió plata.");
    expect(s.premios[0]).toEqual({ cuenta: DE_ANA });
    expect(boton(c, 0, "Mandar 40,00")).toBeDefined();
  });

  it("si no lo muestra, Comprobar dice qué hacer, deja escribirnos y nunca suelta el premio ni ofrece mandarlo", async () => {
    const s = salaDeMentira();
    s.premios[0] = { estado: "apartado", tx: TX };
    const c = await compu(s);
    await dice(c, 0, "Premio en camino");
    boton(c, 0, "Comprobar si llegó")?.click();
    // El aparato pudo haberse cerrado antes de firmar: no se da por hecho que salió.
    await dice(c, 0, "Puede ser que no haya salido.");
    await dice(c, 0, "Preguntale a Ana P. si ya está en sus dólares digitales.");
    expect(s.premios[0]).toEqual({ estado: "apartado", tx: TX });
    expect(boton(c, 0, "Mandar 40,00")).toBeUndefined();
    boton(c, 0, "Escribirnos")?.click();
    expect(s.asuntos).toEqual([`Premio en camino, lugar 1, sala ${SALA.id}, pago ${TX}`]);
    // Y si después llega, el mismo botón lo da por mandado.
    s.enLaRed.add(TX);
    boton(c, 0, "Comprobar si llegó")?.click();
    await dice(c, 0, "Premio mandado");
  });
});
