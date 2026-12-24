// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { closeAccount, openAccount } from "./account";

/** Tu cuenta sin foto ni nombre, antes de que baje lo que viste la ventana (#542). */
const DIRECCION = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const cara = (direccion: string): Element | null => {
  history.replaceState(null, "", direccion);
  openAccount({ address: DIRECCION, label: "Freighter", balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  return document.querySelector(".acct-card .acct-face");
};

afterEach(() => {
  closeAccount(false);
  history.replaceState(null, "", "/");
});

it("con la cara nueva es el ícono de una persona, y sin ella el dibujo de siempre", () => {
  const nueva = cara("/?mundo=1");
  expect(nueva?.querySelector("img")).toBeNull();
  expect(nueva?.querySelector("svg")).not.toBeNull();
  closeAccount(false);
  expect(cara("/")?.querySelector("img")?.src).toMatch(/^data:image/);
});

it("las preferencias y el explorador van plegados al final, y si se abren siguen abiertos al cambiar de idioma (#854)", async () => {
  cara("/");
  const caja = (): HTMLDetailsElement | null => document.querySelector<HTMLDetailsElement>(".acct-body > details");
  expect(caja()?.open).toBe(false);
  expect(caja()?.nextElementSibling).toBeNull();
  expect(caja()?.querySelector('[data-k="explorer"]')).not.toBeNull();
  const abierta = caja();
  if (abierta) abierta.open = true;
  const { getLang, setLang } = await import("../i18n");
  const antes = getLang();
  try {
    setLang(antes === "es" ? "en" : "es");
    expect(caja()).not.toBe(abierta);
    expect(caja()?.open).toBe(true);
  } finally {
    setLang(antes);
  }
});
