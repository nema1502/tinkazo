// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { ContextoFalso, type ParamFalso } from "./sonidos/audio-falso";
import { reanudarSiHaceFalta } from "./sound";

/**
 * El núcleo que no se corta: el iPhone nombra `interrupted` a su estado de contexto cortado (una llamada,
 * el ahorro de batería), y `src/sound.ts` solo reanudaba `suspended`: después de una interrupción el sorteo
 * entero corría mudo y nada lo volvía a prender. Acá se prueba la reanudación desde los dos estados y el camino
 * de la pestaña que vuelve a la vista, ejecutando el sonido de verdad y no leyendo el código.
 *
 * Desde que la música acompaña todo el sorteo (#852) vale siempre, también con el interruptor del adelgazado apagado: la huella,
 * el bloqueo o una llamada dejaban mudo el resto del sorteo.
 */

describe("reanudarSiHaceFalta", () => {
  it("un contexto suspendido se reanuda, como siempre", () => {
    const ctx = new ContextoFalso();
    ctx.state = "suspended";
    reanudarSiHaceFalta(ctx as unknown as AudioContext);
    expect(ctx.state).toBe("running");
  });

  it("un contexto interrumpido (iPhone) también: acá estaba el hueco", () => {
    const ctx = new ContextoFalso();
    ctx.state = "interrupted";
    reanudarSiHaceFalta(ctx as unknown as AudioContext);
    expect(ctx.state).toBe("running");
  });

  it("un contexto que ya está andando no se toca", () => {
    const ctx = new ContextoFalso();
    ctx.state = "running";
    const resume = vi.spyOn(ctx, "resume");
    reanudarSiHaceFalta(ctx as unknown as AudioContext);
    expect(resume).not.toHaveBeenCalled();
  });

  it("un contexto cerrado no se reanuda (lanzaría o quedaría en nada)", () => {
    const ctx = new ContextoFalso();
    ctx.state = "closed";
    const resume = vi.spyOn(ctx, "resume");
    reanudarSiHaceFalta(ctx as unknown as AudioContext);
    expect(resume).not.toHaveBeenCalled();
  });
});

/** Un sonido nuevo con un contexto falso en el estado dado, y el interruptor como se pida. */
async function sonidoConContexto(estado: string, prendido: boolean) {
  vi.resetModules();
  const ctx = new ContextoFalso();
  ctx.state = estado;
  const resume = vi.spyOn(ctx, "resume");
  const w = window as unknown as { AudioContext?: unknown };
  const ctorViejo = w.AudioContext;
  w.AudioContext = function () {
    return ctx;
  } as unknown;
  const margen = await import("./music-margen");
  margen.prenderAdelgazado(prendido);
  const sound = await import("./sound");
  return {
    ctx,
    resume,
    sound,
    limpiar: (): void => {
      w.AudioContext = ctorViejo;
      margen.prenderAdelgazado(null);
    },
  };
}

function volverALaVista(): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  document.dispatchEvent(new Event("visibilitychange"));
  delete (document as unknown as { visibilityState?: string }).visibilityState;
}

const esconder = (): void => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
  document.dispatchEvent(new Event("visibilitychange"));
  delete (document as unknown as { visibilityState?: string }).visibilityState;
  delete (document as unknown as { hidden?: boolean }).hidden;
};

