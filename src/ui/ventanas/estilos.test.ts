// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { premioSvg } from "../../premios-vivos/svg";
import { cascada, pesoDe, type Pantalla } from "./cascada-prueba";

/**
 * Lo que la cara nueva de las ventanas (#773) no le puede sacar a lo que ya estaba: el foco a la vista, lo elegido, lo apagado y lo que se
 * recorre. Se mira qué regla gana con las hojas de verdad. Las que bajan con cada ventana van después de las de la cara nueva, que es lo
 * más difícil: así una regla que gana solo por llegar última no pasa.
 */
const HOJAS = ["src/styles.css", "src/ficha.css", "src/iconos.css", "src/premios-vivos/premios-vivos.css", "src/ui/ventanas/ventanas.css", "src/ui/ventanas/contenido.css", "src/sala/organizador.css", "src/ingreso/ingreso.css", "src/ui/hoja.css", "src/ui/pantalla-compartir.css", "src/juntos/invitar.css", "src/ui/compra-qr.css"];
const CELULAR: Pantalla = { ancho: 390, alto: 844 };
const COMPU: Pantalla = { ancho: 1366, alto: 768 };
/** Un celular con el zoom al 200 %. */
const CHICA: Pantalla = { ancho: 195, alto: 422 };
const en = (p: Pantalla): ReturnType<typeof cascada> => cascada(HOJAS, p);

const poner = (html: string): void => {
  document.body.innerHTML = html;
};
const el = (q: string): Element => {
  const e = document.querySelector(q);
  if (!e) throw new Error(`no está ${q}`);
  return e;
};
const ventana = (clases: string, cuerpo: string, pie = ""): string =>
  `<div class="modal-back acct-back"><div class="modal-card acct-card dlg-card ${clases}"><div class="acct-head"><h2 class="dlg-h">Título</h2></div><div class="acct-body dlg-cuerpo">${cuerpo}</div><div class="dlg-pie">${pie}</div></div></div>`;

beforeEach(() => {
  document.body.dataset.ventanas = "dia";
  document.body.dataset.vista = "app";
  document.body.dataset.tab = "historial";
});

describe("quién gana", () => {
  it("cuenta como el navegador", () => {
    expect(pesoDe("#a .b > c:hover")).toBe(10_201);
    expect(pesoDe(":is(.a, .b .c, d) :where(.e) :not(.f, g)::before")).toBe(301);
    expect(pesoDe('body[data-x="1"]:has(> .a[b])')).toBe(301);
  });
});

describe("los avisos en el mundo", () => {
  it("con una ventana abierta, también la de entrar, van arriba. Sin ninguna, arriba de la tecla", () => {
    document.body.dataset.mundoVivo = "";
    try {
      const de = en(CELULAR), abajo = (html: string): string | null => (poner(`<div class="wallet-notice bad">Aviso</div>${html}`), de(el(".wallet-notice"), "bottom"));
      expect(abajo("")).toBe("104px");
      for (const clase of ["modal-back", "ent-velo"]) expect(abajo(`<div class="${clase}"></div>`), clase).toBe("auto");
    } finally {
      delete document.body.dataset.mundoVivo;
    }
  });
});

