// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La tecla y Tu cuenta con el piloto de la cuenta (#662). La tecla dice Crear llave de acceso, o Seguir sin llave donde no se puede
 * guardar una, y el Ahora no de antes no la cambia: la oferta vuelve una vez por día. Tu cuenta lleva la fila de la llave, con Crear
 * si falta en este aparato. Sin el piloto, como en main.
 */

vi.mock("../ui/llave-sello", () => ({ laLlave: () => null, accionesSinLista: () => ({}) }));

const ANA = `tk:${"a".repeat(64)}`;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze">Sellar</button></div><span id="cuenta-aviso" role="status"></span>';
});
afterEach(() => vi.unstubAllEnvs());

const conPiloto = async (): Promise<void> => {
  const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
  sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
  // Lo del piloto baja aparte (`piloto-bajado.ts`), como en la herramienta con la marca: el ingreso le pone sus palabras a la tecla y
  // ya bajó, como antes de cualquier toque.
  const bajado = await import("./piloto-bajado");
  (await import("./tecla")).ponerPalabrasDelPiloto(bajado.palabrasParaLaTecla);
  await bajado.bajarElPiloto();
};
const btn = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;

describe("la tecla con el piloto", () => {
  it("sin la llave en este aparato dice Crear llave de acceso, y donde no se puede guardar, Seguir sin llave", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    expect(tecla.pintarLaTecla(btn(), "preparar", "es")).toBe(true);
    expect(btn().textContent).toBe("Crear llave de acceso");
    tecla.pintarLaTecla(btn(), "preparar", "en");
    expect(btn().textContent).toBe("Create a passkey");
    tecla.pintarLaTecla(btn(), "proveedor", "es");
    expect(btn().textContent).toBe("Seguir sin llave");
    // Lo demás, como siempre.
    tecla.pintarLaTecla(btn(), "sumar", "es");
    expect(btn().textContent).toBe("Sumar sorteos");
  });

  it("el Ahora no de antes no la manda a otra cuenta: sigue en Crear llave de acceso", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", ahoraNo: true, leida: true, de: ANA });
    const datos = { red: "mainnet", sesion: { label: tecla.ETIQUETA_PROPIA, address: ANA }, retomando: false, llave: false, ganadores: 1 };
    expect(tecla.teclaDe(datos)).toBe("preparar");
  });

  it("quien dijo Ahora no hoy sigue sellando sin llave: la tecla dice Seguir sin llave, y mañana vuelve Crear llave de acceso", async () => {
    await conPiloto();
    // El reloj fijo al mediodía: la medianoche nunca cae entre anotar y leer.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));
    try {
      const tecla = await import("./tecla");
      const { anotarAhoraNoDeHoy } = await import("./piloto-cuenta");
      tecla.anotarDelMomento({ aparato: "sirve", ahoraNo: false, leida: true, de: ANA });
      const datos = { red: "mainnet", sesion: { label: tecla.ETIQUETA_PROPIA, address: ANA }, retomando: false, llave: false, ganadores: 1 };
      expect(tecla.teclaDe(datos)).toBe("preparar");
      anotarAhoraNoDeHoy("mainnet", ANA, Date.now(), localStorage);
      expect(tecla.teclaDe(datos)).toBe("proveedor");
      tecla.pintarLaTecla(btn(), "proveedor", "es");
      expect(btn().textContent).toBe("Seguir sin llave");
      // Un Ahora no de otro día ya no vale: la oferta vuelve.
      anotarAhoraNoDeHoy("mainnet", ANA, Date.now() - 2 * 24 * 60 * 60 * 1000, localStorage);
      expect(tecla.teclaDe(datos)).toBe("preparar");
    } finally {
      vi.useRealTimers();
    }
  });

  it("el toque de Seguir sin llave abre su ventana, que dice con qué cuenta se sigue, y no el Google del proveedor (#694)", async () => {
    await conPiloto();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));
    try {
      const tecla = await import("./tecla");
      const { anotarAhoraNoDeHoy } = await import("./piloto-cuenta");
      const orden: string[] = [];
      tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("google"), "ofrecer-proveedor": () => orden.push("ventana") });
      tecla.anotarDelMomento({ aparato: "sirve", ahoraNo: false, leida: true, de: ANA });
      anotarAhoraNoDeHoy("mainnet", ANA, Date.now(), localStorage);
      const datos = { red: "mainnet", sesion: { label: tecla.ETIQUETA_PROPIA, address: ANA }, retomando: false, llave: false, ganadores: 1 };
      expect(tecla.tocarLaTecla(datos)).toBe(true);
      expect(orden).toEqual(["ventana"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("el toque de Seguir con Google para esta lista también abre su ventana antes que el Google del proveedor (#694)", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("google"), "ofrecer-campana": () => orden.push("ventana") });
    tecla.anotarDelMomento({ aparato: "sirve", ahoraNo: false, leida: true, de: ANA });
    const datos = { red: "mainnet", sesion: { label: tecla.ETIQUETA_PROPIA, address: ANA }, retomando: false, llave: true, ganadores: 1, campana: true };
    expect(tecla.teclaDe(datos)).toBe("campana");
    expect(tecla.tocarLaTecla(datos)).toBe(true);
    expect(orden).toEqual(["ventana"]);
  });

  it("la línea junto a la tecla dice que la llave se guarda y que quedó guardada", async () => {
    await conPiloto();
    vi.useFakeTimers();
    try {
      const tecla = await import("./tecla");
      tecla.decirJuntoALaTecla("cuGuardando", "es");
      expect(document.getElementById("llave-espera")?.textContent).toBe("Guardando tu llave…");
      tecla.decirJuntoALaTecla("cuGuardada", "en");
      expect(document.getElementById("llave-espera")?.textContent).toBe("Done. Your passkey is saved.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin el piloto, la tecla de main", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ aparato: "sirve", tipo: "celular", ahoraNo: false, leida: true, de: ANA });
    tecla.pintarLaTecla(btn(), "preparar", "es");
    expect(btn().textContent).toBe("Preparar este celular");
    tecla.pintarLaTecla(btn(), "proveedor", "es");
    expect(btn().textContent).toBe("Elegir tu cuenta para sellar");
    tecla.anotarDelMomento({ ahoraNo: true, de: ANA });
    const datos = { red: "mainnet", sesion: { label: tecla.ETIQUETA_PROPIA, address: ANA }, retomando: false, llave: false, ganadores: 1 };
    expect(tecla.teclaDe(datos)).toBe("proveedor");
  });
});

