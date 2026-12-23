// @vitest-environment jsdom
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  AIRE_BORDE_CELULAR_PX,
  AIRE_MINIMO_PX,
  ANCHO_NOMBRE_LARGO_PX,
  CONSULTA_NOMBRE_LARGO,
  ANCHOS_CABECERA,
  ANCHOS_CELULAR,
  ANCHOS_CELULAR_SIN_FILA,
  AGRANDAR_LETRA,
  ENTRADAS_ESCRITORIO,
  ESCALAS_LETRA_SISTEMA,
  FORZAR_LETRA_ANCHA,
  LETRA_ANCHA,
  LETRA_MONO_ANCHA,
  MARGEN_FILA_PX,
  PAGINA_DE_LECTURA,
  PREPARACIONES_DE_LETRA,
  SESION_GUARDADA_JS,
  SONDA_EMPRESAS_EN_MAS,
  SONDA_FILA_CABECERA,
  SONDA_FILA_CELULAR,
  SONDA_LISTA_MAS,
  SONDA_CABECERA_NUEVA,
  evaluarCabeceraNueva,
  RELLENO_LISTA_MAS_PX,
  agrandarLetra,
  cuentaAbiertaJs,
  evaluarEmpresasEnMas,
  evaluarFilaCabecera,
  evaluarFilaCelular,
  evaluarListaMas,
} from "./cabecera-fila.mjs";

const caja = (arriba, abajo, izquierda, derecha) => ({ arriba, abajo, izquierda, derecha });
/** Lo que la página le da a la sonda: el documento y la consulta de ancho, que acá se resuelve con el ancho del documento. */
const contextoDeLaSonda = (documento) => ({
  document: documento,
  matchMedia: (consulta) => ({ matches: consulta === "(min-width: 1440px)" && documento.documentElement.clientWidth >= 1440 }),
});
/** Una cabecera de una sola fila: el logo a la izquierda, los enlaces en el medio y el grupo a la derecha. */
const enUnaFila = (extra = {}) => {
  const medida = {
    logo: caja(20, 68, 20, 140),
    ultimoEnlace: caja(22, 66, 700, 860),
    ultimoTexto: "Empresas",
    entradas: 5,
    empresas: "corto",
    lado: caja(20, 68, 900, 1081),
    marca: true,
    ladoTexto: "es en Oficial Entrar",
    ancho: 1101,
    ...extra,
  };
  // Salvo que la prueba lo diga, la consulta de la hoja da lo mismo que el ancho medido.
  return { largoPorCss: medida.ancho >= 1440, ...medida };
};

