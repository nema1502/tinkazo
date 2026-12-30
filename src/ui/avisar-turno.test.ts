// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { app } from "../state";
import { alCopiarOrden } from "./lista-de-turnos";
import { htmlDeGanadores } from "./resultado-ganadores";
import { mandarTexto } from "./mandar";

vi.mock("./mandar", async (real) => ({ ...(await real<object>()), mandarTexto: vi.fn() }));

const aviso = "Te tocó el turno 2 de 2. https://example.test/#a+b&c";
function lista(round = 12) {
  app.frozen = { listHash: "ab".repeat(32), round } as never;
  document.body.innerHTML = htmlDeGanadores({ names: ["María", "Luisa"], winners: [1, 0], prize: "Turnos", reemplazo: true });
  const a = document.querySelector<HTMLAnchorElement>('a[data-turno="1"]')!;
  a.href = "https://wa.me/?text=" + encodeURIComponent(aviso);
  a.hidden = false;
  return a;
}

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  document.body.replaceChildren();
  app.frozen = null;
});

it.each(["native", "whatsapp", "cancelado", "copy"] as const)("aviso individual: %s", async (salida) => {
  vi.mocked(mandarTexto).mockResolvedValue(salida);
  const a = lista();
  const e = new MouseEvent("click", { cancelable: true });
  a.addEventListener("click", alCopiarOrden);
  a.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(true);
  expect(mandarTexto).toHaveBeenCalledExactlyOnceWith(aviso);
  await Promise.resolve();
  const enviado = salida === "native" || salida === "whatsapp";
  const rotulo = enviado ? T.es.amigoEnviado : T.es.turnsNotify;
  expect(a.textContent).toBe(salida === "copy" ? T.es.copied : rotulo);
  expect(JSON.stringify(localStorage)).not.toMatch(/María|Luisa|example/);
  if (!enviado) expect(localStorage.length).toBe(0);
  expect(lista().textContent).toBe(rotulo);
  expect(document.querySelector('a[data-turno="0"]')?.textContent).toBe(T.es.turnsNotify);
  expect(lista(13).textContent).toBe(T.es.turnsNotify);
});

it("si no se pudo abrir ni copiar, el aviso queda a la vista y elegido en su renglón, y no se marca como avisado", async () => {
  vi.mocked(mandarTexto).mockResolvedValue(null);
  const a = lista();
  a.addEventListener("click", alCopiarOrden);
  for (let vez = 0; vez < 2; vez++) {
    a.click();
    await Promise.resolve();
  }
  const cajas = document.querySelectorAll("textarea"), caja = cajas[0]!;
  expect(cajas).toHaveLength(1);
  expect(caja.value).toBe(aviso);
  expect([caja.selectionStart, caja.selectionEnd]).toEqual([0, aviso.length]);
  expect(caja.getAttribute("aria-label")).toBe(T.es.turnsNotify);
  expect(caja.closest("li")).toBe(a.closest("li"));
  expect(a.textContent).toBe(T.es.turnsNotify);
  expect(localStorage.length).toBe(0);
});
