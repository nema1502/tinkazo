// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Con el piloto de la cuenta (#662), en todo el camino de entrar y de la llave no queda ninguna de las palabras que la propuesta saca:
 * aparato, preparar, Retomando, Elegir tu cuenta (y Elegí tu cuenta de Google). Se recorre lo que se puede ver: cada tecla, cada línea
 * junto a la tecla, las ventanas de la otra forma y de renovar, y cada pantalla de la llave, también los fallos. Sin el piloto, todo
 * dice lo de siempre.
 */

vi.mock("../ui/llave-sello", () => ({ laLlave: () => null, accionesSinLista: () => ({}) }));
vi.mock("../errores/aviso", () => ({ avisarError: () => undefined }));

// Tampoco la cuenta de siempre ni Elegir mi cuenta de Google: con el piloto la cuenta es una sola, y la plata son Tus dólares digitales.
const VIEJAS_ES = /\b(aparatos?|prepar\w*|retom\w*)\b|eleg(ir|í)( otra vez)? (tu|mi) cuenta|cuenta de siempre|otra cuenta/iu;
// Set up my draw (armar el sorteo) no es del aparato: se queda.
const VIEJAS_EN = /\bdevices?\b|\bset (it )?up (this|another|more|several|a)\b|\bset it up\b|\bsetting up\b|getting your account back|get your account back|choose (your|my) (google |usual )?account|usual account|unlock ready/iu;
// La cuenta a la vista es una sola: nada de otra cuenta.
const OTRA_CUENTA_EN = /other account|another account/iu;
const viejas = (idioma: "es" | "en"): RegExp => (idioma === "es" ? VIEJAS_ES : new RegExp(`${VIEJAS_EN.source}|${OTRA_CUENTA_EN.source}`, "iu"));
const IDIOMAS = ["es", "en"] as const;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<div class="sellar-acciones"><button id="btn-freeze">Sellar</button></div><span id="cuenta-aviso" role="status"></span>';
});
afterEach(() => vi.unstubAllEnvs());

async function conPiloto(): Promise<void> {
  const { CLAVE_DEL_PILOTO_DE_LA_CUENTA } = await import("./piloto-cuenta");
  sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
  // Lo del piloto baja aparte, en el ingreso y en la llave (`piloto-bajado.ts`): el ingreso le pone sus palabras a la tecla, y ya
  // bajó, como antes de cualquier toque.
  const bajado = await import("./piloto-bajado");
  (await import("./tecla")).ponerPalabrasDelPiloto(bajado.palabrasParaLaTecla);
  await bajado.bajarElPiloto();
  await (await import("../llave/piloto-bajado")).bajarLoDelPiloto();
}
const btn = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;

describe("la tecla y la línea junto a ella, con el piloto", () => {
  it("ninguna tecla dice aparato, preparar, Retomando ni Elegir tu cuenta, en el celular y en la compu", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    for (const tipo of ["celular", "compu"] as const) {
      tecla.anotarDelMomento({ tipo });
      for (const t of ["preparar", "proveedor", "campana", "navegador", "recibir-del-mes", "sumar", "retomando", "reintentar"] as const)
        for (const l of IDIOMAS) {
          tecla.pintarLaTecla(btn(), t, l);
          expect(btn().textContent, `${tipo} ${t} ${l}`).not.toMatch(viejas(l));
        }
    }
    tecla.pintarLaTecla(btn(), "retomando", "es");
    expect(btn().textContent).toBe("Entrando a tu cuenta…");
  });

  it("ninguna línea junto a la tecla las dice", async () => {
    await conPiloto();
    const tecla = await import("./tecla");
    const { TEXTOS_DEL_INGRESO } = await import("./textos");
    for (const clave of Object.keys(TEXTOS_DEL_INGRESO.es) as Array<keyof typeof TEXTOS_DEL_INGRESO.es>)
      for (const l of IDIOMAS) {
        tecla.decirJuntoALaTecla(clave, l);
        expect(document.getElementById("llave-espera")?.textContent, `${clave} ${l}`).not.toMatch(viejas(l));
      }
    tecla.decirJuntoALaTecla("inRetomandoLinea", "es");
    expect(document.getElementById("llave-espera")?.textContent).toBe("Estamos entrando a tu cuenta. Un momento.");
  });

  it("sin el piloto, la tecla y la línea dicen lo de siempre", async () => {
    const tecla = await import("./tecla");
    tecla.anotarDelMomento({ tipo: "celular" });
    tecla.pintarLaTecla(btn(), "retomando", "es");
    expect(btn().textContent).toBe("Retomando tu cuenta…");
    tecla.pintarLaTecla(btn(), "preparar", "es");
    expect(btn().textContent).toBe("Preparar este celular");
    tecla.decirJuntoALaTecla("inNoBajo", "es");
    expect(document.getElementById("llave-espera")?.textContent).toBe("No pudimos preparar tu desbloqueo. Revisá tu conexión y tocá Sellar otra vez.");
  });

  it("con la marca pero sin el ingreso propio en el armado, la tecla dice lo de siempre", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    await conPiloto();
    const tecla = await import("./tecla");
    const { correoSinLlave } = await import("./piloto-cuenta");
    tecla.anotarDelMomento({ tipo: "celular" });
    tecla.pintarLaTecla(btn(), "preparar", "es");
    expect(btn().textContent).toBe("Preparar este celular");
    expect(correoSinLlave("Email")).toBe(false);
  });
});