describe("Tu cuenta con el piloto: la fila de la llave", () => {
  it("sin la llave en este aparato: Llave de acceso, Falta en este aparato, y Crear llave de acceso, que cierra Tu cuenta y la abre", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push("crear") });
    // La misma regla que sin el piloto (`prepararAManoPara`): un aparato que la puede guardar, con la cuenta ya leída.
    tecla.anotarDelMomento({ tipo: "compu", aparato: "sirve", de: ANA, leida: true });
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: false });
    const fila = document.querySelector<HTMLElement>(".cu-fila-llave");
    expect(fila?.querySelector(".cu-fila-titulo")?.textContent).toBe("Llave de acceso");
    expect(fila?.querySelector(".cu-fila-linea")?.textContent).toBe("Falta en esta compu.");
    expect(fila?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const crear = fila?.querySelector("button");
    expect(crear?.textContent).toBe("Crear llave de acceso");
    // Los dólares, en su fila, con el mismo botón de siempre: abre la cuenta que tiene la plata.
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("dolares") });
    const dolares = document.getElementById("in-dolares");
    expect(dolares?.querySelector(".cu-fila-titulo")?.textContent).toBe("Tus dólares digitales");
    expect(dolares?.querySelector("button")?.textContent).toBe("Abrir mis dólares con Google");
    // Antes del botón dice, con su nombre, que están en la cuenta del proveedor (#694).
    const conElProveedor = dolares?.querySelector(".cu-fila-linea");
    expect(conElProveedor?.textContent).toBe("Están en Pollar.");
    const abrirDolares = dolares?.querySelector("button");
    expect(conElProveedor && abrirDolares ? conElProveedor.compareDocumentPosition(abrirDolares) & Node.DOCUMENT_POSITION_FOLLOWING : 0).toBeTruthy();
    crear?.click();
    expect(orden).toEqual(["crear"]);
    expect(document.querySelector(".in-cuenta")).toBeNull();
  });

  it("con lo del piloto todavía bajando, otro toque no abre otra Tu cuenta encima: se abre una sola", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const { abrirTuCuenta } = await import("./cuenta");
    const datos = { nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: true };
    abrirTuCuenta(datos);
    abrirTuCuenta(datos);
    abrirTuCuenta(datos);
    await (await import("./piloto-bajado")).bajarElPiloto();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll(".in-cuenta")).toHaveLength(1);
    expect(document.querySelector(".cu-fila-llave")).not.toBeNull();
  });

  it("si lo del piloto no contesta, pasado su tope Tu cuenta se abre como siempre: el toque nunca queda sin respuesta", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    vi.doMock("./piezas-del-piloto", () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const cuenta = await import("./cuenta");
      cuenta.abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: true });
      // Mientras tanto, el toque tiene respuesta en el acto: Tu cuenta, Un momento…, ocupada.
      const espera = document.querySelector<HTMLElement>(".in-esperando");
      expect(espera?.querySelector(".dlg-h")?.textContent).toBe("Tu cuenta");
      expect(espera?.textContent).toContain("Un momento…");
      expect(espera?.getAttribute("aria-busy")).toBe("true");
      await vi.advanceTimersByTimeAsync(cuenta.TOPE_DE_TU_CUENTA_MS - 1);
      expect(document.querySelector(".in-cuenta")).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(document.querySelectorAll(".in-cuenta")).toHaveLength(1);
      expect(document.querySelector(".in-esperando")).toBeNull();
      expect(document.querySelectorAll(".modal-back")).toHaveLength(1);
      // La de siempre: sin la fila de la llave del piloto.
      expect(document.querySelector(".cu-fila-llave")).toBeNull();
    } finally {
      vi.useRealTimers();
      vi.doUnmock("./piezas-del-piloto");
    }
  });

  it("con la llave en este aparato: Llave de acceso lista, sin botón", async () => {
    await conPiloto();
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: true });
    const fila = document.querySelector<HTMLElement>(".cu-fila-llave");
    expect(fila?.querySelector(".cu-fila-titulo")?.textContent).toBe("Llave de acceso lista");
    expect(fila?.querySelector("button")).toBeNull();
  });

  it("en un aparato que no puede guardar la llave (dentro de una app o sin bloqueo de pantalla), o con la cuenta sin leer todavía, no ofrece crearla", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push("crear") });
    const { abrirTuCuenta } = await import("./cuenta");
    for (const [aparato, leida] of [["app", true], ["sin-bloqueo", true], ["sirve", false]] as const) {
      tecla.anotarDelMomento({ tipo: "celular", aparato, de: ANA, leida });
      abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: false });
      expect(document.querySelector(".cu-fila-llave"), aparato).toBeNull();
      expect(document.querySelector(".cu-crear"), aparato).toBeNull();
      document.querySelectorAll(".modal-back").forEach((x) => x.remove());
    }
    expect(orden).toEqual([]);
    // Con la llave ya en este aparato, la fila dice que está lista, mire lo que mire.
    tecla.anotarDelMomento({ aparato: "app" });
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: true });
    expect(document.querySelector(".cu-fila-llave .cu-fila-titulo")?.textContent).toBe("Llave de acceso lista");
  });

  it("en el momento del sorteo Tu cuenta no ofrece Crear llave de acceso, y al pasar sí", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ tipo: "celular", aparato: "sirve", de: ANA, leida: true });
    const { abrirTuCuenta } = await import("./cuenta");
    tecla.anotarSelloEnCurso(true);
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: false });
    expect(document.querySelector(".cu-crear")).toBeNull();
    document.querySelectorAll(".modal-back").forEach((x) => x.remove());
    tecla.anotarSelloEnCurso(false);
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: false });
    expect(document.querySelector(".cu-crear")?.textContent).toBe("Crear llave de acceso");
    // Una sola forma de prepararlo: la fila, sin el botón de Tu cuenta sin el piloto.
    expect(document.getElementById("in-preparar")).toBeNull();
    // Si el sorteo empieza con Tu cuenta abierta, el toque no abre nada: la fila se va, y Tu cuenta sigue a la vista.
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-preparar": () => orden.push("crear") });
    tecla.anotarSelloEnCurso(true);
    document.querySelector<HTMLButtonElement>(".cu-crear")?.click();
    tecla.anotarSelloEnCurso(false);
    expect(orden).toEqual([]);
    expect(document.querySelector(".cu-crear")).toBeNull();
    expect(document.querySelector(".in-cuenta")).not.toBeNull();
  });

  it("sin el piloto, Tu cuenta no lleva la fila", async () => {
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: ANA, red: "mainnet", llave: false });
    expect(document.querySelector(".cu-fila-llave")).toBeNull();
  });
});

