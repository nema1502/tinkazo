// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import type { Apartado, Comprobado, PremioEnSala } from "../sala/campana-premios";
import type { SalaDeCampana } from "../sala/campana-org";
import { type PremiosDelPanel, crearPremiosDelPanel } from "./campana-premios";

/**
 * La fila de un premio en camino cuando la sala mira la red (issue 804): qué dice, qué se puede tocar y cuándo. Con la sala de mentira:
 * la de verdad se prueba en `src/sala/premio-en-camino.test.ts`.
 */
const TX = "ab".repeat(32);
const DE_ANA = cuentaDePrueba(7);
const HORA = Date.UTC(2026, 11, 21, 21, 40, 0);
const SALA = { id: "AbCd1234", token: "t".repeat(22), clave: "C".repeat(22), vence: HORA + 3_600_000, servicio: "https://sala.example.org" } as SalaDeCampana;
const enCamino = (x: object = {}): PremioEnSala => ({ estado: "apartado", destino: DE_ANA, tx: TX, ...x });
const libre: PremioEnSala = { cuenta: DE_ANA };

interface Mundo {
  p: PremiosDelPanel;
  /** Lo que lee el panel. */
  premios: PremioEnSala[];
  /** Lo que contesta la sala al comprobar. */
  dice: Comprobado;
  /** Lo que contesta al decir que ya se pagó. */
  anota: Apartado;
  pasos: string[];
  lista: HTMLElement;
}

let vivo: Mundo | null = null;

async function mundo(premios: PremioEnSala[], dice: Comprobado = { como: "en-camino" }): Promise<Mundo> {
  const lista = document.createElement("ul");
  document.body.append(lista);
  const tx = (clave: string): string => TEXTOS_SALA_CAMPANA.es[clave] ?? `falta ${clave}`;
  const m: Mundo = { premios, dice, anota: "ok", pasos: [], lista, p: null as unknown as PremiosDelPanel };
  const pintar = (): void => {
    const foco = (document.activeElement as HTMLElement | null)?.dataset.mandarDe;
    lista.replaceChildren(
      ...m.premios.map((_x, i) => {
        const li = document.createElement("li");
        const { partes, libre: si } = m.p.fila(i, "Ana P.");
        li.append(...partes);
        if (si) li.append("[Mandar]");
        return li;
      }),
    );
    if (foco !== undefined) lista.querySelector<HTMLElement>(`[data-mandar-de="${foco}"]`)?.focus();
  };
  m.p = crearPremiosDelPanel({
    sala: {
      leer: async () => structuredClone(m.premios),
      apartar: async () => "red",
      anotar: async (_s, puesto, pago) => {
        m.pasos.push(`anotar ${puesto} ${JSON.stringify(pago)}`);
        if (m.anota === "ok") m.premios[puesto] = { estado: "mandado" };
        return m.anota;
      },
      descartar: async () => "red",
      mandado: async () => false,
      soltar: async () => false,
      fallo: async () => false,
      comprobar: async (_s, puesto, de) => {
        m.pasos.push(`comprobar ${puesto} ${de}`);
        if (typeof m.dice === "object" && m.dice.como === "mandado") m.premios[puesto] = { estado: "mandado", destino: DE_ANA, tx: TX };
        if (typeof m.dice === "object" && (m.dice.como === "no-salio" || m.dice.como === "fallo")) m.premios[puesto] = { ...libre };
        return m.dice;
      },
      enLaRed: async () => {
        m.pasos.push("mirar la red desde el panel");
        return "duda";
      },
      ayuda: () => "#",
    },
    tx,
    fmt: (clave, valores) => Object.entries(valores).reduce((t, [k, v]) => t.replace(`{${k}}`, String(v)), tx(clave)),
    hora: (ms) => new Date(ms).toISOString().slice(11, 16),
    boton: (texto, alTocar) => {
      const b = document.createElement("button");
      b.textContent = texto;
      b.addEventListener("click", alTocar);
      return b;
    },
    ahora: () => HORA,
    // Las lecturas que siguen solas no corren en esta prueba: la primera alcanza.
    esperar: () => () => undefined,
    alCambiar: pintar,
  });
  vivo = m;
  m.p.mirar(SALA);
  await vi.waitFor(() => expect(m.lista.children.length).toBe(premios.length));
  return m;
}

