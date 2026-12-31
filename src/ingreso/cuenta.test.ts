// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoDeTuCuenta } from "../llave/pagina";

/**
 * Tu cuenta con el ingreso propio (#557, #854): lo que le queda se dice una vez, cada puerta lleva a su lugar, el proveedor no se nombra
 * y Google se pide recién al tocar Mis dólares. Preparar este aparato está solo si falta (#694, #737), y nunca en el momento del sorteo.
 */

const ANA = `tk:${"a".repeat(64)}`;
const DE_ANTES = `G${"A".repeat(55)}`;
const sabido = (o: Partial<Extract<LoDeTuCuenta, { tipo: "sabido" }>> = {}): LoDeTuCuenta => ({ tipo: "sabido", quedan: 8, sigueAbierto: false, regalo: null, aparatos: 1, cuentas: [], ...o });

/** Lo que contesta la llave, una respuesta por pedido: la última se repite. */
const servicio = vi.hoisted(() => ({ respuestas: [] as unknown[], pedidos: 0, regalo: { aviso: null } as { aviso: string | null; codigo?: string }, regalos: 0, dibujos: [] as string[], confirmar: 0, sesion: false, sacarUno: (): void => undefined, salirEnTodos: (): void => undefined, borraLista: undefined as boolean | undefined, enElMomento: (): boolean => false }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({ sesionGuardada: () => (servicio.sesion ? {} : null) }) }));
vi.mock("../ui/llave-sello", () => ({
  accionesSinLista: () => ({}),
  laLlave: () =>
    servicio.respuestas.length === 0
      ? null
      : {
          loDeTuCuenta: async () => {
            servicio.pedidos++;
            return servicio.respuestas.length > 1 ? servicio.respuestas.shift() : servicio.respuestas[0];
          },
          pedirLosGratis: async () => {
            servicio.regalos++;
            return servicio.regalo;
          },
          buscarMisCuentas: (_acciones: unknown, listo: () => void) => {
            servicio.confirmar++;
            listo();
          },
          pintarAparatos: (lugar: HTMLElement, _acciones: unknown, o: { dibujo: (tipo: "celular" | "compu") => string; alCambiar: () => void; enElMomento: () => boolean; salir: () => void; borraLista?: () => boolean }) => {
            servicio.borraLista = o.borraLista?.();
            servicio.sacarUno = o.alCambiar;
            servicio.salirEnTodos = o.salir;
            servicio.enElMomento = o.enElMomento;
            lugar.innerHTML = `<ul><li>${o.dibujo("celular")}</li><li>${o.dibujo("compu")}</li></ul>`;
          },
        },
}));
const saldos = vi.hoisted(() => ({ mirar: vi.fn() }));
vi.mock("../stellar/usdc-cuenta", () => ({ mirarCuenta: saldos.mirar, usdcDeLaRed: () => ({ code: "USDC", issuer: "GEMISOR" }) }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = "";
  location.hash = "";
  Object.assign(servicio, { respuestas: [], pedidos: 0, regalo: { aviso: null }, regalos: 0, dibujos: [], confirmar: 0, sesion: false });
  saldos.mirar.mockReset().mockResolvedValue("no-existe");
});
afterEach(() => vi.unstubAllEnvs());

type Datos = Parameters<typeof import("./cuenta").abrirTuCuenta>[0];
async function abrir(o: Partial<Datos> = {}): Promise<void> {
  const { abrirTuCuenta } = await import("./cuenta");
  abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", ...o });
}
const uno = <T extends HTMLElement = HTMLElement>(q: string): T | null => document.querySelector<T>(q);
const dice = (): string => uno(".in-cuenta")?.textContent ?? "";
const loQueQueda = (): string => uno(".in-cuantos")?.textContent ?? "";
const elBoton = (): HTMLButtonElement | null => uno<HTMLButtonElement>(".in-eventos-boton button");
const preparar = (): HTMLButtonElement | null => uno<HTMLButtonElement>("#in-preparar");
const yaPregunto = (veces = 1): Promise<void> => vi.waitFor(() => { expect(servicio.pedidos).toBe(veces); expect(uno(".in-eventos")?.hasAttribute("data-espera")).toBe(false); });
async function conLaLlaveDeAca(): Promise<void> {
  const { marcaPara } = await import("../llave/dueno");
  localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", dueno: marcaPara(ANA) }]));
}

