// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El código abre el premio en el panel (issue 848): quien organiza escribe el que le muestra quien ganó, la sala dice de quién es y recién
 * ahí se puede mandar. Con una sala de mentira que sabe los códigos: al panel no le llega ninguno.
 */
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { cuentaDePrueba, lineaDePrueba } from "../campana/cuentas-de-prueba";
import { leerCampana } from "../campana/modelo";
import { type PasoDelPuente, ponerPaso, registrarAcciones, reiniciarElPuente } from "../campana/puente";
import { guardarOrg } from "../sala/campana-org";
import type { PremioEnSala } from "../sala/campana-premios";
import type { ConfigDeComision } from "../stellar/comision-config";
import { QUEDA_EL_BUENO_MS } from "./campana-codigo-escrito";
import type { DepsDeComision } from "./campana-comision";
import { SALA, type Mundo, type Panel, boton, campanaDeArchivo, cerrarTodos, mundo, nuevoPanel, suelta, texto, vistaDe } from "./campana-sala-mundo";

const CODIGOS = ["0421", "7310"];

interface Caso {
  m: Mundo;
  p: Panel;
  premios: PremioEnSala[];
  abiertas: string[];
  show: { va: boolean };
}

const resultado = (extra: Partial<Extract<PasoDelPuente, { paso: "resultado" }>> = {}): PasoDelPuente => ({
  paso: "resultado",
  otraBilletera: false,
  enMano: true,
  seEscribe: true,
  filas: [
    { cuenta: lineaDePrueba(1), nombre: "Ana", avisada: true, alta: "esperando" },
    { cuenta: lineaDePrueba(2), nombre: "Beto", avisada: true, alta: "esperando" },
  ],
  ...extra,
});

async function panel(premios: PremioEnSala[], conLaCuenta = true, cobro: Partial<ConfigDeComision> = { costo: 5_000_000n }): Promise<Caso> {
  const m = mundo();
  const abiertas: Caso["abiertas"] = [];
  const show = { va: false };
  m.deps.enPlenoSorteo = () => show.va;
  m.deps.comision = { comision: () => cobro, candado: (_n: string, f: () => unknown) => f() } as unknown as DepsDeComision;
  m.deps.mandarPremio = {
    puede: async () => conLaCuenta,
    // La sesión de la página no es la de la cuenta que paga, y no hay ninguna guardada: hay que elegirla.
    ...(conLaCuenta ? {} : { cuenta: { mirar: async () => "elegir" as const, retomar: async () => "no-sirve" as const, alElegir: () => undefined, volver: () => undefined } }),
    abrir: async (premio) => {
      abiertas.push(premio.para);
      return "abierta";
    },
    enSala: {
      leer: async () => structuredClone(premios),
      codigo: async (_s, codigo) => {
        const puesto = CODIGOS.indexOf(codigo);
        if (puesto < 0) return "no-es";
        (premios[puesto] as PremioEnSala).abierta = true;
        return { puesto };
      },
      apartar: async () => "ok",
      anotar: async () => "ok",
      descartar: async () => "ok",
      mandado: async () => true,
      soltar: async () => true,
      fallo: async () => true,
      comprobar: async () => ({ como: "en-camino" }),
      enLaRed: async () => "duda",
      ayuda: () => "#",
    },
  };
  const leida = leerCampana(JSON.parse(JSON.stringify(campanaDeArchivo({ identidad: "persona", premios: ["50000000", "50000000"] }))));
  if (!leida.ok) throw new Error(leida.campo);
  m.deps.campanaDeSala = async () => leida.campana;
  guardarOrg(m.almacen, { sala: SALA, fase: "sorteada" });
  m.sala.fase = "sorteada";
  const p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
  await suelta(3);
  return { m, p, premios, abiertas, show };
}

