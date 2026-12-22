import { beforeAll, describe, expect, it } from "vitest";
import { vistaDe, type Pantalla, type Vista } from "./vista";
import { bajarLoDelPiloto } from "./piloto-bajado";

/**
 * Las pantallas de la llave con el piloto de la cuenta (#662): A4 (la oferta), A5 (primero Google), A6 (guardando) y A7 (Listo). Un
 * título, una línea, una acción principal y Ahora no, sin salidas de más, con 25 palabras o menos. Sin el piloto, como en main.
 */

/** Cómo cuenta las palabras el medidor (docs/ux.md): grupos con alguna letra o cifra. */
let contarPalabras: (texto: string) => number = () => 0;
beforeAll(async () => {
  // Las vistas del piloto bajan aparte (`piloto-bajado.ts`): ya bajadas, como cuando el módulo de la llave las pide.
  await bajarLoDelPiloto();
  const ruta = "../../scripts/lib/palabras-a-la-vista.mjs";
  contarPalabras = ((await import(/* @vite-ignore */ ruta)) as { contarPalabras: (t: string) => number }).contarPalabras;
});

/** Las palabras que se ven, sin el botón de Google (que dibuja Google: unas tres palabras más, que se suman). */
const palabras = (v: Vista): number => contarPalabras([v.titulo, ...v.lineas, v.principal?.texto, v.secundario?.texto, v.estado].filter(Boolean).join(" ")) + (v.google ? 3 : 0);

const OFERTAS: Array<[string, Pantalla]> = [
  ["A4, la oferta", { p: "P0" }],
  ["A4, recién confirmado", { p: "P0", confirmado: true }],
  ["A5, primero Google", { p: "P0a", proposito: "crear" }],
  ["A5, pasó el rato antes del toque", { p: "P0a", proposito: "crear", antes: true }],
  ["A5, venció al tocar", { p: "P0a", proposito: "crear", otraVez: true }],
  ["A6, guardando", { p: "P2", fase: "corre" }],
  ["A6, tarda", { p: "P2", fase: "probar" }],
  ["A6, otra pestaña", { p: "P2", fase: "otra-pestana" }],
  ["A6, casi listo", { p: "P2", fase: "casi-listo" }],
  ["A7, Listo", { p: "P3", sorteos: 8, revision: "listo", nombre: "Ana" }],
];