describe("las ventanas de la otra forma y de renovar, con el piloto", () => {
  it("la otra forma de sellar, con y sin crear la llave, no dice aparato ni preparar", async () => {
    await conPiloto();
    const { abrirVentanaDeEntrar } = await import("./ventana");
    for (const preparar of [undefined, { aparato: "compu", alTocar: () => undefined }, { aparato: "celular", alTocar: () => undefined }] as const) {
      const v = abrirVentanaDeEntrar({ modo: "proveedor", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, alProveedor: () => undefined, ...(preparar ? { preparar } : {}) });
      expect(document.querySelector(".dlg-h")?.textContent).toBe("Otra forma de sellar");
      expect(document.querySelector(".modal-back")?.textContent).not.toMatch(VIEJAS_ES);
      v.cerrar();
    }
  });

  it("renovar no pide elegir tu cuenta", async () => {
    await conPiloto();
    const { abrirVentanaDeEntrar } = await import("./ventana");
    const llave = {
      montarIngreso: () => ({ sacar: () => undefined, reintentar: () => undefined, repintar: () => undefined }),
      cliente: { desafio: async () => ({ tipo: "sin-respuesta", detalle: "corte" }), entrar: async () => ({ tipo: "sin-respuesta", detalle: "corte" }) },
      clienteDeGoogle: "x.apps.googleusercontent.com",
      red: "mainnet",
    } as unknown as Parameters<typeof abrirVentanaDeEntrar>[0]["llave"];
    abrirVentanaDeEntrar({ modo: "renovar", llave, alEntrar: () => undefined, otrasFormas: () => undefined, alSaltear: () => undefined });
    expect(document.querySelector(".in-linea")?.textContent).not.toMatch(VIEJAS_ES);
  });

  it("sin el piloto, la de la otra forma es la de siempre", async () => {
    const { abrirVentanaDeEntrar } = await import("./ventana");
    abrirVentanaDeEntrar({ modo: "proveedor", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, alProveedor: () => undefined });
    expect(document.querySelector(".dlg-h")?.textContent).toBe("Otra forma de sellar");
  });
});

describe("las líneas del premio, del pago y de los sorteos de antes, con el piloto", () => {
  it("el premio y los sorteos de antes no dicen Elegir mi cuenta de Google ni la cuenta de siempre", async () => {
    await conPiloto();
    const { decirDondeLlegaElPremio } = await import("./premio");
    decirDondeLlegaElPremio();
    const premio = document.getElementById("in-premio");
    expect(premio?.textContent).toBe("Tu premio llega a tus dólares digitales, en tu cuenta de Pollar. Abrir mis dólares con Google");
    const { pintarPorUnir, anotarPorUnir } = await import("./por-unir");
    const ANA = `tk:${"a".repeat(64)}`;
    anotarPorUnir("mainnet", ANA, true, localStorage);
    const caja = document.createElement("div");
    document.body.append(caja);
    pintarPorUnir({ red: "mainnet", persona: ANA, idioma: "es", dentroDe: caja });
    // El botón dice lo que hace su toque: abre la ventana para entrar con la cuenta de antes (#694).
    expect(caja.textContent).toBe("Algunos de tus sorteos de antes todavía no están acá. Entrar con mi cuenta de antes");
    pintarPorUnir({ red: "mainnet", persona: ANA, idioma: "en", dentroDe: caja });
    expect(caja.textContent).not.toMatch(VIEJAS_EN);
  });

  it("el pago del premio y Mis sorteos piden sus textos con el piloto", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const leer = (f: string): string => readFileSync(resolve(process.cwd(), f), "utf8");
    const directo = /textoDelIngreso\("in(AbrirTuCuenta|PagarConTuCuenta|PremioConTuCuenta|PorUnir|AbrirLaDeAntes|GuardarConLaDeAntes)"/u;
    for (const f of ["src/ingreso/premio.ts", "src/ingreso/por-unir.ts", "src/ui/pagos-resultado.ts", "src/ui/history.ts"]) expect(leer(f), f).not.toMatch(directo);
  });

  it("sin el piloto, el premio dice lo de siempre", async () => {
    const { decirDondeLlegaElPremio } = await import("./premio");
    decirDondeLlegaElPremio();
    expect(document.getElementById("in-premio")?.textContent).toBe("Tu premio llega a tu cuenta de Google. Elegir mi cuenta de Google");
  });
});

