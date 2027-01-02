import { describe, expect, it } from "vitest";
import { cuandoVuelve } from "../evento-cuando";
import type { ResultadoDePreparar } from "./aparato";
import { CODIGOS_DE_CEREMONIA } from "./ceremonia";
import { MOTIVOS } from "./contrato-portero";
import type { ResultadoDelToque, SelloFirmado } from "./desbloqueo";
import { FALLOS, falloDePreparar, falloDelMotivo, falloDelToque, type Fallo } from "./fallos";
import { TEXTOS_LLAVE } from "./textos";
import { TEXTOS_CON_SU_CUENTA } from "../campana/textos-con-su-cuenta";
import { TEXTOS as DE_EMPRESA, vistaDeEmpresa } from "./vista-de-empresa";
import { vistaDe, type Pantalla, type Vista } from "./vista";

/**
 * La vista de cada pantalla de la parte del aparato, sin DOM: una sola acción principal, lo que se dice de la lista en cada
 * fallo, la regla del segundo fallo seguido, y de qué resultado sale cada fallo.
 */

const TODOS = Object.keys(FALLOS) as Fallo[];
const IDIOMAS = ["es", "en"] as const;
const APARATOS = ["celular", "compu"] as const;
const SELLO: SelloFirmado = { cuenta: "C", func: "f", auth: "a", nonce: "1", vence: 10, ronda: 20 };

/** Las principales que se ven: el botón principal, o el de Google en su lugar. Nunca las dos, nunca ninguna. */
const deEmpresa = (p: Pantalla, idioma: "es" | "en", aparato: "celular" | "compu"): Vista => vistaDeEmpresa(vistaDe(p, idioma, aparato), p, idioma, aparato);
const principales = (v: Vista): number => (v.principal ? 1 : 0) + (v.google ? 1 : 0);

describe("con la lista de una empresa que la cierra con su cuenta de Tinkazo", () => {
  it("ningún fallo ofrece otra cuenta, y ninguno se queda sin una acción", () => {
    for (const idioma of IDIOMAS)
      for (const aparato of APARATOS)
        for (const fallo of TODOS)
          for (const repetido of [false, true]) {
            const v = deEmpresa({ p: "fallo", fallo, repetido }, idioma, aparato);
            const botones = [v.principal, v.medio, v.secundario].filter((b) => b !== null && b !== undefined).map((b) => b.accion);
            expect(botones, `${fallo} ${aparato}`).not.toContain("otra-forma");
            expect(botones.length + (v.google ? 1 : 0), `${fallo} ${aparato}`).toBeGreaterThan(0);
            expect(new Set(botones).size, `${fallo} ${aparato}`).toBe(botones.length);
          }
  });

  it("ninguna línea nombra la otra forma, tampoco con los topes, las esperas y la llave de otro aparato", () => {
    const pantallas = TODOS.flatMap((fallo): Pantalla[] => [
      ...[false, true].flatMap((repetido): Pantalla[] => [{ p: "fallo", fallo, repetido }, { p: "fallo", fallo, repetido, sinLista: true }]),
      { p: "fallo", fallo, repetido: false, faltaMs: 20 * 60_000 },
      ...(["activas", "dia", "30d", "hora", "ip"] as const).map((tope): Pantalla => ({ p: "fallo", fallo, repetido: false, tope, faltaMs: 3_600_000 }) as Pantalla),
      ...(["primero", "corre", "otra-vez"] as const).map((llave): Pantalla => ({ p: "fallo", fallo, repetido: false, llave })),
    ]);
    for (const idioma of IDIOMAS)
      for (const aparato of APARATOS)
        for (const p of [...pantallas, { p: "aparatos", deSello: true } as Pantalla]) {
          const v = deEmpresa(p, idioma, aparato);
          const dice = [v.titulo, ...v.lineas, v.estado, v.principal?.texto, v.medio?.texto, v.secundario?.texto].join(" ");
          expect(dice, JSON.stringify(p)).not.toMatch(/otra forma|another way|como siempre|as usual|cupón|coupon/iu);
        }
  });

  it("donde probar de nuevo no sirve, la salida es otro aparato o escribirnos", () => {
    const principal = (fallo: Fallo): string | undefined => deEmpresa({ p: "fallo", fallo, repetido: false }, "es", "celular").principal?.accion;
    for (const fallo of ["F2c", "F4a", "F4c", "F5", "F5b", "sin-almacen", "otra-cuenta"] as const) expect(principal(fallo), fallo).toBe("seguir-en-otro");
    for (const fallo of ["F4b", "apagada", "ayuda"] as const) expect(principal(fallo), fallo).toBe("escribir");
    for (const fallo of ["F1", "F3", "F3-no-entro", "F6", "no-se-pudo"] as const) expect(principal(fallo), fallo).toBe("probar-de-nuevo");
    expect(principal("ya-sellada")).toBe("volver-a-la-lista");
    const espera = deEmpresa({ p: "fallo", fallo: "F3", repetido: false, faltaMs: 20 * 60_000 }, "es", "celular");
    expect([espera.principal?.accion, espera.lineas]).toEqual(["volver-a-la-lista", ["La lista no se selló. Vas a poder probar de nuevo en 20 minutos."]]);
  });

  it("seguir en otro aparato se llama igual acá y en el panel", () => {
    for (const l of IDIOMAS) for (const c of ["seguirCelular", "seguirOtroCelular"] as const) expect(DE_EMPRESA[l][c]).toBe(TEXTOS_CON_SU_CUENTA[l][c]);
  });

  it("por qué no se paga la lista de su evento llega a la pantalla", () => {
    const fallo = (razon: string): Fallo | null => falloDelToque({ tipo: "rechazado", motivo: "evento", salida: "reintentar", sello: SELLO, razon });
    expect(["sin-permiso", "intentos", "premios"].map(fallo)).toEqual(["ayuda", "ayuda", "ayuda"]);
    expect(["usado", "lista", "sala"].map(fallo)).toEqual(["ya-sellada", "no-se-pudo", "no-se-pudo"]);
  });
});

