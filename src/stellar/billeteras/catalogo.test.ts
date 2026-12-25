// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aparatoDeAca, BILLETERAS, seEstanProbando, seOfrecen, type Aparato, type FichaDeBilletera } from "./catalogo";
import { TEXTOS_DE_BILLETERAS } from "./textos";

const FICHAS: readonly FichaDeBilletera[] = Object.values(BILLETERAS);
const nombres = (a: Aparato, red: "testnet" | "mainnet", probando = true): string[] => seOfrecen(a, red, probando).map((f) => f.nombre);
const enLaCompu = (si: boolean): void => void vi.stubGlobal("matchMedia", (q: string) => ({ matches: si && q.includes("hover") }));
const ANDROID = "Mozilla/5.0 (Linux; Android 14) Chrome/143", IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1)", MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";

beforeEach(() => {
  vi.resetModules();
  enLaCompu(true);
});
afterEach(() => vi.unstubAllGlobals());

describe("dónde se ofrece cada una", () => {
  it("la lista cambia con el aparato y con el modo", () => {
    expect(nombres("compu", "mainnet")).toEqual(["Varial", "Albedo", "xBull", "LOBSTR", "Rabet", "OneKey"]);
    // LOBSTR no deja decirle la red.
    expect(nombres("compu", "testnet")).toEqual(["Varial", "Albedo", "xBull", "Rabet", "OneKey"]);
    // En el celular, solo las que no hay que instalar. xBull en su ventana firma para la red principal.
    for (const a of ["android", "iphone"] as const) {
      expect(nombres(a, "mainnet")).toEqual(["Albedo", "xBull"]);
      expect(nombres(a, "testnet")).toEqual(["Albedo"]);
    }
    // Con el dedo, en un navegador de escritorio, la que ya andaba.
    for (const red of ["testnet", "mainnet"] as const) expect(nombres("tactil", red, false)).toEqual(["Varial"]);
    expect(nombres("otro", "mainnet")).toEqual([]);
  });

  it("la que no pasó su prueba no se muestra, salvo para probarla", () => {
    for (const a of ["compu", "tactil", "android", "iphone", "otro"] as const)
      for (const red of ["testnet", "mainnet"] as const) {
        const van = nombres(a, red, false);
        for (const f of FICHAS) expect(van.includes(f.nombre), `${f.nombre} ${a} ${red}`).toBe(f.probada[a]?.includes(red) === true && f.va[a]?.includes(red) === true);
      }
    expect(nombres("compu", "testnet", false)).toEqual(["Varial", "Albedo"]);
    // Albedo se probó con un sello en Prueba. En Oficial entra cuando haga uno ahí.
    expect(nombres("compu", "mainnet", false)).toEqual(["Varial"]);
    expect(seEstanProbando("?billeteras=probar")).toBe(true);
    expect(seEstanProbando("?billeteras=1")).toBe(false);
    expect(seEstanProbando("")).toBe(false);
  });

  it("ninguna figura como probada donde su propio código no anda", () => {
    for (const f of FICHAS) for (const [a, redes] of Object.entries(f.probada)) for (const r of redes) expect(f.va[a as Aparato], `${f.nombre} ${a}`).toContain(r);
  });

  it("qué aparato es", () => {
    expect(aparatoDeAca(ANDROID, true)).toBe("android");
    expect(aparatoDeAca(IPHONE, true)).toBe("iphone");
    expect(aparatoDeAca(MAC, true)).toBe("iphone");
    expect(aparatoDeAca(MAC, false)).toBe("compu");
    // Que se toque con el dedo no la saca de ser un navegador de escritorio: una notebook dada vuelta, un Linux táctil.
    enLaCompu(false);
    const LINUX = "Mozilla/5.0 (X11; Linux x86_64) Chrome/143";
    vi.stubGlobal("screen", { width: 1280, height: 800 });
    expect(aparatoDeAca("Mozilla/5.0 (Windows NT 10.0)", true)).toBe("tactil");
    expect(aparatoDeAca(LINUX, true)).toBe("tactil");
    // Un celular que pidió la página de escritorio dice lo mismo, con su pantalla de celular.
    vi.stubGlobal("screen", { width: 412, height: 915 });
    expect(aparatoDeAca(LINUX, true)).toBe("otro");
    // Un Windows es siempre una compu, por chica que sea su pantalla.
    expect(aparatoDeAca("Mozilla/5.0 (Windows NT 10.0)", true)).toBe("tactil");
  });

  it("una tableta Android que pide la página de escritorio no ofrece una extensión que ahí no se puede instalar", () => {
    enLaCompu(false);
    vi.stubGlobal("screen", { width: 1280, height: 800 });
    const LINUX = "Mozilla/5.0 (X11; Linux x86_64) Chrome/143";
    for (const p of ["Linux armv81", "Linux armv8l", "Linux aarch64"]) expect(aparatoDeAca(LINUX, true, p), p).toBe("android");
    expect(aparatoDeAca(LINUX, true, "Linux x86_64")).toBe("tactil");
    expect(aparatoDeAca("Mozilla/5.0 (Windows NT 10.0)", true, "Win32")).toBe("tactil");
  });

  it("WalletConnect tiene su lugar, y con su variable puesta todavía no muestra nada", async () => {
    vi.stubEnv("VITE_WALLETCONNECT", " abc ");
    const c = await import("./catalogo");
    expect(c.proyectoDeWalletConnect()).toBe("abc");
    expect(c.seOfrecen("android", "mainnet", true).map((f) => f.nombre)).toEqual(["Albedo", "xBull"]);
    vi.unstubAllEnvs();
  });
});

