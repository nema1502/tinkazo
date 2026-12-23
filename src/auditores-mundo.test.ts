import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DICE, SELLADA_JS, juzgar, textosQueNoSeLeen, type Medida, type Texto } from "../scripts/lib/flujo-mundo.mjs";
import { T } from "./i18n";
import { TEXTOS } from "./ui/mundo/textos";

/**
 * Los auditores con `--ficha mundo` (`scripts/lib/flujo-mundo.mjs`, #626): qué se comprueba en cada paso de la pantalla del mundo, sin
 * abrir Chrome. Cada falla se arma a propósito y tiene que salir con su nombre: un auditor que no la encuentra no sirve.
 */

const bien = (cambios: Partial<Medida> = {}): Medida => ({
  donde: "pagina",
  vivo: true,
  vp: { w: 390, h: 844 },
  principales: [{ id: "mundo-sigue", texto: "Ver el juego", caja: { top: 762, bottom: 828, left: 114, right: 378 }, apagada: false, encima: "" }],
  corre: { costado: 0, abajo: 0, scrollY: 0 },
  chicos: [],
  afuera: [],
  tapados: [],
  encimados: [],
  bajoOtro: [],
  cortados: [],
  salidos: [],
  foco: null,
  cuenta: { estado: "dentro", texto: "Cuenta de prueba", caja: { top: 7, bottom: 53, left: 332, right: 378 } },
  aviso: { dice: "Ya se puede ver el juego", vivo: "polite" },
  paso: "3",
  escena: null,
  salieron: [],
  ...cambios,
});
const espera = { dice: DICE.numero, apagada: false, avisoAntes: "La lista está cerrada" };
const mal = (m: Medida, noSeLee: Parameters<typeof juzgar>[1] = [], e: Parameters<typeof juzgar>[2] = espera): string[] => juzgar(m, noSeLee, e).filter((c) => !c.ok).map((c) => c.que);