describe("la vista de cada pantalla", () => {
  const pantallas: Pantalla[] = [
    { p: "P0a", proposito: "crear" },
    { p: "P0a", proposito: "crear", otraVez: true },
    { p: "P0a", proposito: "entrar", otraVez: true },
    { p: "P0a", proposito: "perdida" },
    { p: "P0" },
    { p: "P2", fase: "corre" },
    { p: "P2", fase: "probar" },
    { p: "P2", fase: "casi-listo" },
    { p: "P2", fase: "otra-pestana" },
    { p: "P2b" },
    { p: "P2b", corre: true },
    { p: "P3", sorteos: 3, revision: "listo" },
    { p: "P3", sorteos: null, revision: "revisando" },
    { p: "huerfana", aviso: { nombreVisible: "Sorteos de Ana", motivo: "registro", creada: Date.UTC(2026, 11, 9, 14, 42), fin: "ab3F", id: "x" } },
    { p: "ya-no-usa", fase: "confirmar" },
    { p: "ya-no-usa", fase: "confirmar", otro: true, cual: "Otro celular, desde el 14 de noviembre" },
    { p: "ya-no-usa", fase: "hecho" },
    { p: "ya-no-usa", fase: "sin-conexion" },
    { p: "ya-no-usa", fase: "ayuda" },
    ...TODOS.flatMap((fallo): Pantalla[] => [
      { p: "fallo", fallo, repetido: false },
      { p: "fallo", fallo, repetido: true },
    ]),
  ];

  it("cada pantalla tiene una sola acción principal, en los dos idiomas y para celular y compu", () => {
    for (const p of pantallas)
      for (const l of IDIOMAS)
        for (const a of APARATOS) {
          const v = vistaDe(p, l, a);
          expect(principales(v), `${JSON.stringify(p)} ${l} ${a}`).toBe(1);
          // Lo que se lee no queda vacío: un título (o el de P0a) y su texto.
          if (v.titulo !== null) expect(v.titulo.trim().length, v.pantalla).toBeGreaterThan(0);
          else expect(v.google, v.pantalla).not.toBeNull();
          if (v.principal) expect(v.principal.texto.trim().length, v.pantalla).toBeGreaterThan(0);
          if (v.secundario) expect(v.secundario.accion, v.pantalla).not.toBe(v.principal?.accion);
        }
  });

  it("todo fallo dice si la lista se selló, y lo dice en la línea", () => {
    for (const fallo of TODOS)
      for (const l of IDIOMAS) {
        const v = vistaDe({ p: "fallo", fallo, repetido: false }, l, "celular");
        expect(v.lista, fallo).toBe(FALLOS[fallo].lista);
        const linea = v.lineas.join(" ");
        if (v.lista === "no-sellada") expect(linea.startsWith(TEXTOS_LLAVE[l].llNoSeSello), `${l} ${fallo}`).toBe(true);
        if (v.lista === "no-se-sabe") expect(linea, `${l} ${fallo}`).toBe(TEXTOS_LLAVE[l].llF3InciertoLinea);
        if (v.lista === "sellada") expect([v.titulo, linea], `${l} ${fallo}`).toEqual([TEXTOS_LLAVE[l].llYaSelladaTitulo, TEXTOS_LLAVE[l].llYaSelladaLinea]);
        if (v.lista === "pudo-quedar") expect(linea, `${l} ${fallo}`).toBe(TEXTOS_LLAVE[l].llAjenoLinea);
      }
  });

  it("al sellar, Probar de nuevo es siempre el botón grande, y al segundo fallo seguido Sellar de otra forma aparece de texto (#792)", () => {
    for (const fallo of ["F1", "F3", "F6", "no-se-pudo"] as const)
      for (const l of IDIOMAS) {
        const primero = vistaDe({ p: "fallo", fallo, repetido: false }, l, "celular");
        const segundo = vistaDe({ p: "fallo", fallo, repetido: true }, l, "celular");
        for (const v of [primero, segundo]) expect(v.principal, `${l} ${fallo}`).toEqual({ accion: "probar-de-nuevo", texto: TEXTOS_LLAVE[l].llProbarDeNuevo });
        expect(primero.secundario, `${l} ${fallo}`).toBeNull();
        expect(segundo.secundario, `${l} ${fallo}`).toEqual({ accion: "otra-forma", texto: TEXTOS_LLAVE[l].llOtraForma });
      }
    // Ningún fallo cambia su botón grande por repetirse.
    for (const fallo of TODOS) expect(vistaDe({ p: "fallo", fallo, repetido: true }, "es", "celular").principal, fallo).toEqual(vistaDe({ p: "fallo", fallo, repetido: false }, "es", "celular").principal);
  });

  it("al segundo desbloqueo que no sale, se puede preparar este aparato otra vez, de texto y antes que la otra forma (#792)", () => {
    for (const [l, a, texto] of [["es", "compu", "Preparar esta compu otra vez"], ["es", "celular", "Preparar este celular otra vez"], ["en", "compu", "Set up this computer again"], ["en", "celular", "Set up this phone again"]] as const) {
      const v = vistaDe({ p: "fallo", fallo: "F1", repetido: true, rehacer: true }, l, a);
      expect(v.principal?.accion).toBe("probar-de-nuevo");
      expect(v.medio).toEqual({ accion: "rehacer", texto });
      expect(v.secundario?.accion).toBe("otra-forma");
      // A la primera, no: casi siempre fue un dedo que canceló.
      expect(vistaDe({ p: "fallo", fallo: "F1", repetido: false, rehacer: true }, l, a).medio).toBeNull();
    }
    expect(vistaDe({ p: "fallo", fallo: "F1", repetido: true }, "es", "compu").medio).toBeNull();
    // Las pantallas que siguen lo dicen, también la de Google, y que si la llave estaba se usa esa misma.
    expect(vistaDe({ p: "P0", rehacer: true }, "es", "compu")).toMatchObject({ titulo: "Prepará esta compu otra vez", lineas: ["Aceptá el aviso con tu PIN, tu huella o tu cara. Si tu llave ya está acá, usamos esa misma."] });
    expect(vistaDe({ p: "P0a", proposito: "crear", rehacer: true }, "en", "celular")).toMatchObject({ titulo: "Set up this phone again", google: "crear" });
  });

  it("lo que el aparato no pudo hacer una vez se prueba de nuevo primero, al preparar y al sellar, con la otra forma de texto (#792)", () => {
    for (const fallo of ["F2b", "F2c"] as const)
      for (const sinLista of [false, true])
        for (const repetido of [false, true]) {
          const v = vistaDe({ p: "fallo", fallo, repetido, ...(sinLista ? { sinLista: true as const } : {}) }, "es", "compu");
          expect(v.principal?.accion, `${fallo} ${sinLista}`).toBe("probar-de-nuevo");
          expect(v.secundario?.accion, `${fallo} ${sinLista}`).toBe("otra-forma");
        }
  });

  it("al guardar la llave, cancelar el aviso del sistema (F1) sigue en Probar de nuevo: la primera vez Ahora no solo cierra (#694), y la segunda aparece Sellar de otra forma (#737)", () => {
    for (const l of IDIOMAS)
      for (const aparato of APARATOS) {
        const primera = vistaDe({ p: "fallo", fallo: "F1", repetido: false, sinLista: true }, l, aparato);
        const segunda = vistaDe({ p: "fallo", fallo: "F1", repetido: true, sinLista: true }, l, aparato);
        for (const v of [primera, segunda]) expect(v.principal?.accion, `${l} ${aparato}`).toBe("probar-de-nuevo");
        expect(primera.secundario, `${l} ${aparato}`).toEqual({ accion: "cerrar", texto: TEXTOS_LLAVE[l].llAhoraNo });
        expect(segunda.secundario, `${l} ${aparato}`).toEqual({ accion: "otra-forma", texto: TEXTOS_LLAVE[l].llOtraForma });
        // Ahora no queda donde estaba, justo debajo del botón grande: la otra forma aparece más abajo.
        expect(primera.medio, `${l} ${aparato}`).toBeNull();
        expect(segunda.medio, `${l} ${aparato}`).toEqual(primera.secundario);
      }
  });

  it("al guardar la llave, la otra forma de sellar nunca pasa a ser la principal de lo que se puede probar de nuevo (#694)", () => {
    for (const fallo of ["F3", "F6", "no-se-pudo"] as const)
      for (const l of IDIOMAS) {
        const primero = vistaDe({ p: "fallo", fallo, repetido: false, sinLista: true }, l, "compu");
        const segundo = vistaDe({ p: "fallo", fallo, repetido: true, sinLista: true }, l, "compu");
        expect(primero.principal?.accion, `${l} ${fallo}`).toBe("probar-de-nuevo");
        expect(primero.secundario, `${l} ${fallo}`).toBeNull();
        expect(segundo.principal?.accion, `${l} ${fallo}`).toBe("probar-de-nuevo");
        // Queda a mano, de texto: lo que dice antes de abrir Google es la ventana que abre.
        expect(segundo.secundario, `${l} ${fallo}`).toEqual({ accion: "otra-forma", texto: TEXTOS_LLAVE[l].llOtraForma });
      }
  });

  it("nunca se ofrece preparar otro aparato como salida de un fallo, ni sellar de otra forma si la lista pudo quedar sellada", () => {
    for (const fallo of TODOS)
      for (const repetido of [false, true]) {
        const v = vistaDe({ p: "fallo", fallo, repetido }, "es", "celular");
        expect([v.principal?.accion, v.secundario?.accion], fallo).not.toContain("preparar");
      }
    const ajeno = vistaDe({ p: "fallo", fallo: "ajeno", repetido: true }, "es", "celular");
    expect([ajeno.principal?.accion, ajeno.secundario?.accion]).not.toContain("otra-forma");
    // Lo que no se sabe solo pregunta: nunca firma otra cosa ni sella de otra forma.
    const incierto = vistaDe({ p: "fallo", fallo: "F3-incierto", repetido: true }, "es", "celular");
    expect([incierto.principal?.accion, incierto.secundario?.accion]).toEqual(["preguntar", undefined]);
  });

  it("P3 dice cuántos sorteos oficiales hay solo con la cifra del portero, y Sellar la lista espera la revisión", () => {
    expect(vistaDe({ p: "P3", sorteos: 3, revision: "listo" }, "es", "celular")).toMatchObject({ titulo: "Listo, este celular ya sella", lineas: ["Tenés 3 sorteos oficiales."], principal: { accion: "sellar", texto: "Sellar la lista" } });
    expect(vistaDe({ p: "P3", sorteos: 1, revision: "listo" }, "en", "compu")).toMatchObject({ titulo: "Done, this computer can seal now", lineas: ["You have 1 official draw."] });
    expect(vistaDe({ p: "P3", sorteos: null, revision: "listo" }, "es", "celular").lineas).toEqual([]);
    // Desde Tu cuenta, sin lista (#570): Listo cierra, y no espera la revisión del sello.
    expect(vistaDe({ p: "P3", sorteos: 3, revision: "revisando", sinLista: true }, "es", "celular").principal).toEqual({ accion: "sellar", texto: "Listo" });
    expect(vistaDe({ p: "P3", sorteos: 3, revision: "listo", sinLista: true }, "en", "celular").principal).toEqual({ accion: "sellar", texto: "Done" });
    expect(vistaDe({ p: "P3", sorteos: 0, revision: "listo" }, "es", "celular").lineas).toEqual([]);
    expect(vistaDe({ p: "P3", sorteos: 3, revision: "revisando" }, "es", "celular").principal).toEqual({ accion: "sellar", texto: "Revisando…", ocupado: true, apagado: true });
  });

  it("P0, P2 y P2b hablan del celular o de la compu", () => {
    expect(vistaDe({ p: "P0" }, "es", "celular")).toMatchObject({ titulo: "Prepará este celular para sellar", principal: { accion: "preparar", texto: "Preparar este celular" }, secundario: { accion: "ahora-no" } });
    expect(vistaDe({ p: "P0" }, "es", "compu")).toMatchObject({ titulo: "Prepará esta compu para sellar", principal: { texto: "Preparar esta compu" } });
    expect(vistaDe({ p: "P0" }, "en", "celular")).toMatchObject({ titulo: "Set up this phone to seal", principal: { texto: "Set up this phone" }, secundario: { texto: "Not now" } });
    expect(vistaDe({ p: "P2", fase: "corre" }, "es", "celular").principal).toMatchObject({ ocupado: true, apagado: true, texto: "Preparando…" });
    expect(vistaDe({ p: "P2", fase: "probar" }, "es", "celular").principal).toEqual({ accion: "seguir-creacion", texto: "Probar de nuevo" });
    expect(vistaDe({ p: "P2", fase: "casi-listo" }, "es", "celular")).toMatchObject({ lineas: ["Falta un último paso de nuestro lado. No tenés que confirmar de nuevo."], principal: { accion: "volver-a-comprobar" } });
    expect(vistaDe({ p: "P2b" }, "es", "compu")).toMatchObject({ titulo: "Esta compu ya tiene tu llave", principal: { accion: "usar-llave", texto: "Usar esta llave" } });
  });

  it("con una llave en otro aparato, P0 lo dice con las palabras de cada uno, y el botón sigue siendo el mismo (#792)", () => {
    for (const otra of ["compu", "celular", "varios"] as const) {
      expect(vistaDe({ p: "P0", otra }, "es", "compu")).toMatchObject({ titulo: "Prepará también esta compu", lineas: ["Aceptá el aviso con tu PIN, tu huella o tu cara. Si tu llave ya está acá, usamos esa misma."], principal: { accion: "preparar", texto: "Preparar esta compu" }, secundario: { texto: "Ahora no" } });
      expect(vistaDe({ p: "P0", otra }, "en", "compu")).toMatchObject({ titulo: "Set up this computer too", lineas: ["Accept the prompt with your PIN, fingerprint or face. If your key is already here, we use it."] });
      expect(vistaDe({ p: "P0", otra }, "es", "celular").titulo).toBe("Prepará también este celular");
      expect(vistaDe({ p: "P0", otra }, "en", "celular").titulo).toBe("Set up this phone too");
      // La pantalla de Google, antes de Preparar, dice para qué es. Al confirmar otra vez, lo mismo.
      for (const antes of [{}, { antes: true as const }, { otraVez: true }]) expect(vistaDe({ p: "P0a", proposito: "crear", otra, ...antes }, "es", "compu")).toMatchObject({ titulo: "Prepará también esta compu", google: "crear", secundario: { accion: "ahora-no" } });
    }
  });

  it("al cancelar con una llave en otro aparato, dice cuál sigue sellando (#792)", () => {
    const linea = (otra: "compu" | "celular" | "varios", l: "es" | "en", a: "compu" | "celular"): string => vistaDe({ p: "fallo", fallo: "F1", repetido: false, sinLista: true, otra }, l, a).lineas.join(" ");
    expect(linea("compu", "es", "compu")).toBe("Tu otra compu sigue sellando. Probá de nuevo cuando quieras.");
    expect(linea("celular", "es", "compu")).toBe("Tu celular sigue sellando. Probá de nuevo cuando quieras.");
    expect(linea("celular", "es", "celular")).toBe("Tu otro celular sigue sellando. Probá de nuevo cuando quieras.");
    expect(linea("compu", "es", "celular")).toBe("Tu compu sigue sellando. Probá de nuevo cuando quieras.");
    expect(linea("varios", "es", "compu")).toBe("Tus otros aparatos siguen sellando. Probá de nuevo cuando quieras.");
    expect(linea("compu", "en", "compu")).toBe("Your other computer still seals. Try again whenever you want.");
    // En un sello, la línea sigue siendo la de la lista.
    expect(vistaDe({ p: "fallo", fallo: "F1", repetido: false, otra: "compu" }, "es", "compu").lineas).toEqual(["La lista no se selló. Probá de nuevo."]);
  });

  it("P0a lleva su título en la cabeza del armazón, ofrece Ahora no solo en la oferta, y F7 dice por qué sin hablar de una lista", () => {
    expect(vistaDe({ p: "P0a", proposito: "crear" }, "es", "celular")).toMatchObject({ pantalla: "P0a", titulo: "Confirmá que sos vos", lineas: ["Elegí tu cuenta de Google."], google: "crear", principal: null, secundario: { accion: "ahora-no" } });
    expect(vistaDe({ p: "P0a", proposito: "perdida" }, "es", "celular").secundario).toBeNull();
    const f7 = vistaDe({ p: "P0a", proposito: "entrar", otraVez: true }, "es", "celular");
    // Pedir Google otra vez es de guardar la llave: la misma pantalla, con su título, y nunca La lista no se selló.
    expect(f7).toMatchObject({ pantalla: "F7", titulo: "Prepará este celular para sellar", google: "entrar", lista: null, principal: null, estado: "Por seguridad, confirmá con Google otra vez." });
    expect(f7.lineas).toEqual([]);
  });

  it("la llave que sobra se nombra con su hora y el final de su credencial, sin nada más", () => {
    const v = vistaDe({ p: "huerfana", aviso: { nombreVisible: "Sorteos de Ana", motivo: "registro", creada: new Date(2026, 11, 9, 10, 42).getTime(), fin: "ab3F", id: "x" } }, "es", "celular");
    expect(v.lineas[0]).toBe("Quedó en este aparato una llave que no sirve, con el nombre Sorteos de Ana.");
    expect(v.lineas[1]).toMatch(/^Es la de las 10:42, termina en ab3F\./u);
    expect(vistaDe({ p: "huerfana", aviso: { nombreVisible: "Your draws", motivo: "registro", id: "x" } }, "en", "celular").lineas).toHaveLength(1);
  });

  it("F2a abre la página en el navegador, con Sellar de otra forma de texto", () => {
    expect(vistaDe({ p: "fallo", fallo: "F2a", repetido: false }, "es", "celular")).toMatchObject({
      principal: { accion: "abrir-afuera", texto: "Abrir en el navegador" },
      secundario: { accion: "otra-forma" },
      estado: null,
    });
    expect(vistaDe({ p: "fallo", fallo: "F2a", repetido: false }, "en", "celular").principal).toMatchObject({ accion: "abrir-afuera", texto: "Open in browser" });
  });

  it("F2a pasa a copiar el enlace solo si no hay otro camino o si el navegador no se abrió, y lo dice", () => {
    expect(vistaDe({ p: "fallo", fallo: "F2a", repetido: false, copiar: "solo" }, "es", "celular")).toMatchObject({ principal: { accion: "copiar-enlace", texto: "Copiar el enlace" }, estado: null });
    expect(vistaDe({ p: "fallo", fallo: "F2a", repetido: false, copiar: "no-abrio" }, "es", "celular")).toMatchObject({
      principal: { accion: "copiar-enlace" },
      estado: "Si no se abrió, copiá el enlace y pegalo en Chrome o Safari.",
    });
    expect(vistaDe({ p: "fallo", fallo: "F2a", repetido: false, copiar: "no-abrio", copiado: true }, "es", "celular")).toMatchObject({
      principal: { accion: "copiar-enlace" },
      estado: "Copiado. Pegalo en Chrome o Safari.",
    });
    // Otro fallo no cambia por esto.
    expect(vistaDe({ p: "fallo", fallo: "F1", repetido: false, copiar: "no-abrio" }, "es", "celular").principal).toMatchObject({ accion: "probar-de-nuevo" });
  });
});