describe("lo que se dice en el acto con la marca y sin lo del piloto todavía", () => {
  it("la línea junto a la tecla se vuelve a escribir con las palabras del piloto cuando llega, y se saca igual", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const tecla = await import("./tecla");
    const bajado = await import("./piloto-bajado");
    tecla.ponerPalabrasDelPiloto(bajado.palabrasParaLaTecla);
    const linea = (): string | null => document.getElementById("llave-espera")?.textContent ?? null;
    tecla.decirJuntoALaTecla("inRetomandoLinea", "es");
    // Todavía no bajó: lo de siempre, para no quedar mudo.
    expect(linea()).toBe("Estamos retomando tu cuenta. Un momento.");
    await bajado.bajarElPiloto();
    expect(linea()).toBe("Estamos entrando a tu cuenta. Un momento.");
    // Se saca por lo que es, no por cómo está escrita. Otra línea no la toca.
    tecla.sacarDeJuntoALaTecla("inNoLeimos", "es");
    expect(linea()).toBe("Estamos entrando a tu cuenta. Un momento.");
    tecla.sacarDeJuntoALaTecla("inRetomandoLinea", "es");
    expect(linea()).toBeNull();
  });

  it("si antes de que llegue la línea cambió por la de la espera del toque, no la pisa ni la saca", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const tecla = await import("./tecla");
    const bajado = await import("./piloto-bajado");
    const { lineaDeLaEspera } = await import("../llave/espera");
    tecla.ponerPalabrasDelPiloto(bajado.palabrasParaLaTecla);
    tecla.decirJuntoALaTecla("inRetomandoLinea", "es");
    lineaDeLaEspera("revisando", "es");
    await bajado.bajarElPiloto();
    tecla.sacarDeJuntoALaTecla("inRetomandoLinea", "es");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Revisando tu cuenta. Un momento…");
  });

  it("la línea del premio y la de los sorteos de antes se vuelven a escribir con las palabras del piloto cuando llega", async () => {
    const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
    sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
    const { decirDondeLlegaElPremio } = await import("./premio");
    const { anotarPorUnir, pintarPorUnir } = await import("./por-unir");
    decirDondeLlegaElPremio();
    anotarPorUnir("mainnet", ANA, true, localStorage);
    const lugar = document.createElement("div");
    document.body.append(lugar);
    pintarPorUnir({ red: "mainnet", persona: ANA, idioma: "es", dentroDe: lugar });
    // Todavía no bajó: lo de siempre, para no dejar la línea vacía.
    expect(document.getElementById("in-premio")?.textContent).toContain("Tu premio llega a tu cuenta de Google.");
    await (await import("./piloto-bajado")).bajarElPiloto();
    await new Promise((r) => setTimeout(r, 0));
    const premio = document.getElementById("in-premio");
    expect(premio?.textContent).toContain("Tu premio llega a tus dólares digitales, en tu cuenta de Pollar.");
    expect(premio?.querySelector("button")?.textContent).toBe("Abrir mis dólares con Google");
    expect(document.querySelectorAll("#in-premio")).toHaveLength(1);
    const porUnir = document.getElementById("in-por-unir-cuenta");
    expect(porUnir?.textContent).toContain("Algunos de tus sorteos de antes todavía no están acá.");
    expect(porUnir?.querySelector("button")?.textContent).toBe("Entrar con mi cuenta de antes");
    expect(document.querySelectorAll("#in-por-unir-cuenta")).toHaveLength(1);
  });
});