describe("las ventanas de la plata", () => {
  it("el monto elegido se distingue de los demás, también con el dedo encima", () => {
    poner(ventana("dlg-mandar", '<div class="saldo-montos"><button class="mini" aria-pressed="true">Todo</button><button class="mini" aria-pressed="false">La mitad</button></div>'));
    const de = en(CELULAR), elegido = el('[aria-pressed="true"]'), otro = el('[aria-pressed="false"]');
    expect(de(otro, "background")).toBe("var(--vn-suave)");
    for (const encima of [false, true]) {
      elegido.classList.toggle("con-dedo", encima);
      expect([de(elegido, "background"), de(elegido, "color")]).toEqual(["var(--vn-boton)", "var(--vn-boton-letra)"]);
    }
    // Mientras se manda, y después, ya no se cambia: se sigue viendo cuál quedó, sin canto.
    for (const b of [elegido, otro]) (b as HTMLButtonElement).disabled = true;
    expect([de(elegido, "background"), de(elegido, "color"), de(elegido, "box-shadow")]).toEqual(["var(--vn-boton)", "var(--vn-boton-letra)", "none"]);
    expect(de(otro, "background")).toBe("var(--vn-suave)");
  });

  it("el menos y el más que ya no pueden se ven apagados, sin canto", () => {
    poner(ventana("dlg-pago", '<button class="pago-contador-boton">+</button><button class="pago-contador-boton" disabled>-</button>'));
    const de = en(CELULAR);
    expect(de(el(".pago-contador-boton"), "box-shadow")).toBe("0 4px 0 var(--vn-canto)");
    expect([de(el(":disabled"), "box-shadow"), de(el(":disabled"), "color")]).toEqual(["none", "var(--vn-apagado)"]);
  });

  it("el código va arriba, al lado de lo que se lee, y los datos debajo, en la compu y en el celular. Con él a la vista el dibujo no está", () => {
    const de = en(COMPU);
    poner(ventana("dlg-saldo", '<div class="vn-escena"></div><section class="saldo-paso"><h3 class="saldo-titulo">Traé</h3><p class="saldo-lead">Solo</p><p class="saldo-lead" data-saldo="aviso">Otra</p><dl class="saldo-datos"></dl><img class="saldo-qr"></section>'));
    for (const p of [CELULAR, COMPU]) {
      const ahi = en(p);
      expect(ahi(el(".saldo-paso"), "display")).toBe("grid");
      expect([".saldo-titulo", ".saldo-lead", ".saldo-qr"].map((q) => ahi(el(q), "grid-area", "grid-column", "grid-row"))).toEqual(["1 / 1", "2 / 1", "1 / 2 / 3"]);
      for (const q of [".saldo-datos", "[data-saldo]"]) expect(ahi(el(q), "grid-area", "grid-column")).toBe("1 / -1");
    }
    // Angosto, uno debajo del otro, y el código sigue antes que la dirección.
    expect(en(CHICA)(el(".saldo-qr"), "grid-area")).toBe("3 / 1");
    expect(de(el(".vn-escena"), "display")).toBe("none");
    poner(ventana("dlg-mandar", '<div class="vn-escena"></div><dl class="saldo-datos"></dl>'));
    expect(de(el(".saldo-datos"), "display")).toBe("flex");
  });

  it("en Tu compra, el título de cada pantalla manda y el rótulo es más chico", () => {
    poner(ventana("cq-card", '<h3 class="cq-titulo">Escaneá</h3>'));
    for (const p of [CELULAR, COMPU, CHICA]) {
      const de = en(p), alto = (q: string): number => Number.parseFloat(de(el(q), "font-size") ?? "999");
      expect(alto(".dlg-h")).toBeLessThan(alto(".cq-titulo"));
      expect(alto(".dlg-h")).toBeGreaterThanOrEqual(16);
    }
  });

  it("cargar la cuenta de prueba es una ventana como las demás: lo suyo se recorre y Cargar es la principal", () => {
    poner('<div class="modal-back"><div class="modal-card login"><button class="vn-x login-x"></button><div class="fund" style="margin: 0; padding: 0; border: 0"><span class="fund-tag">Prueba</span><h3>Cargar</h3><div class="fund-addr"><code>GABC</code></div><div class="row"><button class="mini solid">Cargar</button><a class="ghost">Otra</a></div></div><button class="mini">Más tarde</button></div></div>');
    const de = en(CELULAR);
    expect([de(el(".modal-card"), "overflow", "overflow-y"), de(el(".fund"), "overflow", "overflow-y")]).toEqual(["hidden", "hidden auto"]);
    expect(Number.parseFloat(de(el(".fund"), "padding")?.split(" ")[1] ?? "0")).toBeGreaterThanOrEqual(18);
    expect([de(el(".login-x"), "position"), de(el(".login-x"), "width")]).toEqual(["absolute", "48px"]);
    expect([de(el(".solid"), "background"), de(el(".fund"), "flex-direction"), de(el(".solid"), "min-height")]).toEqual(["var(--vn-magenta)", "column", "62px"]);
    expect([de(el(".fund-tag"), "transform"), de(el(".fund-tag"), "font-family"), de(el(".fund-tag"), "text-transform")]).toEqual(["none", "inherit", "none"]);
    expect(de(el("code"), "border")).toBe("0");
    (el(".solid") as HTMLButtonElement).disabled = true;
    expect([de(el(".solid"), "background"), de(el(".solid"), "box-shadow")]).toEqual(["var(--vn-suave)", "none"]);
  });

  it("al cargar la cuenta de prueba con poca altura, Cargar queda a la vista desde que se abre, y lo que tiene el foco no queda debajo", () => {
    poner('<div class="modal-back"><div class="modal-card login"><div class="fund"><h3>Cargar</h3><div class="row"><button class="mini solid">Cargar</button><a class="ghost">Otra</a></div></div><button class="mini">Más tarde</button></div></div>');
    for (const p of [{ ancho: 683, alto: 384 }, CHICA, CELULAR]) {
      const de = en(p), px = (q: string, que: string): number => Number.parseFloat(de(el(q), que) ?? "0");
      // Pegada al borde de lo que se recorre: su renglón no hace caja, o quedaría encerrada en él.
      expect([de(el(".row"), "display"), de(el(".solid"), "position")]).toEqual(["contents", "sticky"]);
      expect(px(".solid", "bottom")).toBeGreaterThanOrEqual(0);
      expect(de(el(".ghost"), "position")).toBeNull();
      // Lo que pasa por debajo no se lee a través: el borde del color de la ventana le gana al canto de siempre.
      expect(de(el(".solid"), "box-shadow")).toBe("0 7px 0 var(--vn-magenta-canto), 0 4px 0 10px var(--vn-panel)");
      expect(px(".fund", "scroll-padding-bottom")).toBeGreaterThanOrEqual(px(".solid", "min-height") + px(".solid", "bottom"));
    }
  });
});

