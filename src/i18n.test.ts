import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";
import { TEXTOS as TEXTOS_DEL_SHOW } from "./games/amigo-secreto/show";
import { nameList } from "./i18n";
import { setResultadoDeTurnos } from "./modos/turnos";
import { TEXTOS_SIN_COMISION } from "./comision-en-textos";
import { HAY_MODO_OFICIAL, TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";

/**
 * La regla del repositorio: toda cadena visible nueva va en español y en
 * inglés en el mismo cambio. El tipo del diccionario no lo exige ·tiene una
 * firma de índice·, así que una clave olvidada en un idioma compilaba y en
 * pantalla aparecía la clave cruda.
 */
describe("diccionario", () => {
  it("los dos idiomas tienen exactamente las mismas claves", () => {
    const soloEs = Object.keys(T.es).filter((k) => !(k in T.en));
    const soloEn = Object.keys(T.en).filter((k) => !(k in T.es));
    expect({ soloEs, soloEn }).toEqual({ soloEs: [], soloEn: [] });
  });

  it("cada clave es del mismo tipo en los dos idiomas", () => {
    const distintas = Object.keys(T.es).filter((k) => {
      const a = T.es[k];
      const b = T.en[k];
      return Array.isArray(a) !== Array.isArray(b) || typeof a !== typeof b;
    });
    expect(distintas).toEqual([]);
  });

  it("ninguna cadena queda vacía", () => {
    const vacias = (["es", "en"] as const).flatMap((l) =>
      Object.entries(T[l])
        .filter(([, v]) => (typeof v === "string" && !v.trim()) || (Array.isArray(v) && (v.length === 0 || v.some((x) => !x.trim()))))
        .map(([k]) => `${l}.${k}`),
    );
    expect(vacias).toEqual([]);
  });

  it("la cuenta de prueba se presenta como Invitado para no repetir el nombre del modo", () => {
    expect(T.es.cuentaViaPruebaC).toBe("Invitado");
    expect(T.en.cuentaViaPruebaC).toBe("Guest");
    expect(T.es.cuentaViaPruebaC).not.toBe(T.es.modeTest);
    expect(T.en.cuentaViaPruebaC).not.toBe(T.en.modeTest);
  });

  it("Sapo: con varios premios dice cuántas argollas van y que hay coronas, y el gajo de la ruleta sigue contando", () => {
    expect(T.es.cSapVan(3)).toBe("¡Van 3 argollas juntas!");
    expect(T.en.cSapVan(3)).toBe("3 rings at once!");
    expect(T.es.cSapTally(1, 2)).toBe("Premio 1 de 2");
    expect(T.en.cSapTally(1, 2)).toBe("Prize 1 of 2");
    for (const k of ["cSapAlmost", "cSapCoronadas", "cSapLlueva", "cSapLlueve", "cSapSalta", "cSapSeQueda", "cSapTrago"]) {
      expect(T.es[k], k).toBeTruthy();
      expect(T.en[k], k).toBeTruthy();
    }
  });

  it("Sapo: el relator nunca dice que alguien gana, porque el stand lo lee igual", () => {
    for (const l of ["es", "en"] as const) {
      const textos = Object.entries(T[l]).filter(([k]) => /^(cSap(?!Next|Tally)|cQual)/.test(k)).flatMap(([, v]) => (typeof v === "function" ? [String((v as (x: unknown) => string)("Ana")), String((v as (x: unknown) => string)(3))] : Array.isArray(v) ? v : [v as string]));
      expect(textos.length).toBeGreaterThan(20);
      for (const x of textos) expect(x).not.toMatch(/gana|win|prize|premio/i);
    }
  });

  it("la barra del sorteo dice número público, sin 'ronda' ni '#'", () => {
    // `${t("seed")} ${ronda}` arriba del estadio y en el rótulo del sorteo, y
    // `cWheelRound` en el motor anterior. "Ronda" es la palabra de drand, y "#"
    // ya es el número del sorteo en Mis sorteos ("Sorteo #12").
    for (const l of ["es", "en"] as const) {
      for (const k of ["seed", "cWheelRound"]) {
        const v = T[l][k] as string;
        expect(v).not.toMatch(/ronda|round|#/i);
        expect(v).toMatch(/número público|public number/i);
      }
    }
  });

  it("Trompo: el cierre nombra a quien gana sin repetir el GANA del cartel", () => {
    // El cartel de la corona dice "GANA" y el nombre; con "¡GANA X!" en la caja
    // de abajo la pantalla decía dos veces lo mismo (revisión visual, 21 de
    // octubre de 2026). Con dos premios tiene que nombrar a los dos: lo mira
    // audit-game.
    for (const l of ["es", "en"] as const) {
      for (let i = 0; i < 40; i++) {
        const uno = T[l].cTroWin("Lucía Flores"), dos = T[l].cTroWin("Ana y Beto", true);
        expect(uno).toContain("Lucía Flores");
        expect(dos).toContain("Ana y Beto");
        expect(uno + dos).not.toMatch(/\bganan?\b|\bwins?\b|\bwinners?\b/i);
      }
    }
  });

  it("Teleférico: la última estación dice lo mismo que el contador", () => {
    // Al llegar con tres o más arriba no puede decir "quedan dos"; con dos, sí.
    // Las variantes salen al azar: se prueban muchas veces.
    for (let i = 0; i < 60; i++) {
      for (const left of [3, 4, 20]) {
        expect(T.es.cTelLast(left)).not.toMatch(/dos/i);
        expect(T.en.cTelLast(left)).not.toMatch(/two/i);
      }
      expect(T.es.cTelLast(2)).toMatch(/QUEDAN DOS|Última estación/);
      expect(T.en.cTelLast(2)).toMatch(/TWO LEFT|Last station/);
      // Los que se bajan juntos se nombran todos, y los que no entran se cuentan.
      expect(T.es.cTelOffN(["Ana", "Iván"], 0)).toMatch(/Ana e Iván/);
      expect(T.en.cTelOffN(["Ana", "Bea", "Ciro"], 15)).toMatch(/Ana, Bea, Ciro and 15 more/);
      expect(T.es.cTelOffN(["Ana", "Bea", "Ciro"], 15)).toMatch(/Ana, Bea, Ciro y 15 más/);
    }
  });

  it("con modo Oficial, los modos se llaman Prueba y Oficial, sin nombres técnicos ni promesas de que algo no se borra", () => {
    // El diccionario con el modo Oficial puesto: son los textos que se ven cuando la lista oficial tiene contrato en la red real.
    const conModo = (l: "es" | "en"): Record<string, unknown> => ({ ...T[l], ...TEXTOS_MODO_OFICIAL[l] });
    expect(conModo("es").netTest).toBe("Prueba");
    expect(conModo("es").netMain).toBe("Oficial");
    expect(conModo("en").netTest).toBe("Test");
    expect(conModo("en").netMain).toBe("Live");
    for (const l of ["es", "en"] as const) {
      for (const k of ["netTest", "netMain", "netTestHint", "netMainHint", "modeOfficialBody", "modeTestBody", "firstOfficialBody", "acctNetTest", "acctNetMain", "wrongNetwork", "loginTestnet", "guestHint", "guestReady", "guestTestnetOnly", "cfDura3"] as const) {
        const v = conModo(l)[k] as string;
        expect(v, `${l}.${k}`).not.toMatch(/testnet|mainnet/i);
        expect(v, `${l}.${k}`).not.toMatch(/para siempre|no se borra|never deleted|forever/i);
      }
    }
  });

  it("con modo Oficial, Cómo funciona y Seguridad hablan de los dos modos y dicen que la red de prueba se borra cada tanto, sin fecha", () => {
    const conModo = (l: "es" | "en"): Record<string, unknown> => ({ ...T[l], ...TEXTOS_MODO_OFICIAL[l] });
    expect(conModo("es").cfDura3 as string).toContain("cada tanto");
    expect(conModo("en").cfDura3 as string).toContain("from time to time");
    expect(conModo("es").cfDura3 as string).not.toContain("16 de diciembre");
    expect(conModo("en").cfDura3 as string).not.toContain("December 16");
    expect(conModo("es").cfDura3 as string).toContain("modo Oficial");
    expect(conModo("en").cfDura3 as string).toContain("Live mode");
    expect(conModo("es").sgLimit3 as string).toContain("modo Prueba");
    expect(conModo("en").sgLimit3 as string).toContain("Test mode");
    expect(conModo("es").sgLimit3 as string).not.toContain("hoy el contrato está en testnet");
    expect(conModo("en").sgLimit3 as string).not.toContain("today the contract is on testnet");
  });

  // El día que la lista oficial tenga contrato en la red real, esta deja de correr y corre la de abajo: el diccionario lleva los del modo Oficial.
  it.runIf(!HAY_MODO_OFICIAL)("sin contrato en la red real, el diccionario dice lo que decía antes del modo Oficial", () => {
    // deployments.json trae mainnet en null: nada de "En el modo Prueba", que le haría pensar a quien lee que hay otro modo.
    expect(T.es.netTest).toBe("Modo prueba");
    expect(T.en.netTest).toBe("Test mode");
    expect(T.es.acctNetMain).toBe("Red principal");
    for (const l of ["es", "en"] as const) {
      for (const k of ["nextBody", "verifN3", "tmMore3"]) expect(T[l][k] as string, `${l}.${k}`).not.toMatch(/En el modo Prueba|In Test mode/);
    }
    expect(T.es.nextBody as string).toContain("Hoy el costo de la red lo paga Tinkazo y el sitio funciona en modo prueba");
    expect(T.es.verifN3 as string).toContain("Hoy Tinkazo funciona en modo prueba");
    expect(T.es.tmMore3 as string).toContain("Hoy funciona en modo prueba");
    expect(T.en.verifN3 as string).toContain("runs in test mode today");
  });

  it("los textos del modo Oficial pisan claves que ya existen y están en los dos idiomas", () => {
    expect(Object.keys(TEXTOS_MODO_OFICIAL.es).sort()).toEqual(Object.keys(TEXTOS_MODO_OFICIAL.en).sort());
    for (const l of ["es", "en"] as const) {
      for (const k of Object.keys(TEXTOS_MODO_OFICIAL[l])) {
        expect(typeof T[l][k], `${l}.${k} ya existe`).toBe("string");
        // Con contrato en la red real, el diccionario ya los lleva puestos: se mira abajo.
        if (!HAY_MODO_OFICIAL) expect(TEXTOS_MODO_OFICIAL[l][k], `${l}.${k} cambia`).not.toBe(T[l][k]);
      }
    }
  });

  it.runIf(HAY_MODO_OFICIAL)("con contrato en la red real, el diccionario lleva los textos del modo Oficial", () => {
    for (const l of ["es", "en"] as const) {
      for (const k of Object.keys(TEXTOS_MODO_OFICIAL[l])) {
        // Esta frase depende del modo activo, no solo de que Oficial exista. Tiene su prueba propia abajo.
        if (k === "cuentaPideGoogle") continue;
        // La ruleta y la respuesta de la portada anuncian la comisión solo con la comisión configurada: sin ella (como en
        // las pruebas) dicen la frase sin el cobro (comision-en-textos.ts, que tiene su prueba con la comisión puesta).
        const esperado = k === "rulF3B" || k === "faq3a" ? (TEXTOS_SIN_COMISION[l] as Record<string, string>)[k] : TEXTOS_MODO_OFICIAL[l][k];
        expect(T[l][k], `${l}.${k}`).toBe(esperado);
      }
    }
  });

  describe("con contrato en la red real", () => {
    afterEach(() => {
      vi.doUnmock("./stellar/deployments.json");
      vi.resetModules();
    });

    it("el diccionario lleva los nombres Prueba y Oficial, y las páginas de lectura hablan del modo Prueba", async () => {
      const real = (await import("./stellar/deployments.json")).default;
      vi.resetModules();
      vi.doMock("./stellar/deployments.json", () => ({
        default: { ...real, mainnet: { contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", rpcUrl: "https://rpc.example" } },
      }));
      const { T: conOficial } = await import("./i18n");
      expect(conOficial.es.netTest).toBe("Prueba");
      expect(conOficial.es.netMain).toBe("Oficial");
      expect(conOficial.en.netTest).toBe("Test");
      expect(conOficial.en.netMain).toBe("Live");
      expect(conOficial.es.nextBody as string).toContain("En el modo Prueba, guardá");
      expect(conOficial.en.tmMore3 as string).toContain("In Test mode, keep");
      expect(conOficial.es.loginTestnet).toBe("Prueba");
      expect(conOficial.es.cfDura3 as string).toContain("modo Oficial");
    });
  });

  describe("la puerta de Google en cada modo", () => {
    afterEach(() => {
      vi.doUnmock("./stellar/deployments.json");
      vi.resetModules();
      vi.unstubAllGlobals();
    });

    it("en Oficial pide dejar la cuenta lista y en Prueba conserva el texto de siempre, con el mismo contrato disponible", async () => {
      expect(TEXTOS_MODO_OFICIAL.es.cuentaPideGoogle).toBe("Para sortear con tu lista, entrá con Google y dejá tu cuenta lista.");
      expect(TEXTOS_MODO_OFICIAL.en.cuentaPideGoogle).toBe("To draw with your list, sign in with Google and get your account ready.");

      const real = (await import("./stellar/deployments.json")).default;
      const lista = {
        ...real,
        mainnet: { contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", rpcUrl: "https://rpc.example" },
      };
      vi.resetModules();
      vi.doMock("./stellar/deployments.json", () => ({ default: lista }));
      vi.stubGlobal("location", { search: "", hash: "" });
      const { T: enPrueba } = await import("./i18n");
      expect(enPrueba.es.cuentaPideGoogle).toBe("Para sortear con tu lista, entrá con Google: es gratis y tu cuenta se crea sola.");
      expect(enPrueba.en.cuentaPideGoogle).toBe("To draw with your list, sign in with Google: it's free and your account is created for you.");

      vi.resetModules();
      vi.stubGlobal("location", { search: "?red=oficial", hash: "#sortear" });
      const { T: enOficial } = await import("./i18n");
      expect(enOficial.es.cuentaPideGoogle).toBe(TEXTOS_MODO_OFICIAL.es.cuentaPideGoogle);
      expect(enOficial.en.cuentaPideGoogle).toBe(TEXTOS_MODO_OFICIAL.en.cuentaPideGoogle);
    });
  });

  it("en inglés ningún número se une con \"a\" (\"4 a 30\"): es la palabra del español, y en inglés se lee \"4 to 30\"", () => {
    const sueltas = Object.entries(T.en)
      .flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as const] : Array.isArray(v) ? v.map((x) => [k, x] as const) : []))
      .filter(([, v]) => /\d\s+a\s+\d/.test(v))
      .map(([k]) => k);
    expect(sueltas).toEqual([]);
  });

  it("los términos se aceptan al entrar, en una línea con su enlace, y dicen que es gratis y que no es para apuestas (docs/legal.md, medida 5)", () => {
    expect(T.es.entrarTerminos).toBe('Al entrar aceptás los <a href="/terminos.html">términos</a>.');
    expect(T.en.entrarTerminos).toBe('By signing in you accept the <a href="/terminos.html">terms</a>.');
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    // Está en los dos lugares por donde se entra: la portada y la ventana.
    expect(html).toContain(`<p class="hero-terminos" data-i-html="entrarTerminos">${T.es.entrarTerminos}</p>`);
    expect(readFileSync(new URL("./ui/wallet-ui.ts", import.meta.url), "utf8")).toContain('terminos.innerHTML = t("entrarTerminos");');
    // En la pantalla de trabajo no hay ninguna línea legal.
    expect(html).not.toContain('id="free-rule"');
    // Que participar es gratis lo dicen las bases. Que no es para entrada paga ni para apuestas, los términos, en los dos idiomas.
    expect(T.es.tmQ1B).toMatch(/entrada paga/i);
    expect(T.es.tmQ1B).toMatch(/apuestas/i);
    expect(`${String(T.en.tmQ1T)} ${String(T.en.tmQ1B)}`).toMatch(/paid/i);
    expect(`${String(T.en.tmQ1T)} ${String(T.en.tmQ1B)}`).toMatch(/gambling|betting|\bbets?\b/i);
  });

  it("el pliegue de la ficha se llama Más opciones: el premio, cuántos ganan y subir un archivo están afuera", () => {
    expect(T.es.masOpciones).toBe("Opciones");
    expect(T.en.masOpciones).toBe("Options");
  });

  it("Sapo: what gets thrown is a ring, never a chip or a token", () => {
    for (const l of ["es", "en"] as const) {
      const textos = Object.entries(T[l])
        .filter(([k]) => k.startsWith("cSap"))
        .flatMap(([, v]) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []));
      expect(textos.filter((x) => /ficha|token|chip/i.test(x))).toEqual([]);
    }
  });

  it("la caja de fondos en el modo oficial informa falta de saldo, no un intento fallido", () => {
    // El título no puede sonar a fallo: todavía no se intentó nada, la cuenta no tiene saldo para la comisión.
    expect(T.es.fundTitleMain).toMatch(/saldo/i);
    expect(T.es.fundTitleMain).not.toMatch(/no se pudo|falló|fallo/i);
    expect(T.en.fundTitleMain).toMatch(/balance/i);
    expect(T.en.fundTitleMain).not.toMatch(/couldn't|failed|failure/i);
    // Coherente con el cuerpo de la caja: habla de la comisión de la red.
    expect(T.es.fundTitleMain).toMatch(/comisión/i);
    expect(T.en.fundTitleMain).toMatch(/fee/i);
  });

  it("en los textos fijos, las comillas dobles quedan solo en el aviso de marca de Stellar, que es el texto legal aprobado", () => {
    // Un botón, una opción de otra aplicación o una palabra citada se nombran sin comillas (docs/marca.md). Fuera de
    // las etiquetas de HTML, que llevan las suyas en los atributos. Los textos que llevan adentro algo que pegó la
    // persona son funciones y no entran acá: el único con comillas es pegSueltas, que tiene su prueba abajo.
    const conComillas: string[] = [];
    for (const l of ["es", "en"] as const) {
      for (const [k, v] of Object.entries(T[l])) {
        const textos = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
        if (textos.some((x) => /["“”„]/.test(x.replace(/<[^>]+>/g, "")))) conComillas.push(`${l}.${k}`);
      }
    }
    expect(conComillas).toEqual(["en.tmStellarMarca"]);
  });

  it("en texto plano, un botón cuyo nombre es una frase se presenta como botón", () => {
    // Con Mostrar en grande seguido de una coma, el botón parecía el primero de una lista de cuatro.
    expect(T.es.sorEvU1B).toMatch(new RegExp(`^Tocá ${T.es.pantallaBtn} y el premio`));
    expect(T.en.sorEvU1B).toMatch(new RegExp(`^Tap ${T.en.pantallaBtn} and the prize`));
  });

  it("los avisos de una lista numerada se leen bien aunque lo pegado traiga números o dos puntos", () => {
    for (const l of ["es", "en"] as const) {
      const L = T[l];
      // La línea con su número adentro de la frase cortaba la oración en el punto del 1.
      const varias = L.pegNumeracion(6, "1. Ana Quispe", "Ana Quispe");
      expect(varias, l).toContain("Ana Quispe");
      expect(varias, l).not.toContain("1. Ana");
      expect(L.pegNumeracion(1, "1. Ana Quispe", "Ana Quispe"), l).not.toMatch(/Por ejemplo|For example/);
      // Lo que no tenía número suele ser el título del grupo, con sus dos puntos. Es lo único del diccionario que va
      // entre comillas dobles: así se ve dónde empieza y dónde termina lo que pegó la persona.
      expect(L.pegSueltas(1, "Lista del viernes:"), l).toContain("“Lista del viernes:”");
      expect(L.pegSueltas(3, "Lista del viernes:"), l).toContain("“Lista del viernes:”");
      expect(L.pegSueltas(3, "Lista del viernes:"), l).toMatch(/^3 /);
    }
  });

  it("términos y verificación: cada referencia apunta a lo que corresponde, igual en las dos lenguas", () => {
    // Sin la clave que va después del #, ni Tinkazo puede abrir la copia: es el resto del enlace, no lo de antes.
    expect(T.es.tmCortoB).toContain("Alcanza con lo que va antes del #, y sin el resto ni nosotros podemos abrirla.");
    expect(T.en.tmCortoB).toContain("The part before the # is enough, and without the rest not even we can open it.");
    // {id} es el número de este sorteo, no el de un contrato.
    expect(T.es.vTechContratoRetirado).toContain("y este sorteo es el {id}.");
    expect(T.en.vTechContratoRetirado).toContain("and this draw is {id}.");
  });

  it("términos en inglés: lo que guarda este navegador y lo que lleva el comprobante, como dice el español", () => {
    // Todo lo de esa lista vive en el almacenamiento del navegador, no en el equipo entero.
    expect(T.es.tmQ4B).toContain("En este navegador quedan tus preferencias");
    expect(T.en.tmQ4B).toContain("This browser keeps your preferences");
    // El comprobante es el receipt en el resto del inglés. La prueba es la que publica la ronda, otra cosa.
    expect(T.es.tmQ3C).toMatch(/^El comprobante lleva los nombres/);
    expect(T.en.tmQ3C).toMatch(/^The receipt carries the names/);
  });

  it("términos: la comisión la paga Tinkazo de su saldo, sin un fondo que se pueda leer como de otro", () => {
    expect(T.es.tmMore1).toContain("Para cuidar el saldo con que Tinkazo la paga, ese servicio anota");
    expect(T.en.tmMore1).toContain("To protect the balance Tinkazo pays it from, that service records");
    // También el diccionario de siempre, que el del modo Oficial tapa: si vuelve a quedar a la vista, dice lo mismo.
    const fuente = readFileSync(new URL("./i18n.ts", import.meta.url), "utf8");
    for (const nuevo of ["para cuidar el saldo con que Tinkazo la paga, cuenta", "to protect the balance Tinkazo pays it from, it counts"]) {
      expect(fuente.includes(nuevo), nuevo).toBe(true);
    }
    for (const viejo of ["el fondo que la paga", "the fund that pays it", "This device keeps", "The proof carries"]) {
      expect(fuente.includes(viejo), viejo).toBe(false);
    }
  });

});

describe("un premio por lugar", () => {
  it("el rótulo de cada lugar y el hueco existen en los dos idiomas, con sus reglas de escritura", () => {
    for (const l of ["es", "en"] as const) {
      expect(typeof T[l].prizeLugar).toBe("function");
      expect(typeof T[l].prizeLugarPh).toBe("string");
      expect(T[l].prizeLugar(1)).toMatch(/premio|prize/);
      expect(T[l].prizeLugar(2)).toMatch(/premio|prize/);
      expect(T[l].prizeLugarPh as string).not.toMatch(/[«»;·!¡]/);
    }
    // Los que nombra el issue: 1.er premio, 2.º premio.
    expect(T.es.prizeLugar(1)).toBe("1.er premio");
    expect(T.es.prizeLugar(2)).toBe("2.º premio");
    expect(T.en.prizeLugar(1)).toBe("1st prize");
    expect(T.en.prizeLugar(2)).toBe("2nd prize");
  });
});
describe("el modo espectador", () => {
  const CLAVES = [
    "espQrT", "espQrBoton", "espQrSub", "espVistaEspectador", "espLectura", "espProbar", "espSinNumero", "espTarda",
    "espNoCoincide", "espQrPreparando", "espQrFallo", "espEnlaceRoto", "espIrALaPagina", "espFinSiguiente",
    "espVerDeNuevo", "espHacerElTuyo", "espMiraLaSala",
    // Los premios de a uno (issue 627).
    "espFinFaltaUno", "espFinFaltan", "espFinFaltanSala", "espVerTodos",
  ];

  it("cuántos premios faltan lleva su hueco en los dos idiomas, y con el número puesto no queda ninguno", () => {
    for (const lang of ["es", "en"] as const) {
      const texto = T[lang].espFinFaltan as string;
      expect(texto, lang).toContain("{n}");
      expect(texto.replace("{n}", "2"), lang).not.toMatch(/[{}]/);
    }
    // El inglés, solo ASCII.
    for (const k of ["espFinFaltaUno", "espFinFaltan", "espFinFaltanSala", "espVerTodos"]) expect(T.en[k] as string, k).toMatch(/^[\x20-\x7e]+$/);
  });

  it("sus textos existen en los dos idiomas", () => {
    for (const k of CLAVES) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(typeof T.en[k], `en.${k}`).toBe("string");
      expect(T.es[k] as string).toBeTruthy();
      expect(T.en[k] as string).toBeTruthy();
    }
    // El botón de la pantalla del resultado se llama igual en los dos idiomas, sin anglicismos sueltos (ver el
    // TODO(merge-115) más abajo sobre el botón que origin/main había quitado).
    expect(T.es.espQrBoton).toBe("QR en vivo");
    expect(T.en.espQrBoton).toBe("Live QR");
  });

  it("sin comillas angulares, sin punto y coma y sin palabras técnicas", () => {
    for (const k of CLAVES) {
      for (const lang of ["es", "en"] as const) {
        const texto = T[lang][k] as string;
        expect(texto, `${lang}.${k}`).not.toMatch(/[«»;]/);
        expect(texto, `${lang}.${k}`).not.toMatch(/drand|beacon|hash|firma|signature|blockchain|Stellar|token|rifa|raffle|ticket|boleto|loter/i);
      }
    }
  });

  // TODO(merge-115): decisión de diseño por revisar: origin/main quitó el botón de espectador de la pantalla del
  // resultado (su prueba exigía `espQrBoton` undefined: la pantalla del resultado lleva un solo QR, el del
  // comprobante) y guido/final lo trae de vuelta como parte del modo espectador QR. En el árbol combinado
  // `pantalla.ts` usa el botón y la clave, así que quedó el lado de guido/final; si se prefiere el diseño de main,
  // quitar el botón en `pantalla.ts` y estas dos expectativas.
  it("el botón del espectador en la pantalla del resultado se llama igual en los dos idiomas, sin anglicismos sueltos", () => {
    expect(T.es.espQrBoton).toBe("QR en vivo");
    expect(T.en.espQrBoton).toBe("Live QR");
  });
});

/**
 * Todas las cadenas del modo Amigo secreto, en los dos idiomas: las claves del diccionario que empiezan con
 * amigo, espAmigo, espStickerAmigo, sigAmigo, gcAmigo, jgAmigo, gameAmigo o loreAmigo, más las de la lista que se
 * repite en ellas (sigRepetido), las de la página del enlace personal (confirmar*) y los subtítulos del show
 * (`TEXTOS` de src/games/amigo-secreto/show.ts). Las bases (amigoRules, amigoRulesPre) son funciones: se
 * llaman con unos datos de ejemplo.
 */
function textosDelModo(): { clave: string; lang: "es" | "en"; texto: string }[] {
  const propias = /^(amigo|espAmigo|espStickerAmigo|sigAmigo|gcAmigo|jgAmigo|gameAmigo|loreAmigo|confirmar)/;
  const sueltas = ["sigRepetido"];
  const ejemplo = {
    prize: "Amigo secreto", count: 18, winners: 18, verifyUrl: "https://tinkazo.vercel.app/verificar.html#x",
    listHash: "ab".repeat(32), sealedAt: "1 dic 2026, 10:00", round: 100, roundAt: "1 dic 2026, 10:05", raffleId: "7",
  };
  const salida: { clave: string; lang: "es" | "en"; texto: string }[] = [];
  for (const lang of ["es", "en"] as const) {
    for (const k of Object.keys(T[lang])) {
      if (!propias.test(k) && !sueltas.includes(k)) continue;
      const v = T[lang][k];
      if (typeof v === "string") salida.push({ clave: `${lang}.${k}`, lang, texto: v });
      else if (Array.isArray(v)) v.forEach((x, i) => salida.push({ clave: `${lang}.${k}[${i}]`, lang, texto: x }));
      else if (typeof v === "function") {
        const texto = (v as (p: typeof ejemplo) => string)(ejemplo);
        salida.push({ clave: `${lang}.${k}`, lang, texto });
      }
    }
    for (const [k, v] of Object.entries(TEXTOS_DEL_SHOW[lang])) salida.push({ clave: `${lang}.show.${k}`, lang, texto: v });
  }
  return salida;
}

describe("el amigo secreto (la mesa de sobres)", () => {
  const CLAVES = ["gameAmigo", "jgAmigoN", "jgAmigoB", "gcAmigo", "gcAmigoMany", "loreAmigoQ", "loreAmigoA"];

  it("sus textos existen en los dos idiomas", () => {
    for (const k of CLAVES) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(typeof T.en[k], `en.${k}`).toBe("string");
      expect((T.es[k] as string).trim(), `es.${k}`).not.toBe("");
      expect((T.en[k] as string).trim(), `en.${k}`).not.toBe("");
    }
  });

  it("ningún texto del modo habla de premio ni de prize, en los dos idiomas", () => {
    // El amigo secreto no tiene premio: es un intercambio de regalos y Tinkazo solo arma las parejas
    // (issue #132). Se recorren TODAS las cadenas del modo, no solo las tres que se reescribieron.
    for (const { clave, texto } of textosDelModo()) {
      expect(texto, clave).not.toMatch(/premio|prize/i);
    }
  });

  it("la descripción del juego no usa la palabra técnica del faro", () => {
    // La redacción de dónde sale la ronda no se fija acá: que `reparto()` use el orden de los ganadores
    // del sorteo lo prueba src/modos/amigo.test.ts.
    expect(String(T.es.jgAmigoB), "es.jgAmigoB").not.toMatch(/faro|protocolo/i);
    expect(String(T.en.jgAmigoB), "en.jgAmigoB").not.toMatch(/beacon|protocol/i);
  });

  it("la descripción del juego no promete un tope de personas que no es el de la red", () => {
    // El tope del modo sale de `topeDeGanadores` y la interfaz lo muestra cuando la lista lo pasa.
    expect(String(T.es.jgAmigoB), "es.jgAmigoB").not.toMatch(/hasta (doscientas|\d+)/i);
    expect(String(T.en.jgAmigoB), "en.jgAmigoB").not.toMatch(/up to (two hundred|\d+)/i);
  });

  it("la regla que lee la sala dice el juego, no la mesa del generador viejo", () => {
    // La prueba que el merge del 16 de noviembre se llevó puesta (1167dc1f), vuelta con las claves
    // que quedan (issue #132, S4): el texto no habla de la mesa de a ocho ni de la mesa final.
    expect(String(T.es.gcAmigo)).not.toMatch(/mesa de a ocho|mesa final/i);
    expect(String(T.en.gcAmigo)).not.toMatch(/table eight at a time|final table/i);
  });

  it("ningún texto del modo lleva rayas, punto y coma, punto medio ni comillas angulares, y el inglés va en ASCII", () => {
    for (const { clave, lang, texto } of textosDelModo()) {
      expect(texto, clave).not.toMatch(/[\u2014\u2013\u00b7\u00ab\u00bb;]/);
      if (lang === "en") expect(texto, clave).not.toMatch(/[^\x00-\x7F]/);
    }
  });

  it("la recorrida del modo encuentra las claves que usa la interfaz, en los dos idiomas", () => {
    // Si alguien renombra o suma claves del modo y la recorrida no las ve, el chequeo de arriba no cubre nada.
    const claves = new Set(textosDelModo().map((x) => x.clave));
    for (const k of [
      "jgAmigoB", "gcAmigo", "gcAmigoMany", "amigoHelp", "amigoRulesNote", "amigoRules", "amigoRulesPre",
      "espAmigoT", "espAmigoB", "espStickerAmigo", "sigAmigo", "sigRepetido", "confirmarNota", "show.ultimo",
    ]) {
      expect(claves.has(`es.${k}`), `es.${k}`).toBe(true);
      expect(claves.has(`en.${k}`), `en.${k}`).toBe(true);
    }
  });
});

describe("los juegos interactivos", () => {
  it("sus textos nuevos existen en los dos idiomas", () => {
    for (const k of [
      "jiLink", "jiT", "jiB", "jiAbrir", "jiQrSub", "jiCerrarLista", "jiListaCerrada", "jiSellar", "jiAnunciando", "jiPocos",
      "jiErrRonda", "jiResultadoT", "jiRondaEjemplo", "jiPRotulo", "jiPEstadoEntra", "jiPNombreEt", "jiPNombrePh", "jiPNombreBtn",
      "jiPListo", "jiPListaAria", "jiPCerrada", "jiPTarde", "jiPNoGano", "jiPGanadores", "jiPNoSePudo", "jiPFin",
      "jiPErrLlena", "jiPErrRed", "jiPErrOtro", "jiPNombreMalo", "jiPEjemplo", "jiPErrRepetido", "jiErrNoDisponible",
      "jiPMarcaEjemplo", "jiPNombreTope", "jiPNombreAcortado", "jiPNombrePesado",
    ]) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(typeof T.en[k], `en.${k}`).toBe("string");
      expect((T.es[k] as string).trim(), `es.${k}`).not.toBe("");
      expect((T.en[k] as string).trim(), `en.${k}`).not.toBe("");
    }
    // El resultado personal se llama como lo pidió quien lo pidió, y la honestidad también:
    // es una ronda de ejemplo, no se puede comprobar y no se promete lo que no es.
    expect(T.es.jiPTeToco).toMatch(/te tocó/i);
    expect(T.es.jiRondaEjemplo).toMatch(/no se puede comprobar/i);
    expect(T.en.jiRondaEjemplo).toMatch(/can't be verified/i);
    expect(T.es.jiPEjemplo).toMatch(/no queda comprobante/i);
    expect(T.en.jiPEjemplo).toMatch(/no receipt/i);
  });
});

/**
 * La decisión sobre cómo se identifica quien se anota (issue 87): para verse en
 * la sala de nombres y para comprobar un sorteo no hace falta nada, y solamente
 * el registro de equipos de un evento con cupón pide una cuenta. Todo texto que
 * dice que quien participa no necesita nada nombra esa excepción, en los dos
 * idiomas, y el HTML de la portada dice lo mismo que el diccionario.
 */
describe("la excepción del registro de equipos con cupón, donde se dice que no hace falta cuenta", () => {
  const indexHtml = readFileSync("index.html", "utf8");

  it("el paso 1 de la portada y la nota del sellado nombran la excepción, en los dos idiomas", () => {
    for (const k of ["s1b", "como2N"] as const) {
      expect(T.es[k], `es.${k}`).toMatch(/cupón/);
      expect(T.en[k], `en.${k}`).toMatch(/coupon/i);
    }
    expect(T.es.s1b, "es.s1b").toMatch(/comprobar/);
    expect(T.en.s1b, "en.s1b").toMatch(/check/i);
  });

  it("el paso 1 y las preguntas frecuentes nombran también la campaña de una empresa, en los dos idiomas", () => {
    for (const k of ["s1b", "faq2a"] as const) {
      expect(T.es[k], `es.${k}`).toMatch(/campaña de una empresa/);
      expect(T.en[k], `en.${k}`).toMatch(/company's campaign/);
      expect(T.es[k], `es.${k}`).toMatch(/Google/);
      expect(T.en[k], `en.${k}`).toMatch(/Google/);
    }
  });

  it("las bases del sorteo, antes de sellar, nombran la excepción en los dos idiomas", () => {
    const pre = { prize: "Termo", count: 18, winners: 1, verifyUrl: "https://tinkazo.app" };
    expect(T.es.rulesPre(pre), "es.rulesPre").toMatch(/cupones/);
    expect(T.en.rulesPre(pre), "en.rulesPre").toMatch(/coupons/i);
  });

  it("el HTML de la portada dice lo mismo que el diccionario en español", () => {
    for (const k of ["s1b", "como2N"] as const) {
      const enElHtml = indexHtml.match(new RegExp(`data-i="${k}">([^<]+)<`))?.[1];
      expect(enElHtml, k).toBe(T.es[k]);
    }
  });
});

describe("el modo Amigo secreto (issue #99)", () => {
  const CLAVES = [
    "amigoOption", "amigoTitulo", "amigoPrizeLabel", "amigoPrize",
    "amigoHelp", "amigoRulesNote", "amigoAvisoComprobante", "amigoPrivacidadPoca", "amigoResultadoT", "amigoResultadoNota",
    "amigoCopiar", "amigoAvisoComprobante", "amigoVerComprobante", "amigoMsgCab", "amigoMsgNombre",
    "amigoSinComprobante", "amigoEnlaceMsg", "espStickerAmigo", "espAmigoT", "espAmigoB", "amigoHistEnlaces",
    "amigoRepetido", "sigRepetido", "amigoSellarResumen", "sigAmigo",
  ];
  const CLAVES_CONFIRMAR = [
    "confirmarTitulo", "confirmarDesc", "confirmarT", "confirmarNota", "confirmarError", "confirmarErrorB", "confirmarIr",
  ];

  it("sus textos existen en español y en inglés", () => {
    for (const k of [...CLAVES, ...CLAVES_CONFIRMAR]) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(typeof T.en[k], `en.${k}`).toBe("string");
      expect(T.es[k] as string).toBeTruthy();
      expect(T.en[k] as string).toBeTruthy();
    }
  });

  it("ningún texto del modo usa las palabras de ganar ni de premio", () => {
    const prohibidas = /ganador|ganan?\b|gané|premio|pozo|suerte|winner|\bwins?\b|\bprize\b|rifa|lotería|raffle|lottery/i;
    for (const k of CLAVES) {
      for (const l of ["es", "en"] as const) {
        expect(T[l][k] as string, `${l}.${k}`).not.toMatch(prohibidas);
      }
    }
  });

  it("la línea de privacidad dice lo que se decidió, y con 2 o 3 personas que no hay secreto", () => {
    // Al elegir el modo, que quien organiza ve el reparto. Al mandar los enlaces, que se puede calcular.
    expect(T.es.amigoHelp).toMatch(/vos ves el reparto/i);
    expect(T.en.amigoHelp).toMatch(/you see all the pairs/i);
    expect(T.es.amigoAvisoComprobante).toMatch(/calcular/i);
    expect(T.en.amigoAvisoComprobante).toMatch(/work (it )?out|calculate|figure out/i);
    expect(T.es.amigoPrivacidadPoca).toMatch(/no hay secreto/i);
    expect(T.en.amigoPrivacidadPoca).toMatch(/no secret|not a secret/i);
  });

  it("lo que se copia con Copiar enlace lleva el enlace, en los dos idiomas", () => {
    expect(T.es.amigoEnlaceMsg).toContain("{enlace}");
    expect(T.en.amigoEnlaceMsg).toContain("{enlace}");
  });

  it("el aviso del comprobante pide compartirlo después del intercambio", () => {
    expect(T.es.amigoAvisoComprobante).toMatch(/después del intercambio/i);
    expect(T.en.amigoAvisoComprobante).toMatch(/after the (gift )?exchange/i);
  });

  it("la página del enlace personal pide guardar el secreto", () => {
    expect(T.es.confirmarNota).toMatch(/secreto/i);
    expect(T.en.confirmarNota).toMatch(/secret/i);
  });

  it("la línea del enlace personal lleva el nombre de quien abre, en los dos idiomas", () => {
    expect(T.es.confirmarT).toContain("{nombre}");
    expect(T.en.confirmarT).toContain("{nombre}");
  });

  it("la página del enlace personal ya no dice el número del sello ni repite para quién es", () => {
    for (const k of ["confirmarPara", "confirmarSorteo", "confirmarSello"]) {
      expect(T.es[k], `es.${k}`).toBeUndefined();
      expect(T.en[k], `en.${k}`).toBeUndefined();
    }
  });
});

/**
 * El relato del cartel del final (`cWin`, por donde pasan todos los juegos) y
 * la lista del cartel (`stage-cartel.ts`) tienen que contar lo mismo (S5 del
 * issue 118). En un sorteo de premios los dos cortan en tres: el relato dice
 * los tres primeros y «y N más», con el mismo N que el renglón del cartel. En
 * un orden de turnos el relato no nombra a nadie, así que no puede contradecir
 * un cartel que ahora lista hasta ocho.
 */
describe("el relato no contradice al cartel del final", () => {
  it("en un orden de turnos el relato no nombra a nadie, en ningún idioma", () => {
    // El import es estático: con `vi.resetModules()` en el archivo, un import dinámico traería otra copia del módulo.
    setResultadoDeTurnos(true);
    try {
      expect(T.es.cWin("Ana, Beto, César y 5 más", true)).toBe("¡El orden quedó listo!");
      expect(T.en.cWin("Ana, Beto, César and 5 more", true)).toBe("The order is set!");
    } finally {
      setResultadoDeTurnos(false);
    }
  });

  it("en un sorteo de premios el relato dice los tres primeros y el mismo «N más» que lista el cartel", () => {
    expect(nameList(["Ana", "Beto", "César"], 2)).toBe("Ana, Beto, César y 2 más");
    expect(T.es.cWin("Ana, Beto, César y 2 más", true)).toMatch(/Ana, Beto, César y 2 más/);
    expect(T.en.cWin("Ana, Beto, César and 2 more", true)).toMatch(/Ana, Beto, César and 2 more/);
  });
});

describe("Siguiente premio de a un lugar (issue #102)", () => {
  it("los textos nuevos existen en los dos idiomas", () => {
    expect(T.es.lugarDe(2, 5)).toBe("Lugar 2 de 5");
    expect(T.en.lugarDe(2, 5)).toBe("Place 2 of 5");
    expect(T.es.lugaresFijos).toContain("ya están decididos");
    expect(T.en.lugaresFijos).toContain("already decided");
    expect(T.es.fijosAlNacer).toContain("todos los lugares de una vez");
    expect(T.en.fijosAlNacer).toContain("every place at once");
    expect(T.es.againLugarBoton).toBe("Siguiente premio");
    expect(T.en.againLugarBoton).toBe("Next prize");
    expect(T.es.againLugar(2, 3)).toContain("lugar 2 de 3");
    expect(T.en.againLugar(2, 3)).toContain("Place 2 of 3");
  });

  it("el resumen antes de sellar dice la verdad solo cuando el sello trae varios lugares", () => {
    expect(T.es.sellarResumen(10, 1, "Termo", 10)).not.toContain("El número elige todos los lugares");
    expect(T.es.sellarResumen(10, 3, "Termo", 10)).toContain("El número elige todos los lugares de una vez");
    expect(T.en.sellarResumen(10, 1, "Termo", 10)).not.toContain("picks every place");
    expect(T.en.sellarResumen(10, 3, "Termo", 10)).toContain("The number picks every place at once");
  });
});

describe("el video de la portada", () => {
  const carpeta = join(import.meta.dirname, "..", "public", "videos");

  /** La duración real del mp4, leída de la caja mvhd del encabezado. */
  const duracionDelVideo = (): number => {
    const buf = readFileSync(join(carpeta, "llamita-explica.mp4"));
    const marca = buf.indexOf("mvhd");
    if (marca < 0) throw new Error("el mp4 no tiene caja mvhd");
    // versión y banderas (4) + creación y modificación (4 u 8 cada una) + escala y duración
    const version = buf[marca + 4];
    const escala = version === 1 ? buf.readUInt32BE(marca + 24) : buf.readUInt32BE(marca + 16);
    const duracion = version === 1 ? Number(buf.readBigUInt64BE(marca + 28)) : buf.readUInt32BE(marca + 20);
    return duracion / escala;
  };

  // Separadores que la casa no usa en textos visibles (punto medio incluido,
  // el defecto del video viejo de la portada).
  const prohibido = /[·•—–―→←↑↓⇒⟶➜]/;

  it("la leyenda dice la duración real del video, en los dos idiomas", () => {
    const segundos = Math.round(duracionDelVideo());
    for (const [l, patron] of [
      ["es", /(\d+) segundos?/],
      ["en", /(\d+) seconds?/],
    ] as const) {
      const dicho = (T[l].confVideo as string).match(patron)?.[1];
      expect(dicho, `confVideo en ${l}`).toBe(String(segundos));
    }
  });

  it("la leyenda no usa separadores raros", () => {
    for (const l of ["es", "en"] as const) expect(T[l].confVideo as string).not.toMatch(prohibido);
  });

  it("las dos pistas de subtítulos existen y cubren el video entero", () => {
    const segundos = duracionDelVideo();
    for (const idioma of ["es", "en"] as const) {
      const pista = readFileSync(join(carpeta, `llamita-explica.${idioma}.vtt`), "utf8");
      expect(pista.trim().split(/\r?\n/)[0]).toBe("WEBVTT");
      expect(pista, `pista ${idioma}`).not.toMatch(prohibido);
      // El video no dice cuántos juegos hay: el selector cambia y el video no (issue 426).
      expect(pista, `pista ${idioma}`).not.toMatch(/\b(?:diez|ten|\d+) (?:juegos|games)\b/i);
      const finales = [...pista.matchAll(/--> (\d+):(\d+):(\d+)\.(\d+)/g)].map(
        (m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(`0.${m[4]}`),
      );
      expect(finales.length, `frases de la pista ${idioma}`).toBeGreaterThan(5);
      const ultima = finales[finales.length - 1] ?? Number.NaN;
      expect(
        Math.abs(ultima - segundos),
        `la pista ${idioma} llega hasta el final del video`,
      ).toBeLessThan(1.5);
    }
  });
});

describe("la presentación durante la cuenta (issue #78)", () => {
  it("las claves de presentar a los de la lista sellada existen en los dos idiomas y no adelantan el resultado", () => {
    for (const l of ["es", "en"] as const) {
      // El titular habla de quiénes participan: ninguna pista del ganador.
      expect(T[l].espTeaserT).toBeTruthy();
      expect(T[l].espTeaserT).not.toMatch(/ganador|ganado|gana\b|winner/gi);
      // El lugar de cada persona en la lista sellada ("1 de 3"), con su palabra en cada idioma.
      expect(T[l].espTeaserDe(1, 3)).toBe(l === "es" ? "1 de 3" : "1 of 3");
    }
  });
});

describe("lo que dice la página de juegos del tope del sapo", () => {
  it("dice el mismo tope que el selector y el HTML dice lo mismo que el diccionario", async () => {
    const { RANGOS } = await import("./ui/recomendar");
    expect(RANGOS.sapo?.maximo).toBe(40);
    expect(T.es.jgSapoB).toMatch(/Hasta cuarenta, con hasta doce ganadores/);
    expect(T.en.jgSapoB).toMatch(/Up to forty, with up to twelve winners/);
    expect(T.es.jgSapoB).not.toMatch(/doscientas/);
    expect(T.en.jgSapoB).not.toMatch(/two hundred/);
    const enElHtml = readFileSync("juegos.html", "utf8").match(/data-i="jgSapoB">([^<]+)</)?.[1];
    expect(enElHtml).toBe(T.es.jgSapoB);
  });
});
