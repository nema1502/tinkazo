import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUECOS, silueta } from "../ui/espera-viva/micro/bus";
import { ANCHO, hojaDe, siluetaDe } from "../ui/espera-viva/micro/lugares";
import { LETRERO } from "../ui/espera-viva/micro/medidas";
import { LUGARES, rutaDe, type LugarId } from "../ui/espera-viva/micro/ruta";
import { carasDe } from "./caras";
import { escenaDelMicro } from "./escena-micro";
import { conLienzosDePrueba, pincelDePrueba } from "./pincel-de-prueba";
import { MEDIDAS_DEL_VIDEO, type SorteoDelVideo } from "./tipos";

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

  it.each(["horizontal", "vertical"] as const)("en %s el saludo no tapa el letrero del destino ni el nombre del lugar, con la cámara donde esté", async (cual) => {
    const m = MEDIDAS_DEL_VIDEO[cual], participantes = ["Ana Paz", "Beto Ríos", "Carla Vaca", "Diego Soto", "Elena Lima"], s = { ...sorteo("cartagena"), participantes };
    const escena = await escenaDelMicro(s, m, carasDe(participantes), participantes, []), { c, textos, carteles, limpiar } = pincelDePrueba();
    // Se anota cómo mira la cámara en cada cuadro: cuánto agranda y qué punto pone al medio.
    const { scale, translate } = c;
    let z = 1, fx = m.ancho / 2, fy = m.alto / 2, recien = false;
    Object.assign(c, {
      scale: (e: number, f: number) => { if (e === f && e >= 1) [z, recien] = [e, true]; scale.call(c, e, f); },
      translate: (x: number, y: number) => { if (recien) [fx, fy, recien] = [-x, -y, false]; translate.call(c, x, y); },
    });
    // El micro ya entró: cinco píxeles por unidad, al medio. La calle y el alto del micro, como en la escena.
    const x = m.ancho / 2 - 64 * 5, y = (cual === "vertical" ? 960 : 596) - (77 - 9) * 5;
    const vistos = new Set<string>();
    let cerca = 0;
    for (let t = 0.9; t < escena.segundos - 0.95; t += 0.05) {
      limpiar();
      [z, fx, fy] = [1, m.ancho / 2, m.alto / 2];
      await escena.dibujar(c, t);
      const hola = textos.find((q) => q.texto.startsWith("Hola"));
      if (!hola) continue;
      vistos.add(hola.texto);
      const en = (col: number, fila: number): [number, number] => [(x + col * 5 - fx) * z + m.ancho / 2, (y + fila * 5 - fy) * z + m.alto / 2];
      const [x0, y0] = en(LETRERO.x, LETRERO.y), [x1, y1] = en(LETRERO.x + LETRERO.ancho, LETRERO.y + LETRERO.alto), letrero = { x0, y0, x1, y1 };
      const globo = carteles.find((g) => g.x0 <= hola.x0 && g.x1 >= hola.x1 && g.y0 <= hola.y0 && g.y1 >= hola.y1), nombre = textos.find((q) => q.texto === "Cartagena");
      expect(globo).toBeDefined();
      if (globo && globo.x0 < x1 + 40 && globo.x1 > x0 - 40) cerca++;
      for (const otro of [letrero, nombre]) if (globo && otro) expect(globo.x0 < otro.x1 && globo.x1 > otro.x0 && globo.y0 < otro.y1 && globo.y1 > otro.y0, `${hola.texto} a los ${t.toFixed(2)}`).toBe(false);
    }
    expect(vistos.size).toBeGreaterThan(3);
    // Alguno queda encima del letrero o pegado a su costado: si no, esta prueba no estaría mirando nada.
    expect(cerca).toBeGreaterThan(0);
    escena.soltar?.();
  });
});