describe("el teléfono corta el audio y vuelve solo", () => {
  it.each(["suspended", "interrupted"])("un contexto %s se reanuda al sonar", async (estado) => {
    const t = await sonidoConContexto(estado, false);
    try {
      t.sound.audio();
      expect(t.ctx.state).toBe("running");
    } finally {
      t.limpiar();
    }
  });

  it.each(["visibilitychange", "pageshow", "focus"])("después de un toque, %s lo despierta", async (evento) => {
    const t = await sonidoConContexto("running", false);
    try {
      t.sound.unlockAudioOnGesture();
      document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      t.ctx.state = "interrupted";
      (evento === "visibilitychange" ? document : window).dispatchEvent(new Event(evento));
      expect(t.ctx.state).toBe("running");
    } finally {
      t.limpiar();
    }
  });

  it("escondida no se despierta", async () => {
    const t = await sonidoConContexto("running", false);
    try {
      t.sound.unlockAudioOnGesture();
      document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      t.ctx.state = "interrupted";
      esconder();
      expect(t.ctx.state).toBe("interrupted");
    } finally {
      t.limpiar();
    }
  });

  it("si no lo dejó volver solo, el toque que sigue lo despierta, aunque ya haya sonado antes", async () => {
    const t = await sonidoConContexto("running", false);
    try {
      t.sound.unlockAudioOnGesture();
      document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      t.ctx.state = "interrupted";
      document.dispatchEvent(new Event("touchend", { bubbles: true }));
      expect(t.ctx.state).toBe("running");
    } finally {
      t.limpiar();
    }
  });
});

describe("el audio que se abrió en el toque, antes de que el sonido bajara", () => {
  it("es el que suena, y con uno ya abierto se cierra", async () => {
    const t = await sonidoConContexto("running", false);
    try {
      const delToque = new ContextoFalso(), otro = new ContextoFalso(), cerrar = vi.fn(async () => undefined);
      t.sound.usarElDelToque(delToque as unknown as AudioContext);
      expect(t.sound.audio()).toBe(delToque);
      t.sound.usarElDelToque(Object.assign(otro, { close: cerrar }) as unknown as AudioContext);
      expect(cerrar).toHaveBeenCalledTimes(1);
      expect(t.sound.audio()).toBe(delToque);
    } finally {
      t.limpiar();
    }
  });
});

describe("un toque que no llegó a sonar", () => {
  it("se cierra cuando otro toque trae el suyo: el iPhone deja abiertos muy pocos", async () => {
    const t = await sonidoConContexto("running", false);
    try {
      const cerrar = vi.fn(async () => undefined), primero = Object.assign(new ContextoFalso(), { close: cerrar }), segundo = new ContextoFalso();
      t.sound.usarElDelToque(primero as unknown as AudioContext);
      t.sound.usarElDelToque(segundo as unknown as AudioContext);
      expect(cerrar).toHaveBeenCalledTimes(1);
      expect(t.sound.audio()).toBe(segundo);
    } finally {
      t.limpiar();
    }
  });
});

describe("con el sonido apagado", () => {
  it("corta también la salida directa de la tribuna sin cambiar su nivel", async () => {
    const t = await sonidoConContexto("running", false);
    try {
      const ctx = t.sound.audio()!;
      const fuente = ctx.createGain();
      const conectar = t.sound.conectarTribuna(fuente);
      const directa = () => (fuente as unknown as { conectado: { gain: ParamFalso }[] }).conectado.at(-1)!.gain;
      const anterior = directa();
      expect(anterior.en(0)).toBe(1);
      t.sound.silenciarPorAhora(true);
      expect(anterior.en(0.1)).toBe(0);
      t.sound.silenciarPorAhora(false);
      expect(directa().en(0.2)).toBe(0);
      conectar(); // La próxima ovación usa la misma fuente de la carrera.
      expect(directa().en(0.2)).toBe(1);
      expect(anterior.en(0.2)).toBe(0);
    } finally {
      t.limpiar();
    }
  });

  it.each(["estadio", "celular"])("%s: corta los efectos en curso sin revivirlos al prender enseguida", async (donde) => {
    const t = await sonidoConContexto("running", false);
    vi.useFakeTimers();
    try {
      const cambiar = (si: boolean) => donde === "estadio" ? t.sound.toggleSound() : t.sound.silenciarPorAhora(si);
      const salida = () => (t.sound.salidaDeEfectos()!.out as unknown as { gain: ParamFalso }).gain;
      t.ctx.currentTime = 3;
      const anterior = salida();
      expect(anterior.en(3)).toBe(0.9);
      t.sound.fanfare();
      const notas = () => t.ctx.nodos.filter(n => n.tipo === "oscilador").length;
      const iniciadas = notas();
      expect(iniciadas).toBeGreaterThan(0);
      cambiar(true);
      expect(t.sound.salidaDeEfectos()).toBeNull();
      expect(anterior.en(3.1)).toBe(0);
      expect(localStorage.getItem("tinkazo.muted")).toBe(donde === "estadio" ? "1" : null);
      t.sound.fanfare();
      cambiar(false);
      expect(salida().en(3.1)).toBe(0.9);
      vi.advanceTimersByTime(500);
      expect(anterior.en(3.5)).toBe(0);
      expect(notas()).toBe(iniciadas);
      t.sound.beep(440);
      expect(notas()).toBeGreaterThan(iniciadas);
    } finally {
      vi.useRealTimers();
      localStorage.removeItem("tinkazo.muted");
      t.limpiar();
    }
  });

  it("ni los toques ni el juego arman un contexto de audio, y prenderlo lo arma en ese toque", async () => {
    localStorage.setItem("tinkazo.muted", "1");
    vi.resetModules();
    let armados = 0;
    const w = window as unknown as { AudioContext?: unknown }, antes = w.AudioContext;
    w.AudioContext = function () {
      armados++;
      return new ContextoFalso();
    } as unknown;
    try {
      const sound = await import("./sound");
      sound.unlockAudioOnGesture();
      document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      sound.sonidoDelJuego("sapo");
      sound.fanfare();
      sound.beep(440);
      expect(armados).toBe(0);
      sound.toggleSound();
      expect(armados).toBe(1);
      expect(localStorage.getItem("tinkazo.muted")).toBe("0");
    } finally {
      w.AudioContext = antes;
      localStorage.removeItem("tinkazo.muted");
    }
  });
});