/** El dibujo es un adorno: si el alto no alcanza se achica, y lo que hay que leer o tocar queda a la vista. */
describe("el dibujo cede su lugar", () => {
  it("en cada ventana es lo único que se achica, y en Tu cuenta, que se recorre siempre, no se va del todo", () => {
    const de = en(COMPU), escena = '<div class="vn-escena" data-vn="llave"></div>';
    poner(ventana("", `${escena}<p>Algo</p>`));
    expect([de(el(".vn-escena"), "flex"), de(el(".vn-escena"), "min-height")]).toEqual(["0 999 auto", "0"]);
    poner(ventana("", '<div class="vn-escena" data-vn="yo"></div>'));
    expect([de(el(".vn-escena"), "flex"), de(el(".vn-escena"), "min-height")]).toEqual(["0 999 auto", "clamp(84px, 30vh - 92px, 150px)"]);
    // Al preparar el aparato está adentro del contenido, que no hace caja: el dibujo es un renglón más de lo que se recorre.
    poner(`<div class="cuenta-lista"><div class="cl-cuerpo"><div class="cl-contenido">${escena}<h2 class="cl-titulo">Uno</h2></div></div></div>`);
    for (const p of [CELULAR, COMPU, { ancho: 1280, alto: 600 }, { ancho: 800, alto: 700 }]) {
      const ahi = en(p);
      expect([ahi(el(".cl-contenido"), "display"), ahi(el(".cl-cuerpo"), "display"), ahi(el(".cl-cuerpo"), "flex-direction")]).toEqual(["contents", "flex", "column"]);
      expect(ahi(el(".vn-escena"), "flex")).toBe("0 999 auto");
    }
  });

  it("con muy poca altura no está en las ventanas, y en Mis sorteos sí, más bajo", () => {
    const de = en({ ancho: 683, alto: 384 });
    poner(ventana("", '<div class="vn-escena"></div>'));
    expect(de(el(".vn-escena"), "display")).toBe("none");
    poner('<main><section id="sec-history"><article class="hist-card"><div class="vn-escena"></div></article></section><section id="hist-vacio"><div class="body"><div class="vn-escena"></div></div></section></main>');
    for (const e of document.querySelectorAll(".vn-escena")) expect([de(e, "display"), de(e, "height")]).toEqual(["flex", "120px"]);
  });

  it("en Mis sorteos nada se mueve solo, que puede haber cientos", () => {
    poner('<article class="hist-card"><div class="vn-escena"><div class="vn-persona"><svg class="fig"></svg><div class="vn-lleva"></div></div></div></article><article class="hist-card"><div class="vn-escena"><svg class="pv"></svg></div></article>');
    const de = en(CELULAR);
    for (const q of [".vn-persona", ".fig", ".vn-lleva", ".pv"]) expect(de(el(q), "animation"), q).toBe("none");
    // Los premios de verdad traen los suyos adentro: los ojos, las dos caras de la moneda y sus estrellas.
    for (const suelto of [true, false]) for (const premio of ["usdc", "celular"] as const) {
      const svg = premioSvg(premio);
      poner(`<article class="hist-card"><div class="vn-escena">${suelto ? svg : `<div class="vn-persona"><div class="vn-lleva">${svg}</div></div>`}</div></article>`);
      const seMueven = [...document.querySelectorAll(".vn-escena *")].filter((x) => (de(x, "animation") ?? "none") !== "none");
      expect(seMueven.map((x) => x.getAttribute("class")), premio).toEqual([]);
    }
  });
});

