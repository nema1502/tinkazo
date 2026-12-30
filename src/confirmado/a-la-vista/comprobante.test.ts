// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../../idioma";
import type { Comprobado, Lugares } from "./comprobante";
import { ponerEnElComprobante } from "./comprobante";
import { olvidarLasPreguntas } from "./quien";

const PORTERO = "https://portero.example.org", CUENTA = `C${"A".repeat(55)}`, OTRA = `C${"B".repeat(55)}`;
const YOLA = { nombre: "Yola Mamani", desde: "2026-12-24" };
/** De quién es cada cuenta, según el servicio. */
let duenos: Record<string, unknown> = {}, pedidas: string[] = [], frenar: Promise<void> | null = null;

const uno = (q: string): HTMLElement | null => document.querySelector<HTMLElement>(q);
const lugares = (): Lugares => ({ titulo: uno("h1") as HTMLElement, detalle: uno(".lead") as HTMLElement, comprobaciones: uno("#checks") as HTMLElement, acciones: uno(".acciones") as HTMLElement });
/** Lo que escribe `verify.ts` antes de llamar. */
function escribir(estado: Comprobado["estado"], titulo = "El sorteo cuadra y está en Stellar", detalle = "Lo rehicimos en tu aparato."): void {
  (uno(".verdict") as HTMLElement).className = `verdict ${estado}`;
  (uno("h1") as HTMLElement).textContent = titulo;
  (uno(".lead") as HTMLElement).textContent = detalle;
}
const poner = (o: Partial<Comprobado> = {}): Promise<void> => {
  const d: Comprobado = { estado: "ok", cierra: true, red: "mainnet", cuenta: CUENTA, enlace: "https://tinkazo.app/verificar.html#zabc", premio: "Termo", fecha: 1_798_000_000, nombres: ["Ana", "Beto"], numero: "7", ref: undefined, seManda: true, mirados: true, historial: false, ...o };
  escribir(d.estado, d.estado === "ok" ? undefined : "Otro título");
  return ponerEnElComprobante(d, lugares());
};

