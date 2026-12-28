// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const quieto = (): Promise<void> => new Promise((r) => void setTimeout(r, 5));
const b = (): HTMLElement => document.getElementById("st-sound") as HTMLElement;
const sumar = (html: string): HTMLElement => {
  const d = document.createElement("div");
  d.innerHTML = html;
  const e = d.firstElementChild as HTMLElement;
  document.body.append(e);
  return e;
};

/** Lo que mira la página sigue mirando después de cada prueba: se suelta a mano. */
const miran: MutationObserver[] = [];
const Original = globalThis.MutationObserver;
class Anotado extends Original {
  constructor(fn: MutationCallback) {
    super(fn);
    miran.push(this);
  }
}

describe("el botón del sonido", () => {
  afterEach(() => {
    for (const m of miran.splice(0)) m.disconnect();
    vi.unstubAllGlobals();
  });
  let touch: EventTarget & { matches: boolean };
  beforeEach(async () => {
    touch = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", (query: string) => query === "(pointer: coarse) and (max-width: 699px)" ? touch : undefined);
    vi.resetModules();
    vi.stubGlobal("MutationObserver", Anotado);
    localStorage.clear();
    document.documentElement.lang = "es";
    document.body.dataset.vista = "app";
    document.body.dataset.mundo = document.body.dataset.mundoVivo = "1";
    document.body.innerHTML = `<header><div class="header-lado"><button id="mundo-abrir-detalles"></button></div></header>
      <div class="stadium" id="stadium" style="display: none"><div class="st-actions"><button id="st-sound">SONIDO: SÍ</button><button id="st-skip"></button></div></div>`;
    const { sonidoAMano } = await import("./sonido-a-mano"), { toggleSound } = await import("../sound");
    b().addEventListener("click", toggleSound);
    sonidoAMano();
  });

  it("es uno solo y va a la pantalla que está adelante, de la herramienta al resultado, y vuelve", async () => {
    const donde = (): string => b().parentElement?.className ?? "";
    expect(donde()).toBe("header-lado");
    const espera = sumar(`<div class="espera"><div class="espera-top"><div class="espera-top-acc"><button data-volver></button></div></div></div>`);
    await quieto();
    expect(donde()).toBe("espera-top-acc");
    expect(b().nextElementSibling?.hasAttribute("data-volver")).toBe(true);
    const tarjeta = sumar(`<div class="game-card"></div>`);
    espera.remove();
    await quieto();
    expect(donde()).toBe("game-card");
    (document.getElementById("stadium") as HTMLElement).style.display = "block";
    tarjeta.remove();
    await quieto();
    expect(donde()).toBe("st-actions");
    const gano = sumar(`<div class="sala pantalla sg"></div>`);
    await quieto();
    expect(donde()).toContain("sg");
    (document.getElementById("stadium") as HTMLElement).style.display = "none";
    gano.remove();
    await quieto();
    expect(donde()).toBe("header-lado");
    expect(document.querySelectorAll("#st-sound")).toHaveLength(1);
  });

  it("en el celular de quien mira va en la barra de su espera", async () => {
    delete document.body.dataset.vista;
    sumar(`<div class="espera espectador"><div class="espera-top"><span class="sticker">En vivo</span></div></div>`);
    await quieto();
    expect(b().parentElement?.className).toBe("espera-top");
    (document.getElementById("stadium") as HTMLElement).style.display = "block";
    await quieto();
    expect(b().parentElement?.className).toBe("st-actions");
    document.body.dataset.vista = "app";
  });

  it("en el resultado, el logo, el título y el aviso del ejemplo le dejan su lugar", () => {
    const show = readFileSync("src/ui/show/show.css", "utf8"), suyo = readFileSync("src/ui/sonido-a-mano.css", "utf8");
    expect(suyo).toMatch(/\.sg:has\(> #st-sound\) \{[^}]*--sg-son: calc\(var\(--sg-lado-x\) \+ 8px\)/);
    // Está corrido desde el golpe, sin esperar a cerrar: si no, cerrar aparecía justo donde estaba el sonido.
    expect(suyo).toMatch(/body\[data-mundo\] \.sg > #st-sound#st-sound \{ right: calc\([^;]*var\(--sg-son\)\)/);
    expect(suyo).not.toContain(":has(> .sg-x)");
    // Lo que se corre es la misma medida de show.css más lo que ocupa el botón.
    for (const [suya, laDelShow] of [
      ["padding-right: calc(64px + var(--sg-son, 0px))", "padding-right: 64px;"],
      ["max-width: calc(100vw - 96px - var(--sg-son, 0px))", "max-width: calc(100vw - 96px);"],
      ["max-width: calc(100vw - 94px - 92px * var(--sg-escala) - var(--sg-son, 0px)); margin-right: var(--sg-son, 0px)", "max-width: calc(100vw - 94px - 92px * var(--sg-escala));"],
      ["max-width: calc(100% - var(--sg-lq) - 80px - var(--sg-son, 0px)); margin-right: calc(62px + var(--sg-son, 0px))", "max-width: calc(100% - var(--sg-lq) - 80px); margin: 0 62px 8px 0;"],
      [".sg-todos .sg-logo { margin-right: var(--sg-son, 0px); }", ":is(.sg-retrato, .sg-todos) .sg-logo { left: auto; right: max("],
    ] as const) {
      expect(suyo).toContain(suya);
      expect(show).toContain(laDelShow);
    }
  });

  it("en el juego, Sonido y Saltar se leen desde el fondo de la sala: 2,6 % del alto", () => {
    const show = readFileSync("src/ui/show/show.css", "utf8"), suyo = readFileSync("src/ui/sonido-a-mano.css", "utf8");
    expect(suyo).toMatch(/:is\(\.stadium, \.game-card\) #st-sound#st-sound \{ font-size: clamp\(16px, 2\.6vh, 44px\); \}/);
    expect(show).toMatch(/:is\(\.st-actions button, \.gc-saltar\) \{[^}]*font: 800 clamp\(16px, 2\.6vh, 44px\)/);
  });

  it("en un celular angosto entra todo: Detalles en la barra del stand, y la firma del logo al lado del QR", () => {
    const stand = readFileSync("src/ui/mundo/stand.css", "utf8"), suyo = readFileSync("src/ui/sonido-a-mano.css", "utf8");
    // Medido en un navegador: con sus dibujos la barra pide 358 px, más los 12 de aire del borde. Sin ellos, 300.
    const hasta = Number(/@media \(max-width: (\d+)px\) \{ body\[data-mundo-vivo\]\[data-stand="1"\]\[data-vista\] header #stand-banda > \[data-ico\]::before \{ display: none; \} \}/.exec(stand)?.[1]);
    expect(hasta).toBeGreaterThanOrEqual(358 + 12 - 1);
    // La firma en un renglón mide 127 px: hasta 340 de ancho se metía debajo del QR.
    const dos = Number(/@media \(max-width: (\d+)px\) \{ body\[data-mundo\] \.sg-retrato:has\(\.sg-qr:not\(\[hidden\]\)\) \.sg-logo \.logo-hecho \.logo-firma \{ display: block; \} \}/.exec(suyo)?.[1]);
    expect(dos).toBeGreaterThan(340);
  });

  it("dice si está prendido, se acuerda, y no pierde el foco al mudarse", async () => {
    expect([b().getAttribute("aria-label"), b().getAttribute("aria-pressed"), b().textContent, b().dataset.ico]).toEqual(["Sonido", "true", "Sí", "volumen"]);
    b().click();
    expect([b().getAttribute("aria-pressed"), b().textContent, b().dataset.ico, localStorage.getItem("tinkazo.muted")]).toEqual(["false", "No", "mudo", "1"]);
    b().focus();
    sumar(`<div class="game-card"></div>`);
    await quieto();
    expect(document.activeElement).toBe(b());
  });

  it("el aviso táctil queda junto al parlante de quien organiza y tocarlo no apaga la música", async () => {
    const notice = () => document.querySelector<HTMLElement>(".sound-reminder");
    expect(notice()).toBeNull();
    touch.matches = true;
    touch.dispatchEvent(new Event("change"));
    expect(notice()?.textContent).toContain("Subí el volumen");
    expect(notice()?.nextElementSibling).toBe(b());
    notice()?.click();
    expect([b().textContent, b().getAttribute("aria-pressed")]).toEqual(["Sí", "true"]);
    b().click();
    expect(notice()).toBeNull();
    expect(b().textContent).toBe("No");
    b().click();
    (await import("../i18n")).setLang("en");
    expect(notice()?.textContent).toContain("Turn up the volume");
    expect(b().textContent).toBe("On");
    document.body.dataset.stand = "1";
    await quieto();
    expect(notice()).toBeNull();
    delete document.body.dataset.stand;
    await quieto();
    expect(notice()).not.toBeNull();
    const espera = sumar('<div class="espera espectador"><div class="espera-top"></div></div>');
    await quieto();
    expect(notice()).toBeNull();
    espera.remove();
    await quieto();
    expect(notice()?.nextElementSibling).toBe(b());
    touch.matches = false;
    touch.dispatchEvent(new Event("change"));
    expect(notice()).toBeNull();
  });

  it("tocarlo no adelanta la tarjeta ni el final del juego", async () => {
    const tarjeta = sumar(`<div class="game-card"></div>`), salta = vi.fn(), tecla = vi.fn();
    tarjeta.addEventListener("click", salta);
    addEventListener("keydown", tecla);
    await quieto();
    b().click();
    b().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(salta).not.toHaveBeenCalled();
    expect(tecla).not.toHaveBeenCalled();
    removeEventListener("keydown", tecla);
  });
});

it("en un teléfono con muesca, el logo baja lo mismo que el aviso del ejemplo, y no queda debajo de él", () => {
  const css = readFileSync("src/ui/sonido-a-mano.css", "utf8"), aviso = readFileSync("src/ui/show/show.css", "utf8");
  // El aviso empieza ahí...
  const suyo = /\.sg-nota \{[^}]*top: (max\([^;]+\));/.exec(aviso)?.[1];
  expect(suyo).toBe("max(14px, env(safe-area-inset-top, 0px))");
  // ... y el logo, siempre la misma cantidad más abajo.
  const logos = [...css.matchAll(/\.sg-retrato:has\(\.sg-nota\) \.sg-logo \{ top: ([^;]+);/g)].map((m) => m[1]);
  expect(logos).toEqual([`calc(80px + ${suyo})`, `calc(100px + ${suyo})`]);
});
