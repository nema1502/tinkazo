// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type { SorteoDelVideo } from "./tipos";
import { PEDIDO, type PedidoAlCuarto, type SalaDelJuego } from "./trato";

/** Si el video se deja antes de que el juego arme su escena, el juego no baja: esa placa de video ya es de otro sorteo. */

const h = vi.hoisted(() => ({ alPrestar: (_v: Window): void => undefined }));
vi.mock("./cuarto?worker&url", () => ({ default: "/cuarto.js" }));
vi.mock("./reloj-prestado", () => ({ prestarReloj: (v: Window) => (h.alPrestar(v), { arrancar: () => undefined, cuadro: () => undefined }) }));

const S = { participantes: ["Ana", "Beto"], ganaron: [{ persona: 0, premio: "Termo" }], juego: "race", ronda: { round: 7, signature: "", randomness: "ab" }, idioma: "es" } as unknown as SorteoDelVideo;
const M = { ancho: 720, alto: 1280 } as Parameters<typeof import("./juego").abrirElJuego>[1];

afterEach(() => void document.body.replaceChildren());

it("dejado de entrada, ni siquiera abre el cuarto", async () => {
  const { abrirElJuego } = await import("./juego"), poner = vi.spyOn(document.body, "append");
  await expect(abrirElJuego(S, M, { senal: AbortSignal.abort() })).rejects.toMatchObject({ name: "AbortError" });
  expect(poner).not.toHaveBeenCalled();
  poner.mockRestore();
});

it("dejado mientras el cuarto abre, el juego no baja y el cuarto se va", async () => {
  const { abrirElJuego } = await import("./juego"), quien = new AbortController();
  let guiones: HTMLCollectionOf<HTMLScriptElement> | null = null;
  h.alPrestar = (v) => {
    v.matchMedia = (() => ({ matches: false })) as unknown as typeof v.matchMedia;
    guiones = v.document.getElementsByTagName("script");
    quien.abort();
  };
  await expect(abrirElJuego(S, M, { senal: quien.signal })).rejects.toMatchObject({ name: "AbortError" });
  expect(guiones).not.toBeNull();
  expect((guiones as unknown as HTMLCollectionOf<HTMLScriptElement>).length).toBe(0);
  expect(document.querySelector("iframe")).toBeNull();
});

it("dejado antes de que el cuarto termine de abrir, no queda esperándolo", async () => {
  const { abrirElJuego } = await import("./juego"), quien = new AbortController(), falla = expect(abrirElJuego(S, M, { senal: quien.signal })).rejects.toMatchObject({ name: "AbortError" });
  quien.abort();
  await falla;
  expect(document.querySelector("iframe")).toBeNull();
});

it("dejado con el juego ya abierto, el cuarto se va en el mismo instante, sin que nadie pida nada más", async () => {
  const { abrirElJuego } = await import("./juego"), quien = new AbortController(), cerrar = vi.fn();
  let ventana = null as unknown as Record<string, PedidoAlCuarto | undefined>;
  h.alPrestar = (v) => {
    v.matchMedia = (() => ({ matches: false })) as unknown as typeof v.matchMedia;
    ventana = v as unknown as typeof ventana;
  };
  const abre = abrirElJuego(S, M, { senal: quien.signal });
  await vi.waitFor(() => expect(ventana?.[PEDIDO]).toBeTruthy());
  // Con la lista entera, de donde salen las caras.
  expect(ventana[PEDIDO]?.lista).toEqual(S.participantes);
  ventana[PEDIDO]?.listo({ juego: { decisivo: 5, corona: 10, hora: () => 0 }, segundo: 1000, figuras: () => [], mirar: () => undefined, apagar: () => undefined, cerrar } as unknown as SalaDelJuego);
  await abre;
  expect(document.querySelector("iframe")).not.toBeNull();
  quien.abort();
  expect(cerrar).toHaveBeenCalledTimes(1);
  expect(document.querySelector("iframe")).toBeNull();
});