describe("el tope de sorteos de la persona (F4b-mes)", () => {
  it("si se sabe cuándo vuelve lo dice, y el del día no manda a sellar de otra forma, que tampoco puede", () => {
    const faltaMs = 40 * 86_400_000;
    const v = vistaDe({ p: "fallo", fallo: "F4b-mes", repetido: false, faltaMs }, "es", "celular");
    expect(v.lineas).toEqual([`La lista no se selló. Podés volver a sellar ${cuandoVuelve(Date.now() + faltaMs, "es")}.`]);
    expect(v.principal).toEqual({ accion: "volver-a-la-lista", texto: "Volver a la lista" });
    expect(v.secundario).toBeNull();
    const en = vistaDe({ p: "fallo", fallo: "F4b-mes", repetido: false, faltaMs }, "en", "compu");
    expect(en.lineas.join(" ")).toContain(`You can seal again ${cuandoVuelve(Date.now() + faltaMs, "en")}.`);
    // El del mes es de este camino: sellar de otra forma puede andar, y queda de texto.
    const mes = vistaDe({ p: "fallo", fallo: "F4b-mes", repetido: false, faltaMs, delMes: true }, "es", "celular");
    expect(mes).toMatchObject({ lineas: v.lineas, principal: { accion: "volver-a-la-lista" }, secundario: { accion: "otra-forma", texto: "Sellar de otra forma" } });
    // Sin la hora, la de siempre.
    expect(vistaDe({ p: "fallo", fallo: "F4b-mes", repetido: false }, "es", "celular")).toMatchObject({ principal: { accion: "otra-forma" }, lineas: [expect.stringContaining("Podés sellar de otra forma.")] });
  });
});