describe("con poca altura", () => {
  it("Otra forma de sellar se recorre entera, con la principal pegada abajo", () => {
    poner(ventana("", '<p class="in-otra">Lo que explica</p>', '<button class="dlg-main">Uno</button><button class="login-modo">Dos</button><button class="login-modo">Tres</button>'));
    el(".dlg-cuerpo").classList.add("in-ventana", "in-otra");
    const de = en(CHICA);
    expect(de(el(".modal-card"), "overflow", "overflow-y")).toBe("hidden auto");
    expect(de(el(".dlg-cuerpo"), "overflow", "overflow-y")).toBe("visible");
    expect(de(el(".dlg-cuerpo"), "flex")).toBe("1 0 auto");
    expect(de(el(".dlg-pie"), "position")).toBe("sticky");
    // Lo que pasa por debajo no se lee a través del pie.
    expect(de(el(".dlg-pie"), "background")).toBe("var(--vn-panel)");
    // Otra ventana sigue con la cabeza y el pie quietos.
    poner(ventana("", "<p>Algo</p>", '<button class="dlg-main">Uno</button>'));
    expect(de(el(".modal-card"), "overflow", "overflow-y")).toBe("hidden");
  });

  it("un nombre larguísimo no se come Tu cuenta: dos renglones, y más chico", () => {
    poner('<div class="modal-back"><div class="modal-card acct-card"><div class="acct-head"><p class="acct-name">Nombre</p></div></div></div>');
    expect(en(CELULAR)(el(".acct-name"), "-webkit-line-clamp")).toBe("2");
    expect(en(CELULAR)(el(".acct-name"), "font-size")).toBe("25px");
    expect(en(CHICA)(el(".acct-name"), "font-size")).toBe("20px");
    expect(en({ ancho: 422, alto: 195 })(el(".acct-name"), "-webkit-line-clamp")).toBe("1");
  });
});

describe("el teclado", () => {
  it("las casillas y las opciones muestran el contorno de foco, y los campos de texto su borde", () => {
    poner(ventana("", '<input type="checkbox" class="con-foco"><input type="radio" class="con-foco"><input type="text" class="con-foco"><select class="con-foco"></select>'));
    const de = en(CELULAR);
    for (const tipo of ["checkbox", "radio"]) expect(de(el(`[type="${tipo}"]`), "outline"), tipo).toBe("3px solid var(--vn-tinta)");
    for (const q of ['[type="text"]', "select"]) expect([de(el(q), "outline"), de(el(q), "box-shadow")], q).toEqual(["0", "inset 0 0 0 3px var(--vn-tinta)"]);
  });
});

describe("la acción principal es la magenta", () => {
  it.each([
    ["Invitar a mirar", "jv-invitar"],
    ["el código para mirar", "espectador-qr"],
    ["Jugar en celulares", "ji-capa"],
  ])("en %s, y las de al lado no", (_, clase) => {
    poner(`<div class="${clase}"><button class="primary">Mandar</button><button class="ghost">Copiar</button></div>`);
    const de = en(CELULAR), como = (q: string): (string | null)[] => ["background", "color", "min-height", "font-size", "box-shadow"].map((x) => de(el(q), x));
    expect(como(".primary")).toEqual(["var(--vn-magenta)", "#191919", "62px", "21px", "0 7px 0 var(--vn-magenta-canto)"]);
    expect(como(".ghost")).toEqual(["var(--vn-suave)", "var(--vn-tinta)", "54px", "18px", "0 4px 0 var(--vn-canto)"]);
  });
});