describe("lo que le queda, una sola vez", () => {
  it("con ocho y todo listo, menos de treinta palabras: el número una vez, sin el nombre del proveedor y sin hablar de Google", async () => {
    servicio.respuestas = [sabido()];
    await conLaLlaveDeAca();
    await abrir();
    await yaPregunto();
    expect(loQueQueda()).toBe("Te quedan 8 sorteos");
    expect(dice().match(/8/gu)).toHaveLength(1);
    expect(elBoton()).toBeNull();
    expect(document.body.textContent).not.toMatch(/pollar|google|proveedor/iu);
    const visibles = [...document.querySelectorAll(".in-cuenta b, .in-cuenta span, .in-cuenta strong, .in-cuenta button, .dlg-pie button")].filter((x) => !x.firstElementChild).map((x) => x.textContent?.trim() ?? "");
    expect(visibles.join(" ").split(/\s+/u).length).toBeLessThan(30);
  });

  it("uno se dice en singular, y en inglés también", async () => {
    servicio.respuestas = [sabido({ quedan: 1 })];
    await abrir();
    await yaPregunto();
    expect(loQueQueda()).toBe("Te queda 1 sorteo");
    document.body.innerHTML = "";
    const { setLang } = await import("../i18n");
    setLang("en");
    try {
      await abrir();
      await yaPregunto(2);
      expect(loQueQueda()).toBe("You have 1 draw left");
      expect(uno("#in-mi-plata b")?.textContent).toBe("My dollars");
    } finally {
      setLang("es");
    }
  });

  it("lo que ya se leyó con la página quieta se ve al abrir, sin esperar", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ leida: true, quedan: 3, de: ANA });
    await conLaLlaveDeAca();
    servicio.respuestas = [sabido({ quedan: 3 })];
    await abrir();
    expect(loQueQueda()).toBe("Te quedan 3 sorteos");
    await vi.waitFor(() => expect(servicio.pedidos).toBe(1));
  });

  it("mientras no se sabe dice que espera, y si no contesta, lo dice con Probar de nuevo, que vuelve a preguntar", async () => {
    servicio.respuestas = [{ tipo: "sin-respuesta" }, sabido({ quedan: 2 })];
    await abrir();
    expect(uno(".in-eventos")?.hasAttribute("data-espera")).toBe(true);
    await yaPregunto();
    expect(loQueQueda()).toBe("No pudimos ver tus sorteos");
    expect(elBoton()?.textContent).toBe("Probar de nuevo");
    elBoton()?.focus();
    elBoton()?.click();
    await yaPregunto(2);
    expect(loQueQueda()).toBe("Te quedan 2 sorteos");
    // El botón que se tocó ya no está: el foco sigue en Tu cuenta.
    expect(uno('[role="dialog"]')?.contains(document.activeElement)).toBe(true);
  });

  it("sin ninguno, qué hacer: Sumar cierra Tu cuenta y abre lo suyo", async () => {
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-sumar": () => orden.push(uno(".in-cuenta") ? "con Tu cuenta abierta" : "sumar") });
    servicio.respuestas = [sabido({ quedan: 0 })];
    await abrir();
    await yaPregunto();
    expect(loQueQueda()).toBe("No te quedan sorteos");
    elBoton()?.click();
    expect(orden).toEqual(["sumar"]);
  });

  it("con el evento de hoy abierto no manda a sumar", async () => {
    servicio.respuestas = [sabido({ quedan: 0, sigueAbierto: true })];
    await abrir();
    await yaPregunto();
    expect(loQueQueda()).toBe("Tu evento de hoy sigue abierto");
    expect(elBoton()).toBeNull();
  });

  it("los del mes se piden ahí mismo: un toque, y el número cambia", async () => {
    const tecla = await import("./tecla");
    const releer = vi.fn();
    tecla.ponerAcciones({ releer });
    servicio.respuestas = [sabido({ quedan: 0, regalo: "mes" }), sabido({ quedan: 5 })];
    await abrir();
    await yaPregunto();
    expect(loQueQueda()).toBe("Tenés sorteos de regalo");
    elBoton()?.focus();
    elBoton()?.click();
    elBoton()?.click();
    await yaPregunto(2);
    expect(servicio.regalos).toBe(1);
    expect(releer).toHaveBeenCalledTimes(1);
    expect(loQueQueda()).toBe("Te quedan 5 sorteos");
    expect(elBoton()).toBeNull();
    expect(document.activeElement).toBe(uno(".in-cuantos"));
  });

  it("si los pide antes de que conteste la primera lectura, esa respuesta vieja no los vuelve a ofrecer", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ leida: true, quedan: 0, delMes: true, de: ANA });
    await conLaLlaveDeAca();
    let soltar = (_: unknown): void => undefined;
    servicio.respuestas = [new Promise((r) => (soltar = r)), sabido({ quedan: 5 })];
    await abrir();
    await vi.waitFor(() => expect(servicio.pedidos).toBe(1));
    elBoton()?.click();
    await vi.waitFor(() => expect(loQueQueda()).toBe("Te quedan 5 sorteos"));
    soltar(sabido({ quedan: 0, regalo: "mes" }));
    await new Promise((r) => setTimeout(r));
    expect(loQueQueda()).toBe("Te quedan 5 sorteos");
    expect(elBoton()).toBeNull();
  });

  it("si no llegaron, dice por qué y se puede pedir otra vez", async () => {
    servicio.respuestas = [sabido({ quedan: 0, regalo: "mes" })];
    servicio.regalo = { aviso: "Por ahora no salió." };
    await abrir();
    await yaPregunto();
    elBoton()?.click();
    await yaPregunto(2);
    expect(uno(".in-aviso")?.textContent).toBe("Por ahora no salió.");
    expect(elBoton()?.disabled).toBe(false);
  });

  it("por qué no llegaron se escribe una sola vez, aunque la página avise otras cosas", async () => {
    const tecla = await import("./tecla");
    servicio.respuestas = [sabido({ quedan: 0, regalo: "mes" })];
    servicio.regalo = { aviso: "Por ahora no salió." };
    await abrir();
    await yaPregunto();
    elBoton()?.click();
    await vi.waitFor(() => expect(elBoton()?.disabled).toBe(false));
    const escrito = uno(".in-aviso")?.firstChild;
    expect(escrito?.textContent).toBe("Por ahora no salió.");
    tecla.anotarDelMomento({ redCaida: false });
    expect(uno(".in-aviso")?.firstChild).toBe(escrito);
  });

  it("si llegaron pero no se pudo volver a leer, no los ofrece otra vez: lo dice, y Probar de nuevo trae el número", async () => {
    const tecla = await import("./tecla");
    // Lo leído antes con la página quieta tampoco los vuelve a ofrecer.
    tecla.anotarDelMomento({ leida: true, quedan: 0, delMes: true, de: ANA });
    await conLaLlaveDeAca();
    servicio.respuestas = [sabido({ quedan: 0, regalo: "mes" }), { tipo: "sin-respuesta" }, sabido({ quedan: 5 })];
    await abrir();
    await yaPregunto();
    elBoton()?.click();
    await vi.waitFor(() => expect(loQueQueda()).toBe("No pudimos ver tus sorteos"));
    expect(servicio.regalos).toBe(1);
    expect(elBoton()?.textContent).toBe("Probar de nuevo");
    elBoton()?.click();
    await vi.waitFor(() => expect(loQueQueda()).toBe("Te quedan 5 sorteos"));
    expect(servicio.regalos).toBe(1);
  });

  it("si hay que confirmar quién es, dice para qué, con un botón que no se confunde con la puerta, y después muestra lo que le queda", async () => {
    servicio.respuestas = [{ tipo: "entrar" }, sabido({ quedan: 4 })];
    await abrir();
    await yaPregunto();
    expect(loQueQueda()).toBe("Para ver cuántos sorteos te quedan");
    expect(elBoton()?.textContent).toBe("Entrar con Google");
    elBoton()?.click();
    await yaPregunto(2);
    expect(servicio.confirmar).toBe(1);
    expect(loQueQueda()).toBe("Te quedan 4 sorteos");
  });
});