const fila = (m: Mundo, n = 0): string => m.lista.children[n]?.textContent ?? "";
const boton = (m: Mundo, texto: string): HTMLButtonElement | undefined => [...m.lista.querySelectorAll("button")].find((b) => b.textContent === texto);
const tocar = (m: Mundo, texto: string): void => {
  const b = boton(m, texto);
  expect(b, texto).toBeDefined();
  b?.focus();
  b?.click();
};
const dice = (m: Mundo, texto: string): Promise<void> => vi.waitFor(() => expect(fila(m)).toContain(texto));

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(() => {
  vivo?.p.detener();
  vivo = null;
});

describe("la fila de un premio en camino (issue 804)", () => {
  it("si la sala dice que ese pago no salió ni puede salir, la fila lo dice y vuelve a llevar Mandar, sin tocar nada", async () => {
    const m = await mundo([enCamino()], { como: "no-salio" });
    await dice(m, "Ese pago no salió y no se movió plata. Podés mandarlo de nuevo.");
    expect(fila(m)).toContain("[Mandar]");
    expect(m.pasos).toEqual([`comprobar 0 ${TX}`]);
  });

  it("si entró, queda como Premio mandado, y si entró y falló dice que falló", async () => {
    const a = await mundo([enCamino()], { como: "mandado" });
    await dice(a, "Premio mandado");
    expect(fila(a)).not.toContain("[Mandar]");
    a.p.detener();
    const b = await mundo([enCamino()], { como: "fallo" });
    await dice(b, "El envío falló y no se movió plata. Podés mandarlo de nuevo.");
    expect(fila(b)).toContain("[Mandar]");
  });

  it("si no se sabe, Comprobar dice a qué hora volver a probar, redondeada para arriba, y no ofrece mandarlo", async () => {
    const m = await mundo([enCamino()], { como: "en-camino", en: 150 });
    await dice(m, "Premio en camino");
    expect(fila(m)).not.toContain("No lo mandes de nuevo");
    tocar(m, "Comprobar si llegó");
    // Son las 21:40 y faltan dos minutos y medio.
    await dice(m, "Todavía no sabemos si este premio llegó. No lo mandes de nuevo. Volvé a probar a las 21:43.");
    expect(m.lista.querySelector("[role=status]")).not.toBeNull();
    expect(fila(m)).not.toContain("[Mandar]");
    // Mientras puede entrar alcanza con esperar.
    expect(boton(m, "Escribirnos")).toBeUndefined();
    expect(boton(m, "Ya lo pagué por otro lado")).toBeUndefined();
    // La sala ya miró la red: el panel no la mira por su cuenta.
    expect(m.pasos).not.toContain("mirar la red desde el panel");
  });

  it("si no se pudo preguntar dice que no hay conexión, y si no se puede prometer una hora dice qué hacer", async () => {
    const m = await mundo([enCamino()], "red");
    await dice(m, "Premio en camino");
    tocar(m, "Comprobar si llegó");
    await dice(m, "Sin conexión. Probá de nuevo.");
    m.dice = { como: "en-camino" };
    tocar(m, "Comprobar si llegó");
    await dice(m, "Puede ser que no haya salido.");
    expect(boton(m, "Escribirnos")).toBeDefined();
  });

  it("una sala de antes que no mira la red: la mira el panel, y que no aparezca no lo suelta", async () => {
    const m = await mundo([enCamino()], "sin-paso");
    await vi.waitFor(() => expect(m.pasos).toContain("mirar la red desde el panel"));
    await dice(m, "Premio en camino");
    expect(fila(m)).not.toContain("[Mandar]");
  });

  it("si otro aparato ya lo movió, lee de nuevo y muestra cómo quedó", async () => {
    const m = await mundo([enCamino()]);
    await dice(m, "Premio en camino");
    m.dice = { como: "distinto" };
    m.premios[0] = { ...libre };
    tocar(m, "Comprobar si llegó");
    await dice(m, "[Mandar]");
    expect(fila(m)).not.toContain("no se movió plata");
  });
});