describe("las pantallas de la llave, con el piloto", () => {
  it("ninguna pantalla ni ningún fallo las dice, con lista y sin ella, en el celular y en la compu", async () => {
    // Las vistas y los textos del piloto bajan aparte: ya bajados, como cuando el módulo de la llave los pide con la página quieta.
    await (await import("../llave/piloto-bajado")).bajarLoDelPiloto();
    const { vistaDe } = await import("../llave/vista");
    const { FALLOS } = await import("../llave/fallos");
    type P = Parameters<typeof vistaDe>[0];
    const aviso = { nombreVisible: "Tinkazo Ana", motivo: "x", creada: Date.UTC(2026, 11, 20, 14, 5), fin: "a1b2", id: "1" };
    const pantallas: P[] = [
      { p: "P0" },
      { p: "P0a", proposito: "crear" },
      { p: "P0a", proposito: "entrar" },
      { p: "P0a", proposito: "perdida" },
      { p: "P0a", proposito: "crear", otraVez: true },
      ...(["corre", "probar", "casi-listo", "otra-pestana"] as const).map((fase): P => ({ p: "P2", fase })),
      { p: "P2b" },
      { p: "P3", sorteos: 3, revision: "listo" },
      { p: "P3", sorteos: 3, revision: "revisando" },
      { p: "P3", sorteos: null, revision: "listo", sinLista: true },
      { p: "huerfana", aviso },
      { p: "recibido", sorteos: 2 },
      ...(["confirmar", "corre", "sin-conexion", "ayuda"] as const).map((fase): P => ({ p: "buscar", fase })),
      ...(["confirmar", "hecho", "sin-conexion", "ayuda"] as const).map((fase): P => ({ p: "ya-no-usa", fase })),
      ...(["activas", "dia", "30d", "hora", "ip", "bolsa"] as const).flatMap((tope): P[] => [
        { p: "fallo", fallo: "F4a", repetido: false, tope, sinLista: true },
        { p: "fallo", fallo: "F4a", repetido: false, tope, faltaMs: 3_600_000 },
      ]),
      // Los sorteos gratis que ya recibió la cuenta de antes: sin otra cuenta.
      ...(["otro", "otro-mes"] as const).map((regalo): P => ({ p: "fallo", fallo: "F8", repetido: false, regalo })),
      ...(Object.keys(FALLOS) as Array<keyof typeof FALLOS>).flatMap((fallo): P[] => [
        { p: "fallo", fallo, repetido: false },
        { p: "fallo", fallo, repetido: true },
        { p: "fallo", fallo, repetido: false, sinLista: true },
      ]),
    ];
    for (const aparato of ["celular", "compu"] as const)
      for (const l of IDIOMAS)
        for (const p of pantallas) {
          const v = vistaDe(p, l, aparato, true);
          const textos = [v.titulo, ...v.lineas, v.principal?.texto, v.secundario?.texto, v.estado].filter((x): x is string => typeof x === "string");
          for (const t of textos) expect(t, `${JSON.stringify(p)} ${aparato} ${l}`).not.toMatch(viejas(l));
        }
  });

  it("cada texto de la llave, con el piloto, sin las palabras viejas: también el panel de Tu cuenta", async () => {
    const { TEXTOS_LLAVE } = await import("../llave/textos");
    const { textoDeLaLlaveConPiloto } = await import("../llave/textos-cuenta");
    for (const clave of Object.keys(TEXTOS_LLAVE.es) as Array<keyof typeof TEXTOS_LLAVE.es>)
      for (const l of IDIOMAS) {
        expect(textoDeLaLlaveConPiloto(clave, l, true), `${clave} ${l}`).not.toMatch(viejas(l));
        // Sin el piloto, el de siempre.
        expect(textoDeLaLlaveConPiloto(clave, l, false), `${clave} ${l}`).toBe(TEXTOS_LLAVE[l][clave]);
      }
    expect(textoDeLaLlaveConPiloto("llYaNoUso", "es", true)).toBe("Sacar la llave de acá");
  });

  it("cada texto del ingreso, con el piloto, sin las palabras viejas, y sin el piloto el de siempre", async () => {
    const { TEXTOS_DEL_INGRESO } = await import("./textos");
    const { textoDelIngresoConPiloto } = await import("./textos-cuenta");
    for (const clave of Object.keys(TEXTOS_DEL_INGRESO.es) as Array<keyof typeof TEXTOS_DEL_INGRESO.es>)
      for (const l of IDIOMAS) {
        expect(textoDelIngresoConPiloto(clave, l, true), `${clave} ${l}`).not.toMatch(viejas(l));
        expect(textoDelIngresoConPiloto(clave, l, false), `${clave} ${l}`).toBe(TEXTOS_DEL_INGRESO[l][clave]);
      }
  });

  it("sin el piloto, la llave dice lo de siempre", async () => {
    const { vistaDe } = await import("../llave/vista");
    expect(vistaDe({ p: "P0" }, "es", "celular", false).titulo).toBe("Prepará este celular para sellar");
    expect(vistaDe({ p: "fallo", fallo: "F4a", repetido: false, tope: "dia" }, "es", "celular", false).titulo).toBe("Ya preparaste un aparato hace poco");
  });
});