beforeEach(() => {
  olvidarLasPreguntas();
  duenos = { [CUENTA]: YOLA };
  pedidas = [];
  frenar = null;
  document.body.innerHTML = '<section class="verdict"><h1></h1><p class="lead"></p></section><section id="sec-result"><p>Ana</p></section><div class="lado"><div class="acciones"><button>Mandar</button></div></div><ul id="checks"></ul>';
  vi.stubEnv("VITE_FIRMADO", "1");
  vi.stubEnv("VITE_IDENTIDAD", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", PORTERO);
  vi.stubGlobal("fetch", async (u: string) => {
    const cuenta = new URL(u).searchParams.get("cuenta") ?? "";
    pedidas.push(cuenta);
    await frenar;
    return new Response(JSON.stringify(duenos[cuenta] ?? { nombre: null, desde: null }));
  });
});
afterEach(() => {
  setLang("es");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("el sello Firmado con Tinkazo", () => {
  it("un sorteo que da bien lo dice arriba, con qué quiere decir y quién lo organizó", async () => {
    await poner();
    expect(uno(".verdict")?.classList.contains("firmado")).toBe(true);
    expect(uno("h1")?.textContent).toBe("Firmado con Tinkazo");
    expect(uno(".lead")?.textContent).toBe("La lista se cerró antes de salir el número que decide, que nadie elige. Cualquiera lo comprueba.");
    expect(uno(".quien-org")?.textContent).toBe("Quién lo organizóCuenta verificada: Yola MamaniDesde el 24 de diciembre de 2026");
    expect(uno(".firmado-mandar")?.textContent).toBe("Mandar el sello");
    // En el veredicto va solo el sello: lo demás queda después de quien ganó, y el cartel, que llega tarde, debajo del botón.
    expect(uno(".verdict :is(.quien-org, .firmado-mandar)")).toBeNull();
    expect(uno(".acciones + #firmado-despues > .firmado-mandar + .quien-org")).not.toBeNull();
    // Lo que decía el cartel no se pierde: va con lo que se comprobó.
    expect(uno("#firmado-decia + #checks")).not.toBeNull();
    expect(uno("#firmado-decia")?.textContent).toBe("El sorteo cuadra y está en Stellar. Lo rehicimos en tu aparato.");
  });

  it("con Ver el video y el enlace sin nombres debajo de la escena, va después y no los corre", async () => {
    uno(".acciones")?.insertAdjacentHTML("afterend", '<div id="v-demas"><button>Ver el video</button></div>');
    await poner();
    expect(uno(".acciones + #v-demas + #firmado-despues > .firmado-mandar")).not.toBeNull();
  });

  it("uno de la red de prueba dice que es de prueba y que lo guardado se borra, y uno del historial, que se comprobó con él", async () => {
    await poner({ red: "testnet" });
    expect(uno(".lead")?.textContent).toMatch(/Es un sorteo de prueba y lo guardado se borra cada tanto\.$/);
    await poner({ historial: true });
    expect(uno(".lead")?.textContent).toMatch(/Se comprobó con el historial público\.$/);
    await poner({ red: "testnet", historial: true });
    expect(uno(".lead")?.textContent).toMatch(/historial público\. Es un sorteo de prueba/);
  });

  it("sin haber mirado los otros sorteos, o con uno que se le parece, el veredicto queda como siempre", async () => {
    await poner({ mirados: false });
    expect(uno(".firmado, .firmado-mandar, #firmado-decia")).toBeNull();
    expect(uno("h1")?.textContent).toBe("El sorteo cuadra y está en Stellar");
    // Quién lo hizo no depende de eso.
    expect(uno(".quien-org")).not.toBeNull();
    // Y si se terminan de mirar después, entra.
    await poner();
    expect(uno("h1")?.textContent).toBe("Firmado con Tinkazo");
  });

  it("nunca sale sin el veredicto en verde, ni con un enlace que no coincide con lo sellado", async () => {
    for (const o of [{ estado: "partial" }, { estado: "bad", cierra: false }, { estado: "working" }, { estado: "working", cierra: false }, { cierra: false }, { red: null }] as Partial<Comprobado>[]) {
      await poner(o);
      expect(uno(".firmado, .firmado-mandar, #firmado-decia"), JSON.stringify(o)).toBeNull();
      expect(uno("h1")?.textContent).not.toBe("Firmado con Tinkazo");
    }
  });

  it("si el verde baja, el sello se va con él", async () => {
    await poner();
    await poner({ estado: "partial" });
    expect(uno(".firmado, .firmado-mandar, #firmado-decia")).toBeNull();
    expect(uno("h1")?.textContent).toBe("Otro título");
    // Quién lo organizó sigue siendo verdad.
    expect(uno(".quien-org b")?.textContent).toContain("Yola Mamani");
  });

  it("en el otro idioma se vuelve a escribir entero, y una sola vez", async () => {
    await poner();
    setLang("en");
    await poner();
    expect(uno("h1")?.textContent).toBe("Signed with Tinkazo");
    expect(uno(".quien-org")?.textContent).toBe("Who ran itVerified account: Yola MamaniSince December 24, 2026");
    for (const q of [".quien-org", ".firmado-mandar", "#firmado-decia", ".firmado-llama"]) expect(document.querySelectorAll(q), q).toHaveLength(1);
  });

  it("el de un Amigo secreto no se manda: su enlace abre quién le regala a quién", async () => {
    await poner({ seManda: false });
    expect(uno("h1")?.textContent).toBe("Firmado con Tinkazo");
    expect(uno(".firmado-mandar")).toBeNull();
  });
});

describe("quién lo organizó", () => {
  it("se pregunta por la cuenta que selló, y otra cuenta no trae el nombre de nadie", async () => {
    await poner({ cuenta: OTRA });
    expect(pedidas).toEqual([OTRA]);
    expect(uno(".quien-org")).toBeNull();
    expect(document.body.textContent).not.toContain("Yola");
  });

  it("con un comprobante que no coincide con la red ni se pregunta", async () => {
    await poner({ estado: "bad", cierra: false });
    await poner({ estado: "partial", cierra: false });
    expect(pedidas).toEqual([]);
    expect(uno(".quien-org")).toBeNull();
  });

  it("si el servicio no contesta, el comprobante sigue igual de bueno", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    await poner();
    expect(uno("h1")?.textContent).toBe("Firmado con Tinkazo");
    expect(uno(".quien-org")).toBeNull();
  });

  it("el sello no lo espera, y quien ya estaba en el botón sigue ahí cuando llega", async () => {
    let soltar = (): void => undefined;
    frenar = new Promise((r) => (soltar = r));
    const listo = poner();
    await vi.waitFor(() => expect(uno(".firmado-mandar")).not.toBeNull());
    expect(uno(".quien-org")).toBeNull();
    const boton = uno(".firmado-mandar");
    boton?.focus();
    soltar();
    await listo;
    // El botón es el mismo y no se corre: el cartel entra debajo.
    expect(uno(".firmado-mandar + .quien-org")).not.toBeNull();
    expect(uno(".firmado-mandar")).toBe(boton);
    expect(document.activeElement).toBe(boton);
  });

  it("lo que tardó y ya no corresponde no se pone", async () => {
    let soltar = (): void => undefined;
    frenar = new Promise((r) => (soltar = r));
    const antes = poner();
    await poner({ estado: "bad", cierra: false });
    soltar();
    await antes;
    expect(uno(".quien-org, .firmado, #firmado-despues")).toBeNull();
  });

  it("mientras se mira si hay otro sorteo ya se va pidiendo, sin mostrarlo", async () => {
    await poner({ estado: "working" });
    expect(pedidas).toEqual([CUENTA]);
    expect(uno(".quien-org")).toBeNull();
  });
});

describe("cada bandera prende lo suyo", () => {
  it("con el sello solo no se le pregunta nada al servicio", async () => {
    vi.stubEnv("VITE_IDENTIDAD", "");
    await poner();
    expect(uno("h1")?.textContent).toBe("Firmado con Tinkazo");
    expect(pedidas).toEqual([]);
  });

  it("con el nombre solo, el veredicto queda como siempre y el cartel va después de quien ganó", async () => {
    vi.stubEnv("VITE_FIRMADO", "0");
    await poner();
    expect(uno("h1")?.textContent).toBe("El sorteo cuadra y está en Stellar");
    expect(uno(".acciones + #firmado-despues > .quien-org:only-child")).not.toBeNull();
    expect(uno(".firmado-mandar")).toBeNull();
  });
});
