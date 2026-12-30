// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createEntryPilot, type EntryScreen } from "./piloto-entrada";

it("sin autorización explícita no hay piloto", () => {
  const options = { lang: "es" as const, onAction: vi.fn() };
  expect(createEntryPilot(options)).toBeNull();
  expect(createEntryPilot({ ...options, enabled: false })).toBeNull();
  expect(options.onAction).not.toHaveBeenCalled();
});

const screens: [EntryScreen, string, string, string[]][] = [
  ["entry", "Entrá a tu cuenta", "Sign in to your account", ["google", "email"]],
  ["offer", "Sellá como desbloqueás tu celular", "Seal the way you unlock your phone", ["add", "close"]],
  ["confirm", "Confirmá que sos vos", "Confirm it's you", ["google", "close"]],
  ["saving", "Guardando tu llave", "Saving your key", []],
  ["done", "Listo", "Done", ["close"]],
  ["account", "Llave", "Key", ["offer"]],
];

describe.each(["es", "en"] as const)("piloto en %s", (lang) => {
  const es = lang === "es";
  it.each(screens)("%s: texto breve, solo las acciones de la vista", (screen, spanish, english, actions) => {
    const onAction = vi.fn();
    const pilot = createEntryPilot({ enabled: true, lang, onAction })!;
    pilot.show(screen);
    const { element } = pilot;
    expect(element.lang).toBe(lang);
    expect(element.querySelector("form, input, a")).toBeNull();
    const copy = Array.from(element.querySelectorAll("h2, p, button"), (e) => e.textContent).join(" ");
    expect(copy).not.toMatch(/llave de acceso|passkey/i);
    expect(copy).toContain(es ? spanish : english);
    expect(copy.trim().split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(copy).not.toMatch(/aparato|prepar|cuenta de siempre|elegir mi cuenta|más formas|protegido por|volver|prueba|cerrar sesión|device|set up|usual account|choose my|more ways|protected by|back|test|sign out/i);
    const buttons = element.querySelectorAll("button");
    if (screen === "entry") {
      expect(buttons.item(0).matches(".primary")).toBe(true);
      expect(buttons.item(0).textContent).toContain("Google");
      expect(buttons.item(1).textContent).toBe(es ? "Entrar con mi correo" : "Sign in with my email");
    } else {
      expect(copy.toLowerCase()).toContain(es ? "llave" : "key");
      expect(element.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    }
    if (screen === "offer" || screen === "confirm") {
      expect(buttons.item(1).textContent).toBe(es ? "Ahora no" : "Not now");
      if (screen === "offer") expect(buttons.item(0).textContent).toBe(es ? "Crear mi llave" : "Create my key");
      if (screen === "confirm") expect(buttons.item(0).textContent).toContain("Google");
    }
    expect(onAction).not.toHaveBeenCalled();
    for (const button of buttons) {
      expect(button.type).toBe("button");
      button.click();
    }
    expect(onAction.mock.calls).toEqual(actions.map((action) => [action]));
  });

  it("no roba el foco al montarse ni lo pierde al retirar el botón", () => {
    const { element, show } = createEntryPilot({ enabled: true, lang, onAction: vi.fn() })!;
    document.body.append(element);
    try {
      show("offer");
      expect(document.activeElement).toBe(document.body);
      element.querySelector("button")!.focus();
      show("saving");
      expect(document.activeElement).toBe(element.querySelector("h2"));
      show("done");
      expect(document.activeElement?.textContent).toBe(es ? "Listo" : "Done");
    } finally {
      element.remove();
    }
  });

  it("solo festeja cuando se le indica el final y conserva el anuncio", () => {
    const { element, show } = createEntryPilot({ enabled: true, lang, onAction: vi.fn() })!;
    const status = element.querySelector('[role="status"]')!;
    expect(element.querySelector("img")?.src).toContain("/llama/saluda");
    show("offer");
    expect(element.querySelector("img")?.src).toContain("/llama/anima");
    show("saving");
    expect(element.querySelector("img")?.src).toContain("/llama/espera");
    expect(status.textContent).toContain(es ? "Guardando" : "Saving");
    show("done");
    expect(element.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toContain(es ? "Listo" : "Done");
    expect(element.querySelector("img")?.src).toContain("/llama/festeja");
  });
});