describe("sin ningún aparato preparado, los sorteos de acá no son para esa persona", () => {
  it("ni el regalo, ni el número, ni sumar: quedan Preparar y las puertas", async () => {
    const tecla = await import("./tecla");
    for (const o of [{ quedan: 0, regalo: "primero" }, { quedan: 0, regalo: "mes" }, { quedan: 0 }, { quedan: 4 }] as const) {
      document.body.innerHTML = "";
      servicio.pedidos = 0;
      tecla.olvidarLecturas();
      servicio.respuestas = [sabido({ aparatos: 0, ...o })];
      await abrir();
      await yaPregunto();
      tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
      expect(uno(".in-eventos")?.hidden, JSON.stringify(o)).toBe(true);
      expect(elBoton()).toBeNull();
      expect(preparar()).not.toBeNull();
      expect(uno("#in-mi-plata")).not.toBeNull();
    }
  });

  it("con lo ya leído tampoco se ofrece, ni un instante, y si tiene otro aparato espera la respuesta", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ leida: true, quedan: 0, delMes: true, de: ANA });
    servicio.respuestas = [sabido({ aparatos: 0, quedan: 0, regalo: "mes" })];
    await abrir();
    expect(uno(".in-eventos")?.hidden).toBe(true);
    expect(elBoton()).toBeNull();
    await yaPregunto();
    expect(elBoton()).toBeNull();
    document.body.innerHTML = "";
    const { anotarMisCuentas } = await import("../llave/sin-resolver");
    anotarMisCuentas("mainnet", ANA, ["CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW"], localStorage);
    servicio.respuestas = [sabido({ aparatos: 1, quedan: 0, regalo: "mes" })];
    await abrir();
    expect(uno(".in-eventos")?.hasAttribute("data-espera")).toBe(true);
    expect(elBoton()).toBeNull();
    await yaPregunto(2);
    expect(elBoton()).not.toBeNull();
  });

  it("si se va con el foco en Probar de nuevo, el foco sigue en Tu cuenta", async () => {
    servicio.respuestas = [{ tipo: "sin-respuesta" }, sabido({ aparatos: 0 })];
    await abrir();
    await yaPregunto();
    elBoton()?.focus();
    elBoton()?.click();
    await vi.waitFor(() => expect(uno(".in-eventos")?.hidden).toBe(true));
    expect(uno('[role="dialog"]')?.contains(document.activeElement)).toBe(true);
  });
});

describe("la sesión que el servicio cortó", () => {
  it("gana sobre lo leído antes: confirmar quién es, y no dice que este aparato está listo, pero se puede llegar a sacarlo", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ leida: true, quedan: 3, de: ANA });
    await conLaLlaveDeAca();
    servicio.respuestas = [{ tipo: "entrar" }, sabido({ quedan: 4 })];
    await abrir();
    expect(loQueQueda()).toBe("Te quedan 3 sorteos");
    await vi.waitFor(() => expect(loQueQueda()).toBe("Para ver cuántos sorteos te quedan"));
    expect(uno("#in-aparatos")?.textContent).toBe("Tus aparatos");
    elBoton()?.click();
    await vi.waitFor(() => expect(loQueQueda()).toBe("Te quedan 4 sorteos"));
    expect(uno("#in-aparatos")?.textContent).toMatch(/para sortear$/u);
  });

  it("si solo preguntó antes de tiempo, con la sesión ya puesta pregunta otra vez sin pedir Google", async () => {
    const tecla = await import("./tecla");
    await conLaLlaveDeAca();
    servicio.respuestas = [{ tipo: "entrar" }, sabido({ quedan: 4 })];
    await abrir();
    await yaPregunto();
    expect(elBoton()).not.toBeNull();
    servicio.sesion = true;
    tecla.anotarDelMomento({ leida: true, quedan: 4, de: ANA });
    await vi.waitFor(() => expect(loQueQueda()).toBe("Te quedan 4 sorteos"));
    expect(servicio.confirmar).toBe(0);
  });
});