describe("la cabecera de escritorio en una sola fila", () => {
  it("mira los cuatro saltos de la cabecera: 1101, 1200, 1280 y 1440 px", () => {
    // 1101 es el más angosto de la fila de una línea, 1200 y 1280 son donde el chip de la cuenta abierta gana el nombre y las
    // ocho letras más, y 1440 es donde el enlace vuelve a decir Para empresas y el chip, la frase entera.
    expect(ANCHOS_CABECERA).toEqual([1101, 1200, 1280, 1440]);
  });

  it("las constantes: cinco entradas y el nombre largo desde 1440 px", () => {
    expect(ENTRADAS_ESCRITORIO).toBe(5);
    expect(ANCHO_NOMBRE_LARGO_PX).toBe(1440);
    // La consulta del nombre largo es la de la hoja de estilos: la sonda pregunta por esa misma consulta.
    expect(CONSULTA_NOMBRE_LARGO).toBe("(min-width: 1440px)");
  });

  it("pasa cuando el grupo de la derecha está en la fila del logo y no lo pisa la fila de enlaces", () => {
    const r = evaluarFilaCabecera(enUnaFila());
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("40 px de aire");
  });

  it("falla con un mensaje claro cuando el grupo cae a una segunda fila, debajo del logo y a la izquierda", () => {
    const caido = enUnaFila({ lado: caja(76, 124, 20, 201) });
    const r = evaluarFilaCabecera(caido);
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/cayó a otra fila/);
    expect(r.detalle).toContain("56 px debajo del logo");
    expect(r.detalle).toContain("1101 px de ancho");
  });

  it("la diferencia de pocos píxeles todavía es la misma fila, y la que pasa del margen no", () => {
    const base = enUnaFila();
    const corrido = (dy) => enUnaFila({ lado: caja(base.lado.arriba + dy, base.lado.abajo + dy, 900, 1081) });
    expect(evaluarFilaCabecera(corrido(MARGEN_FILA_PX)).ok).toBe(true);
    expect(evaluarFilaCabecera(corrido(-MARGEN_FILA_PX)).ok).toBe(true);
    expect(evaluarFilaCabecera(corrido(MARGEN_FILA_PX + 1)).ok).toBe(false);
    expect(evaluarFilaCabecera(corrido(-(MARGEN_FILA_PX + 1))).detalle).toContain("arriba del logo");
  });

  it("falla cuando el último enlace llega a pisar al grupo de la derecha, aunque sigan en la misma fila", () => {
    const r = evaluarFilaCabecera(enUnaFila({ ultimoEnlace: caja(22, 66, 800, 930) }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/pisa 30 px/);
    expect(r.detalle).toContain("Empresas");
  });

  it("falla si el aire hasta el grupo de la derecha es menor al mínimo, aunque la fila entre", () => {
    const justo = enUnaFila({ ultimoEnlace: caja(22, 66, 700, 900 - AIRE_MINIMO_PX) });
    expect(evaluarFilaCabecera(justo).ok).toBe(true);
    const corto = enUnaFila({ ultimoEnlace: caja(22, 66, 700, 900 - AIRE_MINIMO_PX + 1) });
    const r = evaluarFilaCabecera(corto);
    expect(r.ok).toBe(false);
    expect(r.detalle).toContain(`${AIRE_MINIMO_PX - 1} px de aire`);
    expect(r.detalle).toContain(`mínimo es de ${AIRE_MINIMO_PX} px`);
    expect(r.detalle).toContain("letra ancha");
  });

  it("la letra ancha se pone con prioridad en la cabecera: la monoespaciada con una ancha monoespaciada y el resto con una ancha", () => {
    const pone = [];
    const el = (fuente) => ({ _f: fuente, style: { setProperty: (k, v, prio) => pone.push([fuente, k, v, prio]) } });
    const lista = [el("system-ui, -apple-system, 'Segoe UI', sans-serif"), el("ui-monospace, Consolas, monospace"), el("Consolas")];
    const documento = { querySelectorAll: (s) => (s === "header, header *" ? lista : []) };
    const getComputedStyle = (e) => ({ fontFamily: e._f });
    const cuantos = vm.runInNewContext(FORZAR_LETRA_ANCHA, { document: documento, getComputedStyle });
    expect(cuantos).toBe(3);
    expect(pone).toEqual([
      [lista[0]._f, "font-family", LETRA_ANCHA, "important"],
      [lista[1]._f, "font-family", LETRA_MONO_ANCHA, "important"],
      [lista[2]._f, "font-family", LETRA_MONO_ANCHA, "important"],
    ]);
    expect(LETRA_ANCHA).toMatch(/Verdana/);
    expect(LETRA_MONO_ANCHA).toMatch(/Courier New/);
  });

  it("falla, y lo dice, si no encuentra el logo o el grupo: no pasa a ciegas", () => {
    expect(evaluarFilaCabecera(enUnaFila({ lado: null })).ok).toBe(false);
    expect(evaluarFilaCabecera(enUnaFila({ logo: null })).detalle).toMatch(/\.header-lado/);
    expect(evaluarFilaCabecera(null).ok).toBe(false);
  });

  it("falla si la marca del modo no está: sin ella no se midió el caso más ancho", () => {
    const r = evaluarFilaCabecera(enUnaFila({ marca: false }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/modo Oficial/);
  });

  it("falla si la fila lleva cuatro entradas: falta la de las empresas", () => {
    const r = evaluarFilaCabecera(enUnaFila({ entradas: 4 }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toContain("4 entradas");
    expect(r.detalle).toContain("debería llevar 5");
  });

  it("falla si la fila lleva seis entradas", () => {
    expect(evaluarFilaCabecera(enUnaFila({ entradas: 6 })).ok).toBe(false);
  });

  it("falla si el enlace de las empresas no está", () => {
    for (const empresas of ["ausente", undefined]) {
      const r = evaluarFilaCabecera(enUnaFila({ empresas }));
      expect(r.ok).toBe(false);
      expect(r.detalle).toContain("no se midió el nombre");
    }
  });

  it("con 1101 px pide el nombre corto", () => {
    const r = evaluarFilaCabecera(enUnaFila({ empresas: "largo" }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toContain('"largo"');
    expect(r.detalle).toContain("1101 px");
  });

  it("con 1440 px pide el nombre largo", () => {
    expect(evaluarFilaCabecera(enUnaFila({ ancho: 1440, empresas: "largo" })).ok).toBe(true);
    expect(evaluarFilaCabecera(enUnaFila({ ancho: 1440, empresas: "corto" })).ok).toBe(false);
  });

  it("con 1439 px todavía pide el corto", () => {
    expect(evaluarFilaCabecera(enUnaFila({ ancho: 1439, empresas: "corto" })).ok).toBe(true);
    expect(evaluarFilaCabecera(enUnaFila({ ancho: 1439, empresas: "largo" })).ok).toBe(false);
  });

  it("el nombre que se espera sale de la consulta de la hoja y no del ancho medido sin la barra de desplazamiento", () => {
    // Con la barra de desplazamiento el ancho medido es menor que 1440 y la ventana ya los cumple: la consulta dice que sí.
    expect(evaluarFilaCabecera(enUnaFila({ ancho: 1425, largoPorCss: true, empresas: "largo" })).ok).toBe(true);
    expect(evaluarFilaCabecera(enUnaFila({ ancho: 1425, largoPorCss: true, empresas: "corto" })).ok).toBe(false);
  });

  it("falla si se ven los dos nombres o ninguno", () => {
    expect(evaluarFilaCabecera(enUnaFila({ empresas: "los dos" })).ok).toBe(false);
    expect(evaluarFilaCabecera(enUnaFila({ empresas: "ninguno" })).ok).toBe(false);
  });

  it("la cuenta abierta reemplaza al chip de Entrar por el de adentro, con un nombre de pila largo y la frase de la vía en cada idioma", () => {
    for (const [idioma, via, corta] of [["es", "Entraste con Google", "Google"], ["en", "Signed in with Google", "Google"]]) {
      document.body.innerHTML = '<div class="auth" id="wallet-box"><button class="cuenta-chip fuera mini" data-estado="fuera"><span class="cc-t">Entrar</span></button></div>';
      expect((0, eval)(cuentaAbiertaJs(idioma))).toBe(true);
      const chip = document.querySelector("#wallet-box .cuenta-chip");
      expect(document.querySelectorAll("#wallet-box .cuenta-chip")).toHaveLength(1);
      expect(chip.dataset.estado).toBe("dentro");
      expect(chip.classList.contains("hello")).toBe(true);
      expect(chip.querySelector(".cc-nombre")?.textContent).toBe("Maximiliano");
      expect(chip.querySelector(".cc-via-l")?.textContent).toBe(via);
      expect(chip.querySelector(".cc-via-c")?.textContent).toBe(corta);
      expect(chip.querySelector(".hello-face")).not.toBeNull();
      expect(chip.querySelector(".cc-ok")).not.toBeNull();
    }
  });

  it("la cuenta abierta avisa con falso si no hay dónde ponerla, y no inventa el contenedor", () => {
    document.body.innerHTML = "<div></div>";
    expect((0, eval)(cuentaAbiertaJs("es"))).toBe(false);
    expect(document.querySelector("#wallet-box")).toBeNull();
  });

  it("la sonda fuerza las campañas abiertas y devuelve las cajas que la evaluación necesita", () => {
    const el = (r, texto = "", visible = true) => ({
      getBoundingClientRect: () => ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }),
      getClientRects: () => (visible ? [1] : []),
      textContent: texto,
    });
    const atributos = {};
    const documento = {
      documentElement: { setAttribute: (k, v) => (atributos[k] = v), clientWidth: 1101 },
      querySelector: (s) =>
        s === "header .auth .netbadge" ? el([30, 58, 800, 880], "Oficial")
        : s === "header .wordmark" ? el([20, 68, 20, 140])
        : s === "header .header-lado" ? el([20, 68, 900, 1081], " es en Oficial ")
        : s === "header .topnav .nav-emp-l" ? el([22, 66, 600, 700], "Para empresas", false)
        : s === "header .topnav .nav-emp-c" ? el([22, 66, 700, 760], "Empresas", true)
        : null,
      querySelectorAll: () => [
        el([22, 66, 300, 400], "Sortear"),
        el([22, 66, 410, 500], "Mis sorteos"),
        el([22, 66, 510, 570], "Juegos"),
        el([22, 66, 580, 690], "Cómo funciona"),
        el([22, 66, 700, 860], " Empresas "),
      ],
    };
    const medido = JSON.parse(vm.runInNewContext(SONDA_FILA_CABECERA, contextoDeLaSonda(documento)));
    expect(atributos["data-campanas"]).toBe("1");
    expect(medido.entradas).toBe(5);
    expect(medido.empresas).toBe("corto");
    expect(medido.ultimoTexto).toBe("Empresas");
    expect(medido.ancho).toBe(1101);
    expect(medido.largoPorCss).toBe(false);
    expect(medido.marca).toBe(true);
    expect(evaluarFilaCabecera(medido).ok).toBe(true);
  });

  it("la sonda dice ausente si faltan los dos nombres de Empresas", () => {
    const el = (r, texto = "", visible = true) => ({
      getBoundingClientRect: () => ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }),
      getClientRects: () => (visible ? [1] : []),
      textContent: texto,
    });
    const atributos = {};
    const documento = {
      documentElement: { setAttribute: (k, v) => (atributos[k] = v), clientWidth: 1101 },
      querySelector: (s) =>
        s === "header .auth .netbadge" ? el([30, 58, 800, 880], "Oficial")
        : s === "header .wordmark" ? el([20, 68, 20, 140])
        : s === "header .header-lado" ? el([20, 68, 900, 1081], " es en Oficial ")
        : null,
      querySelectorAll: () => [
        el([22, 66, 300, 400], "Sortear"),
        el([22, 66, 410, 500], "Mis sorteos"),
        el([22, 66, 510, 570], "Juegos"),
        el([22, 66, 580, 690], "Cómo funciona"),
        el([22, 66, 700, 860], " Empresas "),
      ],
    };
    const medido = JSON.parse(vm.runInNewContext(SONDA_FILA_CABECERA, contextoDeLaSonda(documento)));
    expect(medido.empresas).toBe("ausente");
    expect(evaluarFilaCabecera(medido).ok).toBe(false);
  });
});

/** Una cabecera de página de lectura en una fila: sin la marca del modo, que esas páginas no tienen, y con .pg-lado a la derecha. */
const deLectura = (extra = {}) => enUnaFila({ lectura: true, marca: false, ladoTexto: "es en Mi cuenta Google", ...extra });

describe("la cabecera de una página de lectura en una sola fila (issue 309)", () => {
  it("mide juegos.html: sus botones de idioma son los más grandes de las páginas de lectura", () => {
    expect(PAGINA_DE_LECTURA).toBe("juegos.html");
  });

  it("pasa sin la marca del modo, que las páginas de lectura no tienen, y lo dice como idioma y cuenta", () => {
    const r = evaluarFilaCabecera(deLectura());
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("40 px de aire");
    // En la portada la marca sigue siendo obligatoria.
    expect(evaluarFilaCabecera(enUnaFila({ marca: false })).ok).toBe(false);
  });

  it("falla igual que la portada si el grupo cae a otra fila, si le falta aire o si la fila no lleva las cinco entradas", () => {
    const caido = evaluarFilaCabecera(deLectura({ lado: caja(76, 124, 20, 201) }));
    expect(caido.ok).toBe(false);
    expect(caido.detalle).toContain("(idioma y cuenta)");
    expect(caido.detalle).toMatch(/cayó a otra fila/);
    expect(evaluarFilaCabecera(deLectura({ ultimoEnlace: caja(22, 66, 700, 900 - AIRE_MINIMO_PX + 1) })).ok).toBe(false);
    expect(evaluarFilaCabecera(deLectura({ entradas: 4 })).detalle).toContain("debería llevar 5");
    expect(evaluarFilaCabecera(deLectura({ empresas: "ausente" })).detalle).toContain("no se midió el nombre");
    expect(evaluarFilaCabecera(deLectura({ ancho: 1440, empresas: "corto" })).ok).toBe(false);
  });

  it("la sonda toma .pg-lado como el grupo de la derecha y marca la medida como de una página de lectura", () => {
    const el = (r, texto = "", visible = true) => ({
      getBoundingClientRect: () => ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }),
      getClientRects: () => (visible ? [1] : []),
      textContent: texto,
    });
    const atributos = {};
    const documento = {
      documentElement: { setAttribute: (k, v) => (atributos[k] = v), clientWidth: 1280 },
      querySelector: (s) =>
        s === "header .wordmark" ? el([20, 68, 20, 140])
        : s === "header .pg-lado" ? el([20, 68, 1000, 1260], " es en Mi cuenta Google ")
        : s === "header .topnav .nav-emp-l" ? el([22, 66, 600, 700], "Para empresas", false)
        : s === "header .topnav .nav-emp-c" ? el([22, 66, 700, 790], "Empresas", true)
        : null,
      querySelectorAll: () => [
        el([22, 66, 300, 400], "Sortear"),
        el([22, 66, 410, 500], "Mis sorteos"),
        el([22, 66, 510, 570], "Juegos"),
        el([22, 66, 580, 690], "Cómo funciona"),
        el([22, 66, 700, 790], " Empresas "),
      ],
    };
    const medido = JSON.parse(vm.runInNewContext(SONDA_FILA_CABECERA, contextoDeLaSonda(documento)));
    expect(atributos["data-campanas"]).toBe("1");
    expect(medido.lectura).toBe(true);
    expect(medido.marca).toBe(false);
    expect(medido.lado).toEqual(caja(20, 68, 1000, 1260));
    expect(medido.ladoTexto).toBe("es en Mi cuenta Google");
    const r = evaluarFilaCabecera(medido);
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("210 px de aire");
  });

  it("en la portada la sonda sigue tomando .header-lado, aunque la página tuviera también un .pg-lado", () => {
    const el = (r) => ({ getBoundingClientRect: () => ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }), getClientRects: () => [1], textContent: "" });
    const documento = {
      documentElement: { setAttribute: () => undefined, clientWidth: 1101 },
      querySelector: (s) =>
        s === "header .header-lado" ? el([20, 68, 900, 1081])
        : s === "header .pg-lado" ? el([90, 120, 20, 200])
        : s === "header .wordmark" ? el([20, 68, 20, 140])
        : null,
      querySelectorAll: () => [],
    };
    const medido = JSON.parse(vm.runInNewContext(SONDA_FILA_CABECERA, contextoDeLaSonda(documento)));
    expect(medido.lectura).toBe(false);
    expect(medido.lado).toEqual(caja(20, 68, 900, 1081));
  });

  it("la sesión guardada es la de Google en la red de prueba: Mi cuenta · Google, el chip más ancho de esas páginas", () => {
    const guardado = {};
    const localStorage = { setItem: (k, v) => (guardado[k] = v) };
    vm.runInNewContext(SESION_GUARDADA_JS, { localStorage });
    expect(guardado).toEqual({ "tinkazo.session.kind.testnet": "google", "tinkazo.pollar.intent": "google" });
    // Sin almacenamiento no se cae: la página se abre igual, con Entrar, y el auditor lo dice.
    expect(() => vm.runInNewContext(SESION_GUARDADA_JS, { localStorage: { setItem: () => { throw new Error("sin lugar"); } } })).not.toThrow();
  });
});