const campo = (c: Caso): HTMLElement | null => c.p.raiz.querySelector<HTMLElement>("#cpo-codigo");
const aLaVista = (c: Caso): boolean => campo(c) !== null && campo(c)?.hidden === false;
const filas = (c: Caso): HTMLElement[] => [...c.p.raiz.querySelectorAll<HTMLElement>("#cpo-ganadoras > li")];
const botones = (e: ParentNode): string[] => [...e.querySelectorAll("button")].filter((b) => !b.hidden).map((b) => b.textContent ?? "");
const principales = (c: Caso): string[] => [...c.p.raiz.querySelectorAll("button.primary")].map((b) => b.textContent ?? "");
async function escribir(c: Caso, codigo: string): Promise<void> {
  const e = c.p.raiz.querySelector("#cpo-codigo-campo") as HTMLInputElement;
  e.value = codigo;
  e.dispatchEvent(new InputEvent("input", { inputType: "insertText", bubbles: true }));
  await suelta(4);
}
const CON_CUENTA = (n: number): PremioEnSala => ({ abierta: false, cuenta: cuentaDePrueba(n), dejada: 1_790_000_000_000, letras: "AB" });

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  reiniciarElPuente();
});
afterEach(() => {
  cerrarTodos();
  reiniciarElPuente();
  vi.restoreAllMocks();
});