describe("las pantallas de la llave con el piloto", () => {
  it("A4 dice qué se usa, la huella o el PIN, nombra la llave de acceso sin decir sellar, y su botón la crea", () => {
    const v = vistaDe({ p: "P0" }, "es", "celular", true);
    expect(v.titulo).toBe("Usá tu huella o tu PIN");
    expect(v.lineas).toEqual(["Es tu llave de acceso. Tinkazo nunca la ve."]);
    expect(v.titulo).not.toMatch(/sell/iu);
    expect(v.principal).toEqual({ accion: "preparar", texto: "Crear llave de acceso" });
    expect(v.secundario).toEqual({ accion: "ahora-no", texto: "Ahora no" });
    const compu = vistaDe({ p: "P0" }, "en", "compu", true);
    expect(compu.titulo).toBe("Use your PIN or fingerprint");
    expect(compu.lineas).toEqual(["It's your passkey. Tinkazo never sees it."]);
    expect(compu.titulo).not.toMatch(/seal/iu);
    expect(compu.principal?.texto).toBe("Create a passkey");
  });

  it("A5 es la misma pantalla, con el botón de Google en lugar de Crear y la línea de por qué", () => {
    const v = vistaDe({ p: "P0a", proposito: "crear" }, "es", "celular", true);
    expect(v.titulo).toBe("Usá tu huella o tu PIN");
    expect(v.lineas).toEqual(["Primero confirmá con Google que sos vos."]);
    expect(v.google).toBe("crear");
    expect(v.principal).toBeNull();
    expect(v.secundario?.accion).toBe("ahora-no");
    const antes = vistaDe({ p: "P0a", proposito: "crear", antes: true }, "es", "celular", true);
    expect(antes.titulo).toBe(v.titulo);
    expect(antes.estado).toBe("Primero confirmá con Google que sos vos.");
    expect(vistaDe({ p: "P0a", proposito: "crear", otraVez: true }, "es", "celular", true).estado).toBe("Por seguridad, confirmá con Google otra vez.");
  });

  it("A6 dice que guarda, con el botón apagado, y nunca habla de una lista", () => {
    const v = vistaDe({ p: "P2", fase: "corre" }, "es", "compu", true);
    expect(v.titulo).toBe("Guardando tu llave");
    expect(v.lineas).toEqual(["Son unos segundos."]);
    expect(v.principal).toMatchObject({ texto: "Guardando…", ocupado: true, apagado: true });
    expect(vistaDe({ p: "P2", fase: "probar" }, "es", "compu", true).lineas).toEqual(["Está tardando. Probá de nuevo."]);
    // Casi listo ofrece Probar de nuevo: la línea lo pide, nunca dice que no hay nada que hacer.
    const casi = vistaDe({ p: "P2", fase: "casi-listo" }, "es", "compu", true);
    expect(casi.lineas).toEqual(["Falta un paso de nuestro lado. Probá de nuevo en unos minutos."]);
    expect(casi.principal).toEqual({ accion: "volver-a-comprobar", texto: "Probar de nuevo" });
    expect(vistaDe({ p: "P2", fase: "casi-listo" }, "en", "compu", true).lineas).toEqual(["One step left on our side. Try again in a few minutes."]);
    for (const idioma of ["es", "en"] as const) expect(vistaDe({ p: "P2", fase: "casi-listo" }, idioma, "celular", true).lineas.join(" ")).not.toMatch(/nada|anything/iu);
  });

  it("de Guardando a Listo es otra pantalla, para que el foco vaya al título nuevo y se anuncie", () => {
    const guardando = vistaDe({ p: "P2", fase: "corre" }, "es", "celular", true);
    const revisando = vistaDe({ p: "P3", sorteos: 3, revision: "revisando" }, "es", "celular", true);
    const listo = vistaDe({ p: "P3", sorteos: 3, revision: "listo", nombre: "Ana" }, "es", "celular", true);
    // Revisando se ve y se lee como Guardando: es la misma pantalla. Listo, otra.
    expect(revisando.titulo).toBe(guardando.titulo);
    expect(revisando.pantalla).toBe(guardando.pantalla);
    expect(listo.pantalla).not.toBe(revisando.pantalla);
  });

  it("A7 con la cuenta de antes de otro correo lo sigue diciendo, con las palabras del piloto", () => {
    for (const idioma of ["es", "en"] as const) {
      const v = vistaDe({ p: "P3", sorteos: 3, revision: "listo", nombre: "Ana", otraCuenta: true }, idioma, "celular", true);
      expect(v.estado, idioma).toBe(idioma === "es" ? "Tus sorteos de antes siguen con tu otro correo." : "Your earlier draws stay with your other email.");
      expect(palabras(v)).toBeLessThanOrEqual(25);
    }
    expect(vistaDe({ p: "P3", sorteos: 3, revision: "listo", nombre: "Ana" }, "es", "celular", true).estado).toBeNull();
  });

  it("A6 con otra pestaña guardando: la única acción cierra esta pantalla, no empieza otro guardado", () => {
    const v = vistaDe({ p: "P2", fase: "otra-pestana" }, "es", "celular", true);
    expect(v.lineas).toEqual(["Ya se está guardando en otra pestaña. Seguí ahí."]);
    expect(v.principal).toEqual({ accion: "cerrar", texto: "Entendido" });
    expect(vistaDe({ p: "P2", fase: "otra-pestana" }, "en", "compu", true).principal).toEqual({ accion: "cerrar", texto: "Got it" });
  });

  it("A7 festeja con el nombre y los sorteos que quedan, y lleva a armar el sorteo, o a sellar si la lista está lista", () => {
    const v = vistaDe({ p: "P3", sorteos: 8, revision: "listo", nombre: "Ana" }, "es", "celular", true);
    expect(v.titulo).toBe("Listo, Ana");
    expect(v.lineas).toEqual(["Tu llave quedó guardada. Te quedan 8 sorteos oficiales."]);
    expect(v.principal).toEqual({ accion: "armar", texto: "Armar mi sorteo" });
    expect(v.secundario).toBeNull();
    const sinNombre = vistaDe({ p: "P3", sorteos: 1, revision: "listo" }, "en", "celular", true);
    expect(sinNombre.titulo).toBe("Done");
    expect(sinNombre.lineas).toEqual(["Your passkey is saved. You have 1 official draw left."]);
    const conLista = vistaDe({ p: "P3", sorteos: null, revision: "listo", nombre: "Ana", sellar: "Sellar los 12 nombres" }, "es", "celular", true);
    expect(conLista.lineas).toEqual(["Tu llave quedó guardada."]);
    expect(conLista.principal).toEqual({ accion: "sellar", texto: "Sellar los 12 nombres" });
  });

  it("cancelar el aviso del sistema al guardar dice que la llave de acceso no se creó, sin hablar de desbloqueo (#694)", () => {
    const es = vistaDe({ p: "fallo", fallo: "F1", repetido: false, sinLista: true }, "es", "celular", true);
    expect(es.titulo).toBe("No se creó tu llave de acceso");
    expect(es.lineas).toEqual(["Probá de nuevo cuando quieras."]);
    expect(es.principal?.accion).toBe("probar-de-nuevo");
    expect(es.secundario?.accion).toBe("cerrar");
    const en = vistaDe({ p: "fallo", fallo: "F1", repetido: true, sinLista: true }, "en", "compu", true);
    expect(en.titulo).toBe("Your passkey wasn't created");
    expect(en.lineas).toEqual(["Try again whenever you like."]);
    expect([en.titulo, ...en.lineas].join(" ")).toMatch(/^[\x20-\x7e]+$/u);
    // Al sellar, y sin el piloto, como siempre.
    expect(vistaDe({ p: "fallo", fallo: "F1", repetido: false }, "es", "celular", true).titulo).toBe("No se completó el desbloqueo");
    expect(vistaDe({ p: "fallo", fallo: "F1", repetido: false, sinLista: true }, "es", "celular", false).titulo).toBe("No se completó el desbloqueo");
  });

  it("A7 desde Tu cuenta (sin lista) festeja con el nombre y su principal es Listo: no manda a armar un sorteo", () => {
    for (const idioma of ["es", "en"] as const) {
      const v = vistaDe({ p: "P3", sorteos: 8, revision: "listo", nombre: "Ana", sinLista: true }, idioma, "celular", true);
      expect(v.titulo).toBe(idioma === "es" ? "Listo, Ana" : "Done, Ana");
      // La misma acción que cierra el Listo y le avisa a la página, sin llevar el foco a la lista (`pagina.ts`).
      expect(v.principal).toEqual({ accion: "armar", texto: idioma === "es" ? "Listo" : "Done" });
      expect(v.lineas).toEqual([idioma === "es" ? "Tu llave quedó guardada. Te quedan 8 sorteos oficiales." : "Your passkey is saved. You have 8 official draws left."]);
      expect(v.secundario).toBeNull();
    }
  });

  it.each(OFERTAS)("%s: sin salidas de más, solo Ahora no, y 25 palabras o menos en los dos idiomas", (_n, p) => {
    for (const idioma of ["es", "en"] as const)
      for (const aparato of ["celular", "compu"] as const) {
        const v = vistaDe(p, idioma, aparato, true);
        expect(v.secundario === null || v.secundario.accion === "ahora-no", `${idioma} ${aparato}`).toBe(true);
        expect(v.lista, `${idioma} ${aparato}`).toBeNull();
        expect(palabras(v), `${idioma} ${aparato} ${JSON.stringify(v)}`).toBeLessThanOrEqual(25);
        const todo = [v.titulo, ...v.lineas, v.principal?.texto, v.secundario?.texto, v.estado].join(" ");
        expect(todo).not.toMatch(/aparato|[Pp]repar|celular para sellar|device|set up|Retomando|lista no se sell|Pas[oó] mucho/u);
      }
  });

  it("sin el piloto, cada pantalla es la de main", () => {
    for (const [, p] of OFERTAS) expect(vistaDe(p, "es", "celular", false)).toEqual(vistaDe(p, "es", "celular"));
    expect(vistaDe({ p: "P0" }, "es", "celular").titulo).toBe("Prepará este celular para sellar");
    expect(vistaDe({ p: "P0a", proposito: "crear" }, "es", "celular").titulo).toBe("Confirmá que sos vos");
  });

  it("con el piloto, los fallos y lo que no es una oferta llevan las mismas acciones que en main, con las palabras del piloto", () => {
    const otras: Pantalla[] = [
      { p: "fallo", fallo: "F3", repetido: false },
      { p: "fallo", fallo: "F8", repetido: false },
      { p: "buscar", fase: "confirmar" },
      { p: "ya-no-usa", fase: "confirmar" },
      { p: "P0a", proposito: "entrar" },
      { p: "huerfana", aviso: { id: "x", nombreVisible: "Sorteos de Ana", motivo: "LLAVE-01", creada: 0, fin: "AB12" } },
    ];
    const forma = (v: ReturnType<typeof vistaDe>) => ({ pantalla: v.pantalla, google: v.google, lista: v.lista, principal: v.principal?.accion ?? null, secundario: v.secundario?.accion ?? null, lineas: v.lineas.length });
    for (const p of otras) expect(forma(vistaDe(p, "es", "celular", true))).toEqual(forma(vistaDe(p, "es", "celular")));
    // Lo que no tenía palabras viejas dice lo mismo.
    expect(vistaDe({ p: "fallo", fallo: "F3", repetido: false }, "es", "celular", true)).toEqual(vistaDe({ p: "fallo", fallo: "F3", repetido: false }, "es", "celular"));
  });
});
