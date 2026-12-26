// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Las bases se mandan (docs/ux.md, principio 10): antes y después de sellar, Mandar abre el menú del teléfono en el
 * celular y WhatsApp Web con las bases escritas en la compu. Copiar queda al lado, para pegarlas en Luma.
 */

vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async () => undefined,
  hideTxStatus: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: async () => undefined,
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({ apruebaAMano: () => false, canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: "GAAA" }) }));
const h = vi.hoisted(() => ({ nombres: [] as string[], oficial: false }));
vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return {
    ...real,
    get hayModoOficial() {
      return h.oficial;
    },
  };
});
vi.mock("./participants", () => ({ cerrarLista: () => undefined, olvidarBorrador: () => undefined, parseNames: () => h.nombres, setList: () => undefined }));
vi.mock("./red", () => ({
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: async () => undefined,
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => "race" }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

const abiertas: string[] = [];
let copiado = "";

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  abiertas.length = 0;
  copiado = "";
  h.nombres = ["Ana", "Beto", "Carla"];
  h.oficial = false;
  history.replaceState(null, "", "/?lang=es");
  document.body.innerHTML =
    '<button id="btn-freeze"></button><input id="prize" value="Una pizza"><input id="nw" type="number" value="1">' +
    '<pre id="rules-text"></pre><pre id="rules-pre-text"></pre><p id="bases-pegar" hidden></p><button id="b" data-i="basesCorto"></button>';
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return { opener: null };
  });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => void (copiado = s) } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const boton = (): HTMLButtonElement => document.getElementById("b") as HTMLButtonElement;
const mandado = (): string => decodeURIComponent((abiertas.at(-1) ?? "").split("?text=")[1] ?? "");

describe("mandar las bases", () => {
  it("antes de sellar, en la compu van directo a WhatsApp Web, escritas, sin copiar nada", async () => {
    const { copyRulesPre } = await import("./freeze");
    await copyRulesPre(boton(), true);
    expect(abiertas).toHaveLength(1);
    expect(abiertas[0]?.startsWith("https://web.whatsapp.com/send?text=")).toBe(true);
    expect(mandado()).toContain("Participan las 3 personas de la lista.");
    expect(copiado).toBe("");
  });

  it("después de sellar, igual", async () => {
    const freeze = await import("./freeze");
    const { app } = await import("../state");
    app.frozen = { names: ["Ana", "Beto", "Carla"], listHash: "ab".repeat(32), ts: 1_800_000_000, at: "", prize: "Una pizza", round: 1000, raffleId: 7n } as never;
    await freeze.copyRules(boton(), true);
    expect(abiertas).toHaveLength(1);
    expect(mandado()).toContain("Una pizza");
    expect(copiado).toBe("");
  });

  it("con varios premios, las bases ponen uno por renglón, del 1 para abajo y con el número de la ventana de los premios", async () => {
    document.body.dataset.mundo = "1";
    const freeze = await import("./freeze");
    const { app } = await import("../state");
    app.frozen = { names: ["Ana", "Beto", "Carla", "Nora"], listHash: "ab".repeat(32), ts: 1_800_000_000, at: "", prize: "1.er premio: Bici, casco y luz, 2.º premio: Termo, 3.er premio: Gorra y polera", round: 1000, raffleId: 7n } as never;
    await freeze.copyRules(boton(), true);
    expect(mandado().split("\n").slice(0, 6)).toEqual(["Bases del sorteo", "", "Premio 1: Bici, casco y luz", "Premio 2: Termo", "Premio 3: Gorra y polera", ""]);
    app.frozen = null;
    (document.getElementById("prize") as HTMLInputElement).value = "1.er premio: Bici, 2.º premio: Termo";
    await freeze.copyRulesPre(boton(), true);
    expect(mandado().split("\n").slice(0, 5)).toEqual(["Bases del sorteo", "", "Premio 1: Bici", "Premio 2: Termo", ""]);
    delete document.body.dataset.mundo;
  });

  it("en Prueba, las bases empiezan diciendo que es un sorteo de prueba, antes y después de sellar", async () => {
    h.oficial = true;
    const freeze = await import("./freeze");
    const { app } = await import("../state");
    await freeze.copyRulesPre(boton(), true);
    expect(mandado().split("\n").slice(0, 2)).toEqual(["Sorteo de prueba", expect.stringMatching(/^Bases del sorteo/)]);
    app.frozen = { names: ["Ana", "Beto", "Carla"], listHash: "ab".repeat(32), ts: 1_800_000_000, at: "", prize: "Una pizza", round: 1000, raffleId: 7n } as never;
    await freeze.copyRules(boton(), true);
    expect(mandado().split("\n").slice(0, 2)).toEqual(["Sorteo de prueba", "Bases del sorteo: Una pizza"]);
  });

  it("Copiar sigue copiando, para pegarlas en Luma, y vuelve a su propio nombre", async () => {
    const { copyRulesPre } = await import("./freeze");
    const b = boton();
    b.dataset.i = "basesCopiarCorto";
    await copyRulesPre(b);
    expect(copiado).toContain("Participan las 3 personas de la lista.");
    expect(abiertas).toEqual([]);
  });

  it("si no se puede abrir ni copiar, las bases quedan a la vista y no hay ningún prompt", async () => {
    vi.stubGlobal("open", () => null);
    const preguntar = vi.fn();
    vi.stubGlobal("prompt", preguntar);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => Promise.reject(new Error("no")) } });
    const { copyRulesPre } = await import("./freeze");
    await copyRulesPre(boton(), true);
    const pre = document.getElementById("rules-pre-text") as HTMLElement;
    expect(pre.style.display).toBe("block");
    expect(pre.textContent).toContain("Participan las 3 personas");
    expect(preguntar).not.toHaveBeenCalled();
  });
});

