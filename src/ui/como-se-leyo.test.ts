// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { figuraSvg } from "../personajes/svg";
import { quienEsQuien } from "../quien-es-quien";
import { ponerLaGente, suGenteDe } from "./como-se-leyo";
import { CARA_DE_MIS_SORTEOS } from "./ventanas/mis-sorteos";

/** Si los dibujos de Mis sorteos no bajan (se corta la red), ninguna tarjeta queda con un hueco vacío (#542). */
const h = vi.hoisted(() => ({ cae: true }));
vi.mock("./gente-de-las-tarjetas", async (traer) => {
  const m = await traer<typeof import("./gente-de-las-tarjetas")>();
  return { vestirTarjetas: (...a: Parameters<typeof m.vestirTarjetas>) => { if (h.cae) throw new Error("no bajó"); m.vestirTarjetas(...a); } };
});
afterEach(() => vi.restoreAllMocks());

const LISTA = ["Ana Quispe", "ANA QUISPE", "Beto Rojas"];
function pintar(): HTMLElement {
  const fila = { listHash: "una", names: LISTA, winners: ["ANA QUISPE", "Beto Rojas"] };
  document.body.innerHTML = `<div>${CARA_DE_MIS_SORTEOS.dibujar({ premio: "Termo", ganaron: fila.winners, suGente: suGenteDe(fila) })}</div>`;
  const l = document.body.firstElementChild as HTMLElement;
  ponerLaGente(l);
  return l;
}
const enOro = (k: Parameters<typeof figuraSvg>[0]): string => {
  const d = document.createElement("div");
  d.innerHTML = figuraSvg(k, "grande", "gana");
  return d.innerHTML;
};
/** La figura de cada uno. Mientras se busca su muñeco se ve en sombra, y al volver le queda el estilo vacío. */
const quienes = (l: Element): string[] => [...l.querySelectorAll(".vn-persona > svg.fig")].map((f) => f.outerHTML.replace(' style=""', ""));

it("va el hueco neutro con su premio, y la próxima vez que se pinta se busca de nuevo", async () => {
  const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  let l = pintar();
  await vi.waitFor(() => expect(quienes(l)).toEqual([enOro(null), enOro(null)]));
  expect(l.querySelectorAll(".vn-lleva")).toHaveLength(2);
  expect(l.querySelector("[data-falta]")).toBeNull();
  expect(aviso).toHaveBeenCalledTimes(1);
  // No se recordó a nadie como desconocido.
  h.cae = false;
  l = pintar();
  const q = quienEsQuien(LISTA);
  await vi.waitFor(() => expect(quienes(l)).toEqual([enOro(q.clave("ANA QUISPE")), enOro(q.clave("Beto Rojas"))]));
});