describe("el auditor de flujo en la pantalla del mundo", () => {
  it("un paso como tiene que ser no da nada mal", () => {
    expect(mal(bien())).toEqual([]);
  });

  it("encuentra la tecla tapada, la que falta, la que sobra y la que dice otra cosa", () => {
    const [una] = bien().principales;
    if (!una) throw new Error("falta la tecla");
    expect(mal(bien({ principales: [{ ...una, encima: "div#algo" }] }))).toEqual(["la tecla se puede tocar"]);
    expect(mal(bien({ principales: [] }))).toEqual(["una tecla a la vista, y una sola"]);
    expect(mal(bien({ principales: [una, { ...una, id: "btn-freeze", texto: "Sortear" }] }))).toEqual(["una tecla a la vista, y una sola"]);
    expect(mal(bien({ principales: [{ ...una, caja: { ...una.caja, bottom: 860 } }] }))).toEqual(["una tecla a la vista, y una sola"]);
    expect(mal(bien({ principales: [{ ...una, texto: "Falta un momento" }] }))).toEqual(["la tecla dice lo que toca"]);
    expect(mal(bien({ principales: [{ ...una, apagada: true }] }))).toEqual(["la tecla se puede tocar"]);
    expect(mal(bien(), [], { sinTecla: true })).toEqual(["ninguna tecla de más a la vista"]);
  });

  it("encuentra la página que se corre, lo tapado, lo chico, lo cortado y lo que no se lee", () => {
    expect(mal(bien({ corre: { costado: 12, abajo: 0, scrollY: 0 } }))).toEqual(["la página no se corre de costado"]);
    expect(mal(bien({ corre: { costado: 0, abajo: 41, scrollY: 0 } }))).toEqual(["entra entera, sin bajar la página"]);
    expect(mal(bien({ afuera: ["Más"], tapados: ["Entrar con mi cuenta (lo tapa button)"], chicos: ["Más 30x30"], encimados: ["El juego que sigue y Prueba"], bajoOtro: ["Ana Rojas (lo tapa p#grab-estado)"], cortados: ["Sorprendeme"], salidos: ["Estás sin cuenta."] }))).toEqual([
      "nada que se toca queda fuera de la pantalla",
      "nada tapado se alcanza con el teclado",
      "nada que se toca está montado sobre otra cosa que se toca",
      "lo que se toca mide 44 px o más",
      "ningún texto se corta en el borde de la pantalla",
      "ningún texto queda tapado",
      "ningún botón corta su texto",
    ]);
    expect(mal(bien(), [{ texto: "Termo", da: 1.4, pide: 4.5, sombra: false }])).toEqual(["el texto se lee contra lo que tiene detrás"]);
  });

  it("encuentra la cuenta que falta, el lector que no se entera y el teclado perdido", () => {
    expect(mal(bien({ cuenta: null }))).toEqual(["la cuenta está en la cabecera"]);
    expect(mal(bien({ aviso: { dice: "La lista está cerrada", vivo: "polite" } }))).toEqual(["lo que cambió se le dice al lector de pantalla"]);
    expect(mal(bien({ foco: { quien: "button", seVe: false, dentro: true } }))).toEqual(["el teclado no queda en algo que no se ve"]);
    // Con la escena o una ventana encima, el teclado tiene que estar adentro. La cuenta queda atrás y no se mira.
    expect(mal(bien({ donde: "escena", cuenta: null }), [], { dice: DICE.numero })).toEqual(["el teclado está adentro de lo que se abrió"]);
    expect(mal(bien({ donde: "escena", cuenta: null, foco: { quien: "div.sala", seVe: true, dentro: true } }), [], { dice: DICE.numero })).toEqual([]);
  });

  it("lo que quedó en la mesa de respaldo no pasa por el mundo", () => {
    expect(mal(bien({ vivo: false }))).toEqual(["es la pantalla del mundo"]);
  });

  it("el contraste se mide contra los píxeles de atrás, y vale lo peor del dibujo", () => {
    // Cien por cuarenta: la mitad de la izquierda negra y la de la derecha casi blanca.
    const datos = new Uint8Array(100 * 40 * 4).fill(255);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 50; x++) datos.set([10, 10, 10, 255], (y * 100 + x) * 4);
    const foto = { ancho: 100, alto: 40, datos };
    const letra = (x: number, w: number): Texto => ({ texto: "Termo", color: [255, 255, 255], alfa: 1, grande: false, x, y: 10, w, h: 16, sombra: false });
    expect(textosQueNoSeLeen([letra(4, 40)], foto, 1)).toEqual([]);
    expect(textosQueNoSeLeen([letra(56, 40)], foto, 1).map((t) => [t.texto, t.da])).toEqual([["Termo", 1]]);
    // Un tercio de la palabra cae sobre lo claro: ahí se pierde.
    expect(textosQueNoSeLeen([letra(20, 45)], foto, 1)).toHaveLength(1);
    // En una foto al doble, la caja se busca al doble.
    expect(textosQueNoSeLeen([letra(2, 20)], foto, 2)).toEqual([]);
  });

  it("lo que la tecla tiene que decir es lo que la página escribe, en los dos idiomas", () => {
    for (const lang of ["es", "en"] as const) {
      const de = TEXTOS[lang];
      expect(de.traer).toMatch(DICE.vacia);
      expect(T[lang].navSortear).toMatch(DICE.lista);
      expect(de.sortearEntre.replace("{n}", "20")).toMatch(DICE.lista);
      expect(de.verElJuego).toMatch(DICE.numero);
      expect(de.elQueSigue.replace("{premio}", "Termo")).toMatch(DICE.sigue);
      expect(T[lang].againSin).toMatch(DICE.otro);
    }
  });

  it("la lista cerrada se lee del cuerpo de la página en el mundo, y de su sección en la de antes", () => {
    expect(SELLADA_JS).toContain("data-mundo-despues");
    expect(SELLADA_JS).toContain("sec-frozen");
  });

  it("cada auditor dice en su cabecera la orden exacta para la cara nueva", () => {
    for (const a of ["scripts/audit-flujo.mjs", "scripts/lib/auditoria-momento.mjs", "scripts/audit-palabras-a-la-vista.mjs"]) {
      const dice = readFileSync(a, "utf8");
      expect(dice, a).toContain("VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 pnpm build");
      expect(dice, a).toMatch(/node scripts\/audit-[\w-]+\.mjs --ficha mundo/);
    }
  });
});