describe("los botones de las bases en la página", () => {
  const doc = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
  const main = readFileSync("src/main.ts", "utf8");

  it("antes de sellar: Bases manda, con el ícono de compartir, y Copiar bases está al lado, con el suyo", () => {
    const mandar = doc.getElementById("btn-rules-pre");
    const copiar = doc.getElementById("btn-rules-pre-copiar");
    expect(mandar?.dataset.ico).toBe("compartir");
    expect(copiar?.dataset.ico).toBe("copiar");
    expect(copiar?.closest("#rules-pre-row")).not.toBeNull();
    expect(main).toMatch(/"btn-rules-pre"\)\.addEventListener\("click", \(e\) => void copyRulesPre\(e\.currentTarget as HTMLButtonElement, true\)\)/);
    expect(main).toMatch(/"btn-rules-pre-copiar"\)\.addEventListener\("click", \(e\) => void copyRulesPre\(e\.currentTarget as HTMLButtonElement\)\)/);
  });

  it("después de sellar: Mandar las bases primero, con su ícono, y Copiar las bases al lado", () => {
    const mandar = doc.getElementById("btn-rules-mandar");
    const copiar = doc.getElementById("btn-rules");
    expect(mandar?.dataset.ico).toBe("compartir");
    expect(copiar?.dataset.ico).toBe("copiar");
    expect(mandar?.nextElementSibling?.id).toBe("btn-rules");
    expect(main).toMatch(/"btn-rules-mandar"\)\.addEventListener\("click", \(e\) => void copyRules\(e\.currentTarget as HTMLButtonElement, true\)\)/);
  });

  it("sus textos van en los dos idiomas, sin signos prohibidos, y el inglés en ASCII", () => {
    for (const clave of ["basesMandarAria", "basesCopiarCorto", "basesCopiarAria", "mandarRules", "rulesNoteMandar"]) {
      for (const l of ["es", "en"] as const) {
        const v = (T[l] as unknown as Record<string, unknown>)[clave];
        expect(typeof v, `${l}.${clave}`).toBe("string");
        expect(String(v)).not.toMatch(/[;«»\u00b7\u2014\u2192]/);
        if (l === "en") expect(String(v)).toMatch(/^[\x20-\x7e]+$/);
      }
    }
    for (const id of ["btn-rules-pre", "btn-rules-pre-copiar", "btn-rules-mandar"]) {
      const el = doc.getElementById(id);
      expect(el?.dataset.i, id).toBeTruthy();
      expect(T.es[el?.dataset.i ?? ""], id).toBe(el?.textContent);
    }
  });
});