describe("las puertas", () => {
  it("Mis sorteos cierra Tu cuenta y abre los suyos", async () => {
    await abrir();
    uno("#in-mis-sorteos")?.click();
    expect(uno(".in-cuenta")).toBeNull();
    expect(location.hash).toBe("#mis-sorteos");
  });

  it("Mis dólares dice qué va a pasar y por qué, y recién Entrar con Google abre esa cuenta", async () => {
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push(uno(".in-cuenta") ? "con Tu cuenta abierta" : "abrir") });
    await abrir();
    uno("#in-mi-plata")?.click();
    expect(orden).toEqual([]);
    expect(uno(".dlg-h")?.textContent).toBe("Mis dólares");
    // Con qué correo entrar, a la vista, y que lo suyo no se pierde.
    expect(uno(".in-plata")?.textContent).toBe("Los dólares se abren aparte, con Google. Elegí esta misma cuenta. ana@example.org");
    expect(uno(".in-plata b")?.textContent).toBe("ana@example.org");
    expect(uno(".in-plata-vuelve")?.textContent).toBe("Tus sorteos siguen guardados. Para volver a ellos, salí y entrá de nuevo.");
    expect(document.body.textContent).not.toMatch(/pollar/iu);
    expect(document.activeElement).toBe(uno('[role="dialog"]'));
    // Volver deja todo como estaba, con el foco en la puerta.
    uno(".dlg-pie .login-modo")?.click();
    expect(uno(".dlg-h")?.textContent).toBe("Tu cuenta");
    expect(document.activeElement).toBe(uno("#in-mi-plata"));
    uno("#in-mi-plata")?.click();
    expect(uno(".dlg-main")?.textContent).toBe("Entrar con Google");
    uno(".dlg-main")?.click();
    expect(orden).toEqual(["abrir"]);
  });

  it("si le faltan los sorteos de una cuenta de antes, la puerta Mis sorteos dice Faltan algunos, y se va cuando ya no falta nada", async () => {
    const { anotarPorUnir } = await import("./por-unir");
    const tecla = await import("./tecla");
    await abrir();
    expect(uno("#in-mis-sorteos")?.textContent).toBe("Mis sorteos");
    anotarPorUnir("mainnet", ANA, true, localStorage);
    tecla.anotarDelMomento({ leida: true, quedan: 3, de: ANA });
    tecla.anotarDelMomento({ quedan: 4 });
    expect([...document.querySelectorAll("#in-mis-sorteos > .in-faltan")].map((x) => x.textContent)).toEqual(["Faltan algunos"]);
    anotarPorUnir("mainnet", ANA, false, localStorage);
    tecla.anotarDelMomento({ quedan: 5 });
    expect(uno(".in-faltan")).toBeNull();
  });

  it("cada paso empieza arriba, también con poca altura, donde se recorre la tarjeta entera", async () => {
    await abrir();
    const card = uno('[role="dialog"]') as HTMLElement;
    for (const tocar of ["#in-mi-plata", ".dlg-pie .login-modo"]) {
      card.scrollTop = 120;
      expect(card.scrollTop).toBe(120);
      uno(tocar)?.click();
      expect(card.scrollTop, tocar).toBe(0);
    }
  });

  it("sin la cuenta de los dólares en este armado, no promete una ventana que no hay", async () => {
    await abrir({ conDolares: false });
    expect(uno("#in-mis-sorteos")).not.toBeNull();
    expect(uno("#in-mi-plata")).toBeNull();
  });

  it("si se sabe cuántos dólares tiene, Mis dólares lo dice", async () => {
    saldos.mirar.mockResolvedValue({ saldos: [{ code: "USDC", issuer: "GEMISOR", saldo: "12.5000000" }, { code: "USDC", issuer: "GOTRO", saldo: "900.0000000" }] });
    servicio.respuestas = [sabido({ cuentas: [DE_ANTES] })];
    await abrir();
    await vi.waitFor(() => expect(uno(".in-dolares")?.textContent).toBe("12,50"));
  });

  it("con más de una cuenta de antes no dice un número: la puerta abre una sola, y ver otro parecería plata que falta", async () => {
    saldos.mirar.mockResolvedValue({ saldos: [{ code: "USDC", issuer: "GEMISOR", saldo: "12.5000000" }] });
    servicio.respuestas = [sabido({ cuentas: [DE_ANTES, `G${"B".repeat(55)}`] })];
    await abrir();
    await yaPregunto();
    await vi.dynamicImportSettled();
    expect(uno("#in-mi-plata")?.textContent).toBe("Mis dólares");
  });

  it("Mis dólares dice que las campañas también se abren con esa cuenta, y con la puerta de la empresa ya no hace falta", async () => {
    const { ponerLaPuertaDeLaEmpresa } = await import("./puertas");
    const dicho = (): boolean => dice().includes("Si tenés campañas, también se abren con esa cuenta.");
    await abrir();
    expect(dicho()).toBe(false);
    uno("#in-mi-plata")?.click();
    expect(dicho()).toBe(true);
    document.body.innerHTML = "";
    ponerLaPuertaDeLaEmpresa(() => ({ texto: "Soy una empresa", dibujo: "", abrir: () => undefined }));
    await abrir();
    uno("#in-mi-plata")?.click();
    expect(uno(".in-plata")).not.toBeNull();
    expect(dicho()).toBe(false);
  });

  it("Soy una empresa: sin nadie que la ponga no hay tercera puerta, y puesta se ve como las otras", async () => {
    await abrir();
    expect(document.querySelectorAll(".in-puerta")).toHaveLength(2);
    document.body.innerHTML = "";
    const { ponerLaPuertaDeLaEmpresa } = await import("./puertas");
    const orden: string[] = [];
    ponerLaPuertaDeLaEmpresa(({ persona }) => (persona === ANA ? { texto: "Soy una empresa", dibujo: "<svg></svg>", abrir: () => orden.push(uno(".in-cuenta") ? "con Tu cuenta abierta" : "empresa") } : null));
    await abrir();
    expect(uno("#in-mi-empresa")?.textContent).toBe("Soy una empresa");
    uno("#in-mi-empresa")?.click();
    expect(orden).toEqual(["empresa"]);
    // Una que falla no se lleva a Tu cuenta.
    ponerLaPuertaDeLaEmpresa(() => {
      throw new Error("no bajó");
    });
    await abrir();
    expect(document.querySelectorAll(".in-puerta")).toHaveLength(2);
  });

  it("Salir o cambiar de cuenta cierra y sale", async () => {
    const salir = vi.fn();
    await abrir({ salir });
    expect(uno(".in-salir")?.textContent).toBe("Salir o cambiar de cuenta");
    uno(".in-salir")?.click();
    expect(salir).toHaveBeenCalledTimes(1);
    expect(uno(".in-cuenta")).toBeNull();
  });

  it("sin nombre, el correo no se repite", async () => {
    await abrir({ nombre: "" });
    expect(dice().match(/ana@example\.org/gu)).toHaveLength(1);
  });
});

