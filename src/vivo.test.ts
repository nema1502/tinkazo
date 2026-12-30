// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Vestibulo } from "./juntos/mundo/vestibulo";

const cargar = vi.fn(), empezar = vi.fn();

const pagina = readFileSync("vivo.html", "utf8");
const fragmento = "A".repeat(22);

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.doMock("./juntos/mundo/noche", () => {
    cargar();
    return { empezar };
  });
  vi.useFakeTimers();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  // El armado pone en el HTML las cadenas que pide la entrada.
  const bloque = document.createElement("script");
  bloque.id = "textos";
  bloque.type = "application/json";
  bloque.textContent = JSON.stringify({
    es: { espEnlaceRoto: "Este enlace llegó incompleto.", espIrALaPagina: "Ir a Tinkazo" },
    en: { espEnlaceRoto: "This link arrived incomplete.", espIrALaPagina: "Go to Tinkazo" },
  });
  document.body.append(bloque);
});

afterEach(() => {
  vi.doUnmock("./juntos/mundo/noche");
  vi.useRealTimers();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
});

describe("la entrada de quien mira", () => {
  it.each(["/vivo.html", "/v/Abcd1234", `/v/incompleto#${fragmento}`, `/v/#${fragmento}`, "/v/Abcd1234#corta", "/v/Abcd1234#.n"])("%s avisa antes del primer cuadro y no pide la noche", async (url) => {
    const enlace = new URL(url, location.href);
    enlace.searchParams.set("lang", "es");
    history.replaceState(null, "", enlace);
    await import("./vivo");
    const aviso = document.querySelector('[role="alert"]')?.textContent;
    await vi.runAllTimersAsync();
    await vi.dynamicImportSettled();
    expect(cargar).not.toHaveBeenCalled();
    expect(empezar).not.toHaveBeenCalled();
    expect(aviso).toBe("Este enlace llegó incompleto.");
    expect(document.querySelector("#vivo input")).toBeNull();
  });

  it("da una salida también en inglés", async () => {
    history.replaceState(null, "", "/v/Abcd1234?lang=en");
    await import("./vivo");
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("This link arrived incomplete.");
    expect(document.querySelector("#vivo .vv-tecla")?.textContent).toBe("Go to Tinkazo");
  });

  it.each(["", ".n"])("con un enlace completo conserva el campo, lo escrito y el sufijo '%s'", async (sufijo) => {
    history.replaceState(null, "", `/v/Abcd1234/?lang=es#${fragmento}${sufijo}`);
    await import("./vivo");
    const campo = document.querySelector<HTMLInputElement>("#jv-soy-q")!;
    campo.value = "Luna";
    campo.dispatchEvent(new Event("input"));
    expect(document.querySelector(".jv-soy-linea")?.textContent).toBe("Entrando al sorteo");
    expect(empezar).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    await vi.dynamicImportSettled();
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(empezar).toHaveBeenCalledExactlyOnceWith(expect.anything(), "Abcd1234", fragmento + sufijo);
    const v = empezar.mock.calls[0]![0] as Vestibulo;
    expect(v.campo).toBe(campo);
    expect(v.campo.value).toBe("Luna");
  });
});