describe("lo apagado se ve apagado", () => {
  it.each([
    ["Jugar en celulares", '<div class="ji-capa"><div class="ji-caja"><button class="primary" disabled>Sellar</button><button class="ghost" disabled>Cerrar la lista</button></div></div>'],
    ["Invitar a mirar", '<div class="jv-invitar"><button class="primary" disabled>Mandar</button><button class="ghost" disabled>Copiar</button></div>'],
    ["una ventana", ventana("", '<button class="mini" disabled>Otra vez</button><button class="mini solid" disabled>Conseguir</button>', '<button class="login-modo" disabled>Más formas</button>')],
    ["una tarjeta de Mis sorteos", '<main><section id="sec-history"><article class="hist-card"><button class="primary mini" disabled>Guardando</button></article></section></main>'],
  ])("%s: sin canto y con la letra apagada", (_, html) => {
    poner(html);
    const de = en(CELULAR), botones = [...document.querySelectorAll("button")];
    expect(botones.length).toBeGreaterThan(0);
    for (const b of botones) {
      expect([de(b, "background"), de(b, "color"), de(b, "box-shadow")], b.textContent ?? "").toEqual(["var(--vn-suave)", "var(--vn-apagado)", "none"]);
      b.disabled = false;
      expect(de(b, "box-shadow"), b.textContent ?? "").not.toBe("none");
    }
  });

  it("una opción del modo que no se puede tocar no tiene canto ni la letra llena", () => {
    poner('<main><section id="sec-participants"><dialog class="momento-menu" open><button class="momento-op es-oficial" disabled><b>Oficial</b><small>Ahora no</small></button><button class="momento-op"><b>Prueba</b></button></dialog></section></main>');
    const de = en(CELULAR), [apagada, otra] = [...document.querySelectorAll(".momento-op")] as [Element, Element];
    expect([de(apagada, "color"), de(apagada, "box-shadow"), de(el("small"), "color")]).toEqual(["var(--vn-apagado)", "none", "var(--vn-apagado)"]);
    expect([de(otra, "color"), de(otra, "box-shadow")]).toEqual(["var(--vn-tinta)", "0 5px 0 var(--vn-canto)"]);
  });

  it("la tecla de Sumar sorteos no es magenta si no se puede tocar", () => {
    const de = en(CELULAR), tecla = (mas: string): Element => {
      poner(ventana("hoja", "", `<button ${mas}>Pagar</button>`));
      return el(".tecla");
    };
    expect(de(tecla('class="tecla"'), "background")).toBe("var(--vn-magenta)");
    for (const apagada of ['class="tecla" aria-disabled="true"', 'class="tecla tecla-motivo"', 'class="tecla" data-accion="leyendo"']) {
      const x = tecla(apagada);
      expect([de(x, "background"), de(x, "color")], apagada).toEqual(["var(--vn-suave)", "var(--vn-tinta-2)"]);
    }
    // Mientras hace lo que se le pidió sigue siendo la acción principal.
    expect(de(tecla('class="tecla" aria-disabled="true" aria-busy="true"'), "background")).toBe("var(--vn-magenta)");
  });

  it("con el dedo o el mouse encima, un botón lleno sigue lleno y se lee", () => {
    poner(ventana("", '<button class="mini solid con-dedo">Conseguir</button><div class="acct-pref"><button class="mini acct-snd on con-dedo">Sonido</button></div><button class="mini con-dedo">Otra</button>'));
    const de = en(COMPU);
    for (const q of [".solid", ".acct-snd"]) expect([de(el(q), "background"), de(el(q), "color")], q).toEqual(["var(--vn-boton)", "var(--vn-boton-letra)"]);
    expect(de(el(".mini.con-dedo:not(.solid, .on)"), "background")).toBe("var(--vn-suave-2)");
  });
});