describe("ya lo pagué por otro lado", () => {
  it("sale recién cuando ese pago ya no puede entrar por su hora, y ahí también se puede pedir ayuda", async () => {
    const m = await mundo([enCamino({ vencio: true })], { como: "en-camino", en: 60 });
    await dice(m, "Ya lo pagué por otro lado");
    tocar(m, "Comprobar si llegó");
    await dice(m, "Volvé a probar a las 21:41.");
    expect(boton(m, "Escribirnos")).toBeDefined();
  });

  it("pregunta antes: el foco queda en Volver, que no cambia nada", async () => {
    const m = await mundo([enCamino({ vencio: true })]);
    await dice(m, "Ya lo pagué por otro lado");
    tocar(m, "Ya lo pagué por otro lado");
    await dice(m, "¿Ana P. ya recibió su premio por otro lado?");
    expect(document.activeElement?.textContent).toBe("Volver");
    expect(m.pasos.filter((p) => p.startsWith("anotar"))).toEqual([]);
    tocar(m, "Volver");
    await dice(m, "Comprobar si llegó");
    expect(document.activeElement?.textContent).toBe("Ya lo pagué por otro lado");
    expect(m.pasos.filter((p) => p.startsWith("anotar"))).toEqual([]);
  });

  it("con el sí queda como Premio mandado, una sola vez aunque se toque dos", async () => {
    const m = await mundo([enCamino({ vencio: true })]);
    await dice(m, "Ya lo pagué por otro lado");
    tocar(m, "Ya lo pagué por otro lado");
    await dice(m, "Sí, ya lo pagué");
    const si = boton(m, "Sí, ya lo pagué");
    si?.click();
    si?.click();
    await dice(m, "Premio mandado");
    expect(m.pasos.filter((p) => p.startsWith("anotar"))).toEqual(["anotar 0 null"]);
    expect(fila(m)).not.toContain("[Mandar]");
  });

  it("si la sala no lo pudo anotar sigue en camino y lo dice", async () => {
    const m = await mundo([enCamino({ vencio: true })]);
    m.anota = "red";
    await dice(m, "Ya lo pagué por otro lado");
    tocar(m, "Ya lo pagué por otro lado");
    await dice(m, "Sí, ya lo pagué");
    tocar(m, "Sí, ya lo pagué");
    await dice(m, "Sin conexión. Probá de nuevo.");
    expect(fila(m)).toContain("Premio en camino");
  });

  it("si mientras se pregunta el premio queda libre, la pregunta se va y no vuelve con el envío siguiente", async () => {
    const m = await mundo([enCamino({ vencio: true })]);
    await dice(m, "Ya lo pagué por otro lado");
    tocar(m, "Ya lo pagué por otro lado");
    await dice(m, "Sí, ya lo pagué");
    m.premios[0] = { ...libre };
    document.dispatchEvent(new Event("visibilitychange"));
    await dice(m, "[Mandar]");
    m.premios[0] = enCamino({ vencio: true, tx: "cd".repeat(32) });
    document.dispatchEvent(new Event("visibilitychange"));
    await dice(m, "Premio en camino");
    expect(boton(m, "Sí, ya lo pagué")).toBeUndefined();
  });
});

describe("los textos nuevos", () => {
  it("van en los dos idiomas, con las mismas marcas y sin signos raros", () => {
    const marcas = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const clave of ["cpoPremioNoSalio", "cpoPremioEsperar", "cpoPremioPagado", "cpoPremioPagadoT", "cpoPremioPagadoSi"] as const) {
      const [es, en] = [TEXTOS_SALA_CAMPANA.es[clave] ?? "", TEXTOS_SALA_CAMPANA.en[clave] ?? ""];
      expect(es).not.toBe("");
      expect(marcas(es)).toEqual(marcas(en));
      expect(en).toMatch(/^[\x20-\x7e]+$/);
      expect(`${es}${en}`).not.toMatch(/[;«»·—–→]/);
    }
  });
});
