// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../../idioma";
import { cuentaDeLaSala, ponerAlAnotarse } from "./anotarse";
import { ponerEnElEvento } from "./evento";
import { olvidarLasPreguntas } from "./quien";

const PORTERO = "https://portero.example.org", CUENTA = `G${"A".repeat(55)}`, OTRA = `G${"B".repeat(55)}`;
const uno = (q: string): HTMLElement | null => document.querySelector<HTMLElement>(q);
let pedidos: string[] = [], campana: unknown = null;

beforeEach(() => {
  olvidarLasPreguntas();
  pedidos = [];
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  vi.stubEnv("VITE_PATROCINIO_URL_TESTNET", PORTERO);
  vi.stubGlobal("fetch", async (u: string) => {
    const url = new URL(u);
    pedidos.push(url.pathname);
    if (url.origin === PORTERO) return new Response(JSON.stringify(url.searchParams.get("cuenta") === CUENTA ? { nombre: "Yola Mamani", desde: "2026-12-24" } : { nombre: null, desde: null }));
    return campana === null ? new Response("", { status: 404 }) : new Response(JSON.stringify(campana));
  });
});
afterEach(() => {
  setLang("es");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("en la página de un evento", () => {
  beforeEach(() => (document.body.innerHTML = '<section class="verdict"><h1>Los sorteos cuadran</h1></section><section><p id="nombre">Fiesta de otra persona</p><div id="lista"></div><p>Nota</p></section>'));
  const de = (cuenta: string, red: "mainnet" | "testnet" = "mainnet") => ({ cuenta, red });

  it("va pegado a los sorteos y habla de ellos, nunca del evento, si todos los selló la misma cuenta", async () => {
    await ponerEnElEvento([de(CUENTA), de(CUENTA)], uno("#lista") as HTMLElement);
    await ponerEnElEvento([de(CUENTA), de(CUENTA)], uno("#lista") as HTMLElement);
    expect(document.querySelectorAll("#lista + .quien-org")).toHaveLength(1);
    expect(uno(".verdict .quien-org")).toBeNull();
    expect(uno(".quien-org small")?.textContent).toBe("Quién hizo estos sorteos");
    expect(uno(".quien-org b")?.textContent).toBe("Cuenta verificada: Yola Mamani");
    await ponerEnElEvento([de(CUENTA)], uno("#lista") as HTMLElement);
    expect(uno(".quien-org small")?.textContent).toBe("Quién hizo este sorteo");
  });

  it("con un sorteo de otra cuenta, uno que no cierra o ninguno, no se le pone el evento a nadie", async () => {
    for (const s of [[de(CUENTA), de(OTRA)], [de(CUENTA), null], [null], [], [de(CUENTA), de(CUENTA, "testnet")], [de(OTRA)]]) {
      await ponerEnElEvento(s, uno("#lista") as HTMLElement);
      expect(uno(".quien-org"), JSON.stringify(s)).toBeNull();
    }
  });

  it("el que estaba se va si después algo no cierra", async () => {
    await ponerEnElEvento([de(CUENTA)], uno("#lista") as HTMLElement);
    await ponerEnElEvento([de(CUENTA), null], uno("#lista") as HTMLElement);
    expect(uno(".quien-org")).toBeNull();
  });
});

describe("al anotarse", () => {
  const FIRMADA = { evento: "feria-2026", red: "testnet", organizadora: CUENTA };
  const guardada = (o: object = {}): unknown => ({ texto: JSON.stringify({ ...FIRMADA, ...o }), firma: "f" });
  const raiz = (): HTMLElement => uno(".cmp") as HTMLElement;
  beforeEach(() => {
    campana = guardada();
    history.replaceState(null, "", `/participar.html?c=feria-2026&s=Ab12Cd34#${"k".repeat(22)}`);
    document.body.innerHTML = '<main class="cmp"><section id="cmp-saber"><div class="cmp-izq"><h1>Sorteo</h1></div><div class="cmp-der">37 personas</div><details class="cmp-reglas"></details><div class="cmp-accion"><button>Entrar</button></div></section></main>';
  });

  it("la cuenta sale de la campaña que guarda la sala, de este evento y de esta red", async () => {
    expect(await cuentaDeLaSala("Ab12Cd34", "feria-2026")).toBe(CUENTA);
    expect(await cuentaDeLaSala("Ab12Cd34", "otra")).toBeNull();
    for (const c of [guardada({ red: "mainnet" }), guardada({ organizadora: null }), { texto: "{" }, { texto: 3 }, [], "hola", null]) {
      campana = c;
      expect(await cuentaDeLaSala("Ab12Cd34", "feria-2026"), JSON.stringify(c)).toBeNull();
    }
  });

  it("dice quién organiza, y sigue ahí cuando la pantalla se pinta de nuevo o cambia el idioma", async () => {
    await ponerAlAnotarse(raiz());
    // Debajo de la pantalla y no adentro: lo que ya se estaba leyendo, y el botón, no se corren cuando llega.
    expect(uno("#cmp-saber + .quien-org")?.textContent).toContain("Quién organizaCuenta verificada: Yola Mamani");
    (uno("#cmp-saber") as HTMLElement).innerHTML = '<div class="cmp-izq"></div><div class="cmp-accion"></div>';
    await vi.waitFor(() => expect(uno("#cmp-saber + .quien-org")).not.toBeNull());
    // En la pantalla que sigue no está, y si se vuelve, vuelve.
    (uno("#cmp-saber") as HTMLElement).hidden = true;
    await vi.waitFor(() => expect(uno(".quien-org")).toBeNull());
    (uno("#cmp-saber") as HTMLElement).hidden = false;
    await vi.waitFor(() => expect(uno("#cmp-saber + .quien-org")).not.toBeNull());
    setLang("en");
    await vi.waitFor(() => expect(uno(".quien-org small")?.textContent).toBe("Who runs it"));
    expect(document.querySelectorAll(".quien-org")).toHaveLength(1);
  });

  it("un enlace que dice otra cuenta no cambia nada: ni se lee", async () => {
    campana = guardada({ organizadora: OTRA });
    history.replaceState(null, "", `/participar.html?c=feria-2026&s=Ab12Cd34&organizadora=${CUENTA}#${"k".repeat(22)}`);
    await ponerAlAnotarse(raiz());
    expect(uno(".quien-org")).toBeNull();
  });

  it("sin sala, o fuera de la primera pantalla, no se pregunta nada", async () => {
    (uno("#cmp-saber") as HTMLElement).hidden = true;
    await ponerAlAnotarse(raiz());
    (uno("#cmp-saber") as HTMLElement).hidden = false;
    history.replaceState(null, "", "/participar.html?demo=campana");
    await ponerAlAnotarse(raiz());
    expect(pedidos).toEqual([]);
  });
});