describe("la misma cara en todas", () => {
  it("el aviso de que algo salió bien es turquesa, y el común no", () => {
    poner('<div class="wallet-notice listo"></div><div class="wallet-notice otro"></div>');
    const de = en(CELULAR);
    expect([de(el(".listo"), "background"), de(el(".listo"), "color")]).toEqual(["#17c3b2", "#191919"]);
    expect(de(el(".otro"), "background")).toBe("var(--vn-boton)");
  });

  it("Compartir toma los colores y la equis de las demás, de día y de noche", () => {
    poner('<dialog class="cmp-dlg"><button class="pco-x" data-ico="cerrar"></button></dialog>');
    const de = en(CELULAR);
    for (const tema of ["", "light", "dark"]) {
      document.documentElement.dataset.theme = tema;
      expect([de(el(".cmp-dlg"), "--paper"), de(el(".cmp-dlg"), "--pco-tono"), de(el(".pco-x"), "background")], tema).toEqual(["var(--vn-panel)", "var(--vn-suave)", "var(--vn-suave)"]);
    }
    delete document.documentElement.dataset.theme;
  });

  it("el código para mirar y para invitar llevan la equis arriba a la derecha, y no se va al recorrer", () => {
    poner('<div class="espectador-qr"><div class="espectador-qr-caja"><p class="espectador-qr-t">Mirá</p><button class="ghost" data-cerrar>Cerrar</button></div></div><div class="jv-invitar"><div class="jv-invitar-acc"><button class="ghost" data-cerrar data-ico="cerrar">Cerrar</button></div></div>');
    const de = en(CHICA), equis = el(".espectador-qr [data-cerrar]"), otra = el(".jv-invitar [data-cerrar]");
    for (const x of [equis, otra]) expect([de(x, "width"), de(x, "height"), de(x, "font-size")]).toEqual(["48px", "48px", "0"]);
    // La palabra sigue para el lector y no se ve: sin esto se queda con la mitad de abajo, y la equis no va al medio.
    for (const x of [equis, otra]) expect([de(x, "place-content"), de(x, "line-height")]).toEqual(["center", "0"]);
    expect([de(equis, "position"), de(equis, "order"), de(equis, "align-self")]).toEqual(["sticky", "-1", "flex-end"]);
    expect([de(otra, "position"), de(otra, "top")]).toEqual(["fixed", "14px"]);
  });

  it("en Jugar en celulares el título y la equis siguen en su lugar al recorrer, y con muy poco ancho, solo la equis", () => {
    poner('<div class="ji-capa"><div class="ji-caja"><div class="ji-arriba"><h2 class="ji-t">Jugar</h2><button class="ghost mini ji-panel-cerrar">x</button></div></div></div>');
    for (const p of [CELULAR, COMPU, { ancho: 320, alto: 568 }, { ancho: 683, alto: 384 }]) {
      const de = en(p), aire = de(el(".ji-caja"), "padding")?.split(" ")[0] ?? "";
      // Lo pegado no sale de su celda: en una grilla la cabeza se iría igual.
      expect([de(el(".ji-caja"), "display"), de(el(".ji-arriba"), "position"), de(el(".ji-arriba"), "background")]).toEqual(["flex", "sticky", "var(--vn-panel)"]);
      expect(de(el(".ji-arriba"), "top")).toBe(`-${aire}`);
    }
    const de = en(CHICA);
    expect([de(el(".ji-arriba"), "display"), de(el(".ji-panel-cerrar"), "position"), de(el(".ji-panel-cerrar"), "order")]).toEqual(["contents", "sticky", "-1"]);
  });

  it("en Jugar en celulares, los botones de cada persona son como los demás, sin el borde negro de antes", () => {
    poner('<div class="ji-capa"><div class="ji-caja"><ol class="ji-nombres"><li><span>Ana</span><button class="mini ji-quitar">Quitar</button></li></ol></div></div>');
    const de = en(CELULAR);
    expect([de(el(".mini"), "border"), de(el(".mini"), "background"), de(el(".mini"), "min-height")]).toEqual(["0", "var(--vn-suave-2)", "48px"]);
  });

  it("el modo va a la misma altura que el idioma y la equis, y la etiqueta de cargar la cuenta no se estira", () => {
    poner('<div class="cuenta-lista"><div class="cl-barra"><span class="cl-modo">Prueba</span></div></div><div class="modal-back"><div class="modal-card login"><div class="fund"><span class="fund-tag">Prueba</span></div></div></div>');
    const de = en(CELULAR);
    expect(de(el(".cl-modo"), "align-self")).toBeNull();
    expect(de(el(".fund-tag"), "align-self")).toBe("flex-start");
  });

  it("en un celular angosto con el zoom puesto, el código no se estira ni nada se sale", () => {
    poner('<div class="espectador-qr"><div class="espectador-qr-caja"><p class="espectador-qr-t">Mirá</p><img style="width: 160px; height: 160px"><button class="ghost" data-cerrar>Cerrar</button></div></div><div class="ji-capa"><div class="ji-caja"><div class="ji-arriba"></div><div class="ji-lado"></div></div></div>');
    const de = en(CHICA);
    expect([de(el("img"), "max-width"), de(el("img"), "height")]).toEqual(["calc(100% - 20px)", "auto"]);
    expect([de(el(".espectador-qr-t"), "padding-inline"), de(el("[data-cerrar]"), "margin-bottom")]).toEqual(["0", "0"]);
    expect([de(el(".ji-caja"), "display"), de(el(".ji-caja"), "flex-direction"), de(el(".ji-lado"), "flex-basis")]).toEqual(["flex", "column", "100%"]);
    poner(ventana("hoja", '<div class="paso"><span class="paso-dice">1 sorteo</span><button class="paso-boton">+</button></div>'));
    expect([de(el(".paso-dice"), "white-space"), de(el(".paso-boton"), "width")]).toEqual(["normal", "48px"]);
  });

  it("en Jugar en celulares, Sortear queda pegado abajo. Con el zoom no: taparía lo que se lee", () => {
    poner('<div class="ji-capa"><div class="ji-caja"><div class="ji-viva"></div><div class="ji-fijo" data-listo><p class="ji-ultimos">Ana</p><div class="ji-acciones"><button class="primary ji-sellar">Sortear</button></div></div></div></div>');
    for (const [p, como] of [[CELULAR, "sticky"], [COMPU, "sticky"], [CHICA, "static"]] as const) expect(en(p)(el(".ji-fijo"), "position"), String(p.ancho)).toBe(como);
    // En un celular el QR se achica con el alto que hay, para que el pie no le tape la esquina de abajo.
    el(".ji-viva").innerHTML = '<div class="ji-qr"><img alt=""></div>';
    for (const [p, tope] of [[CELULAR, "260px"], [{ ancho: 360, alto: 700 }, "260px"], [{ ancho: 600, alto: 640 }, "260px"], [COMPU, "none"], [{ ancho: 1366, alto: 768 }, "none"]] as const) {
      const de = en(p), mide = String(de(el(".ji-qr img"), "max-width"));
      // Nunca menos de 260 px en un celular. En una compu, los 300 con que se pide.
      expect([de(el(".ji-fijo"), "position"), tope === "none" ? mide : mide.includes(`max(${tope}`)], String(p.ancho)).toEqual(["sticky", tope === "none" ? "100%" : true]);
      // Con el ancho achicado y el alto puesto a mano, el código saldría estirado.
      if (tope !== "none") expect(de(el(".ji-qr img"), "height"), String(p.ancho)).toBe("auto");
    }
    // Donde no entran los dos, el pie se suelta y la hoja se recorre: el código no se achica.
    for (const p of [CHICA, { ancho: 360, alto: 640 }, { ancho: 600, alto: 600 }, { ancho: 1280, alto: 540 }, { ancho: 1366, alto: 650 }]) expect(en(p)(el(".ji-fijo"), "position"), `${p.ancho} ${p.alto}`).toBe("static");
    // Ahí mismo se lee quiénes entraron, solo donde el pie tapa la lista.
    expect([CELULAR, COMPU, CHICA].map((p) => en(p)(el(".ji-ultimos"), "display"))).toEqual(["block", "none", "none"]);
    // Mientras falta gente no: taparía un pedazo del QR, que es lo que hay que mostrar.
    el(".ji-fijo").removeAttribute("data-listo");
    for (const p of [CELULAR, COMPU]) expect(en(p)(el(".ji-fijo"), "position"), String(p.ancho)).not.toBe("sticky");
    // El QR mide lo mismo que con gente: no se achica al llegar la segunda persona, que es mientras lo escanean.
    expect(en(CELULAR)(el(".ji-qr img"), "max-width")).toContain("max(260px");
  });

  it("Mis sorteos vacío es una tarjeta como las demás, sin el reloj de antes", () => {
    poner('<main><section class="block" id="hist-vacio"><div class="body"><span class="vacio-ico"></span></div></section></main>');
    const de = en(CELULAR);
    expect([de(el("#hist-vacio"), "background"), de(el("#hist-vacio"), "border"), de(el("#hist-vacio"), "box-shadow")]).toEqual(["var(--vn-panel)", "0", "0 7px 0 var(--vn-canto)"]);
    expect(de(el(".vacio-ico"), "display")).toBe("none");
  });

  it("las etiquetas de Traer la lista se leen: el navegador entiende cómo van", () => {
    poner('<div class="modal-back"><div class="modal-card importer"><span class="imp-badge">Repetido</span></div></div>');
    const de = en(CELULAR);
    expect([de(el(".imp-badge"), "font-size"), de(el(".imp-badge"), "font-weight")]).toEqual(["16px", "800"]);
    // `inherit` no puede ir dentro del atajo: el navegador descarta la declaración entera.
    for (const hoja of ["ventanas.css", "contenido.css"]) expect(readFileSync(`src/ui/ventanas/${hoja}`, "utf8")).not.toMatch(/font: [^;]*\d[^;]*\binherit;/);
  });

  it("en el botón de la cuenta hay una sola cara, también en un celular viejo que no entiende :has", () => {
    poner('<div class="cuenta-chip"><span class="cc-cara con-vn"><span class="vn-cara"></span><img class="hello-face"></span></div>');
    expect(en(CELULAR)(el(".hello-face"), "display")).toBe("none");
    expect(readFileSync("src/ui/ventanas/contenido.css", "utf8")).not.toMatch(/\.cc-cara:has/);
  });
});

