import { describe, expect, it } from "vitest";
import { archivosDeAudio, huellaDelAudio, loQueCambia, METAS, problemasDelRitmo, pulsoQueSeOye } from "./ritmos-medidas.mjs";

const SR = 8000;
/** Golpes secos en las corcheas que dice `dibujo`, un compás detrás de otro, con el primero más fuerte. */
function golpes(pulso, pulsosPorCompas, dibujo, compases = 14) {
  const compas = (60 / pulso) * pulsosPorCompas, x = new Float32Array(Math.ceil(compas * compases * SR));
  for (let c = 0; c < compases; c++) [...dibujo].forEach((v, i) => {
    if (v === ".") return;
    const a = Math.round((c * compas + (i * compas) / dibujo.length) * SR);
    for (let k = 0; k < 200 && a + k < x.length; k++) x[a + k] += (Number(v) / 10) * Math.exp(-k / 40) * Math.sin(k * 1.3);
  });
  return x;
}
const BIEN = { lufs: -18.5, enElJuego: -29.1, picoDb: -1.3, recortes: 0, pulso: 90, pulsoOido: 90.2, audio: ["a", "a"], cambia: -130, fuentes: 3 };

describe("el pulso que se oye", () => {
  it.each([[90, 2, "95.32."], [88, 2, "5.9.8."], [97, 2, "9.5.6.34"], [83, 2, "9..57.5."]])("a %d con %d pulsos por compás", (pulso, porCompas, dibujo) => {
    const x = golpes(pulso, porCompas, dibujo);
    expect(Math.abs(pulsoQueSeOye(x, x, SR, { pulso, pulsosPorCompas: porCompas }) - pulso)).toBeLessThan(0.6);
  });

  it("si la tabla dice otro pulso, se nota", () => {
    const x = golpes(94, 2, "9.5.6.34"), oido = pulsoQueSeOye(x, x, SR, { pulso: 90, pulsosPorCompas: 2 });
    expect(Math.abs(oido - 94)).toBeLessThan(0.6);
    expect(problemasDelRitmo({ ...BIEN, pulsoOido: oido })).toHaveLength(1);
  });

  it("en silencio no inventa ninguno", () => {
    expect(pulsoQueSeOye(new Float32Array(SR * 20), new Float32Array(SR * 20), SR, { pulso: 90, pulsosPorCompas: 2 })).toBe(0);
  });
});

describe("la huella de un audio", () => {
  const x = golpes(90, 2, "95.32.").map((v) => v * 0.4 + 0.001);
  it("no cambia con el último decimal, y sí con un golpe de más o con otro volumen", () => {
    const casi = x.map((v, i) => v + (i % 2 ? 1e-7 : -1e-7)), h = huellaDelAudio(x, x, SR, 60 / 90);
    expect(huellaDelAudio(casi, casi, SR, 60 / 90)).toBe(h);
    expect(loQueCambia([x, x], [casi, casi])).toBeLessThan(METAS.igual);
    const otro = Float32Array.from(x);
    for (let k = 0; k < 400; k++) otro[9000 + k] += 0.2 * Math.sin(k);
    expect(huellaDelAudio(otro, otro, SR, 60 / 90)).not.toBe(h);
    expect(loQueCambia([x, x], [otro, otro])).toBeGreaterThan(METAS.igual);
    expect(loQueCambia([x, x], [x, x])).toBe(-240);
  });
});

describe("si un ritmo pasa", () => {
  it("pasa con todo en su lugar", () => expect(problemasDelRitmo(BIEN)).toEqual([]));
  it.each([
    ["muy bajo", { lufs: -20.1 }], ["muy fuerte", { lufs: -15.9 }], ["tapa los efectos en un juego", { enElJuego: -18.2 }], ["en un juego no se oye", { enElJuego: -33 }], ["el pico pasado", { picoDb: -0.9 }], ["recortado", { recortes: 2 }], ["corrido", { pulsoOido: 91.2 }],
    ["dos huellas", { audio: ["a", "b"] }], ["dos corridas distintas", { cambia: -40 }], ["sin fuente", { fuentes: 0 }], ["sin medir", { lufs: Number.NaN }],
  ])("no pasa: %s", (_, mal) => expect(problemasDelRitmo({ ...BIEN, ...mal })).toHaveLength(1));

  it("reconoce un archivo de audio por su nombre", () => {
    expect(archivosDeAudio(["ritmos/tablas.ts", "ritmos/bombo.WAV", "a/b.mp3", "sonidos/pistas-mp3.ts"])).toEqual(["ritmos/bombo.WAV", "a/b.mp3"]);
  });
});