/** Por debajo de 412 px, con Más abierto: Empresas fuera de la fila y adentro de la lista, con su nombre corto. */
const empresasEnMas = (extra = {}) => ({
  ancho: 390,
  scrollAncho: 390,
  enFila: false,
  abierta: true,
  enMas: true,
  nombresEnMas: ["Empresas"],
  altoEnMas: 44,
  masDerecha: 330,
  ...extra,
});

describe("por debajo de 412 px Empresas queda dentro de Más", () => {
  it("mira 390 px, el de todos los días, y 411 px, el último antes del corte", () => {
    expect(ANCHOS_CELULAR_SIN_FILA).toEqual([390, 411]);
  });

  it("pasa cuando Empresas no está en la fila y sí en la lista, con un solo nombre y 44 px de alto", () => {
    const r = evaluarEmpresasEnMas(empresasEnMas());
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("Empresas va dentro de Más");
    expect(r.detalle).toContain("390 px");
    expect(r.detalle).toContain("60 px del borde");
  });

  it("falla si Empresas entró a la fila por debajo del corte", () => {
    const r = evaluarEmpresasEnMas(empresasEnMas({ enFila: true }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/en la fila/);
    expect(r.detalle).toContain("412 px");
  });

  it("falla si la lista no se abrió, si la entrada no está adentro o si muestra los dos nombres o ninguno", () => {
    expect(evaluarEmpresasEnMas(empresasEnMas({ abierta: false })).detalle).toMatch(/no se abrió/);
    expect(evaluarEmpresasEnMas(empresasEnMas({ enMas: false, nombresEnMas: [] })).detalle).toMatch(/no está dentro de Más/);
    expect(evaluarEmpresasEnMas(empresasEnMas({ nombresEnMas: ["Para empresas", "Empresas"] })).ok).toBe(false);
    expect(evaluarEmpresasEnMas(empresasEnMas({ nombresEnMas: [] })).ok).toBe(false);
  });

  it("falla si el renglón mide menos de 44 px, si la página se recorre de costado o si Más queda pegado al borde", () => {
    expect(evaluarEmpresasEnMas(empresasEnMas({ altoEnMas: 40 })).detalle).toContain("40 px");
    expect(evaluarEmpresasEnMas(empresasEnMas({ scrollAncho: 402 })).detalle).toMatch(/recorre de costado/);
    expect(evaluarEmpresasEnMas(empresasEnMas({ masDerecha: 390 - AIRE_BORDE_CELULAR_PX + 1 })).detalle).toMatch(/Más termina a 7 px del borde/);
    expect(evaluarEmpresasEnMas(empresasEnMas({ masDerecha: null })).ok).toBe(false);
    expect(evaluarEmpresasEnMas(null).ok).toBe(false);
  });

  it("la sonda fuerza las campañas abiertas, abre Más con un toque y lee los nombres que se ven", () => {
    const atributos = {};
    let toques = 0;
    const visible = (v, r = [0, 0, 0, 0], extra = {}) => ({
      getClientRects: () => (v() ? [1] : []),
      getBoundingClientRect: () => ({ top: r[0], bottom: r[1], left: r[2], right: r[3], height: r[1] - r[0] }),
      ...extra,
    });
    const abierta = () => toques > 0;
    const nombre = (texto, v) => visible(v, [0, 0, 0, 0], { textContent: ` ${texto} ` });
    const dentro = visible(abierta, [120, 164, 150, 360], { querySelectorAll: () => [nombre("Para empresas", () => false), nombre("Empresas", abierta)] });
    const piezas = {
      "header .topnav a.nav-empresas-cel": visible(() => false),
      "header .topnav .mas": { classList: { contains: (c) => c === "abierto" && abierta() } },
      "header .topnav .mas-btn": visible(() => true, [60, 104, 280, 330], { getAttribute: () => (abierta() ? "true" : "false"), click: () => toques++ }),
      "header .topnav .mas-lista a[data-campana-enlace]": dentro,
    };
    const documento = {
      documentElement: { setAttribute: (k, v) => (atributos[k] = v), clientWidth: 390, scrollWidth: 390 },
      querySelector: (s) => piezas[s] ?? null,
    };
    const medido = JSON.parse(vm.runInNewContext(SONDA_EMPRESAS_EN_MAS, { document: documento }));
    expect(atributos["data-campanas"]).toBe("1");
    expect(toques).toBe(1);
    expect(medido).toEqual({ ancho: 390, scrollAncho: 390, enFila: false, abierta: true, enMas: true, nombresEnMas: ["Empresas"], altoEnMas: 44, masDerecha: 330 });
    expect(evaluarEmpresasEnMas(medido).ok).toBe(true);
  });
});

/** Una fila del celular que entra: a 412 px, con Empresas entera y la flecha de Más a 30 px del borde. */
const filaDelCelular = (extra = {}) => ({
  ancho: 412,
  scrollAncho: 412,
  nav: { arriba: 60, abajo: 104, izquierda: 16, derecha: 396 },
  mas: { arriba: 60, abajo: 104, izquierda: 340, derecha: 382 },
  empresas: { arriba: 60, abajo: 104, izquierda: 240, derecha: 330 },
  empresasCortada: false,
  entradas: 4,
  ...extra,
});

describe("la fila de la cabecera del celular", () => {
  it("mira los anchos de abajo del corte y los saltos del relleno", () => {
    // Por debajo de 412 px Empresas vive dentro de Más: se miran los anchos donde el corte se fijó (375, 390 y 400) y 360 px.
    // 430 px es el iPhone Pro Max y 521 el más apretado del tramo de 11 px de relleno: los dos entran a la combinación de letras.
    expect(ANCHOS_CELULAR).toEqual([360, 375, 390, 400, 412, 414, 430, 461, 521]);
    expect(ESCALAS_LETRA_SISTEMA).toEqual([1.2, 1.3, 1.5]);
    expect(AIRE_BORDE_CELULAR_PX).toBe(8);
  });

  it("mide la letra ancha al 150 % en todos los anchos, no solo en 412 y 414 px", () => {
    // Con fuentes angostas, medir la letra ancha y el 150 % por separado no reproduce el desborde de 431 px.
    expect(PREPARACIONES_DE_LETRA.map((p) => p.marca)).toEqual(["ancha", "x120", "x130", "x150", "ancha-x150"]);
    const combinada = PREPARACIONES_DE_LETRA.find((p) => p.marca === "ancha-x150");
    expect(combinada.nombre).toBe("letra ancha al 150 %");
    expect(combinada.preparar).toContain(FORZAR_LETRA_ANCHA);
    expect(combinada.preparar).toContain(agrandarLetra(1.5));
    // Cada ancho del celular tiene su caso combinado: no hay ningún filtro por ancho.
    expect(ANCHOS_CELULAR.length * PREPARACIONES_DE_LETRA.length).toBe(45);
  });

  it("agranda la letra a la escala pedida y produce el tamaño en píxeles justo", () => {
    expect(agrandarLetra(1.2)).toContain("19.2px");
    expect(agrandarLetra(1.3)).toContain("20.8px");
    expect(agrandarLetra(1.5)).toContain("24px");
    // La de siempre sigue siendo la del 120 %, para quien la importa como constante.
    expect(AGRANDAR_LETRA).toBe(agrandarLetra(1.2));
  });

  it("por debajo de 412 px no exige Empresas en la fila: vive dentro de Más y se cuida la flecha", () => {
    const abajo = filaDelCelular({ ancho: 375, scrollAncho: 375, empresas: null, entradas: 3, mas: { arriba: 60, abajo: 104, izquierda: 300, derecha: 342 } });
    const r = evaluarFilaCelular(abajo);
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("Empresas dentro de Más");
    expect(r.detalle).toContain("33 px del borde");
  });

  it("pasa cuando la flecha de Más queda dentro del borde y Empresas está en la fila", () => {
    const r = evaluarFilaCelular(filaDelCelular());
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("30 px del borde");
    expect(r.detalle).toContain("Empresas entera");
  });

  it("con la letra agrandada Empresas puede achicarse: pasa si Más sigue dentro, y lo dice", () => {
    const r = evaluarFilaCelular(filaDelCelular({ empresasCortada: true }));
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("achicada con puntos suspensivos");
  });

  it("por debajo de 412 px la que cede es Mis sorteos: pasa si Más sigue dentro, y lo dice", () => {
    const abajo = filaDelCelular({ ancho: 360, scrollAncho: 360, empresas: null, entradas: 3, misCortada: true, mas: { arriba: 60, abajo: 104, izquierda: 290, derecha: 346 } });
    const r = evaluarFilaCelular(abajo);
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("Mis sorteos achicada con puntos suspensivos");
    expect(r.detalle).toContain("14 px del borde");
    // Entera, el detalle no la nombra.
    expect(evaluarFilaCelular({ ...abajo, misCortada: false }).detalle).not.toContain("Mis sorteos");
  });

  it("falla si la flecha de Más queda a menos de 8 px del borde de la pantalla", () => {
    const justo = filaDelCelular({ mas: { arriba: 60, abajo: 104, izquierda: 340, derecha: 412 - AIRE_BORDE_CELULAR_PX } });
    expect(evaluarFilaCelular(justo).ok).toBe(true);
    const pegado = filaDelCelular({ mas: { arriba: 60, abajo: 104, izquierda: 340, derecha: 412 - AIRE_BORDE_CELULAR_PX + 1 } });
    const r = evaluarFilaCelular(pegado);
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/Más termina a 7 px del borde/);
    expect(r.detalle).toContain("412 px de ancho");
  });

  it("falla si la página se recorre de costado", () => {
    const r = evaluarFilaCelular(filaDelCelular({ scrollAncho: 431 }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/recorre de costado/);
  });

  it("desde 412 px Empresas puede estar dentro de Más si la letra no la deja leer entera, y entonces se exige verla en la lista", () => {
    const dentro = filaDelCelular({ empresas: null, entradas: 3, empresasEnMas: true, empresasEnLista: true });
    const r = evaluarFilaCelular(dentro);
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("Empresas dentro de Más");
    // Sin la marca de la página, o con la lista sin su entrada, no es un resultado: es una entrada perdida.
    expect(evaluarFilaCelular({ ...dentro, empresasEnMas: false }).ok).toBe(false);
    const sinLista = evaluarFilaCelular({ ...dentro, empresasEnLista: false });
    expect(sinLista.ok).toBe(false);
    expect(sinLista.detalle).toMatch(/lista de Más/);
  });

  it("desde 412 px falla si Empresas no está en la fila: no se midió el caso de las cuatro entradas", () => {
    const r = evaluarFilaCelular(filaDelCelular({ empresas: null, entradas: 3 }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/Empresas/);
  });

  it("falla si Mis sorteos queda cortado junto a Empresas, y se lo permite por debajo de 412 px", () => {
    const r = evaluarFilaCelular(filaDelCelular({ misCortada: true }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/Mis sorteos queda cortado/);
    expect(evaluarFilaCelular(filaDelCelular({ misCortada: false })).ok).toBe(true);
  });

  it("falla si algo de la fila queda con un blanco de toque menor de 44 px, a cualquier ancho", () => {
    const r = evaluarFilaCelular(filaDelCelular({ toqueChico: true }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toMatch(/blanco de toque/);
    const abajo = filaDelCelular({ ancho: 375, scrollAncho: 375, empresas: null, entradas: 3, toqueChico: true, mas: { arriba: 60, abajo: 104, izquierda: 300, derecha: 342 } });
    expect(evaluarFilaCelular(abajo).ok).toBe(false);
    expect(evaluarFilaCelular({ ...abajo, toqueChico: false }).ok).toBe(true);
  });

  it("falla, y lo dice, si no encuentra el botón de Más o no hay medida", () => {
    expect(evaluarFilaCelular(filaDelCelular({ mas: null })).ok).toBe(false);
    expect(evaluarFilaCelular(null).ok).toBe(false);
  });

  it("agranda la letra de la fila al 120 % con prioridad, sin cambiar de familia", () => {
    expect(AGRANDAR_LETRA).toContain("19.2px");
    expect(AGRANDAR_LETRA).toContain("!important");
    expect(AGRANDAR_LETRA).toContain("header .topnav a");
    expect(AGRANDAR_LETRA).toContain("header .topnav .mas-btn");
    expect(AGRANDAR_LETRA).not.toContain("font-family");
  });

  it("la sonda fuerza las campañas abiertas y devuelve las cajas del celular", () => {
    const el = (r, extra = {}) => ({
      getBoundingClientRect: () => ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }),
      getClientRects: () => [1],
      scrollWidth: 90,
      clientWidth: 90,
      ...extra,
    });
    const atributos = {};
    const piezas = {
      "header .topnav": el([60, 104, 16, 396]),
      "header .topnav .mas-btn": el([60, 104, 340, 382]),
      "header .topnav a.nav-empresas-cel": el([60, 104, 240, 330], { scrollWidth: 120, clientWidth: 90 }),
      'header .topnav > a[data-i="navMis"]': el([60, 104, 110, 230], { scrollWidth: 120, clientWidth: 120 }),
    };
    const documento = {
      documentElement: { setAttribute: (k, v) => (atributos[k] = v), hasAttribute: (k) => k in atributos, clientWidth: 412, scrollWidth: 412 },
      querySelector: (s) => piezas[s] ?? null,
      querySelectorAll: () => [1, 2, 3, 4].map((n) => el([60, 104, n, n + 1])),
    };
    const medido = JSON.parse(vm.runInNewContext(SONDA_FILA_CELULAR, { document: documento }));
    expect(atributos["data-campanas"]).toBe("1");
    expect(medido.ancho).toBe(412);
    expect(medido.scrollAncho).toBe(412);
    expect(medido.mas.derecha).toBe(382);
    expect(medido.empresas.izquierda).toBe(240);
    expect(medido.empresasCortada).toBe(true);
    // Mis sorteos entra entera: su contenido mide lo mismo que su caja.
    expect(medido.misCortada).toBe(false);
    expect(medido.entradas).toBe(4);
    expect(medido.empresasEnMas).toBe(false);
    // Las cuatro entradas del mock miden 44 px o más de alto y de ancho: nada chico para tocar.
    expect(medido.toqueChico).toBe(false);
  });

  it("la sonda cuenta Mis sorteos como cortada si su contenido pasa su caja en alto, y marca el blanco de toque chico", () => {
    const el = (r, extra = {}) => ({
      getBoundingClientRect: () => ({ top: r[0], bottom: r[1], left: r[2], right: r[3] }),
      getClientRects: () => [1],
      scrollWidth: 90,
      clientWidth: 90,
      scrollHeight: 44,
      clientHeight: 44,
      offsetWidth: 60,
      offsetHeight: 44,
      ...extra,
    });
    const medir = (mis, visibles) => {
      const piezas = {
        "header .topnav": el([60, 104, 16, 396]),
        "header .topnav .mas-btn": el([60, 104, 340, 382]),
        'header .topnav > a[data-i="navMis"]': mis,
      };
      const documento = {
        documentElement: { setAttribute: () => undefined, hasAttribute: () => false, clientWidth: 412, scrollWidth: 412 },
        querySelector: (s) => piezas[s] ?? null,
        querySelectorAll: () => visibles,
      };
      return JSON.parse(vm.runInNewContext(SONDA_FILA_CELULAR, { document: documento }));
    };
    const cuatro = [1, 2, 3, 4].map((n) => el([60, 104, n, n + 1]));
    const mis = (extra) => el([60, 104, 110, 230], extra);
    // Dos renglones dentro de la caja: el ancho entra pero el alto se pasa.
    expect(medir(mis({ scrollHeight: 60 }), cuatro).misCortada).toBe(true);
    // Una caja que mide lo que su contenido, en ancho y en alto, no está cortada.
    expect(medir(mis(), cuatro).misCortada).toBe(false);
    // Dos renglones de 23,92 px dan una caja de 48 y un contenido de 49: es el redondeo, no un corte.
    expect(medir(mis({ clientHeight: 48, scrollHeight: 49 }), cuatro).misCortada).toBe(false);
    expect(medir(mis({ clientHeight: 55, scrollHeight: 57 }), cuatro).misCortada).toBe(false);
    // Un renglón de más sí es un corte.
    expect(medir(mis({ clientHeight: 44, scrollHeight: 72 }), cuatro).misCortada).toBe(true);
    // Sin Mis sorteos en la página no hay medida.
    expect(medir(null, cuatro).misCortada).toBeNull();
    // La sonda avisa a la página que las campañas se abrieron (mide de nuevo) y cuenta si Empresas está en la lista de Más.
    const eventos = [];
    const lista = el([0, 0, 0, 0]);
    const piezasConLista = {
      "header .topnav": el([60, 104, 16, 396]),
      "header .topnav .mas-btn": el([60, 104, 340, 382]),
      "header .topnav .mas-lista a[data-campana-enlace]": lista,
    };
    const conLista = (display) => {
      const documento = {
        documentElement: { setAttribute: () => undefined, hasAttribute: () => true, clientWidth: 412, scrollWidth: 412 },
        querySelector: (s) => piezasConLista[s] ?? null,
        querySelectorAll: () => cuatro,
        defaultView: { Event: class { constructor(tipo) { this.type = tipo; } }, dispatchEvent: (e) => eventos.push(e.type) },
      };
      return JSON.parse(vm.runInNewContext(SONDA_FILA_CELULAR, { document: documento, getComputedStyle: () => ({ display }) }));
    };
    expect(conLista("inline-flex")).toMatchObject({ empresasEnMas: true, empresasEnLista: true });
    expect(conLista("none").empresasEnLista).toBe(false);
    expect(eventos).toEqual(["resize", "resize"]);
    // Una entrada de 43 px de alto, o de 43 de ancho, es un blanco de toque chico.
    expect(medir(mis(), [...cuatro, el([60, 103, 5, 6], { offsetHeight: 43 })]).toqueChico).toBe(true);
    expect(medir(mis(), [...cuatro, el([60, 104, 5, 6], { offsetWidth: 43 })]).toqueChico).toBe(true);
    expect(medir(mis(), cuatro).toqueChico).toBe(false);
  });
});

/** La lista que abre Más, abierta, con tres renglones y 16 px de relleno a cada lado. */
const listaDeMas = (extra = {}) => ({
  ancho: 414,
  abierta: true,
  items: [
    { texto: "Cómo se usa", izquierda: 16, derecha: 16 },
    { texto: "Juegos", izquierda: 16, derecha: 16 },
    { texto: "Cómo funciona", izquierda: 16, derecha: 16 },
  ],
  ...extra,
});

describe("la lista que abre Más en el celular", () => {
  it("pasa cuando todos los renglones conservan sus 16 px de relleno a cada lado", () => {
    expect(RELLENO_LISTA_MAS_PX).toBe(16);
    const r = evaluarListaMas(listaDeMas());
    expect(r.ok).toBe(true);
    expect(r.detalle).toContain("3 renglones");
    expect(r.detalle).toContain("414 px");
  });

  it("falla si un renglón queda con 5 px de relleno, el defecto de la fila apretada que alcanzaba a la lista", () => {
    const r = evaluarListaMas(listaDeMas({ items: [{ texto: "Juegos", izquierda: 5, derecha: 5 }, { texto: "Cómo funciona", izquierda: 16, derecha: 16 }] }));
    expect(r.ok).toBe(false);
    expect(r.detalle).toContain("Juegos");
    expect(r.detalle).toContain("5 px");
    expect(r.detalle).toContain("414 px de ancho");
  });

  it("falla si solo el relleno de la derecha se perdió, y si el relleno es de 15 px", () => {
    expect(evaluarListaMas(listaDeMas({ items: [{ texto: "Juegos", izquierda: 16, derecha: 5 }] })).ok).toBe(false);
    expect(evaluarListaMas(listaDeMas({ items: [{ texto: "Juegos", izquierda: 15, derecha: 16 }] })).ok).toBe(false);
  });

  it("falla, y lo dice, si la lista no se abrió o no tiene renglones a la vista: no pasa a ciegas", () => {
    expect(evaluarListaMas(listaDeMas({ abierta: false })).detalle).toMatch(/no se abrió/);
    expect(evaluarListaMas(listaDeMas({ items: [] })).ok).toBe(false);
    expect(evaluarListaMas(null).ok).toBe(false);
  });

  it("la sonda fuerza las campañas abiertas, abre Más con un toque y mide el relleno de cada renglón", () => {
    const atributos = {};
    let toques = 0;
    const mas = { classList: { contains: () => toques > 0 } };
    const boton = { getAttribute: () => (toques > 0 ? "true" : "false"), click: () => toques++ };
    const renglon = (texto, izq, der, visible = true) => ({ textContent: ` ${texto} `, getClientRects: () => (visible ? [1] : []), _p: [izq, der] });
    const lista = [renglon("Cómo se usa", "16px", "16px"), renglon("Para empresas", "5px", "5px", false), renglon("Juegos", "5px", "5px")];
    const documento = {
      documentElement: { setAttribute: (k, v) => (atributos[k] = v), clientWidth: 414 },
      querySelector: (s) => (s === "header .topnav .mas" ? mas : s === "header .topnav .mas-btn" ? boton : null),
      querySelectorAll: (s) => (s === "header .topnav .mas-lista a" ? lista : []),
    };
    const getComputedStyle = (e) => ({ paddingLeft: e._p[0], paddingRight: e._p[1] });
    const medido = JSON.parse(vm.runInNewContext(SONDA_LISTA_MAS, { document: documento, getComputedStyle }));
    expect(atributos["data-campanas"]).toBe("1");
    expect(toques).toBe(1);
    expect(medido.abierta).toBe(true);
    expect(medido.ancho).toBe(414);
    expect(medido.items).toEqual([
      { texto: "Cómo se usa", izquierda: 16, derecha: 16 },
      { texto: "Juegos", izquierda: 5, derecha: 5 },
    ]);
    expect(evaluarListaMas(medido).ok).toBe(false);
  });
});

describe("la cabecera del sitio nuevo", () => {
  const caja = (nombre, izquierda, derecha, arriba = 10, abajo = 56) => ({ nombre, izquierda, derecha, arriba, abajo });
  const bien = (mas = {}) => ({
    ancho: 390, scrollAncho: 390, conMas: true, logo: true, idioma: true, cuenta: true,
    fila: [caja("Tinkazo", 14, 150), caja("Más", 170, 240), caja("ES", 246, 294), caja("Entrar", 300, 346)],
    lista: [caja("Juegos", 120, 370, 80, 128)],
    ...mas,
  });

  it("pasa con todo en una fila, sin pisarse y con dónde tocar", () => {
    expect(evaluarCabeceraNueva(bien())).toEqual({ ok: true, detalle: "4 cosas en una fila con 390 px de ancho y 1 renglones en Más" });
  });

  it("falla y dice por qué en cada caso", () => {
    const casos = [
      [null, "no se encontró"],
      [bien({ cuenta: false }), "falta la cuenta"],
      [bien({ idioma: false }), "falta el botón del idioma"],
      [bien({ logo: false }), "falta el logo"],
      [bien({ scrollAncho: 420 }), "se recorre de costado"],
      [bien({ fila: [caja("Tinkazo", 14, 150), caja("Entrar", 300, 346, 70, 116)] }), "cayó a otra fila"],
      [bien({ fila: [caja("Tinkazo", 14, 150), caja("Entrar", 350, 396)] }), "se sale de la pantalla"],
      [bien({ fila: [caja("Tinkazo", 14, 150), caja("Entrar", 300, 330)] }), "el mínimo es de 44"],
      [bien({ fila: [caja("Tinkazo", 14, 180), caja("Más", 170, 240)] }), "pisa 10 px"],
      [bien({ lista: [] }), "no mostró ningún renglón"],
      [bien({ lista: [caja("Juegos", 120, 370, 80, 110)] }), "en la lista de Más"],
    ];
    for (const [medida, dice] of casos) {
      const r = evaluarCabeceraNueva(medida);
      expect(r.ok, dice).toBe(false);
      expect(r.detalle).toContain(dice);
    }
  });

  it("la sonda mide la fila, abre Más con un toque y no confunde sus renglones con la fila", () => {
    document.documentElement.innerHTML = '<body><header class="s-cab"><a class="wordmark">Tinkazo</a><nav class="topnav"><span class="mas"><button class="mas-btn" aria-expanded="false">Más</button><span class="mas-lista"><a>Juegos</a></span></span></nav><span class="langs"><button>ES</button></span><a class="cuenta-chip">Entrar</a></header></body>';
    const antes = Element.prototype.getClientRects;
    Element.prototype.getClientRects = () => [1];
    let toques = 0;
    document.querySelector(".mas-btn").addEventListener("click", () => toques++);
    try {
      const m = JSON.parse(globalThis.eval(SONDA_CABECERA_NUEVA));
      expect(m.fila.map((c) => c.nombre)).toEqual(["Tinkazo", "Más", "ES", "Entrar"]);
      expect(m.lista.map((c) => c.nombre)).toEqual(["Juegos"]);
      expect([m.logo, m.idioma, m.cuenta, m.conMas, toques]).toEqual([true, true, true, true, 1]);
    } finally {
      Element.prototype.getClientRects = antes;
    }
    document.querySelector("header").className = "";
    expect(JSON.parse(globalThis.eval(SONDA_CABECERA_NUEVA))).toBeNull();
  });
});