describe("este aparato", () => {
  it("cuando llega la respuesta, Preparar es el mismo botón: no pierde el foco ni el toque", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    servicio.respuestas = [sabido({ aparatos: 1 })];
    await abrir();
    const antes = preparar();
    antes?.focus();
    await vi.waitFor(() => expect(uno("#in-aparatos")).not.toBeNull());
    expect(preparar()).toBe(antes);
    expect(document.activeElement).toBe(antes);
    // Preparar va primero.
    expect(uno(".in-aparato")?.firstElementChild).toBe(antes);
  });

  it("si se sacó el último, Volver deja el foco en Tu cuenta, o en Preparar si está", async () => {
    const tecla = await import("./tecla");
    for (const sirve of [false, true]) {
      document.body.innerHTML = "";
      servicio.pedidos = 0;
      servicio.respuestas = [sabido({ aparatos: 1 }), sabido({ aparatos: 0 })];
      tecla.anotarDelMomento({ aparato: sirve ? "sirve" : "sin-bloqueo", tipo: "celular", leida: true, de: ANA });
      await abrir();
      await yaPregunto();
      uno("#in-aparatos")?.click();
      await vi.waitFor(() => expect(uno(".in-lista li")).not.toBeNull());
      servicio.sacarUno();
      await vi.waitFor(() => expect(servicio.pedidos).toBe(2));
      await new Promise((r) => setTimeout(r));
      const volver = uno(".dlg-pie .login-modo");
      volver?.focus();
      volver?.click();
      expect(uno("#in-aparatos")).toBeNull();
      expect(document.activeElement).toBe(sirve ? preparar() : uno('[role="dialog"]'));
    }
  });

  it("listo, una línea que abre la lista de aparatos, cada uno con su dibujo, y Volver", async () => {
    servicio.respuestas = [sabido({ aparatos: 2 })];
    await conLaLlaveDeAca();
    await abrir();
    await yaPregunto();
    expect(uno("#in-aparatos")?.textContent).toMatch(/^Est(?:e celular|a compu) ya está list[oa] para sortear$/u);
    expect(preparar()).toBeNull();
    uno("#in-aparatos")?.click();
    await vi.waitFor(() => expect(uno(".dlg-card")?.innerHTML).toContain("<li>"));
    expect([...document.querySelectorAll(".in-lista li")].map((x) => x.firstElementChild?.classList.contains("pv"))).toEqual([true, true]);
    expect(uno(".dlg-h")?.textContent).toBe("Tus aparatos");
    uno(".dlg-pie .login-modo")?.click();
    expect(document.activeElement).toBe(uno("#in-aparatos"));
  });

  it("Salir en todos ya preguntó en su lugar: cierra Tu cuenta y sale una vez, sin otra pregunta (#754, #744)", async () => {
    servicio.respuestas = [sabido({ aparatos: 2 })];
    const salir = vi.fn();
    await conLaLlaveDeAca();
    await abrir({ salir, borraLista: () => true });
    await yaPregunto();
    uno("#in-aparatos")?.click();
    await vi.waitFor(() => expect(uno(".in-lista li")).not.toBeNull());
    expect(servicio.borraLista).toBe(true);
    servicio.salirEnTodos();
    expect(salir.mock.calls).toEqual([[true]]);
    expect(uno(".in-cuenta")).toBeNull();
  });

  it("si la lista no abre, el lector lo oye y se puede probar de nuevo ahí mismo", async () => {
    await conLaLlaveDeAca();
    await abrir();
    uno("#in-aparatos")?.click();
    // La región que se anuncia está antes de que haya algo que decir.
    const aviso = uno('.in-lista [role="status"]');
    expect(aviso?.textContent).toBe("");
    await vi.waitFor(() => expect(aviso?.textContent).toBe("No pudimos abrir esto. Revisá tu conexión y probá de nuevo."));
    expect(aviso?.isConnected).toBe(true);
    const otraVez = uno(".in-lista button");
    expect(otraVez?.textContent).toBe("Probar de nuevo");
    servicio.respuestas = [sabido()];
    otraVez?.focus();
    otraVez?.click();
    await vi.waitFor(() => expect(uno(".in-lista li")).not.toBeNull());
    expect(uno('[role="dialog"]')?.contains(document.activeElement)).toBe(true);
  });

  it("sin la llave acá pero con otro aparato listo, están los dos: prepararlo y ver los suyos", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    servicio.respuestas = [sabido({ aparatos: 1 })];
    await abrir();
    await yaPregunto();
    expect(preparar()?.textContent).toBe("Preparar este celular");
    expect(uno("#in-aparatos")?.textContent).toBe("Tus aparatos");
  });

  it("con un Ahora no vigente, Preparar este celular está: cierra Tu cuenta y abre la pantalla de preparar (#694)", async () => {
    const tecla = await import("./tecla");
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push(uno(".in-cuenta") ? "con Tu cuenta abierta" : "preparar") });
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    anotarAhoraNo("mainnet", Date.now(), ANA, localStorage);
    await abrir();
    expect(preparar()?.textContent).toBe("Preparar este celular");
    preparar()?.click();
    expect(orden).toEqual(["preparar"]);
    expect(uno(".in-cuenta")).toBeNull();
  });

  it("en una compu dice compu, y en inglés, lo mismo", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "compu", leida: true, de: ANA });
    await abrir();
    expect(preparar()?.textContent).toBe("Preparar esta compu");
    document.body.innerHTML = "";
    const { setLang } = await import("../i18n");
    setLang("en");
    try {
      await abrir();
      expect(preparar()?.textContent).toBe("Set up this computer");
    } finally {
      setLang("es");
    }
  });

  it("no se ofrece si ya tiene su llave, si no puede guardarla o si todavía no se sabe si tiene una de antes", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sin-bloqueo", leida: true, de: ANA });
    await abrir();
    expect(preparar()).toBeNull();
    document.body.innerHTML = "";
    tecla.anotarDelMomento({ aparato: "sirve", leida: false, sinAntes: false, de: ANA });
    await abrir();
    expect(preparar()).toBeNull();
    document.body.innerHTML = "";
    tecla.anotarDelMomento({ aparato: "sirve", leida: true, de: ANA });
    await conLaLlaveDeAca();
    await abrir();
    expect(preparar()).toBeNull();
  });

  it("con Tu cuenta ya abierta, el botón aparece cuando se sabe que falta, una sola vez y sin mover el foco (#737)", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "compu", leida: false, de: ANA });
    await abrir();
    expect(preparar()).toBeNull();
    // Su lugar ya está guardado.
    expect(uno(".in-aparato")).not.toBeNull();
    const foco = document.activeElement;
    tecla.anotarDelMomento({ leida: true, de: ANA });
    tecla.anotarDelMomento({ quedan: 3 });
    expect(document.querySelectorAll("#in-preparar")).toHaveLength(1);
    expect(preparar()?.textContent).toBe("Preparar esta compu");
    expect(document.activeElement).toBe(foco);
  });

  it("si la lectura dice que este aparato ya tiene su llave, no aparece, y con Tu cuenta cerrada no pasa nada", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "compu", leida: false, de: ANA });
    await abrir();
    await conLaLlaveDeAca();
    tecla.anotarDelMomento({ leida: true, de: ANA });
    expect(preparar()).toBeNull();
    localStorage.clear();
    uno('[data-dlg="x"]')?.click();
    tecla.anotarDelMomento({ leida: true, de: ANA });
    expect(preparar()).toBeNull();
  });
});