describe("las que están en este aparato", () => {
  it("van primero, sin abrir nada, y una extensión que no contesta no frena la lista", async () => {
    history.replaceState(null, "", "/?billeteras=probar");
    vi.stubGlobal("open", () => { throw new Error("no se abre nada"); });
    (window as any).rabet = {};
    const { billeterasDeAca } = await import("./index");
    const van = await billeterasDeAca("testnet", () => new Promise(() => undefined));
    expect(van.map((b) => [b.ficha.nombre, b.lista])).toEqual([["Albedo", true], ["Rabet", true], ["Varial", false], ["xBull", false], ["OneKey", false]]);
    expect(van.find((b) => b.ficha.nombre === "Varial")?.propia).toBeUndefined();
    delete (window as any).rabet;
    history.replaceState(null, "", "/");
  });

  it("vuelve sola la que había entrado, y nunca con una cuenta que no se entiende", async () => {
    const { retomarBilletera } = await import("./index"), G = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
    expect(retomarBilletera("Albedo", G)).toMatchObject({ label: "Albedo", address: G, kind: "external" });
    for (const [n, c] of [["Albedo", "GX"], ["Varial", G], ["otra", G], ["toString", G], ["", ""]] as const) expect(retomarBilletera(n, c), n).toBeNull();
  });
});

describe("lo que se ve", () => {
  it("cada logo está en el sitio, y todas las que hay que instalar dicen dónde", () => {
    for (const f of FICHAS) {
      expect(existsSync(`public${f.logo}`), f.logo).toBe(true);
      if (f.nombre !== "Albedo") expect(new URL(f.instalar).protocol).toBe("https:");
    }
    const archivos = readdirSync("public/terceros/billeteras").filter((a) => a.endsWith(".webp"));
    expect(archivos.sort()).toEqual(FICHAS.map((f) => f.logo.split("/").at(-1)).sort());
  });

  it("los dos idiomas dicen lo mismo, y el inglés va en ASCII", () => {
    const { es, en } = TEXTOS_DE_BILLETERAS;
    expect(Object.keys(en)).toEqual(Object.keys(es));
    // La ventana apartada sirve también para mandar dinero o pagar un premio: no habla de un sorteo.
    expect(`${es.momento} ${es.noCierres} ${en.momento} ${en.noCierres}`).not.toMatch(/sorteo|draw/i);
    for (const k of Object.keys(es) as (keyof typeof es)[]) {
      expect(en[k]).toMatch(/^[\x20-\x7e]+$/);
      expect(en[k].includes("{b}"), k).toBe(es[k].includes("{b}"));
      for (const t of [es[k], en[k]]) expect(t).not.toMatch(/[;«»“”—–·→←]/u);
    }
  });

  it("nadie las baja antes de tocar Billetera: se llega a ellas solo con import()", () => {
    for (const r of ["src/ui/wallet-ui.ts", "src/ingreso/escena/ventana.ts", "src/stellar/wallet-lite.ts", "src/ui/freeze.ts"]) {
      const estaticos = [...readFileSync(r, "utf8").matchAll(/^import (?!type)[^\n]*billeteras\/?([\w-]*)"/gm)].map((m) => m[1]);
      expect(estaticos.filter((x) => !["en-el-toque", "catalogo", "recordar"].includes(x ?? "")), r).toEqual([]);
    }
  });
});