describe("con la letra al 200 %", () => {
  it("una línea de estado larga se recorre en su lugar y no se come las ventanas de la plata", () => {
    poner(ventana("dlg-mandar", "", '<p class="dlg-estado">Todavía no vemos ninguno</p>'));
    const de = en(CHICA), linea = el(".dlg-estado");
    // Desde arriba: centrada, lo que sobra por arriba no se puede recorrer.
    expect([de(linea, "max-height"), de(linea, "overflow-y"), de(linea, "align-items")]).toEqual(["3.5em", "auto", "flex-start"]);
    expect(en(CELULAR)(linea, "max-height")).toBeNull();
  });

  it("el comprobante baja de renglón y el nombre del sorteo se lee entero", () => {
    poner(ventana("", '<ul class="acct-rows"><li class="acct-row"><div class="acct-rt"><b class="acct-rtitle">Cena para dos</b></div></li></ul>'));
    const de = en(CHICA);
    expect([de(el(".acct-row"), "flex-direction"), de(el(".acct-rtitle"), "white-space")]).toEqual(["column", "normal"]);
    expect(en(CELULAR)(el(".acct-row"), "flex-direction")).not.toBe("column");
  });

  it("la marca Ahora baja a su renglón y no pisa la explicación", () => {
    document.body.dataset.tab = "nuevo";
    poner('<main><section id="sec-participants"><div class="momento-menu"><button class="momento-op"><span class="momento-op-textos"><b>Oficial</b></span><span class="momento-op-dato">Ahora</span></button></div></section></main>');
    const de = en(CHICA);
    expect([de(el(".momento-op"), "flex-wrap"), de(el(".momento-op-dato"), "flex-basis", "flex")]).toEqual(["wrap", "100%"]);
    expect(en(CELULAR)(el(".momento-op"), "flex-wrap")).not.toBe("wrap");
  });

  it("el menos y el más entran sin salirse por los costados", () => {
    poner(ventana("dlg-pago", '<div class="pago-contador"><button class="pago-contador-boton">-</button><span class="pago-contador-n">1</span></div>'));
    const de = en(CHICA);
    expect([de(el(".pago-contador"), "gap"), de(el(".pago-contador-boton"), "min-width"), de(el(".pago-contador-n"), "min-width")]).toEqual(["4px", "48px", "2ch"]);
  });
});