describe("en el momento del sorteo Tu cuenta no ofrece nada nuevo (#694)", () => {
  it("con la lista sellada, la espera, el show o el resultado, ni preparar, ni recibir, ni sumar", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    tecla.mirarLaListaCon(() => true);
    try {
      servicio.respuestas = [sabido({ quedan: 0, regalo: "mes" })];
      await abrir();
      await yaPregunto();
      expect(preparar()).toBeNull();
      expect(elBoton()).toBeNull();
      document.body.innerHTML = "";
      servicio.respuestas = [sabido({ quedan: 0 })];
      await abrir();
      await yaPregunto(2);
      expect(elBoton()).toBeNull();
    } finally {
      tecla.mirarLaListaCon(() => false);
    }
  });

  it("con el resultado ya cerrado, recibir y sumar vuelven, y preparar espera a la lista siguiente", async () => {
    const tecla = await import("./tecla");
    const { app } = await import("../state");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    tecla.mirarLaListaCon(() => true);
    Object.assign(app, { frozen: {}, drawn: {} });
    try {
      for (const [respuesta, dice] of [[sabido({ quedan: 0, regalo: "mes" }), "Tenés sorteos de regalo"], [sabido({ quedan: 0 }), "No te quedan sorteos"]] as const) {
        document.body.innerHTML = "";
        servicio.pedidos = 0;
        servicio.respuestas = [respuesta];
        await abrir();
        await yaPregunto();
        expect(loQueQueda()).toBe(dice);
        expect(elBoton()).not.toBeNull();
        expect(preparar()).toBeNull();
      }
      // Con el show o el resultado en grande a la vista, no.
      document.body.innerHTML = "";
      document.body.setAttribute("data-show", "");
      servicio.pedidos = 0;
      await abrir();
      await yaPregunto();
      expect(elBoton()).toBeNull();
    } finally {
      document.body.removeAttribute("data-show");
      Object.assign(app, { frozen: null, drawn: null });
      tecla.mirarLaListaCon(() => false);
    }
  });

  it("con un sorteo de varios premios retomado al recargar, el momento sigue hasta mostrar el último", async () => {
    const tecla = await import("./tecla");
    const { app } = await import("../state");
    const { enPlenoMomento } = await import("./resultado-cerrado");
    const con = (drawn: object): boolean => (Object.assign(app, { frozen: {}, drawn }), enPlenoMomento());
    tecla.mirarLaListaCon(() => true);
    try {
      expect(con({ winners: [1, 2, 3], revelados: 1 })).toBe(true);
      servicio.respuestas = [sabido({ quedan: 0, regalo: "mes" })];
      await abrir();
      await yaPregunto();
      expect(elBoton()).toBeNull();
      expect(con({ winners: [1, 2, 3], revelados: 3 })).toBe(false);
      expect(con({ winners: [1, 2, 3] })).toBe(false);
      // Con el resultado en duda, los que faltan ya no se muestran: no se los espera.
      expect(con({ winners: [1, 2, 3], revelados: 1, noCoincide: true })).toBe(false);
    } finally {
      Object.assign(app, { frozen: null, drawn: null });
      tecla.mirarLaListaCon(() => false);
    }
  });

  it("Mis dólares y los aparatos no abren Google con un sorteo sin terminar, y dicen que se puede después", async () => {
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("abrir") });
    await conLaLlaveDeAca();
    servicio.respuestas = [sabido()];
    await abrir();
    await yaPregunto();
    uno("#in-aparatos")?.click();
    await vi.waitFor(() => expect(uno(".in-lista li")).not.toBeNull());
    expect(servicio.enElMomento()).toBe(false);
    uno(".dlg-pie .login-modo")?.click();
    uno("#in-mi-plata")?.click();
    const entrar = uno(".dlg-main");
    expect(entrar?.textContent).toBe("Entrar con Google");
    tecla.anotarSelloEnCurso(true);
    try {
      // El sello empezó con esa vista abierta: el toque no saca a la persona de su cuenta.
      entrar?.click();
      expect(orden).toEqual([]);
      expect(uno(".in-plata")?.textContent).toBe("Los dólares se pueden abrir cuando termine el sorteo.");
      expect(uno(".dlg-main")).toBeNull();
      expect(document.activeElement).toBe(uno('[role="dialog"]'));
      expect(servicio.enElMomento()).toBe(true);
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
    uno(".dlg-pie .login-modo")?.click();
    uno("#in-mi-plata")?.click();
    uno(".dlg-main")?.click();
    expect(orden).toEqual(["abrir"]);
  });

  it("si el sorteo empieza con Tu cuenta abierta, el toque de Preparar no abre la pantalla de preparar", async () => {
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push("preparar") });
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", leida: true, de: ANA });
    await abrir();
    const boton = preparar();
    expect(boton).not.toBeNull();
    boton?.focus();
    tecla.anotarSelloEnCurso(true);
    try {
      boton?.click();
      expect(orden).toEqual([]);
      // El botón ya no está: lo que no se puede hacer ahora no queda a la vista.
      expect(preparar()).toBeNull();
      // Y quien usa el teclado o un lector de pantalla sigue en Tu cuenta: el foco no se pierde con el botón.
      expect(document.activeElement).toBe(uno('[role="dialog"]'));
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
  });
});

