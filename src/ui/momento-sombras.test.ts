// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { abrirGuardia } from "./ayuda-de-pruebas-momento";

const calma = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  document.body.replaceChildren();
});

it("en la pantalla, bajo dos raíces abiertas, anota el aviso fugaz y el botón tardío pero no Cerrar", async ({ onTestFinished }) => {
  const guard = abrirGuardia({ grande: ".pantalla" });
  onTestFinished(() => { guard.soltar(); });
  const screen = document.createElement("div");
  screen.className = "pantalla";
  const host = document.createElement("section");
  screen.attachShadow({ mode: "open" }).append(host);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<button>Cerrar</button>`;
  document.body.append(screen);
  await calma();

  const alert = document.createElement("p");
  alert.setAttribute("role", "alert");
  alert.textContent = "Algo pasó";
  root.append(alert);
  await calma();
  alert.remove();
  const late = document.createElement("button");
  late.textContent = "Guardar";
  root.append(late);
  await calma();
  expect(guard.soltar().map((e) => [e.que, e.detalle])).toEqual([
    ["aviso-en-grande", expect.stringContaining("Algo pasó")],
    ["aviso-en-grande", expect.stringContaining("Guardar")],
  ]);
});
