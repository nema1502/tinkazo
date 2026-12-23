import { describe, expect, it } from "vitest";
import { ANTES, agenda, tocarPorPartes, TRAMO } from "./por-partes";

/** Un contexto de mentira: `suspend` para en cada segundo pedido, en orden, y sigue con `resume`. */
function deMentira(segundos: number, conPausas = true): { readonly ctx: OfflineAudioContext; readonly hora: () => number; readonly termino: () => boolean } {
  const paradas: { t: number; llego: () => void }[] = [];
  let hora = 0, termino = false, sigue = (): void => undefined;
  const ctx = {
    length: segundos * 100, sampleRate: 100,
    ...(conPausas ? { suspend: (t: number) => new Promise<void>((ok) => paradas.push({ t, llego: ok })), resume: () => Promise.resolve(sigue()) } : {}),
    async startRendering() {
      for (const p of paradas.sort((a, b) => a.t - b.t)) {
        hora = p.t;
        const siguio = new Promise<void>((ok) => { sigue = ok; });
        p.llego();
        await siguio;
      }
      termino = true;
      return "el sonido";
    },
  };
  return { ctx: ctx as unknown as OfflineAudioContext, hora: () => hora, termino: () => termino };
}

describe("el sonido, sumado de a partes", () => {
  it("cada sonido entra una sola vez, antes de su hora y sin adelantarse de más", async () => {
    const { ctx, hora } = deMentira(6), a = agenda(), entraron: { t: number; en: number }[] = [];
    // Desordenados, como los escribe quien compone.
    for (let i = 0; i < 60; i++) {
      const t = ((i * 37) % 60) / 10;
      a.cuando(t, () => entraron.push({ t, en: hora() }));
    }
    expect(await tocarPorPartes(ctx, a.sumar)).toBe("el sonido");
    expect(entraron.map((x) => x.t).sort((x, y) => x - y)).toEqual(Array.from({ length: 60 }, (_, i) => i / 10));
    for (const { t, en } of entraron) {
      if (en > 0) expect(t).toBeGreaterThan(en);
      expect(t - en).toBeLessThan(TRAMO + ANTES + 1e-9);
    }
  });

  it("avisa cuánto va, siempre para adelante", async () => {
    const { ctx } = deMentira(6), van: number[] = [];
    await tocarPorPartes(ctx, () => undefined, undefined, (k) => van.push(k));
    expect(van.length).toBeGreaterThan(8);
    expect([...van].sort((x, y) => x - y)).toEqual(van);
    expect([(van[0] ?? 0) > 0, (van.at(-1) ?? 1) < 1]).toEqual([true, true]);
  });

  it("si el navegador no sabe parar, entra todo de una vez", async () => {
    const { ctx } = deMentira(6, false), a = agenda();
    let entraron = 0;
    for (let i = 0; i < 12; i++) a.cuando(i / 2, () => entraron++);
    await tocarPorPartes(ctx, a.sumar);
    expect(entraron).toBe(12);
  });

  it("si se deja a la mitad, corta ahí: no suma nada más, no lo espera y el navegador lo termina en silencio", async () => {
    const { ctx, termino } = deMentira(6), a = agenda(), quien = new AbortController();
    let entraron = 0;
    for (let i = 0; i < 12; i++) a.cuando(i / 2, () => { if (++entraron === 4) quien.abort(); });
    await expect(tocarPorPartes(ctx, a.sumar, quien.signal)).rejects.toMatchObject({ name: "AbortError" });
    await new Promise((r) => setTimeout(r));
    expect(entraron).toBeLessThan(6);
    // Parado para siempre, el sonido entero se quedaría en la memoria.
    expect(termino()).toBe(true);
  });

  it("si un sonido no se puede armar, falla en vez de quedarse esperando", async () => {
    const { ctx } = deMentira(3), a = agenda();
    a.cuando(2, () => { throw new Error("sin memoria"); });
    await expect(tocarPorPartes(ctx, a.sumar)).rejects.toThrow("sin memoria");
  });
});