describe("de qué resultado sale cada fallo", () => {
  it("cada motivo del contrato tiene su fallo, y los que la persona no arregla van a ayuda", () => {
    const esperados: Partial<Record<string, Fallo>> = {
      "sin-sorteos": "F8",
      "cupo-mes": "F4b-mes",
      bolsa: "F4b",
      "tope-crear": "F4a",
      "ronda-cerca": "F6",
      "firma-vieja": "F6",
      vencimiento: "F6",
      "llave-perdida": "F5b",
      "llave-desconocida": "F5b",
      "cuenta-alterada": "F5b",
      firma: "F5",
      apagado: "apagada",
      "no-existe": "apagada",
      archivado: "apagada",
      token: "F7",
      sesion: "F7",
      ocupado: "F3",
      red: "F3",
      interno: "F3",
      bloqueada: "ayuda",
      fallaria: "ayuda",
      "no-permitida": "ayuda",
      "de-otra-persona": "ayuda",
    };
    for (const m of MOTIVOS) {
      const f = falloDelMotivo(m);
      expect(FALLOS[f], m).toBeDefined();
      if (esperados[m]) expect(f, m).toBe(esperados[m]);
    }
    expect(falloDelMotivo("tope-persona", { que: "activas" })).toBe("F4c");
    expect(falloDelMotivo("tope-persona", { que: "dia" })).toBe("F4a");
    expect(falloDelMotivo("tope-persona", { que: "30d" })).toBe("F4a");
  });

  it("preparar: cada desenlace a su pantalla", () => {
    const casos: Array<[ResultadoDePreparar, Fallo | null]> = [
      [{ tipo: "ya-tiene" }, null],
      [{ tipo: "preparando" }, null],
      [{ tipo: "no-se-registro", codigo: "cancelada" }, "F1"],
      [{ tipo: "no-se-registro", codigo: "desbloqueo" }, "F1"],
      [{ tipo: "no-se-registro", codigo: "no-puede" }, "F2b"],
      // Lo que el aparato dio y no sirve no culpa al bloqueo (F2c), y elegir otra llave es probar de nuevo (F1).
      [{ tipo: "no-se-registro", codigo: "credencial-larga" }, "F2c"],
      [{ tipo: "no-se-registro", codigo: "llave" }, "F2c"],
      [{ tipo: "no-se-registro", codigo: "registro" }, "F2c"],
      [{ tipo: "no-se-registro", codigo: "otra-credencial" }, "F1"],
      [{ tipo: "no-se-registro", codigo: "rp" }, "apagada"],
      [{ tipo: "rechazada", motivo: "tope-persona", salida: "otra-forma", tope: { que: "activas" } }, "F4c"],
      [{ tipo: "rechazada", motivo: "tope-persona", salida: "otra-forma", tope: { que: "dia" } }, "F4a"],
      [{ tipo: "rechazada", motivo: "tope-crear", salida: "otra-forma" }, "F4a"],
      [{ tipo: "rechazada", motivo: "bolsa", salida: "otra-forma" }, "F4a"],
      [{ tipo: "rechazada", motivo: "token", salida: "entrar" }, "F7"],
      [{ tipo: "rechazada", motivo: "token", salida: "otra-forma" }, "apagada"],
      [{ tipo: "rechazada", motivo: "perdida", salida: "ayuda" }, "F5b"],
      [{ tipo: "rechazada", motivo: "rechazada", salida: "reintentar" }, "no-se-pudo"],
      [{ tipo: "rechazada", motivo: "ocupado", salida: "reintentar" }, "F3"],
      [{ tipo: "rechazada", motivo: "fallo-en-red", salida: "otra-forma" }, "no-se-pudo"],
      [{ tipo: "no-se-comprobo", motivo: "creacion-sal" }, "F5"],
      [{ tipo: "alterada", motivo: "dos-reglas" }, "F5b"],
      [{ tipo: "sin-respuesta", detalle: "nacimiento" }, "F3"],
      [{ tipo: "otro-camino", motivo: "sin-almacen" }, "sin-almacen"],
      [{ tipo: "otro-camino", motivo: "otra-cuenta" }, "otra-cuenta"],
    ];
    for (const [r, f] of casos) expect(falloDePreparar(r), JSON.stringify(r)).toBe(f);
    // Todo código de la ceremonia cae en algún lado.
    for (const codigo of CODIGOS_DE_CEREMONIA) expect(falloDePreparar({ tipo: "no-se-registro", codigo }), codigo).not.toBeNull();
  });

  it("el toque de sellar: cada desenlace a su pantalla, y lo que siguió no es un fallo", () => {
    const casos: Array<[ResultadoDelToque, Fallo | null]> = [
      [{ tipo: "revisando" }, null],
      [{ tipo: "otro-toque" }, null],
      [{ tipo: "sellado", sorteo: "7", sello: SELLO }, null],
      [{ tipo: "enviado", hash: "h", sello: SELLO }, null],
      [{ tipo: "en-curso", nonce: "2", hash: "h", sello: SELLO }, null],
      [{ tipo: "no-se-desbloqueo", codigo: "cancelada" }, "F1"],
      [{ tipo: "no-se-desbloqueo", codigo: "no-puede" }, "F2b"],
      [{ tipo: "no-se-desbloqueo", codigo: "otra-credencial" }, "F1"],
      [{ tipo: "no-se-desbloqueo", codigo: "registro" }, "F2c"],
      [{ tipo: "no-se-comprobo", motivo: "firma" }, "F5"],
      // El navegador no dejó guardar el sello antes de mandarlo: es la pantalla de este navegador, no la de comprobar el aparato.
      [{ tipo: "no-se-comprobo", motivo: "sin-almacen" }, "sin-almacen"],
      [{ tipo: "ajeno", sello: SELLO }, "ajeno"],
      [{ tipo: "rechazado", motivo: "sin-sorteos", salida: "otra-forma", sello: SELLO }, "F8"],
      [{ tipo: "rechazado", motivo: "bolsa", salida: "otra-forma", sello: SELLO }, "F4b"],
      [{ tipo: "rechazado", motivo: "cupo-mes", salida: "esperar", sello: SELLO }, "F4b-mes"],
      [{ tipo: "rechazado", motivo: "ronda-cerca", salida: "reintentar", sello: SELLO }, "F6"],
      [{ tipo: "rechazado", motivo: "cuenta-alterada", salida: "otra-forma", sello: SELLO }, "F5b"],
      [{ tipo: "rechazado", motivo: "fallo", salida: "reintentar", sello: SELLO }, "no-se-pudo"],
      [{ tipo: "rechazado", motivo: "ocupado", salida: "reintentar", sello: SELLO }, "F3"],
      [{ tipo: "no-entro", sello: SELLO }, "no-se-pudo"],
      [{ tipo: "tiempo", sello: SELLO }, "F6"],
      [{ tipo: "incierto", sello: SELLO }, "F3-incierto"],
    ];
    for (const [r, f] of casos) expect(falloDelToque(r), JSON.stringify(r)).toBe(f);
  });
});