describe("los estilos que sostienen a quien usa lector o teclado", () => {
  const css = (ruta: string): string => readFileSync(ruta, "utf8");
  it("los avisos vacíos siguen en la página: escondidos, el lector perdería su primer mensaje", () => {
    for (const [ruta, clase] of [["src/ingreso/ingreso.css", ".in-aviso:empty"], ["src/ui/aparatos.css", ".ll-panel-aviso:empty"]] as const) {
      const reglas = css(ruta).split("}").filter((r) => (r.split("{")[0] ?? "").includes(clase));
      expect(reglas, ruta).toHaveLength(1);
      expect(reglas[0], ruta).not.toMatch(/display:\s*none|visibility:\s*hidden/u);
    }
  });

  it("con poca altura, lo que recibe el foco no queda detrás de la cabecera pegada arriba", () => {
    expect(css("src/ingreso/ingreso.css")).toMatch(/\.dlg-card:has\(\.in-cuenta\) \{[^}]*scroll-padding-top: \d+px/u);
  });
});

describe("Quiero más eventos (#775)", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
  });
  const botones = (): (string | null)[] => [...document.querySelectorAll(".in-eventos-boton button")].map((b) => b.textContent);

  it("sin ninguno: cuándo tiene más, el botón que abre el mensaje y el cupón más chico, que cierra y abre su caja", async () => {
    const abrirEnlace = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const tecla = await import("./tecla");
    const { anotarMesRecibido } = await import("../pedir-eventos");
    anotarMesRecibido(ANA, { mes: "2026-12", faltaMs: 1_000_000 }, Date.now());
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-cupon": () => orden.push(uno(".in-cuenta") ? "con Tu cuenta abierta" : "cupón") });
    servicio.respuestas = [sabido({ quedan: 0 })];
    await abrir();
    await yaPregunto();
    expect(botones()).toEqual(["Quiero más eventos", "Usar un cupón"]);
    expect(uno(".in-cuando")?.textContent).toBe("El 1 de enero podés pedir 5 más, mientras haya lugar. Si los necesitás ahora, escribinos.");
    expect(uno(".in-cuando")?.getAttribute("role")).toBe("status");
    elBoton()?.focus();
    elBoton()?.click();
    expect(abrirEnlace).toHaveBeenCalledTimes(1);
    expect(uno(".in-cuando")?.textContent).toBe("¿No se abrió? Escribinos a hola@tinkazo.app.");
    expect(document.activeElement).toBe(elBoton());
    // Si no se abrió nada, el mismo mensaje sale por correo con otro botón.
    const correo = uno<HTMLButtonElement>(".in-cuando + .in-por-correo");
    expect(correo?.textContent).toBe("Mandarlo por correo");
    correo?.click();
    expect(abrirEnlace).toHaveBeenCalledTimes(2);
    document.querySelectorAll<HTMLButtonElement>(".in-eventos-boton button")[1]?.click();
    expect(orden).toEqual(["cupón"]);
    abrirEnlace.mockRestore();
  });

  it("con eventos, con el de hoy abierto o con los gratis para pedir, no está", async () => {
    for (const [i, o] of [{ quedan: 2 }, { quedan: 0, sigueAbierto: true }, { quedan: 0, regalo: "mes" as const }].entries()) {
      document.body.innerHTML = "";
      servicio.respuestas = [sabido(o)];
      await abrir();
      await yaPregunto(i + 1);
      expect(botones()).not.toContain("Quiero más eventos");
      expect(uno(".in-cuando")?.textContent).toBe("");
    }
  });

  it("en el momento del sorteo no aparece, y si empezó con Tu cuenta abierta el toque no abre nada", async () => {
    const abrirEnlace = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const tecla = await import("./tecla");
    servicio.respuestas = [sabido({ quedan: 0 })];
    await abrir();
    await yaPregunto();
    elBoton()?.click();
    expect(abrirEnlace).toHaveBeenCalledTimes(1);
    tecla.anotarSelloEnCurso(true);
    try {
      uno<HTMLButtonElement>(".in-por-correo")?.click();
      expect(abrirEnlace).toHaveBeenCalledTimes(1);
      expect(uno(".in-por-correo")).toBeNull();
      expect(botones()).toEqual([]);
      expect(uno(".in-cuando")?.textContent).toBe("");
      // Cuando termina, vuelve como al abrir.
      tecla.anotarSelloEnCurso(false);
      servicio.respuestas = [sabido({ quedan: 0 })];
      document.dispatchEvent(new Event(tecla.AVISO_LEIDO));
      await vi.waitFor(() => expect(botones()).toEqual(["Quiero más eventos", "Usar un cupón"]));
      expect(uno(".in-cuando")?.textContent).toBe("Si los necesitás ahora, escribinos.");
    } finally {
      tecla.anotarSelloEnCurso(false);
      abrirEnlace.mockRestore();
    }
  });
});