describe("el código abre el premio, en el panel", () => {
  it("con el resultado cerrado hay un solo campo y nada para mandar, ni códigos ni letras", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
    ponerPaso(resultado());
    await suelta(4);
    expect(aLaVista(c)).toBe(true);
    expect(document.activeElement?.id).toBe("cpo-codigo-campo");
    expect(filas(c).map((f) => f.textContent)).toEqual(["Ana5,00 dólares digitalesFalta su código", "Beto5,00 dólares digitalesFalta su código"]);
    expect(botones(c.p.raiz).filter((t) => /Mandar|Ver código/.test(t))).toEqual([]);
    expect(principales(c)).toEqual([]);
    expect(texto(c.p, "#cpo-linea")).toBe("");
  });

  it("mientras corre el show el campo no está", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
    c.show.va = true;
    ponerPaso(resultado());
    await suelta(4);
    expect(aLaVista(c)).toBe(false);
    c.show.va = false;
    await c.m.correr(500);
    expect(aLaVista(c)).toBe(true);
  });

  it("un código que no es no abre ninguna fila", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
    ponerPaso(resultado());
    await suelta(4);
    await escribir(c, "9999");
    expect(texto(c.p, "#cpo-codigo-dice")).toBe("Ese código no es. Miralo de nuevo en su celular.");
    expect(principales(c)).toEqual([]);
  });

  it("el código bueno trae a esa persona arriba, con cuánto sale, cuánto llega y un solo toque: Mandar", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
    ponerPaso(resultado());
    await suelta(4);
    await escribir(c, "7310");
    expect(texto(c.p, "#cpo-codigo-dice")).toBe("Es Beto, lugar 2.");
    const [primera, segunda] = filas(c);
    expect(primera?.textContent).toContain("Beto, lugar 2");
    expect(primera?.querySelector("dl")?.textContent).toBe("Sale de tu cuenta5,50Llega5,00 dólares digitales");
    expect(principales(c)).toEqual(["Mandar 5,00"]);
    expect(document.activeElement?.textContent).toBe("Mandar 5,00");
    // El lector de pantalla dice de quién es lo que se va a mandar.
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Mandar 5,00: Beto, lugar 2");
    expect(segunda?.textContent).toContain("Falta su código");
    (document.activeElement as HTMLElement).click();
    await suelta(6);
    expect(c.abiertas).toEqual(["Beto, lugar 2"]);
  });

  it("lo que sale de tu cuenta lleva el costo de mandar un premio y no el de retirar, y mientras cambia el costo no dice un número que puede no ser", async () => {
    for (const [cobro, dice] of [
      [{ costo: 3_000_000n, costoPremio: 12_000_000n }, "Sale de tu cuenta6,20Llega5,00 dólares digitales"],
      // Con dos costos que valen, cuál es lo dice la ventana de Mandar, que lee el saldo.
      [{ costo: 3_000_000n, costoPremio: 12_000_000n, costoPremioAntes: 5_000_000n }, "Llega5,00 dólares digitales"],
      [{ costo: 5_000_000n, costoPremioAntes: 12_000_000n }, "Llega5,00 dólares digitales"],
    ] as const) {
      cerrarTodos();
      reiniciarElPuente();
      document.body.innerHTML = "";
      const c = await panel([CON_CUENTA(7), CON_CUENTA(8)], true, cobro);
      ponerPaso(resultado());
      await suelta(4);
      await escribir(c, "7310");
      expect(filas(c)[0]?.querySelector("dl")?.textContent).toBe(dice);
    }
  });

  it("después de mandar, el campo queda listo para el código que sigue", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
    ponerPaso(resultado());
    await suelta(4);
    await escribir(c, "0421");
    await c.m.correr(QUEDA_EL_BUENO_MS);
    (document.activeElement as HTMLElement).click();
    await suelta(6);
    Object.assign(c.premios[0] as PremioEnSala, { estado: "mandado" });
    await c.m.correr(10_000);
    expect(document.activeElement?.id).toBe("cpo-codigo-campo");
    expect((document.activeElement as HTMLInputElement).value).toBe("");
    expect(texto(c.p, "#cpo-codigo-dice")).toBe("");
    expect(principales(c)).toEqual([]);
    await escribir(c, "7310");
    expect(principales(c)).toEqual(["Mandar 5,00"]);
    // El último también se ve en verde un momento, con el foco ya en Mandar.
    expect(aLaVista(c)).toBe(true);
    expect(texto(c.p, "#cpo-codigo-dice")).toBe("Es Beto, lugar 2.");
    expect(document.activeElement?.textContent).toBe("Mandar 5,00");
    await c.m.correr(QUEDA_EL_BUENO_MS);
    expect(aLaVista(c)).toBe(false);
    expect(document.activeElement?.textContent).toBe("Mandar 5,00");
  });

  it("al recargar, lo abierto sigue abierto, y con todos los códigos escritos la acción es mandar el que falta", async () => {
    const c = await panel([{ ...CON_CUENTA(7), abierta: true, estado: "mandado" }, { ...CON_CUENTA(8), abierta: true }]);
    ponerPaso(resultado());
    await suelta(4);
    expect(aLaVista(c)).toBe(false);
    expect(filas(c)[0]?.textContent).toContain("Beto, lugar 2");
    expect(principales(c)).toEqual(["Mandar 5,00"]);
  });

  it("si quien ganó todavía no dejó su cuenta, dice qué pedirle, sin ofrecer mandar como lo principal", async () => {
    const c = await panel([{ abierta: false }, CON_CUENTA(8)]);
    ponerPaso(resultado());
    await suelta(4);
    await escribir(c, "0421");
    expect(filas(c)[0]?.textContent).toContain("Que toque Recibir mi premio en su celular. Si te mandó un mensaje, tocá Mandar y pegalo entero.");
    expect(principales(c)).toEqual([]);
  });

  it("sin la cuenta que paga, la fila abierta deja elegirla", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)], false);
    ponerPaso(resultado());
    await suelta(4);
    await escribir(c, "0421");
    expect(filas(c)[0]?.textContent).toContain("Ana, lugar 1");
    expect(botones(filas(c)[0] as HTMLElement)).toEqual(["Elegir mi cuenta de Google"]);
  });

  it("sin la cuenta que paga, se la puede elegir antes de escribir ningún código, y nunca durante el show", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)], false);
    c.show.va = true;
    ponerPaso(resultado());
    await suelta(4);
    const linea = (): string | undefined => c.p.raiz.querySelector("#cpo-elegir-antes")?.textContent ?? undefined;
    expect(linea()).toBeUndefined();
    expect(botones(c.p.raiz)).not.toContain("Elegir mi cuenta de Google");
    c.show.va = false;
    await c.m.correr(500);
    expect(linea()).toBe("Elegí ahora la cuenta con que pagaste y mandás el premio apenas escribas el código.");
    expect(boton(c.p, "Elegir mi cuenta de Google").className).toBe("ghost");
    expect(principales(c)).toEqual([]);
    // Con una fila abierta el botón es el de esa persona, y no hay dos.
    await escribir(c, "0421");
    expect(linea()).toBeUndefined();
    expect(botones(c.p.raiz).filter((t) => t === "Elegir mi cuenta de Google")).toHaveLength(1);
  });

  describe("si la sala deja de pedir el código con el panel abierto", () => {
    /** Los códigos de siempre, que llegan al volver a preguntar. */
    const comoSiempre = (): PasoDelPuente => {
      const { seEscribe: _s, ...paso } = resultado() as Extract<PasoDelPuente, { paso: "resultado" }>;
      return { ...paso, filas: paso.filas.map((f, i) => ({ ...f, codigo: CODIGOS[i] as string })) };
    };
    async function apagada(): Promise<{ c: Caso; veces: () => number }> {
      const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
      let veces = 0;
      registrarAcciones({
        codigosDeNuevo: async () => {
          veces++;
          ponerPaso(comoSiempre());
          return true;
        },
      });
      ponerPaso(resultado());
      await suelta(4);
      for (const p of c.premios) delete p.abierta;
      return { c, veces: () => veces };
    }
    const quedoComoSiempre = (c: Caso): void => {
      expect(aLaVista(c)).toBe(false);
      expect(botones(c.p.raiz).filter((t) => t.startsWith("Mandar"))).toHaveLength(2);
      expect(texto(c.p, "#cpo-codigo-dice")).toBe("");
    };

    it("al escribir uno, el campo se va y los premios se mandan como siempre, sin decir que falta la conexión", async () => {
      const { c } = await apagada();
      if (c.m.deps.mandarPremio?.enSala) c.m.deps.mandarPremio.enSala.codigo = async () => "sin-ruta";
      await escribir(c, "0421");
      await c.m.correr(10_000);
      quedoComoSiempre(c);
    });

    it("sin escribir nada, alcanza con la próxima lectura, y se pregunta una sola vez", async () => {
      const { c, veces } = await apagada();
      await c.m.correr(30_000);
      quedoComoSiempre(c);
      expect(veces()).toBe(1);
    });

    it("si después lo vuelve a pedir, el campo aparece de nuevo solo, y se escribe como antes", async () => {
      const { c } = await apagada();
      await c.m.correr(10_000);
      quedoComoSiempre(c);
      let veces = 0;
      registrarAcciones({
        codigosDeNuevo: async () => {
          veces++;
          ponerPaso(resultado());
          return true;
        },
      });
      for (const p of c.premios) p.abierta = false;
      await c.m.correr(20_000);
      expect(aLaVista(c)).toBe(true);
      expect(botones(c.p.raiz).filter((t) => t.startsWith("Mandar"))).toEqual([]);
      expect(veces).toBe(1);
      await escribir(c, "0421");
      expect(principales(c)).toEqual(["Mandar 5,00"]);
    });

    it("sin poder volver a preguntar, el campo deja probar de nuevo", async () => {
      const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
      registrarAcciones({ codigosDeNuevo: async () => false });
      if (c.m.deps.mandarPremio?.enSala) c.m.deps.mandarPremio.enSala.codigo = async () => "sin-ruta";
      ponerPaso(resultado());
      await suelta(4);
      await escribir(c, "0421");
      expect(aLaVista(c)).toBe(true);
      expect(campo(c)?.dataset.estado).toBe("red");
    });
  });

  it("al dejar la campaña se dice lo que se pierde: a quién le falta su premio, y no los avisos a los celulares", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
    const paso = resultado() as Extract<PasoDelPuente, { paso: "resultado" }>;
    ponerPaso({ ...paso, filas: paso.filas.map((f) => ({ ...f, avisada: false })) });
    await suelta(4);
    boton(c.p, "Elegir otro archivo").click();
    expect(texto(c.p, "#cpo-linea")).toBe("Si la dejás ahora, ya no ves a quién le falta su premio.");
  });

  it("también en inglés", async () => {
    const c = await panel([CON_CUENTA(7), CON_CUENTA(8)]);
    c.m.idioma = "en";
    ponerPaso(resultado());
    await suelta(4);
    expect(campo(c)?.querySelector("label")?.textContent).toBe("Type the code the winner shows you");
    await escribir(c, "0421");
    expect(filas(c)[0]?.textContent).toContain("Leaves your account");
  });

  it("una campaña de antes sigue como siempre: con sus códigos tapados y sin el campo", async () => {
    const c = await panel([{}, {}]);
    const { filas: deAhora, ...paso } = resultado() as Extract<PasoDelPuente, { paso: "resultado" }>;
    delete paso.seEscribe;
    ponerPaso({ ...paso, filas: deAhora.map((f, i) => ({ ...f, codigo: CODIGOS[i] as string })) });
    await suelta(4);
    expect(campo(c)).toBeNull();
    expect(boton(c.p, "Ver código")).toBeDefined();
    expect(botones(c.p.raiz).filter((t) => t.startsWith("Mandar"))).toHaveLength(2);
  });
});