describe("lo que dicen F2b, F2c, F4c y F5b-perdida", () => {
  it("F2b dice que falta el bloqueo, F2c no culpa al bloqueo, y los dos ofrecen sellar de otra forma", () => {
    for (const l of IDIOMAS)
      for (const a of APARATOS) {
        const b = vistaDe({ p: "fallo", fallo: "F2b", repetido: false }, l, a);
        const c = vistaDe({ p: "fallo", fallo: "F2c", repetido: false }, l, a);
        expect(b.lineas.join(" ")).toMatch(l === "es" ? /bloqueo/u : /lock/u);
        expect(c.lineas.join(" ")).not.toMatch(/bloqueo|huella|lock|fingerprint/iu);
        for (const v of [b, c]) expect(v.secundario?.accion).toBe("otra-forma");
      }
  });

  it("F4c lleva a sacar uno ahí mismo, y Sellar de otra forma queda de texto (#754)", () => {
    for (const l of IDIOMAS) {
      const v = vistaDe({ p: "fallo", fallo: "F4c", repetido: false, sinLista: true }, l, "celular");
      expect(v.lineas).toEqual([l === "es" ? "Sacá uno que ya no uses y prepará este." : "Remove one you no longer use and set up this one."]);
      expect(v.principal).toEqual({ accion: "ver-aparatos", texto: l === "es" ? "Ver mis aparatos" : "See my devices" });
      expect(v.secundario?.accion).toBe("otra-forma");
      // Si no se sabe que alcance, no lo promete.
      expect(vistaDe({ p: "fallo", fallo: "F4c", repetido: false, sinLista: true, quizas: true }, l, "celular").lineas.join(" ")).toMatch(l === "es" ? /te decimos si ya podés/u : /tell you if you can/u);
    }
  });

  it("F4c con una lista sin sellar: el botón grande sella de otra forma, y los aparatos quedan de texto (#754)", () => {
    for (const l of IDIOMAS) {
      const v = vistaDe({ p: "fallo", fallo: "F4c", repetido: false }, l, "celular");
      expect(v.lista).toBe("no-sellada");
      expect(v.lineas).toEqual([l === "es" ? "La lista no se selló. Podés sellar de otra forma." : "The list wasn't sealed. You can seal another way."]);
      expect([v.principal?.accion, v.medio, v.secundario?.accion]).toEqual(["otra-forma", null, "ver-aparatos"]);
      const lista = (o: object) => vistaDe({ p: "aparatos", ...o }, l, "celular");
      for (const hayLugar of [{}, { hayLugar: true as const }]) {
        expect(lista({ ...hayLugar, deSello: true }).secundario?.accion).toBe("otra-forma");
        expect(lista(hayLugar).secundario).toBeNull();
      }
    }
  });

  it("con cualquier tope, quien tiene su llave acá la usa antes de sacar nada, y si no salió lo dice sin mover los botones (#754)", () => {
    for (const l of IDIOMAS)
      for (const [f, debajo] of [["F4c", "ver-aparatos"], ["F4a", null]] as const) {
        const de = (llave: "primero" | "corre" | "otra-vez") => vistaDe({ p: "fallo", fallo: f, repetido: false, sinLista: true, llave, ...(f === "F4a" ? { faltaMs: 20 * 3_600_000 } : {}) }, l, "compu");
        const primero = de("primero");
        // Una sola idea: el botón ya dice Usar mi llave, y cada renglón de más le saca lugar al personaje en un celular chico.
        const sinLlave = vistaDe({ p: "fallo", fallo: f, repetido: false, sinLista: true, ...(f === "F4a" ? { faltaMs: 20 * 3_600_000 } : {}) }, l, "compu");
        expect(primero.lineas).toEqual(f === "F4a" ? sinLlave.lineas : [l === "es" ? "Usá tu llave, o sacá uno que ya no uses." : "Use your key, or remove one you no longer use."]);
        expect([primero.principal?.accion, primero.medio?.accion ?? null, primero.secundario?.accion]).toEqual(["usar-llave", debajo, "otra-forma"]);
        expect(de("corre").principal).toMatchObject({ accion: "usar-llave", ocupado: true, apagado: true });
        const otra = de("otra-vez");
        // Quien toca otra vez en el mismo lugar prueba de nuevo, y no abre otra cosa. La línea nueva reemplaza a la de antes.
        expect([otra.principal, otra.medio, otra.secundario]).toEqual([primero.principal, primero.medio, primero.secundario]);
        expect(otra.lineas).toEqual([]);
        expect(otra.estado).toMatch(l === "es" ? /^No salió\./u : /^It didn't work\./u);
      }
  });

  it("al sacar un aparato dice que la misma llave tampoco sirve en otro, sin sumar otra frase (#754)", () => {
    for (const l of IDIOMAS)
      for (const otro of [false, true]) {
        const linea = vistaDe({ p: "ya-no-usa", fase: "confirmar", ...(otro ? { otro: true as const } : {}) }, l, "celular").lineas.at(-1) ?? "";
        expect(linea).toMatch(l === "es" ? /no va a sortear más, ni otro con su misma llave\./u : /won't run draws anymore, nor will any other with the same key\./u);
        expect(linea.match(/\./gu)).toHaveLength(4);
      }
  });

  it("F5b-perdida ofrece preparar este aparato otra vez, con Sellar de otra forma de texto", () => {
    expect(vistaDe({ p: "fallo", fallo: "F5b-perdida", repetido: false }, "es", "compu")).toMatchObject({
      lista: "no-sellada",
      principal: { accion: "preparar-aparato", texto: "Preparar esta compu" },
      secundario: { accion: "otra-forma", texto: "Sellar de otra forma" },
    });
  });

  it("F2a: copiado lo dice, y si no se pudo copiar muestra el enlace para copiarlo a mano", () => {
    expect(vistaDe({ p: "fallo", fallo: "F2a", repetido: false, copiar: "solo", copiado: true }, "es", "celular").estado).toBe("Copiado. Pegalo en Chrome o Safari.");
    const no = vistaDe({ p: "fallo", fallo: "F2a", repetido: false, copiar: "solo", copiado: false, enlace: "https://tinkazo.vercel.app/#sortear" }, "en", "celular");
    expect(no.estado).toContain("https://tinkazo.vercel.app/#sortear");
    expect(vistaDe({ p: "fallo", fallo: "F2a", repetido: false }, "es", "celular").estado).toBeNull();
  });
});

describe("lo que dice la página cuando el servicio no contesta (vuelta 4 de la revisión)", () => {
  it("F3-no-entro: la lista no se selló, y recién ahí Sellar de otra forma es la principal, con Probar de nuevo de texto", () => {
    for (const repetido of [false, true])
      for (const l of IDIOMAS) {
        const v = vistaDe({ p: "fallo", fallo: "F3-no-entro", repetido }, l, "celular");
        expect(v.lista).toBe("no-sellada");
        expect(v.principal?.accion).toBe("otra-forma");
        expect(v.secundario?.accion).toBe("probar-de-nuevo");
        expect(v.lineas).toEqual([`${TEXTOS_LLAVE[l].llNoSeSello} ${TEXTOS_LLAVE[l].llF3NoEntroLinea}`]);
      }
  });

  it("F3-incierto con cuánto falta para poder saberlo: unos segundos, un minuto o los minutos; sin eso, lo de siempre, y nunca otra forma", () => {
    const vista = (faltaMs?: number, l: "es" | "en" = "es"): Vista => vistaDe({ p: "fallo", fallo: "F3-incierto", repetido: false, ...(faltaMs === undefined ? {} : { faltaMs }) }, l, "celular");
    expect(vista(30_000).lineas).toEqual(["En unos segundos vamos a poder saberlo. Probá de nuevo entonces. No vamos a sellar dos veces."]);
    expect(vista(70_000).lineas[0]).toContain("En un minuto vamos");
    expect(vista(4 * 60_000).lineas[0]).toContain("En 4 minutos vamos");
    for (const ms of [0, -5, undefined]) expect(vista(ms).lineas, String(ms)).toEqual([TEXTOS_LLAVE.es.llF3InciertoLinea]);
    expect(vista(30_000, "en").lineas).toEqual(["We'll be able to know in a few seconds. Try again then. We won't seal it twice."]);
    for (const ms of [30_000, undefined]) {
      const v = vista(ms);
      expect(v.lista).toBe("no-se-sabe");
      expect([v.principal?.accion, v.secundario?.accion]).toEqual(["preguntar", undefined]);
    }
  });
});

describe("guardar la llave, sin sorpresas (#656)", () => {
  it("ningún fallo de guardar la llave dice La lista no se selló, ni lleva la marca de la lista", () => {
    const deGuardar = (p: Extract<Pantalla, { p: "fallo" }>): Pantalla => ({ ...p, sinLista: true });
    const casos: Pantalla[] = [
      ...TODOS.flatMap((fallo) => [deGuardar({ p: "fallo", fallo, repetido: false }), deGuardar({ p: "fallo", fallo, repetido: true })]),
      deGuardar({ p: "fallo", fallo: "F4a", repetido: false, tope: "dia", faltaMs: 3600_000 }),
      deGuardar({ p: "fallo", fallo: "F8", repetido: false, regalo: "listo" }),
      deGuardar({ p: "fallo", fallo: "F8", repetido: false, regalo: "error" }),
      { p: "P0a", proposito: "crear", otraVez: true },
      { p: "P0a", proposito: "crear", antes: true },
    ];
    for (const p of casos)
      for (const l of IDIOMAS)
        for (const a of APARATOS) {
          const v = vistaDe(p, l, a);
          const todo = [v.titulo, ...v.lineas, v.estado].join(" ");
          expect(todo, `${JSON.stringify(p)} ${l}`).not.toContain(TEXTOS_LLAVE[l].llNoSeSello);
          expect(v.lista, JSON.stringify(p)).toBeNull();
          expect(principales(v), JSON.stringify(p)).toBe(1);
          if (v.secundario) expect(v.secundario.accion).not.toBe(v.principal?.accion);
        }
  });

  it("sin la marca, un fallo del sello sigue diciendo si la lista se selló", () => {
    expect(vistaDe({ p: "fallo", fallo: "F3", repetido: false }, "es", "celular").lineas[0]).toBe("La lista no se selló. Probá de nuevo en un momento.");
    expect(vistaDe({ p: "fallo", fallo: "F3", repetido: false, sinLista: true }, "es", "celular").lineas).toEqual(["Probá de nuevo en un momento."]);
    expect(vistaDe({ p: "fallo", fallo: "F4a", repetido: false, tope: "ip", sinLista: true }, "es", "celular").lineas).toEqual(["Probá mañana, o con otra conexión a internet. Mientras tanto podés sellar de otra forma."]);
  });

  it("F3 con la hora en que el servicio suelta los intentos seguidos dice cuánto esperar, y Sellar de otra forma es la principal", () => {
    const v = vistaDe({ p: "fallo", fallo: "F3", repetido: false, faltaMs: 20 * 60_000 }, "es", "celular");
    expect(v).toMatchObject({
      titulo: "Hubo muchos intentos seguidos",
      lineas: ["La lista no se selló. Vas a poder probar de nuevo en 20 minutos. Mientras tanto podés sellar de otra forma."],
      principal: { accion: "otra-forma" },
      secundario: { accion: "probar-de-nuevo" },
    });
    expect(vistaDe({ p: "fallo", fallo: "F3", repetido: false, faltaMs: 20 * 60_000 }, "en", "compu").lineas[0]).toContain("You can try again in 20 minutes.");
    // Sin la hora, o ya pasada, es el F3 de siempre.
    expect(vistaDe({ p: "fallo", fallo: "F3", repetido: false, faltaMs: -5 }, "es", "celular").lineas[0]).toBe("La lista no se selló. Probá de nuevo en un momento.");
  });

  it("pasada la ventana, la misma pantalla pide Google antes del toque: su título, la línea de estado y Ahora no", () => {
    for (const a of APARATOS) {
      const titulo = vistaDe({ p: "P0" }, "es", a).titulo;
      expect(vistaDe({ p: "P0a", proposito: "crear", antes: true }, "es", a)).toMatchObject({ pantalla: "P0a", titulo, lineas: [], google: "crear", principal: null, secundario: { accion: "ahora-no", texto: "Ahora no" }, estado: "Primero confirmá con Google que sos vos." });
      expect(vistaDe({ p: "P0a", proposito: "crear", otraVez: true }, "es", a)).toMatchObject({ pantalla: "F7", titulo, google: "crear", secundario: { accion: "ahora-no" }, estado: "Por seguridad, confirmá con Google otra vez." });
    }
    expect(vistaDe({ p: "P0a", proposito: "crear", antes: true }, "en", "compu")).toMatchObject({ titulo: "Set up this computer to seal", estado: "First, confirm it's you with Google." });
    expect(vistaDe({ p: "P0a", proposito: "crear", otraVez: true }, "en", "celular").estado).toBe("For your safety, confirm with Google again.");
  });

  it("después de Google, Preparar con la línea de que ya confirmó", () => {
    expect(vistaDe({ p: "P0", confirmado: true }, "es", "celular")).toMatchObject({ titulo: "Prepará este celular para sellar", principal: { accion: "preparar" }, estado: "Listo, confirmamos que sos vos." });
    expect(vistaDe({ p: "P0", confirmado: true }, "en", "compu").estado).toBe("Done, we confirmed it's you.");
    expect(vistaDe({ p: "P0" }, "es", "celular").estado).toBeNull();
  });

  it("los textos nuevos, en las dos lenguas: el inglés solo ASCII, y sin punto y coma, comillas angulares ni rayas", () => {
    for (const l of IDIOMAS)
      for (const clave of ["llP0aPrimero", "llP0aPorSeguridad"] as const) {
        const texto = TEXTOS_LLAVE[l][clave];
        expect(texto.trim().length, `${l} ${clave}`).toBeGreaterThan(0);
        expect(texto, `${l} ${clave}`).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2192]/u);
        if (l === "en") expect(texto, clave).toMatch(/^[\x20-\x7e]+$/);
      }
  });
});

