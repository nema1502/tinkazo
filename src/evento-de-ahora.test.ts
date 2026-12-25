// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decirQueNoHay, pintarVolverAMirar, porDondeEntro, volverPor } from "./evento-de-ahora";
import { setLang } from "./i18n";
import { decodeEvento, eventoUrl } from "./protocol/evento";

beforeEach(() => {
  document.body.replaceChildren();
  setLang("es");
});

describe("la página de un evento que está pasando (#854)", () => {
  it("un evento sin sorteos es un evento: se lee, con su nombre", async () => {
    // El Blob de jsdom no se puede comprimir: el enlace va sin comprimir, que también vale.
    vi.stubGlobal("CompressionStream", undefined);
    const url = await eventoUrl("Feria", [], "https://tinkazo.app");
    expect(await decodeEvento(url.slice(url.indexOf("#")))).toMatchObject({ titulo: "Feria", sorteos: [] });
    vi.unstubAllGlobals();
  });

  it("el nombre por el que se entró se lee como dirección, y nunca lleva a otro sitio", () => {
    expect(porDondeEntro("?o=short&n=feria-de-ciencias")).toBe("feria-de-ciencias");
    expect(porDondeEntro("?n=//otro.example.org/x")).toBe("otro-example-org-x");
    expect([porDondeEntro("?n="), porDondeEntro("")]).toEqual(["", ""]);
  });

  it("al volver a mirar siguen el idioma y el tema con los que se entró", () => {
    expect(volverPor("?lang=en&theme=dark&o=short&n=feria-de-ciencias")).toBe("/feria-de-ciencias?lang=en&theme=dark");
    expect([volverPor("?n=feria"), volverPor("?lang=en")]).toEqual(["/feria", ""]);
  });

  it("vacío se puede volver a mirar, y con sorteos solo si se entró por un nombre", () => {
    document.body.innerHTML = '<div class="ev-cabeza"></div><div id="ev-lista"></div><section class="ev-acciones"><button id="ev-compartir"></button></section>';
    const barra = document.querySelector(".ev-acciones") as HTMLElement;
    pintarVolverAMirar(true);
    pintarVolverAMirar(true);
    expect([...barra.children].map((b) => b.id)).toEqual(["ev-mirar", "ev-compartir"]);
    expect(barra.firstElementChild?.textContent).toBe("Volver a mirar");
    // La tecla grande de la barra (`src/sitio/piezas.css`), que lleva su texto al medio.
    expect(barra.firstElementChild?.className).toBe("primary s-tecla");
    pintarVolverAMirar(false);
    expect(document.getElementById("ev-mirar")).toBeNull();
  });

  it("con sorteos va arriba de la lista: la barra de abajo la tapaba", () => {
    history.replaceState(null, "", "/evento.html?n=feria");
    document.body.innerHTML = '<div class="ev-cabeza"></div><div id="ev-lista"></div><section class="ev-acciones"></section>';
    pintarVolverAMirar(false);
    expect(document.querySelector(".ev-cabeza + #ev-mirar")?.textContent).toBe("Ver si hay más sorteos");
    history.replaceState(null, "", "/");
  });

  it("tocar Volver a mirar muchas veces seguidas no lo toma por un círculo", () => {
    sessionStorage.setItem("tinkazo.saltos", JSON.stringify([[1, 3, Date.now()]]));
    document.body.innerHTML = '<section class="ev-acciones"></section>';
    pintarVolverAMirar(true);
    document.querySelector<HTMLButtonElement>("#ev-mirar")?.click();
    expect(sessionStorage.getItem("tinkazo.saltos")).toBe("[]");
  });

  it("lo dice en los dos idiomas, y vale también si se sacó el único sorteo que tenía", () => {
    const [a, b, c] = ["p", "h1", "p"].map((x) => document.createElement(x)) as [HTMLElement, HTMLElement, HTMLElement];
    decirQueNoHay(a, b, c);
    expect([a, b, c].map((x) => x.textContent)).toEqual(["Sin resultados", "Acá no hay ningún sorteo por ahora", "Cuando haya uno, vas a ver quién ganó."]);
    setLang("en");
    decirQueNoHay(a, b, c);
    expect([a, b, c].map((x) => x.textContent)).toEqual(["No results", "No draws here for now", "When there is one, you'll see who won."]);
  });
});
