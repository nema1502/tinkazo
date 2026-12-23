// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import { T } from "../i18n";
import { type EnlaceParaMandar, crearEnlaceDelQr } from "./campana-enlace-qr";

/**
 * El enlace del QR, en el panel y en la pantalla grande: Mandar primero, Copiar al lado, y siempre algo para hacer cuando
 * el navegador no deja o el enlace venció justo antes del toque.
 */

const UNO: EnlaceParaMandar = { url: "https://ejemplo.invalid/participar.html?p=uno#clave", empresa: "Acme {hora}", hora: "14:16" };
const DOS: EnlaceParaMandar = { url: "https://ejemplo.invalid/participar.html?p=dos#clave", empresa: "Acme {hora}", hora: "14:18" };
const mensajeDe = (e: EnlaceParaMandar): string =>
  `Anotate en el sorteo de ${e.empresa} antes de las ${e.hora}. Después este enlace deja de funcionar: ${e.url}`;

const n = vi.hoisted(() => ({ poner: vi.fn() }));
vi.mock("../nombre/en-campana", () => ({ ponerEnCampana: n.poner }));

const h = { tactil: false, conPestana: true };
const abiertas: string[] = [];
const compartir = vi.fn<(d: ShareData) => Promise<void>>();
const copiarEn = vi.fn<(s: string) => Promise<void>>();
let ahora: EnlaceParaMandar | null = UNO;
let esperas: { f: () => void; ms: number; activa: boolean }[] = [];

beforeEach(() => {
  document.body.innerHTML = "";
  abiertas.length = 0;
  esperas = [];
  ahora = UNO;
  h.tactil = false;
  h.conPestana = true;
  compartir.mockReset().mockResolvedValue(undefined);
  copiarEn.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse") && h.tactil, media: q }));
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return h.conPestana ? { opener: null } : null;
  });
  vi.stubGlobal("navigator", { share: compartir, canShare: () => true, clipboard: { writeText: copiarEn } });
});
afterEach(() => vi.unstubAllGlobals());

function armar(alSalir = vi.fn(), conNombre = false) {
  const e = crearEnlaceDelQr({
    conNombre,
    tx: (clave) => TEXTOS_SALA_CAMPANA.es[clave] ?? String(T.es[clave]),
    esperar: (f, ms) => {
      const x = { f, ms, activa: true };
      esperas.push(x);
      return () => {
        x.activa = false;
      };
    },
    vigente: () => ahora,
    poner: (bloque) => document.body.append(bloque),
    alSalir,
  });
  e.pintar(ahora);
  const botones = [...document.querySelectorAll("button")];
  return { ...e, alSalir, mandar: botones[0]!, copiar: botones[1]!, estado: document.querySelector("[role=status]")! };
}

describe("mandar el enlace del QR", () => {
  it("en el celular abre el menú del teléfono con el mensaje, dentro del toque", () => {
    h.tactil = true;
    armar().mandar.click();
    expect(compartir).toHaveBeenCalledWith({ text: mensajeDe(UNO) });
    expect(abiertas).toEqual([]);
  });

  it("en la compu abre WhatsApp con el mensaje escrito y avisa que se abrió otra pestaña", async () => {
    const e = armar();
    e.mandar.click();
    expect(new URL(abiertas[0]!).searchParams.get("text")).toBe(mensajeDe(UNO));
    await vi.waitFor(() => expect(e.alSalir).toHaveBeenCalledTimes(1));
  });

  it("si la persona cierra el menú del teléfono no dice ni hace nada más", async () => {
    h.tactil = true;
    compartir.mockRejectedValue(new DOMException("cerrado", "AbortError"));
    const e = armar();
    e.mandar.click();
    await compartir.mock.results[0]!.value.catch(() => undefined);
    await Promise.resolve();
    expect(e.estado.textContent).toBe("");
    expect(copiarEn).not.toHaveBeenCalled();
  });

  it("si el navegador no deja abrir WhatsApp, el mensaje queda copiado y lo dice", async () => {
    h.conPestana = false;
    const e = armar();
    e.mandar.click();
    await vi.waitFor(() => expect(e.copiar.textContent).toBe("Copiado ✓"));
    expect(copiarEn).toHaveBeenCalledWith(mensajeDe(UNO));
    expect(e.estado.textContent).toBe("Copiado ✓");
    expect(e.alSalir).not.toHaveBeenCalled();
  });
});

