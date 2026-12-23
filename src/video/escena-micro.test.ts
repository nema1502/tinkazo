import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contraste, numero } from "../ayuda-de-pruebas-color";
import { lienzoDeFigura } from "../personajes/lienzo";
import { ADENTRO, ASIENTO, HUECOS, silueta } from "../ui/espera-viva/micro/bus";
import { ANCHO, hojaDe, siluetaDe } from "../ui/espera-viva/micro/lugares";
import { LUGARES, rutaDe, type LugarId } from "../ui/espera-viva/micro/ruta";
import { carasDe } from "./caras";
import { escenaDelMicro } from "./escena-micro";
import { conLienzosDePrueba, pincelDePrueba } from "./pincel-de-prueba";
import { MEDIDAS_DEL_VIDEO, type SorteoDelVideo } from "./tipos";

vi.mock("../personajes/lienzo", async (orig) => {
  const m = await orig<typeof import("../personajes/lienzo")>();
  return { ...m, lienzoDeFigura: vi.fn(m.lienzoDeFigura) };
});

/** El micro del video, con el lugar de la espera: con su imagen de vinilo, o con su silueta si no bajó. */

let llega = true, pedidas: string[] = [], siluetas: string[] = [];
class ImagenDeMentira {
  src = "";
  readonly naturalWidth = ANCHO * 6;
  async decode(): Promise<void> {
    pedidas.push(this.src);
    if (!llega) throw new Error("sin red");
  }
}
/** Una ronda cuyo viaje empieza en ese lugar. */
const rondaDe = (id: LugarId): number => { for (let r = 1_000; r < 3_000; r++) if (rutaDe(r)[0] === id) return r; throw new Error(id); };
const sorteo = (id: LugarId): SorteoDelVideo => ({
  idioma: "es", evento: "", participantes: ["Ana Paz", "Beto Ríos"], ganaron: [{ persona: 0, premio: "Polera" }], juego: "race", oficial: false,
  ronda: { round: rondaDe(id), signature: "", randomness: "00" }, enlace: "https://example.org/c/1",
});

beforeEach(() => {
  [llega, pedidas, siluetas] = [true, [], []];
  conLienzosDePrueba();
  vi.stubGlobal("Image", ImagenDeMentira);
  vi.stubGlobal("Path2D", class { constructor(trazo: string) { siluetas.push(trazo); } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(lienzoDeFigura).mockClear();
});

describe("el lugar del micro en el video", () => {
  it.each(LUGARES)("%s va con su imagen, o entero con sus dos siluetas si no bajó", async (id) => {
    for (const baja of [true, false]) {
      [llega, pedidas, siluetas] = [baja, [], []];
      const s = sorteo(id), escena = await escenaDelMicro(s, MEDIDAS_DEL_VIDEO.vertical, carasDe(s.participantes), ["Ana Paz", "Beto Ríos"], ["polera"]);
      expect(pedidas).toContain(`/lugares/${id}-tele.webp?v=${hojaDe(id).huella}`);
      // Con todo a la vista, del micro solo va lo oscuro detrás de sus ruedas. Sin nada van las dos siluetas enteras: la del micro y la del lugar.
      expect(siluetas).toEqual(baja ? [HUECOS] : [...silueta(0).map(([, trazo]) => trazo), siluetaDe(id, "lejos").trazo, siluetaDe(id, "medio").trazo]);
      const { c, textos } = pincelDePrueba();
      for (const t of [0, 2, 5]) await escena.dibujar(c, t);
      expect(textos.length).toBeGreaterThan(0);
      escena.soltar?.();
    }
  });

  it("lo que gira o se estira va suave, y el resto del video sigue con los bordes duros", async () => {
    const s = sorteo("acolman"), escena = await escenaDelMicro(s, MEDIDAS_DEL_VIDEO.vertical, carasDe(s.participantes), ["Ana Paz", "Beto Ríos"], []);
    const { c } = pincelDePrueba(), estados: boolean[] = [], vivos: boolean[] = [], otros: boolean[] = [];
    let suave = false;
    const { save, restore } = c;
    Object.defineProperty(c, "imageSmoothingEnabled", { get: () => suave, set: (si: boolean) => void (suave = si), configurable: true });
    Object.assign(c, {
      save: () => { estados.push(suave); save.call(c); },
      restore: () => { suave = estados.pop() ?? false; restore.call(c); },
      // Lo que se mueve va en la punta de su caja y a su medida. Los planos y la gente, en su lugar y como están.
      drawImage: (...a: unknown[]) => void (a.length === 5 ? vivos : otros).push(suave),
    });
    await escena.dibujar(c, 1);
    expect(vivos.length).toBeGreaterThan(2);
    expect(vivos.every(Boolean)).toBe(true);
    expect(otros.length).toBeGreaterThan(2);
    expect(suave).toBe(false);
    escena.soltar?.();
  });

  it("sin los muñecos, la figura de cada quien se separa del asiento y de la sombra de adentro", async () => {
    const s = sorteo("uyuni"), escena = await escenaDelMicro(s, MEDIDAS_DEL_VIDEO.vertical, carasDe(s.participantes), ["Ana Paz", "Beto Ríos"], []);
    for (const t of [0.2, 1]) await escena.dibujar(pincelDePrueba().c, t);
    const bordes = vi.mocked(lienzoDeFigura).mock.calls.map(([, , op]) => op?.tonos?.borde ?? "ninguno");
    expect(bordes.length).toBeGreaterThan(2);
    for (const borde of new Set(bordes)) for (const detras of [ASIENTO, ADENTRO]) expect(contraste(numero(borde), numero(detras)), `${borde} sobre ${detras}`).toBeGreaterThanOrEqual(3);
    escena.soltar?.();
  });
});