describe("el tope de preparar aparatos dice la verdad según la causa y lo que falta", () => {
  const HORA = 3600_000;
  const casos: Array<[string, Extract<Pantalla, { p: "fallo" }>, string, string]> = [
    ["uno por día, con cuánto falta", { p: "fallo", fallo: "F4a", repetido: false, tope: "dia", faltaMs: 19.5 * HORA }, "Ya preparaste un aparato hace poco", "La lista no se selló. Vas a poder preparar otro en 20 horas. Mientras tanto podés sellar de otra forma."],
    ["los de 30 días, con cuántos días faltan", { p: "fallo", fallo: "F4a", repetido: false, tope: "30d", faltaMs: 11.2 * 24 * HORA }, "Ya preparaste varios aparatos este último mes", "La lista no se selló. Vas a poder preparar otro en 12 días. Mientras tanto podés sellar de otra forma."],
    ["por hora, entre todas las personas", { p: "fallo", fallo: "F4a", repetido: false, tope: "hora" }, "Hay mucha gente preparando su aparato", "La lista no se selló. Probá de nuevo en una hora. Mientras tanto podés sellar de otra forma."],
    ["por conexión", { p: "fallo", fallo: "F4a", repetido: false, tope: "ip" }, "Ya se prepararon varios aparatos con esta conexión", "La lista no se selló. Probá mañana, o con otra conexión a internet. Mientras tanto podés sellar de otra forma."],
    ["sin saber cuánto", { p: "fallo", fallo: "F4a", repetido: false, tope: "bolsa" }, "Por ahora no podemos preparar más aparatos", "La lista no se selló. Probá más tarde. Mientras tanto podés sellar de otra forma."],
  ];
  it.each(casos)("%s", (_nombre, pantalla, titulo, linea) => {
    const v = vistaDe(pantalla, "es", "celular");
    expect(v.pantalla).toBe("F4a");
    expect(v.titulo).toBe(titulo);
    expect(v.lineas).toEqual([linea]);
    expect(v.principal?.accion).toBe("otra-forma");
    // Y en inglés no queda ningún hueco sin llenar.
    expect(vistaDe(pantalla, "en", "celular").lineas.join(" ")).not.toMatch(/[{}]/);
  });

  it("solo el de la conexión dice mañana: los demás no prometen un día que no es", () => {
    for (const [nombre, pantalla] of casos) if (pantalla.tope !== "ip") expect(vistaDe(pantalla, "es", "compu").lineas.join(" "), nombre).not.toMatch(/mañana|por hoy/iu);
  });
});