describe("comprar con Mis dólares (#725)", () => {
  const prender = (): void => {
    for (const [k, v] of Object.entries({ VITE_COMPRA_CON_DOLARES: "1", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_VOTO_POR_CONTENIDO: "1", VITE_RETIRO_CUENTA: "GDALL7OBL7A44KEXQJPQPKUFMS4A56UXWLTHNB3VIARSEJ65ILAZCFIT", VITE_PATROCINIO_URL_MAINNET: "https://portero.example.org", VITE_STELLAR_NETWORK: "mainnet" })) vi.stubEnv(k, v);
    vi.doMock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), network: { name: "mainnet" } }));
  };
  afterEach(() => vi.doUnmock("../stellar/config"));

  it("quien todavía tiene también puede sumar, y con la bandera apagada no", async () => {
    servicio.respuestas = [sabido()];
    await conLaLlaveDeAca();
    await abrir();
    await yaPregunto();
    expect(elBoton()).toBeNull();
    document.body.innerHTML = "";
    vi.resetModules();
    prender();
    const pedidos: string[] = [];
    const tecla = await import("./tecla");
    tecla.ponerAcciones({ "abrir-sumar": () => pedidos.push(uno(".in-cuenta") ? "con Tu cuenta abierta" : "sumar") });
    await abrir();
    await yaPregunto(2);
    expect(elBoton()?.textContent).toBe("Sumar sorteos");
    elBoton()?.click();
    expect(pedidos).toEqual(["sumar"]);
  });

  it("quien se quedó sin ninguno sigue pudiendo pedir más gratis, y al lado tiene Sumar", async () => {
    prender();
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    servicio.respuestas = [sabido({ quedan: 0 })];
    const pedidos: string[] = [];
    const tecla = await import("./tecla");
    tecla.ponerAcciones({ "abrir-sumar": () => pedidos.push(uno(".in-cuenta") ? "con Tu cuenta abierta" : "sumar") });
    await abrir();
    await yaPregunto();
    const botones = [...document.querySelectorAll<HTMLButtonElement>(".in-eventos-boton button")];
    expect(botones.map((b) => b.textContent)).toEqual(["Quiero más eventos", "Sumar sorteos"]);
    botones[1]?.click();
    expect(pedidos).toEqual(["sumar"]);
  });

  it("con una cuenta de dólares ya abierta acá no dice que es la de Google, que puede no serlo", async () => {
    prender();
    localStorage.setItem("pollar:abc:session", "{}");
    localStorage.setItem("tinkazo.pollar.intent.mainnet", "email");
    servicio.respuestas = [sabido()];
    await abrir();
    await yaPregunto();
    uno("#in-mi-plata")?.click();
    expect(uno(".in-plata")).toBeNull();
    expect(dice()).toContain("Al cerrarlos volvés acá, a tu cuenta.");
    expect(dice()).not.toContain("Google");
    expect(uno(".dlg-pie .dlg-main")?.textContent).toBe("Ver mis dólares");
  });

  it("Mis dólares dice que se vuelve solo, sin pedir salir y entrar de nuevo, y las campañas tienen su botón", async () => {
    prender();
    servicio.respuestas = [sabido()];
    await abrir();
    await yaPregunto();
    uno("#in-mi-plata")?.click();
    expect(dice()).toContain("Al cerrarlos volvés acá, a tu cuenta.");
    expect(dice()).toContain("ana@example.org");
    expect(dice()).not.toContain("entrá de nuevo");
    expect(uno(".dlg-pie .dlg-main")?.textContent).toBe("Entrar con Google");
    const orden: string[] = [];
    const tecla = await import("./tecla");
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("proveedor") });
    uno(".in-plata-campanas")?.click();
    expect(orden).toEqual(["proveedor"]);
  });
});