describe("copiar el enlace del QR", () => {
  it("copia el enlace solo, lo anuncia aparte del botón y a los dos segundos vuelve a Copiar", async () => {
    const e = armar();
    expect(e.copiar.hasAttribute("aria-live")).toBe(false);
    e.copiar.click();
    await vi.waitFor(() => expect(e.copiar.textContent).toBe("Copiado ✓"));
    expect(copiarEn).toHaveBeenCalledWith(UNO.url);
    expect(e.estado.textContent).toBe("Copiado ✓");
    expect(esperas.map((x) => x.ms)).toEqual([2_000]);
    esperas[0]!.f();
    expect(e.copiar.textContent).toBe("Copiar");
    expect(e.estado.textContent).toBe("");
  });

  it("si el navegador no deja copiar, el enlace queda elegido y una línea dice qué hacer", async () => {
    copiarEn.mockRejectedValue(new Error("negado"));
    const e = armar();
    e.copiar.click();
    await vi.waitFor(() => expect(e.estado.textContent).toBe("Copialo a mano. El enlace ya quedó elegido."));
    expect(getSelection()?.toString()).toBe(UNO.url);
    expect(e.copiar.textContent).toBe("Copiar");
    // Con el enlace siguiente la línea se va: lo elegido ya no es el enlace de ahora.
    e.pintar(DOS);
    expect(e.estado.textContent).toBe("");
  });

  it("si el enlace se renovó justo antes del toque, manda y copia el de ahora", async () => {
    const e = armar();
    ahora = DOS;
    e.copiar.click();
    await vi.waitFor(() => expect(e.copiar.textContent).toBe("Copiado ✓"));
    expect(copiarEn).toHaveBeenCalledWith(DOS.url);
    expect(document.querySelector("a")?.textContent).toBe(DOS.url);
  });

  it("si la dirección con nombre llega justo después de copiar, el Copiado sigue a la vista con lo que se copió", async () => {
    let nombre: string | null = null;
    vi.stubEnv("VITE_NOMBRES", "1");
    n.poner.mockReturnValue({ vigente: () => (nombre ? { url: nombre, hora: "14:20" } : null), alMandar: () => undefined, mirar: () => undefined });
    const e = armar(vi.fn(), true);
    await vi.waitFor(() => expect(n.poner).toHaveBeenCalled());
    e.copiar.click();
    await vi.waitFor(() => expect(e.copiar.textContent).toBe("Copiado ✓"));
    nombre = "https://ejemplo.invalid/acme";
    e.pintar(ahora);
    expect([e.copiar.textContent, document.querySelector("a")?.textContent]).toEqual(["Copiado ✓", UNO.url]);
    expect(document.querySelector(".cpo-enlace-qr > span")?.textContent).toContain(UNO.hora);
    // Pasados los dos segundos, el nombre, con su hora.
    esperas[0]!.f();
    expect([e.copiar.textContent, document.querySelector("a")?.textContent]).toEqual(["Copiar", nombre]);
    expect(document.querySelector(".cpo-enlace-qr > span")?.textContent).toContain("14:20");
    vi.unstubAllEnvs();
  });

  it("si venció justo antes del toque, el bloque se va y no se copia ni se manda un enlace muerto", () => {
    const e = armar();
    ahora = null;
    e.mandar.click();
    e.copiar.click();
    expect(document.querySelector(".cpo-enlace-qr")).toBeNull();
    expect(e.controles()).toEqual([]);
    expect(abiertas).toEqual([]);
    expect(copiarEn).not.toHaveBeenCalled();
  });
});