describe("buscar los sorteos de otro aparato", () => {
  it("cada fase con una sola acción, y ninguna habla de una lista que se selló o no", () => {
    expect(vistaDe({ p: "buscar", fase: "confirmar" }, "es", "compu")).toMatchObject({ google: "entrar", principal: null, secundario: null });
    expect(vistaDe({ p: "buscar", fase: "corre" }, "es", "compu").principal).toMatchObject({ apagado: true, ocupado: true });
    expect(vistaDe({ p: "buscar", fase: "sin-conexion" }, "es", "compu").principal?.accion).toBe("buscar-otra-vez");
    expect(vistaDe({ p: "buscar", fase: "ayuda" }, "es", "compu").principal?.accion).toBe("volver-a-la-lista");
    for (const fase of ["confirmar", "corre", "sin-conexion", "ayuda"] as const) expect(vistaDe({ p: "buscar", fase }, "es", "compu").lista, fase).toBeNull();
  });
});

describe("los sorteos gratis en la pantalla de quedarse sin sorteos", () => {
  const f8 = (regalo: Extract<Pantalla, { p: "fallo" }>["regalo"], l: "es" | "en" = "es") => vistaDe({ p: "fallo", fallo: "F8", repetido: false, ...(regalo ? { regalo } : {}) }, l, "celular");

  it("para pedir, un botón y nada que explicar, con el cupón de siempre a mano; pidiéndolos, apagado", () => {
    for (const l of IDIOMAS) {
      const cupon = { accion: "cupon", texto: TEXTOS_LLAVE[l].llUsarCupon };
      const v = f8("listo", l);
      expect(v).toMatchObject({ pantalla: "F8", lista: "no-sellada", lineas: [TEXTOS_LLAVE[l].llNoSeSello], principal: { accion: "recibir", texto: TEXTOS_LLAVE[l].llRecibir }, secundario: cupon, estado: null });
      expect(f8("corre", l)).toMatchObject({ principal: { accion: "recibir", ocupado: true, apagado: true }, secundario: cupon });
      // Si pedirlos falla, se puede probar de nuevo sin perder la salida de siempre.
      expect(f8("error", l)).toMatchObject({ principal: { accion: "recibir" }, secundario: cupon, estado: TEXTOS_LLAVE[l].llRegaloError });
    }
  });

  it("al sacar un aparato, este u otro, avisa que en los demás hay que entrar de nuevo (#854)", () => {
    for (const [l, frase] of [["es", "En tus otros aparatos, entrá de nuevo."], ["en", "Sign in again on your other devices."]] as const)
      for (const otro of [{}, { otro: true as const }]) expect(vistaDe({ p: "ya-no-usa", fase: "confirmar", ...otro }, l, "celular").lineas.join(" ")).toContain(frase);
  });

  it("por Sumar sorteos no habla de ninguna lista: dice cómo conseguir más, con Usar un cupón y Ahora no (#854)", () => {
    for (const l of IDIOMAS)
      for (const [sumar, linea] of [["delMes", "llSumarLineaDelMes"], ["cupon", "llSumarLinea"]] as const) {
        const v = vistaDe({ p: "fallo", fallo: "F8", repetido: false, sumar }, l, "celular");
        expect(v).toMatchObject({ titulo: TEXTOS_LLAVE[l].llSumarTitulo, lineas: [TEXTOS_LLAVE[l][linea]], lista: null, principal: { accion: "cupon" }, secundario: { accion: "cerrar", texto: TEXTOS_LLAVE[l].llAhoraNo } });
        expect(v.lineas.join(" ")).not.toContain(TEXTOS_LLAVE[l].llNoSeSello);
      }
    // Los gratis no están acá: dice cada cuánto se piden y dónde aparece su botón.
    expect(TEXTOS_LLAVE.es.llSumarLineaDelMes).toMatch(/una vez por mes.*Tu cuenta/u);
    expect(TEXTOS_LLAVE.en.llSumarLineaDelMes).toMatch(/once a month.*Your account/u);
    // Sin el gratis por mes en el sitio, no lo promete.
    expect(TEXTOS_LLAVE.es.llSumarLinea).not.toMatch(/mes|gratis/iu);
    expect(TEXTOS_LLAVE.en.llSumarLinea).not.toMatch(/month|free/iu);
  });

  it("si no llegan, el cupón de siempre con lo que pasó; sin nada para pedir, la de siempre", () => {
    for (const l of IDIOMAS) {
      for (const [regalo, texto] of [["lleno", "llRegaloLleno"], ["ya", "llRegaloYa"], ["ya-uno", "llRegaloYaUno"], ["otro", "llRegaloOtro"], ["otro-mes", "llRegaloOtroMes"]] as const) expect(f8(regalo, l)).toEqual({ ...f8(undefined, l), estado: TEXTOS_LLAVE[l][texto] });
    }
    // Sin el gratis por mes no se habla de este mes.
    for (const l of IDIOMAS) expect(TEXTOS_LLAVE[l].llRegaloYaUno).not.toMatch(/mes|month/i);
    // El de otra cuenta: sin el gratis por mes no habla del mes, y con él dice que los de cada mes se piden por esa cuenta.
    for (const l of IDIOMAS) expect(TEXTOS_LLAVE[l].llRegaloOtro).not.toMatch(/mes|month/i);
    expect(TEXTOS_LLAVE.es.llRegaloOtroMes).toMatch(/otra cuenta/);
    expect(TEXTOS_LLAVE.es.llRegaloOtroMes).toMatch(/cada mes/);
    expect(TEXTOS_LLAVE.en.llRegaloOtroMes).toMatch(/other account/);
    expect(TEXTOS_LLAVE.en.llRegaloOtroMes).toMatch(/each month/);
    expect(f8(undefined)).toMatchObject({ principal: { accion: "cupon" }, estado: null });
  });

  it("recibidos: sellar es otro toque, con cuántos tiene si se sabe", () => {
    expect(vistaDe({ p: "recibido", sorteos: 5 }, "es", "compu")).toMatchObject({ titulo: "Listo, ya podés sellar", lineas: ["Tenés 5 sorteos oficiales."], lista: null, principal: { accion: "sellar", texto: "Sellar la lista" } });
    expect(vistaDe({ p: "recibido", sorteos: 1 }, "en", "compu").lineas).toEqual(["You have 1 official draw."]);
    expect(vistaDe({ p: "recibido", sorteos: null }, "es", "compu").lineas).toEqual([]);
  });
});
