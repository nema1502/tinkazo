// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La tecla de sellar con la cuenta de quien ya salió en otra pestaña (#718): dice antes del toque que con esa cuenta no se sella y lleva
 * a lo que sigue, que es guardar el sorteo que falta.
 */

const LINEA = "cuenta-cerrada-linea";
const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const linea = (): string | null => document.getElementById(LINEA)?.textContent ?? null;

/** La hora de más que ve la página. */
let corrido = 0;

beforeEach(() => {
  vi.resetModules();
  corrido = 0;
  const deVerdad = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => deVerdad() + corrido);
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = `<p id="cuenta-aviso"></p><aside id="grab-anterior"><span>Quedó sin guardar</span><button class="mini">Guardarlo ahora</button><button class="grab-despues">Más tarde</button></aside><div class="sellar-acciones"><button id="btn-freeze" data-i="freeze">Sellar</button></div>`;
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** La página con la cuenta de Ana tapada, y `pintar` como lo hace `refreshFreezeLabel`. */
async function conLaCuentaTapada() {
  const tapada = await import("./cuenta-tapada");
  const guardar = await import("./grabacion-en-curso");
  const { pintarLaTeclaCerrada } = await import("./tecla-cerrada");
  const { textoDelIngreso } = await import("../ingreso/textos");
  const { app } = await import("../state");
  const decir = vi.fn();
  tapada.mirarSiLaCuentaYaSalio(() => true);
  tapada.alTocarLaCuentaQueSalio(decir);
  tapada.taparLaCuenta(true);
  // Lo que contesta el aviso del sorteo de antes (`draw.ts`): su botón, si guarda un sorteo de la cuenta de la página.
  guardar.ponerBotonQueGuarda(() => document.querySelector<HTMLElement>("#grab-anterior > .mini"));
  return { tapada, guardar, app, decir, texto: textoDelIngreso, pintar: (idioma: "es" | "en" = "es") => pintarLaTeclaCerrada(boton(), "CUENTA-DE-ANA", idioma) };
}

describe("la tecla con la cuenta de quien ya salió", () => {
  it("con un sorteo sin guardar dice Guardar el sorteo anterior, cuenta por qué, y su toque lo guarda sin hacer otra cosa", async () => {
    const { guardar, texto, decir, pintar } = await conLaCuentaTapada();
    guardar.esperaGuardarse(7n, "CUENTA-DE-ANA");
    pintar();
    expect(boton().textContent).toBe(texto("inTeclaGuardarAnterior", "es"));
    expect(linea()).toBe(texto("inCerradaGuardar", "es"));
    expect(boton().getAttribute("aria-describedby")).toBe(LINEA);
    const deSellar = vi.fn();
    boton().addEventListener("click", deSellar);
    const guarda = document.querySelector<HTMLButtonElement>("#grab-anterior > .mini") as HTMLButtonElement;
    const guardarlo = vi.fn();
    guarda.addEventListener("click", guardarlo);
    boton().click();
    expect(guardarlo).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(guarda);
    expect(deSellar).not.toHaveBeenCalled();
    expect(decir).not.toHaveBeenCalled();
    pintar("en");
    expect(boton().textContent).toBe(texto("inTeclaGuardarAnterior", "en"));
    expect(linea()).toBe(texto("inCerradaGuardar", "en"));
  });

  it("si el aviso no tiene nada que guardar con esa cuenta, su toque no aprieta otro botón: dice qué pasa", async () => {
    const { guardar, decir, pintar } = await conLaCuentaTapada();
    guardar.ponerBotonQueGuarda(() => null);
    guardar.esperaGuardarse(7n, "CUENTA-DE-ANA");
    pintar();
    const tocado = vi.fn();
    document.querySelector("#grab-anterior > .mini")?.addEventListener("click", tocado);
    boton().click();
    expect(tocado).not.toHaveBeenCalled();
    expect(decir).toHaveBeenCalledTimes(1);
  });

  it("apagada por la lista (alguien dos veces en un Amigo secreto), no promete guardar: sigue diciendo lo suyo, y la línea avisa", async () => {
    const { guardar, texto, pintar } = await conLaCuentaTapada();
    guardar.esperaGuardarse(7n, "CUENTA-DE-ANA");
    pintar();
    // La lista cambió: quien pinta la tecla la escribe de nuevo y la apaga.
    boton().textContent = "Sellar los 4 amigos";
    boton().disabled = true;
    pintar();
    expect(boton().textContent).toBe("Sellar los 4 amigos");
    expect(boton().dataset.momento).toBeUndefined();
    expect(linea()).toBe(texto("inCerradaGuardar", "es"));
    boton().disabled = false;
    pintar();
    expect(boton().textContent).toBe(texto("inTeclaGuardarAnterior", "es"));
  });

  it("mientras se guarda dice Guardando, y sin nada por guardar (un pago) dice que sigue sin cerrar: el toque nunca queda mudo", async () => {
    const { guardar, texto, decir, pintar } = await conLaCuentaTapada();
    const { t } = await import("../i18n");
    document.getElementById("grab-anterior")?.remove();
    let terminar: () => void = () => undefined;
    const grabando = guardar.unaGrabacionALaVez(7n, () => new Promise<void>((r) => (terminar = r)));
    pintar();
    expect(boton().textContent).toBe(texto("inTeclaGuardandoAnterior", "es"));
    expect(linea()).toBe(texto("inCerradaEspera", "es"));
    terminar();
    await grabando;
    pintar();
    expect(boton().textContent).toBe(t("cuentaSinCerrar"));
    expect(linea()).toBe(texto("inCerradaEspera", "es"));
    boton().click();
    expect(decir).toHaveBeenCalledTimes(1);
  });

  it("con un toque de Sellar en marcha, la lista sellada o la cuenta a la vista, no toca nada, y saca su línea", async () => {
    const { tapada, app, pintar } = await conLaCuentaTapada();
    const { anotarSelloEnCurso } = await import("../ingreso/tecla");
    anotarSelloEnCurso(true);
    pintar();
    expect(linea()).toBeNull();
    expect(boton().textContent).toBe("Sellar");
    anotarSelloEnCurso(false);
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    pintar();
    expect(linea()).toBeNull();
    app.frozen = null;
    pintar();
    expect(linea()).not.toBeNull();
    tapada.taparLaCuenta(false);
    pintar();
    expect(linea()).toBeNull();
    expect(boton().hasAttribute("aria-describedby")).toBe(false);
  });

  it("si no se pudo guardar, ofrece seguir sin guardarlo: la cuenta queda libre y el foco va a la tecla", async () => {
    const { guardar, texto, pintar } = await conLaCuentaTapada();
    const seguir = (): HTMLButtonElement | null => document.querySelector("#cuenta-cerrada-linea + button");
    guardar.esperaGuardarse(7n, "CUENTA-DE-ANA");
    pintar();
    expect(seguir()).toBeNull();
    const dejarDeProbar = vi.fn();
    guardar.noSePudoGuardar(7n, dejarDeProbar);
    // Otro sorteo suyo se está por guardar: todavía no.
    guardar.esperaGuardarse(8n, "CUENTA-DE-ANA");
    pintar();
    expect(seguir()).toBeNull();
    guardar.yaNoEsperaGuardarse(8n);
    pintar();
    expect(seguir()?.textContent).toBe(texto("inSeguirSinGuardar", "es"));
    expect(linea()).toBe(texto("inCerradaNoSePudo", "es"));
    expect(boton().textContent).toBe(texto("inTeclaGuardarAnterior", "es"));
    pintar("en");
    expect(seguir()?.textContent).toBe(texto("inSeguirSinGuardar", "en"));
    expect(document.querySelectorAll("#cuenta-cerrada-seguir")).toHaveLength(1);
    // Un intento nuevo la saca mientras dura.
    guardar.esperaGuardarse(7n, "CUENTA-DE-ANA");
    pintar();
    expect(seguir()).toBeNull();
    guardar.noSePudoGuardar(7n, dejarDeProbar);
    pintar();
    expect(dejarDeProbar).not.toHaveBeenCalled();
    seguir()?.click();
    // Quien lo probaba solo cada minuto deja de hacerlo.
    expect(dejarDeProbar).toHaveBeenCalledTimes(1);
    expect(guardar.hayAlgoPorGuardar("CUENTA-DE-ANA")).toBe(false);
    expect(document.activeElement).toBe(boton());
    pintar();
    expect(seguir()).toBeNull();
  });

  it("esa salida se le dice una sola vez a quien usa un lector de pantalla, aunque se pruebe solo cada minuto", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { guardar, texto, pintar } = await conLaCuentaTapada();
      const vivo = document.getElementById("cuenta-aviso") as HTMLElement;
      guardar.esperaGuardarse(7n, "CUENTA-DE-ANA");
      pintar();
      guardar.noSePudoGuardar(7n);
      pintar();
      vi.advanceTimersByTime(1_000);
      expect(vivo.textContent).toBe(texto("inCerradaNoSePudo", "es"));
      vivo.textContent = "";
      guardar.esperaGuardarse(7n, "CUENTA-DE-ANA");
      pintar();
      guardar.noSePudoGuardar(7n);
      pintar();
      vi.advanceTimersByTime(1_000);
      expect(document.getElementById("cuenta-cerrada-seguir")).not.toBeNull();
      expect(vivo.textContent).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("en el ensayo, el stand y la demo la tecla es la de siempre: no usan la cuenta", async () => {
    const { decir, pintar } = await conLaCuentaTapada();
    const { marcarEnsayo, marcarStand } = await import("../ensayo-modo");
    const deSellar = vi.fn();
    pintar();
    boton().addEventListener("click", deSellar);
    boton().click();
    expect(deSellar).not.toHaveBeenCalled();
    decir.mockClear();
    for (const marcar of [marcarEnsayo, marcarStand]) {
      deSellar.mockClear();
      pintar();
      expect(linea()).not.toBeNull();
      marcar(true);
      pintar();
      expect(linea()).toBeNull();
      boton().click();
      expect(deSellar).toHaveBeenCalledTimes(1);
      expect(decir).not.toHaveBeenCalled();
      marcar(false);
    }
  });

  it("si faltan nombres, la tecla sigue diciendo eso y la línea ya avisa", async () => {
    const { pintar } = await conLaCuentaTapada();
    boton().dataset.i = "freezeHint";
    boton().textContent = "Poné 2 nombres";
    pintar();
    expect(boton().textContent).toBe("Poné 2 nombres");
    expect(linea()).not.toBeNull();
  });
});

describe("lo que espera guardarse es de una cuenta", () => {
  it("retiene solo a quien hizo el sorteo, y pasado el tope a nadie", async () => {
    const g = await import("./grabacion-en-curso");
    g.esperaGuardarse(7n, "CUENTA-DE-ANA");
    expect(g.hayAlgoPorGuardar("CUENTA-DE-ANA")).toBe(true);
    expect(g.hayAlgoPorGuardar("CUENTA-DE-BETO")).toBe(false);
    expect(g.hayAlgoPorGuardar()).toBe(true);
    corrido = g.TOPE_POR_GUARDAR_MS;
    expect(g.hayAlgoPorGuardar("CUENTA-DE-ANA")).toBe(false);
  });
});