describe("el golpe de quien gana", () => {
  it("cae con los efectos callados porque el aparato va a los saltos, y suena igual, una sola vez", async () => {
    const t = await sonidoConContexto("running", false);
    try {
      const notas = (): number => t.ctx.nodos.filter((n) => n.tipo === "oscilador").length;
      t.sound.callarEfectos(true);
      t.sound.fanfare();
      t.sound.fanfare();
      expect(notas()).toBe(0);
      t.sound.callarEfectos(false);
      const una = notas();
      expect(una).toBeGreaterThanOrEqual(4);
      t.sound.callarEfectos(true);
      t.sound.callarEfectos(false);
      expect(notas()).toBe(una);
    } finally {
      t.limpiar();
    }
  });
});

describe("el sonido del show con el interruptor prendido", () => {
  it("un contexto interrumpido (iPhone) se reanuda al sonar", async () => {
    const t = await sonidoConContexto("interrupted", true);
    try {
      t.sound.audio();
      expect(t.ctx.state).toBe("running");
    } finally {
      t.limpiar();
    }
  });

  it("al volver a la vista se reanuda un contexto interrumpido, y escondida no se toca", async () => {
    const t = await sonidoConContexto("running", true);
    try {
      t.sound.audio();
      t.sound.unlockAudioOnGesture();
      document.dispatchEvent(new Event("pointerdown"));
      t.ctx.state = "interrupted";
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(t.ctx.state).toBe("interrupted");
      delete (document as unknown as { visibilityState?: string }).visibilityState;
      volverALaVista();
      expect(t.ctx.state).toBe("running");
    } finally {
      t.limpiar();
    }
  });

  it("un contexto armado de antemano que nunca vio un toque no se reanuda al volver a la vista", async () => {
    const t = await sonidoConContexto("running", true);
    try {
      t.sound.audio();
      t.ctx.state = "suspended";
      t.resume.mockClear();
      volverALaVista();
      expect(t.resume).not.toHaveBeenCalled();
    } finally {
      t.limpiar();
    }
  });

  it("después de un toque, un contexto suspendido sí se reanuda al volver a la vista", async () => {
    const t = await sonidoConContexto("running", true);
    try {
      t.sound.audio();
      t.sound.unlockAudioOnGesture();
      document.dispatchEvent(new Event("pointerdown"));
      t.ctx.state = "suspended";
      t.resume.mockClear();
      volverALaVista();
      expect(t.resume).toHaveBeenCalledTimes(1);
    } finally {
      t.limpiar();
    }
  });
});
