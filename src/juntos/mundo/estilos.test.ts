// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cascada } from "../../ui/ventanas/cascada-prueba";
import { loDeAbajo } from "./gano";

const css = readFileSync("src/juntos/mundo/vivo.css", "utf8");
/** Los selectores de la regla que pone esto, con el cuerpo de la página en ese estado. */
const vale = (sel: string, cara: string, busca: boolean): boolean => {
  document.body.innerHTML = `<main id="vivo" data-cara="${cara}"${busca ? " data-busca" : ""}><div class="vv-fondo"></div></main>`;
  return document.querySelector(sel) !== null;
};

describe("el celular claro cuando alguien se busca de nuevo", () => {
  it("la letra clara y el velo de noche van siempre juntos: nunca letra oscura sobre lo oscuro", () => {
    const velo = /^(#vivo[^{]*) \.vv-fondo::after \{ background: linear-gradient\(rgb\(23 17 38/m.exec(css)?.[1] ?? "", letra = /^(#vivo[^{]*) \{ color: var\(--vv-crema\)/m.exec(css)?.[1] ?? "";
    expect(velo).not.toBe("");
    expect(letra).not.toBe("");
    for (const cara of ["quien", "hola", "mira", "viaje", "linea", "gano", "todos", "aviso"]) for (const busca of [true, false]) expect(vale(velo, cara, busca), `${cara} ${busca}`).toBe(vale(letra, cara, busca));
  });
});

describe("lo que se escribe en ¿Quién sos?", () => {
  it("el campo se ve solo donde la letra va con su fondo: en la entrada, o con la pregunta tapando lo demás", () => {
    const seVe = [...css.matchAll(/^([^\n{]*\.jv-soy-lugar[^\n{]*) \{ display: flex;/gm)].map((m) => m[1] ?? "");
    expect(seVe).toEqual(['#vivo:is([data-cara="quien"], [data-busca]) .jv-soy-lugar']);
  });
});

describe("Ver de nuevo en el mundo quieto", () => {
  it("con la pantalla baja, cuántos quedan va al lado de Saltar y no debajo (#955)", () => {
    const noche = readFileSync("src/juntos/mundo/noche.css", "utf8"), regla = /^(.*\.mundo-baja \.mundo-cuenta) \{ left: calc\((.+) \+ (\d+)px\); \}/m.exec(noche);
    document.body.className = "pagina-viva";
    const corre = (conSaltar: boolean): boolean => {
      document.body.innerHTML = `<div class="stadium"><button id="st-skip"${conSaltar ? "" : " hidden"}></button><div class="mundo-show mundo-baja"><div class="mundo-cuenta"></div></div></div>`;
      return document.querySelector(regla?.[1] ?? "nada") !== null;
    };
    expect([corre(true), corre(false)]).toEqual([true, false]);
    // Saltar mide 82 px, y empieza donde la barra deja de dejarle lugar a la muesca: los dos salen del mismo borde.
    expect(Number(regla?.[3])).toBeGreaterThan(82);
    const barra = /\n  \.st-top \{\n    padding: ([^;]+);/.exec(readFileSync("src/styles.css", "utf8").replaceAll("\r\n", "\n"))?.[1] ?? "";
    expect(regla?.[2]).toContain("safe-area-inset-left");
    expect(barra.endsWith(` 12px ${regla?.[2]}`)).toBe(true);
    document.body.className = "";
  });
});

describe("el viaje sin el micro", () => {
  it("la frase de la espera se ve, y sola: si la persona se está buscando, le deja el lugar", () => {
    const regla = /\n(#vivo#vivo\[data-cara="viaje"\]\[data-sin-micro\] > \.espera-reloj) \{([^}]*)\}/.exec(css);
    expect(regla?.[2]).toMatch(/clip-path: none/);
    expect(regla?.[2]).toMatch(/width: auto/);
    // La que la esconde es la de buscarse, y no pide :has: donde no existe es donde el micro no se dibuja, y la frase tiene que quedar.
    const esconde = css.split("\n").filter((l) => l.includes("[data-sin-micro]") && l.includes("[data-busca]"));
    expect(esconde).toHaveLength(1);
    expect(css.indexOf(esconde[0] ?? "")).toBeGreaterThan(regla?.index ?? Infinity);
  });
});

describe("el lugar de los botones en la escena de quien ganó", () => {
  const con = (y: number): HTMLElement => {
    const caja = document.createElement("div"), botones = document.createElement("div");
    botones.className = "vv-acciones";
    Object.defineProperty(botones, "offsetTop", { value: y });
    caja.append(botones);
    return caja;
  };
  it("es el que ocupan de verdad, y nunca se lleva toda la pantalla", () => {
    expect(loDeAbajo(con(440), 640)).toBe(200);
    expect(loDeAbajo(con(100), 640)).toBeCloseTo(640 * 0.52);
    expect(loDeAbajo(document.createElement("div"), 640)).toBe(0);
  });
  it("sin botones, el pie cuenta solo si creció con la letra del teléfono", () => {
    document.body.innerHTML = `<main id="vivo"><div class="vv-escena"></div><div class="vv-pie"></div></main>`;
    const caja = document.querySelector(".vv-escena") as HTMLElement, pie = document.querySelector(".vv-pie") as HTMLElement;
    const mide = (alto: number, y: number): void => void Object.defineProperties(pie, { offsetHeight: { value: alto, configurable: true }, offsetTop: { value: y, configurable: true } });
    mide(66, 562);
    expect(loDeAbajo(caja, 640)).toBe(0);
    mide(140, 488);
    expect(loDeAbajo(caja, 640)).toBe(152);
    pie.hidden = true;
    expect(loDeAbajo(caja, 640)).toBe(0);
  });
});

describe("con todo a la vista, en lo más bajo y con el zoom al doble", () => {
  const noche = readFileSync("src/juntos/mundo/noche.css", "utf8").replace(/\r/g, "");
  it("lo que sigue lo dice el lector: el lugar es de los nombres", () => {
    const chicas = /@media ([^{]*) \{\s*\/\* Lo que sigue lo dice el lector[^@]*/.exec(noche);
    expect(chicas?.[1]).toContain("(max-height: 340px)");
    expect(chicas?.[1]).toContain("(max-width: 260px)");
    expect(chicas?.[0]).toMatch(/\.jv-sigue:has\([^{]*\{ position: absolute; width: 1px;/);
  });

  it("si la noche se corta, lo que se le dice a quien ganó va más chico: a su tamaño de siempre le tapaba el apellido", () => {
    const angosta = noche.slice(noche.indexOf("/* Con el zoom al 200 % en un celular, los tres van en una fila"));
    expect(angosta.slice(0, angosta.indexOf("\n}"))).toMatch(/\.vv-acciones > \.jv-sigue \{[^}]*font-size: 14px;/);
    // A quien no ganó ya se la despide arriba de los botones: con todo junto no entraba.
    expect(angosta.slice(0, angosta.indexOf("\n}"))).toMatch(/\.vv-acciones:is\(:has\(> \.vv-no\), :has\(> \.vv-boton\[data-irse\]\)\) > \.jv-sigue \{ position: absolute; width: 1px;/);
  });

  it("se desplaza la pantalla entera y no una ventanita con la lista: ninguna otra regla le pone un alto en una pantalla baja", () => {
    const bajas = /@media ([^{]*) \{(?:(?!\n\}).)*\.vv-tabla \{ min-height: 0; overflow: visible; \}/s.exec(noche)?.[1] ?? "";
    for (const cual of ["(min-aspect-ratio: 1/1) and (max-height: 560px)", "(max-aspect-ratio: 1/1) and (max-height: 700px)", "(max-width: 260px)"]) expect(bajas).toContain(cual);
    // La de siempre y la de acá.
    expect(noche.match(/\.vv-tabla \{[^}]*min-height/g)).toHaveLength(2);
  });
});

describe("Ver de nuevo en el celular", () => {
  const noche = readFileSync("src/juntos/mundo/noche.css", "utf8");
  it("Saltar se ve mientras dura, y en el sorteo de verdad arriba del juego no hay nada", () => {
    const deArriba = [...noche.matchAll(/^(body\.pagina-viva \.st-top\S*) \{([^}]*)\}/gm)];
    const seVe = (oculto: boolean): boolean => {
      document.body.innerHTML = `<div class="stadium"><div class="st-top"><button id="st-skip"${oculto ? " hidden" : ""}></button></div></div>`;
      document.body.className = "pagina-viva";
      const barra = document.querySelector(".st-top") as HTMLElement;
      return !/display: none/.test(deArriba.filter(([, sel]) => barra.matches(sel as string)).at(-1)?.[2] ?? "");
    };
    expect(seVe(true)).toBe(false);
    expect(seVe(false)).toBe(true);
    // Y no se esconde solo a los pocos segundos, como en la sala.
    expect(noche).toMatch(/body\.pagina-viva \.stadium \.st-actions \{ opacity: 1;/);
  });
});

describe("elegir el nombre del enlace", () => {
  const ELIGE = '<div class="nom" data-paso="elige"><p class="nom-placa borrador">x</p><p class="nom-estado"></p><button data-nom-usar></button></div>';
  it.each([
    ["la pantalla grande", "src/juntos/mundo/pantalla.css", `<div class="vp"><div class="vp-qr"><p class="vp-lema"></p><div class="sala-nom vp-nom">${ELIGE}</div><p class="vp-estado"></p></div></div>`, ".vp-lema, .vp-estado"],
    ["la invitación", "src/juntos/invitar.css", `<div class="jv-invitar"><div class="jv-invitar-lado"><p class="jv-invitar-chica"></p><div class="nom-lugar">${ELIGE}</div></div></div>`, ".jv-invitar-chica"],
  ])("en %s, lo que dice si está libre guarda su lugar aunque no diga nada: si aparece de golpe, el botón se corre debajo del dedo", (_, hoja, html, suyos) => {
    document.body.innerHTML = html;
    const estado = document.querySelector(".nom-estado") as Element;
    // Las dos hojas bajan por separado, y cualquiera puede llegar última.
    for (const hojas of [["src/nombre/nombre.css", hoja], [hoja, "src/nombre/nombre.css"]]) for (const p of [{ ancho: 390, alto: 844 }, { ancho: 1366, alto: 768 }]) {
      const de = cascada(hojas, p);
      expect([de(estado, "display"), de(estado, "min-height")], hojas.join(" ")).toEqual(["flex", "1.55em"]);
      // Los textos propios de esa pantalla, sin nada que decir, siguen sin ocupar lugar.
      for (const e of document.querySelectorAll(suyos)) expect(de(e, "display"), e.className).toBe("none");
    }
  });
});

describe("lo que dice si está libre", () => {
  it("guarda el alto de Mirando si está libre, que con el zoom o la letra al doble lleva dos renglones: el mismo texto, sin verse y sin correr al otro", () => {
    document.body.innerHTML = '<div class="nom" data-paso="elige"><p class="nom-estado" data-espera="Mirando si está libre"></p></div><div class="nom" data-paso="puesto"><p class="nom-estado">x</p></div>';
    const de = cascada(["src/nombre/nombre.css"], { ancho: 195, alto: 422 }, "::after"), [elige, puesto] = [...document.querySelectorAll(".nom-estado")] as [Element, Element];
    expect([de(elige, "content"), de(elige, "visibility"), de(elige, "width"), de(elige, "margin-left")]).toEqual(["attr(data-espera)", "hidden", "100%", "calc(-100% - 8px)"]);
    // El que se corre es lo que mide el hueco entre los dos.
    expect(cascada(["src/nombre/nombre.css"], { ancho: 195, alto: 422 })(elige, "gap")).toBe("8px");
    expect(de(puesto, "content")).toBeNull();
  });
});

describe("cambiar el nombre corto en la pantalla grande", () => {
  it("es el lápiz solo: la letra de los demás botones no le escribe su texto encima", () => {
    document.body.innerHTML = '<div class="vp"><div class="sala-nom vp-nom"><div class="nom" data-paso="puesto"><button data-nom-cambiar></button><button data-nom-usar></button></div></div></div>';
    const suyas = (sel: string): string[] => {
      const boton = document.querySelector(sel) as HTMLElement;
      return [...readFileSync("src/juntos/mundo/pantalla.css", "utf8").matchAll(/^(\.vp [^{\n]* button[^{:\n]*) \{([^}]*)\}/gm)].filter(([, s]) => boton.matches(s as string)).map(([, , dice]) => dice as string);
    };
    expect(suyas("[data-nom-usar]").at(0)).toMatch(/font: 800 17px/);
    expect(suyas("[data-nom-cambiar]").at(-1)).toMatch(/padding: 0; font-size: 0;/);
  });
});

describe("lo que se tocó y tarda en bajar", () => {
  it("se aclara, y la persona sabe que su toque llegó", () => {
    const [, sel = "", dice = ""] = /^([^{}\n]*\[aria-busy="true"\]) \{([^}]*)\}/m.exec(readFileSync("src/juntos/mundo/noche.css", "utf8")) ?? [];
    expect(dice).toMatch(/opacity: \.\d/);
    document.body.innerHTML = '<main id="vivo"><div class="vv-acciones"><button aria-busy="true"></button><button></button></div></main>';
    expect([...document.querySelectorAll("button")].map((b) => b.matches(sel))).toEqual([true, false]);
  });
});

describe("lo que se mueve mientras se espera", () => {
  it("la foto de pantalla entera, que va desenfocada, no se mueve sin parar", () => {
    const foto = [...css.matchAll(/[^{}]*\.vv-foto[^{}]*\{([^}]*)\}/g)].map((m) => m[1] ?? "");
    expect(foto.some((r) => r.includes("blur("))).toBe(true);
    expect(foto.filter((r) => r.includes("infinite"))).toEqual([]);
  });
});

describe("el nombre del lugar, en una pantalla acostada", () => {
  it("va arriba a la izquierda, y ahí no queda nada encima", () => {
    const acostada = /@media \(min-width: 560px\) and \(min-aspect-ratio: 1\/1\) \{([^@]*?)\n\}/.exec(css.replace(/\r/g, ""))?.[1] ?? "";
    const [arriba, sonido] = [...acostada.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [(m[1] ?? "").trim(), m[2] ?? ""] as const);
    document.body.innerHTML = '<main id="vivo" class="con-micro" data-cara="viaje"><div class="espera-top"><div><button class="jv-sonido"></button></div></div></main>';
    expect(document.querySelector(arriba?.[0] ?? "")?.className).toBe("espera-top");
    expect(arriba?.[1]).toContain("justify-content: flex-end");
    expect(document.querySelector(sonido?.[0] ?? "")?.className).toBe("jv-sonido");
    expect(sonido?.[1]).toContain("margin-left: 0");
  });
});

describe("tu ventanilla del micro", () => {
  it("la marca va abajo de su ventanilla, y no arriba, donde salen los saludos de los demás", () => {
    const noche = readFileSync("src/juntos/mundo/noche.css", "utf8"), marca = /\.mi-gente\[data-yo\]::after \{ content: "Vos";([^}]*)\}/.exec(noche)?.[1] ?? "";
    expect(marca).toContain("bottom: ");
    expect(marca).not.toContain("top: ");
  });
});

describe("el pie con la letra grande", () => {
  it("ninguna regla le pone un alto fijo: crece con lo que dice", () => {
    const reglas = [...css.matchAll(/([^{}]*\.vv-pie(?:\.[\w-]+|:not\([^)]*\))*) \{([^}]*)\}/g)].map((m) => m[2] ?? "");
    expect(reglas.length).toBeGreaterThan(5);
    expect(reglas.filter((r) => /(?:^|[;\s])height:/.test(r))).toEqual([]);
  });
});

describe("a quien no se buscó, con quien ganó a la vista", () => {
  const noche = readFileSync("src/juntos/mundo/noche.css", "utf8");
  /** Lo último que dicen las reglas de fuera de una pantalla chica sobre si se ve Buscarme. */
  const seVe = (botones: string, estado: string, busca = false): boolean => {
    document.body.innerHTML = `<main id="vivo" data-cara="gano"${busca ? " data-busca" : ""}><div class="vv-fondo"></div><div class="jv-cuerpo"><div class="vv-escena">${botones}</div><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="${estado}"></div></div></div></main>`;
    const lugar = document.querySelector(".jv-soy-lugar") as HTMLElement;
    return !/display: none/.test([...`${css}\n${noche}`.matchAll(/^(#vivo[^{\n]*\.jv-soy-lugar\S*) \{([^}]*display[^}]*)\}/gm)].filter(([, sel]) => lugar.matches(sel as string)).at(-1)?.[2] ?? "");
  };
  const FIN = '<div class="vv-acciones"><button data-otra-vez></button></div>', VARIOS = '<div class="vv-acciones"><button data-otra-vez></button><button class="vv-ver-todos"></button></div>';

  it("Buscarme queda siempre a la vista, también con premios por salir o con otros por ver. Si ya se encontró, no", () => {
    for (const botones of [FIN, VARIOS, '<div class="vv-acciones vv-sola"></div>']) expect([seVe(botones, "mira"), seVe(botones, "hola")]).toEqual([true, false]);
  });

  it("y mientras se busca, el campo se ve, con la foto del lugar atrás y no lo oscuro: la letra ahí es oscura", () => {
    expect(seVe(FIN, "pregunta", true)).toBe(true);
    const oscuro = [...noche.matchAll(/^(#vivo[^{\n]*\.vv-fondo) \{ background: #171126; \}/gm)].map((m) => m[1] as string);
    expect(oscuro).toHaveLength(1);
    expect(document.querySelector(oscuro[0] as string)).toBeNull();
    seVe(FIN, "mira");
    expect(document.querySelector(oscuro[0] as string)).not.toBeNull();
  });
});

describe("Buscarme en la lista con un premio solo", () => {
  it("va debajo de los botones y entero: nada de cuando iba arriba lo corre de su lugar", () => {
    const debajo = readFileSync("src/juntos/mundo/noche.css", "utf8").split(/\r?\n/).filter((l) => l.includes(":not(:has(.vv-ver-todos)) .jv-soy-lugar"));
    expect(debajo).toHaveLength(1);
    expect(debajo[0]).toMatch(/\{ position: relative; inset: auto;/);
  });
});

/** La hoja como queda en una pantalla de ese tamaño: de cada `@media`, solo lo que vale ahí. */
const enPantalla = (hoja: string, ancho: number, alto: number): string =>
  hoja.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media ([^{]*)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, (_todo, cuando: string, reglas: string) => {
    const vale = (parte: string): boolean => {
      const [, lado, que, n] = /^\((min|max)-(width|height|aspect-ratio): ([\d.]+)(?:px|\/1)\)$/.exec(parte) ?? [];
      const mide = que === "width" ? ancho : que === "height" ? alto : ancho / alto;
      return lado !== undefined && (lado === "min" ? mide >= Number(n) : mide <= Number(n));
    };
    return cuando.split(",").some((c) => (c.match(/\([^()]*\)/g) ?? [""]).every(vale)) ? reglas : "";
  });
/** Lo que vale una propiedad para ese elemento: gana la regla que más pesa y, si pesan igual, la última. */
const loQueVale = (hoja: string, el: Element, que: string): string => {
  const cuantos = (x: string, de: RegExp): number => x.match(de)?.length ?? 0;
  /** Dónde cierra el paréntesis que se abre en `i`. */
  const cierra = (x: string, i: number): number => {
    let hondo = 0;
    for (let j = i; j < x.length; j++) if (x[j] === "(") hondo++;
    else if (x[j] === ")" && --hondo === 0) return j;
    return x.length;
  };
  /** Cada selector de una lista, sin cortar los que llevan otra lista adentro. */
  const deAUno = (sels: string): string[] => {
    const van = [""];
    for (let i = 0; i < sels.length; i++) {
      if (sels[i] === ",") van.push("");
      else {
        const hasta = sels[i] === "(" ? cierra(sels, i) : i;
        van[van.length - 1] += sels.slice(i, hasta + 1);
        i = hasta;
      }
    }
    return van.map((x) => x.trim());
  };
  /** Lo que va en `:where` no pesa. */
  const sinDonde = (x: string): string => {
    const i = x.indexOf(":where(");
    return i < 0 ? x : sinDonde(x.slice(0, i) + x.slice(cierra(x, i) + 1));
  };
  const pesa = (sel: string): number => {
    const x = sinDonde(sel).replace(/:(?:is|not|has)\(([^,()]*)[^()]*\)/g, "$1");
    return 100 * cuantos(x, /#/g) + 10 * cuantos(x, /[.[]|:(?!:)/g) + cuantos(x, /(?:^|[\s>+~])[a-z]/g);
  };
  const esDe = (sel: string): boolean => {
    try {
      return el.matches(sel);
    } catch {
      return false;
    }
  };
  let mejor = -1, dice = "";
  for (const [, sels = "", cuerpo = ""] of hoja.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const v = [...cuerpo.matchAll(new RegExp(`(?:^|[;\\s])${que}: ([^;]*)`, "g"))].at(-1)?.[1];
    if (v === undefined) continue;
    for (const sel of deAUno(sels).filter(esDe)) if (pesa(sel) >= mejor) [mejor, dice] = [pesa(sel), v.trim()];
  }
  return dice;
};
/** Lo mismo, con el valor de la variable que use, si en esa pantalla tiene otro. */
const conSuVariable = (hoja: string, el: Element, que: string): string => loQueVale(hoja, el, que).replace(/var\((--[a-z-]+), ([^()]*)\)/g, (_, cual: string, siNo: string) => loQueVale(hoja, document.getElementById("vivo") as Element, cual) || siNo);
const pone = (cara: string, escena: string, clase = ""): ((sel: string) => Element) => {
  document.body.innerHTML = `<main id="vivo" class="${clase}" data-cara="${cara}"><div class="espera-top"><p class="jv-red"></p></div><div class="jv-cuerpo"><div class="vv-escena">${escena}<div class="vv-barra"></div></div></div></main>`;
  return (sel) => document.querySelector(sel) as Element;
};
const PARADOS = [[360, 640], [390, 844], [360, 520], [320, 568]] as const, ACOSTADOS = [[740, 360], [844, 390], [667, 375], [640, 290], [568, 320]] as const;

describe("la fiesta de quien ganó", () => {
  it.each(PARADOS)("en %i por %i la cruz no va en el renglón de ¡Ganaste! si el celular es angosto", (ancho, alto) => {
    const $ = pone("gano", '<button class="vv-cerrar"></button>'), arriba = loQueVale(enPantalla(css + readFileSync("src/juntos/mundo/noche.css", "utf8"), ancho, alto), $(".vv-cerrar"), "top");
    expect(arriba.includes("56px")).toBe(ancho < 380);
  });

  it.each([[195, 422, true], [206, 392, true], [320, 568, false], [390, 844, false], [844, 390, false], [1366, 768, false]] as const)("en %i por %i, a quien se eligió recién la cruz le va solo donde No soy yo no se ve", (ancho, alto, va) => {
    const $ = pone("gano", '<div class="vv-acciones"><button class="vv-boton" data-no-soy></button></div><button class="vv-boton vv-cerrar" data-angosto></button>'), hoja = enPantalla(css + readFileSync("src/juntos/mundo/noche.css", "utf8"), ancho, alto);
    expect([loQueVale(hoja, $(".vv-cerrar"), "display") !== "none", loQueVale(hoja, $("[data-no-soy]"), "display") !== "none"]).toEqual([va, !va]);
  });
});

describe("¡Ganaste! y No soy yo, a la vez", () => {
  const hojas = css + readFileSync("src/juntos/mundo/noche.css", "utf8");
  it.each([[206, 392, true], [320, 568, false], [412, 785, false], [568, 320, true], [844, 390, true], [1366, 768, true]] as const)("en el viaje, en %i por %i, uno no tapa al otro", (ancho, alto, baja) => {
    document.body.innerHTML = '<main id="vivo" class="con-micro" data-cara="viaje"><div class="espera-top"><button class="vv-gane"></button></div><div class="jv-cuerpo"><div class="jv-soy-lugar" data-va></div></div></main>';
    // Donde van los dos a la derecha, o no entran, No soy yo va en el renglón de abajo.
    expect(loQueVale(enPantalla(hojas, ancho, alto), document.querySelector(".jv-soy-lugar") as Element, "top").includes("56px")).toBe(baja);
  });

  it.each([[195, 422, true], [280, 560, true], [320, 568, true], [360, 640, false], [568, 320, false], [844, 390, false], [1366, 768, false]] as const)("en la espera de la lista que sigue, en %i por %i, uno no tapa al otro, y lo que se lee empieza después", (ancho, alto, baja) => {
    const hoja = enPantalla(hojas, ancho, alto);
    for (const cara of ["hola", "mira"]) {
      document.body.innerHTML = `<main id="vivo" data-cara="${cara}" data-gane><div class="espera-top"><button class="vv-gane"></button><p class="jv-red" hidden></p></div><div class="jv-cuerpo"><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="hola"></div></div></div></main>`;
      const de = (sel: string, que: string): string => loQueVale(hoja, document.querySelector(sel) as Element, que), arriba = (): number => Number(/ ([\d.]+)px\)$/.exec(de(".jv-cuerpo", "padding-top"))?.[1]);
      expect(de(".jv-soy-lugar", "top").includes("56px"), cara).toBe(baja);
      // El botón mide 48.
      if (baja) expect(arriba(), cara).toBeGreaterThanOrEqual(56 + 48);
      (document.querySelector(".jv-red") as HTMLElement).hidden = false;
      if (baja) expect([de(".jv-red", "top"), arriba() > 112 + 48], cara).toEqual(["112px", true]);
      if (ancho === 568) expect(de(".jv-soy-lugar", "top"), cara).toContain("56px");
    }
  });

  it.each([[195, 422], [206, 392], [280, 560]])("en %i por %i, si se corta internet el aviso va debajo de No soy yo, y no tapado por él", (ancho, alto) => {
    document.body.innerHTML = '<main id="vivo" class="con-micro" data-cara="viaje" data-gane><div class="espera-top"><button class="vv-gane"></button><p class="jv-red"></p></div><div class="jv-cuerpo"><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="hola"></div></div></div></main>';
    const hoja = enPantalla(hojas, ancho, alto), baja = (sel: string): string => loQueVale(hoja, document.querySelector(sel) as Element, "top");
    // Los dos cuentan desde el mismo margen de arriba. El botón mide 48.
    expect([baja(".jv-soy-lugar").includes("56px"), loQueVale(hoja, document.querySelector(".jv-red") as Element, "position"), baja(".jv-red")]).toEqual([true, "absolute", "112px"]);
  });

  it.each([[568, 320], [844, 390], [1366, 768]])("acostado en %i por %i, Buscarme en la lista no tapa En vivo", (ancho, alto) => {
    document.body.innerHTML = '<main id="vivo" class="con-micro" data-cara="viaje"><div class="espera-top"><span class="en-vivo"></span><button class="vv-gane" hidden></button></div><div class="jv-cuerpo"><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="mira"></div></div></div></main>';
    const hoja = enPantalla(hojas, ancho, alto);
    expect(loQueVale(hoja, document.querySelector(".espera-top") as Element, "justify-content")).toBe("flex-end");
    expect(loQueVale(hoja, document.querySelector(".jv-soy-lugar") as Element, "top")).toContain("56px");
  });

  it("adentro de la fiesta, con el zoom al 200 % se sigue leyendo: los demás botones quedan en su dibujo", () => {
    const $ = pone("todos", '<div class="vv-acciones"><button class="vv-boton" data-no-soy></button><button class="vv-boton" data-otra-vez></button></div>'), hoja = enPantalla(hojas, 206, 392);
    expect([loQueVale(hoja, $("[data-no-soy]"), "font-size"), loQueVale(hoja, $("[data-otra-vez]"), "font-size")]).toEqual(["16px", "0"]);
  });
});

describe("los botones de quien se enteró tarde", () => {
  const hojas = css + readFileSync("src/juntos/mundo/noche.css", "utf8");
  it.each([[320, 568, "1 0 100%"], [390, 664, "1 0 100%"], [1366, 768, "1 0 100%"], [844, 390, "1 0 auto"]] as const)("en %i por %i, No soy yo no les quita el lugar a los otros tres", (ancho, alto, ocupa) => {
    document.body.innerHTML = '<main id="vivo" data-cara="gano"><div class="vv-escena"><div class="vv-acciones"><button class="vv-boton" data-otra-vez></button><button class="vv-boton" data-no-soy></button></div></div></main>';
    expect(loQueVale(enPantalla(hojas, ancho, alto), document.querySelector("[data-no-soy]") as Element, "flex")).toBe(ocupa);
  });
});

describe("al llegar tarde", () => {
  const hojas = css + readFileSync("src/juntos/mundo/noche.css", "utf8"), TAMANOS = [[195, 422], [360, 640], [412, 785], [844, 390], [1366, 768]] as const;
  it.each(TAMANOS)("en %i por %i, quien dejó su nombre a medias lee cuánto falta en el lugar de En vivo, y sin internet ese lugar es del aviso", (ancho, alto) => {
    const hoja = enPantalla(hojas, ancho, alto);
    document.body.innerHTML = '<main id="vivo" data-cara="quien"><div class="espera-top"><span class="en-vivo"></span><p class="jv-red" hidden></p></div><div class="jv-cuerpo"></div><p class="espera-reloj sr-only"><span>La lista ya se cerró.</span> Falta un momento</p></main>';
    const de = (sel: string, que: string): string => loQueVale(hoja, document.querySelector(sel) as Element, que);
    expect([de(".espera-reloj", "clip-path"), de(".en-vivo", "display")]).toEqual(["none", "none"]);
    // En lo más angosto entra una frase: la otra la dice el lector.
    expect(de(".espera-reloj > span", "clip-path") === "inset(50%)").toBe(ancho < 300);
    (document.querySelector(".jv-red") as HTMLElement).hidden = false;
    expect(de(".espera-reloj", "clip-path")).not.toBe("none");
  });

  it.each(TAMANOS)("en %i por %i, con lo que salió a la vista, No soy yo va arriba, al lado del parlante", (ancho, alto) => {
    const hoja = enPantalla(hojas, ancho, alto);
    for (const cara of ["gano", "todos"]) {
      document.body.innerHTML = `<main id="vivo" data-cara="${cara}" data-corrige><div class="espera-top"></div><div class="jv-cuerpo"><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="hola"></div></div></div><div class="vv-pie"></div></main>`;
      const de = (sel: string, que: string): string => loQueVale(hoja, document.querySelector(sel) as Element, que);
      expect([de(".jv-soy-lugar", "display"), de(".jv-soy-lugar", "position")], cara).toEqual(["block", "fixed"]);
    }
  });

  it("cuando el en vivo termina, la fila de arriba se ve solo si hay algo ganado que abrir", () => {
    const hoja = enPantalla(hojas, 390, 844), se = (gane: boolean): string => {
      document.body.innerHTML = `<main id="vivo" data-cara="aviso"${gane ? " data-gane" : ""}><div class="espera-top"></div></main>`;
      return loQueVale(hoja, document.querySelector(".espera-top") as Element, "display");
    };
    expect([se(true), se(false)]).toEqual(["flex", "none"]);
  });
});

describe("en el celular de quien juega en la sala", () => {
  const hojas = css + readFileSync("src/ui/participante-vestido.css", "utf8");
  const DICE = '<div class="vv-dice-hola"><h1 class="jv-soy-hola corto"></h1><h1 class="jv-soy-hola pv-largo"></h1><details class="pv-lista" open><summary class="vv-boton"></summary><ol class="pv-gente"></ol></details></div>';

  it.each([...PARADOS, ...ACOSTADOS])("en %i por %i un nombre largo no sale más grande que uno corto", (ancho, alto) => {
    const $ = pone("hola", DICE, "participa"), hoja = enPantalla(hojas, ancho, alto);
    const letra = (sel: string): number => {
      const [, menos, quiere = "", mas] = /^clamp\((\d+)px, (.+), (\d+)px\)$/.exec(loQueVale(hoja, $(sel), "font-size")) ?? [];
      const mide = [...quiere.matchAll(/([\d.]+)d?v([wh])/g)].map(([, n, de]) => (Number(n) * (de === "w" ? ancho : alto)) / 100);
      return Math.min(Math.max(Number(menos), Math.min(...mide)), Number(mas));
    };
    expect(letra(".corto")).toBeGreaterThan(20);
    expect(letra(".pv-largo")).toBeLessThan(letra(".corto"));
  });

  it.each([...PARADOS, ...ACOSTADOS])("en %i por %i lo que se lee y quiénes son terminan donde empieza el pie", (ancho, alto) => {
    const $ = pone("hola", DICE, "participa"), hoja = enPantalla(hojas, ancho, alto), dice = $(".vv-dice-hola"), lista = $(".pv-lista > ol");
    // Si no entra, se desplaza: nada de esto puede bajar sobre el pie.
    expect([loQueVale(hoja, dice, "min-height"), loQueVale(hoja, dice, "overflow")]).toEqual(["0", "hidden auto"]);
    expect(loQueVale(hoja, dice, "margin-bottom")).toMatch(/^calc\(\d\dpx/);
    // Parado va con lo demás, sin una ventanita propia. Acostado va al costado, y también termina antes del pie.
    expect(loQueVale(hoja, lista, "max-height")).toBe("");
    expect(loQueVale(hoja, lista, "position")).toBe(ancho > alto ? "absolute" : "");
    if (ancho > alto) expect(Number.parseInt(loQueVale(hoja, lista, "bottom"), 10)).toBeGreaterThan(54 + 8);
    // Ahí la lista tiene un alto fijo: sin esto los renglones se aplastan, y a un nombre de tres líneas se le leía una.
    expect(loQueVale(hoja, lista, "grid-auto-rows")).toBe(ancho > alto ? "max-content" : "");
  });

  it("con el zoom al doble, detrás de lo que se lee no queda ninguna cara", () => {
    const $ = pone("hola", `${DICE.replace(" open", "")}<div class="vv-grupo"></div><div class="vv-yo"></div>`, "participa");
    const caras = (ancho: number, alto: number): string[] => [".vv-grupo", ".vv-yo"].map((x) => loQueVale(enPantalla(hojas, ancho, alto), $(x), "visibility"));
    expect(caras(180, 320)).toEqual(["hidden", "hidden"]);
    expect(caras(360, 640)).toEqual(["", ""]);
  });
});

describe("los premios de la espera, en un celular", () => {
  const PREMIOS = '<ul class="vv-premios"><li><span class="vv-cosa"></span></li></ul>', noche = readFileSync("src/juntos/mundo/noche.css", "utf8");

  it.each([...PARADOS, ...ACOSTADOS])("en %i por %i van en su fila, debajo de lo que se lee, y no encima de la gente", (ancho, alto) => {
    const hoja = enPantalla(css + noche, ancho, alto);
    for (const cara of ["hola", "mira"]) expect(loQueVale(hoja, pone(cara, PREMIOS)(".vv-premios"), "position"), cara).toBe("static");
    expect(loQueVale(hoja, pone("quien", PREMIOS)(".vv-premios"), "position")).toBe("absolute");
  });

  it.each(PARADOS)("en %i por %i el personaje ocupa lo que queda debajo de ellos, y sin premios está donde siempre", (ancho, alto) => {
    const hoja = enPantalla(css + noche, ancho, alto), con = pone("hola", `${PREMIOS}<div class="vv-yo"></div>`)(".vv-yo");
    expect([loQueVale(hoja, con, "position"), loQueVale(hoja, con, "flex"), loQueVale(hoja, con, "min-height"), loQueVale(hoja, con, "aspect-ratio")]).toEqual(["relative", "0 1 auto", "0", "1"]);
    expect(loQueVale(hoja, pone("hola", '<ul class="vv-premios"></ul><div class="vv-yo"></div>')(".vv-yo"), "position")).toBe("absolute");
  });

  it.each([[1280, 720], [1366, 768], [1920, 1080]])("en una computadora de %i por %i los cuatro y cuántos más hay entran antes del pie", (ancho, alto) => {
    const $ = pone("mira", PREMIOS), hoja = enPantalla(css + noche, ancho, alto), [, tope, n] = /^min\((\d+)px, ([\d.]+)vh\)$/.exec(loQueVale(hoja, $(".vv-premios li"), "width")) ?? [];
    const lado = Math.min(Number(tope), (Number(n) * alto) / 100), arriba = (Number.parseFloat(loQueVale(hoja, $(".vv-premios"), "top")) * alto) / 100;
    expect(lado).toBeGreaterThan(58);
    expect(arriba + 4 * (lado + 8) + 27).toBeLessThan(alto - 82);
  });

  it("acostado, sin internet nada baja: el aviso entra en la fila de arriba", () => {
    const arriba = (ancho: number, alto: number): [string, string] => {
      const $ = pone("hola", PREMIOS), hoja = enPantalla(css + noche, ancho, alto);
      return [conSuVariable(hoja, $(".jv-cuerpo"), "padding-top"), loQueVale(hoja, $(".jv-red"), "position")];
    };
    for (const [ancho, alto] of ACOSTADOS) expect(arriba(ancho, alto), `${ancho}`).toEqual([expect.stringMatching(/ 54px\)$/), ""]);
    for (const [ancho, alto] of PARADOS) expect(arriba(ancho, alto), `${ancho}`).toEqual([expect.stringMatching(/ 112px\)$/), "absolute"]);
  });

  it("su nombre es para el lector: a la vista va el dibujo, y no le saca el lugar a nadie", () => {
    for (const [ancho, alto] of [...PARADOS, ...ACOSTADOS, [1366, 768]] as const) for (const cara of ["quien", "hola", "mira"]) {
      const $ = pone(cara, '<ul class="vv-premios"><li><span class="vv-cosa"></span><span class="vv-premio-n"></span></li></ul>'), nombre = $(".vv-premio-n"), hoja = enPantalla(css + noche, ancho, alto);
      expect([loQueVale(hoja, nombre, "width"), loQueVale(hoja, nombre, "clip-path")], `${cara} ${ancho}`).toEqual(["1px", "inset(50%)"]);
    }
  });

  it("en ¿Quién sos? no se tocan, y con algo escrito le dejan el lugar a la respuesta", () => {
    expect(css).toMatch(/#vivo\[data-cara="quien"\] \.vv-premios \{[^}]*pointer-events: none;/);
    const esconde = /:has\(([^{]*)\) \.vv-premios \{ display: none; \}/.exec(css)?.[1] ?? "";
    for (const x of [".jv-soy-ops > *", ".jv-soy-linea:not(:empty)", "input:focus", "input:not(:placeholder-shown)"]) expect(esconde).toContain(x);
  });
});

describe("lo que se lee mientras la persona se está buscando", () => {
  const noche = readFileSync("src/juntos/mundo/noche.css", "utf8").replace(/\r/g, ""), vivo = css.replace(/\r/g, "");
  it("el reloj escondido para el lector se ve cuando tiene que verse: la hoja del sitio lo esconde de las dos maneras", () => {
    const deLaPagina = readFileSync("src/styles.css", "utf8").replace(/\r/g, ""), escondida = /\n\s*\.sr-only \{([^}]*)\}/.exec(deLaPagina)?.[1] ?? "";
    expect(escondida).toMatch(/clip: rect/);
    const muestran = [...`${vivo}\n${noche}`.matchAll(/^([^{}\n]*\.espera-reloj[^{}\n]*) \{([^}]*)\}/gm)].map((m) => m[2] ?? "").filter((r) => r.includes("clip-path: none"));
    expect(muestran).toHaveLength(2);
    for (const r of muestran) expect(r).toContain("clip: auto");
  });

  it("el pie no tapa Solo quiero mirar, tampoco cuando su frase es larga: la regla que lo saca pesa más que las que lo muestran", () => {
    const pesa = (sel: string): number => (sel.match(/#vivo/g) ?? []).length;
    const suyas = [...`${vivo}\n${noche}`.matchAll(/^\s*([^{}\n@]*\.vv-pie(?:[.:\[][^\s{]*)?) \{([^}]*display: (\w+)[^}]*)\}/gm)].map((m) => ({ sel: m[1] ?? "", como: m[3] ?? "" }));
    const [saca] = suyas.filter((r) => r.sel.includes("[data-busca]"));
    expect(saca?.como).toBe("none");
    const muestran = suyas.filter((r) => r.como !== "none");
    expect(muestran.some((r) => r.sel.includes(".vv-largo"))).toBe(true);
    for (const r of muestran) expect(pesa(saca?.sel ?? ""), r.sel).toBeGreaterThan(pesa(r.sel));
  });
});

describe("el aviso de Sin internet", () => {
  const hojas = css + readFileSync("src/juntos/mundo/noche.css", "utf8"), FIN = "<button data-otra-vez></button>";
  /** Cada cara, con lo que tiene arriba a la derecha además del parlante. `baja`: en un celular parado no entran los dos. */
  const CARAS: readonly (readonly [string, string, string, string, boolean])[] = [
    ["quien", "", "pregunta", "", false], ["quien", "data-gane", "hola", "", true],
    ["hola", "", "hola", "", true], ["mira", "", "mira", "", true],
    ["viaje", "", "mira", "", true], ["viaje", "", "hola", "", false], ["viaje", "data-gane", "hola", "", true], ["viaje", "data-busca", "pregunta", "", false],
    ["linea", "", "hola", "", false], ["linea", "data-gane", "hola", "", true],
    ["gano", "", "hola", "", false], ["gano", "", "mira", "", true], ["gano", "data-corrige", "hola", "", true], ["gano", "data-gane", "hola", "", true],
    // Con un premio solo, Buscarme va debajo de los botones: arriba no hay nada que esquivar.
    ["gano", "", "mira", FIN, false], ["gano", "", "mira", `${FIN}<button class="vv-ver-todos"></button>`, true],
    ["todos", "", "mira", "", false], ["todos", "data-corrige", "hola", "", true], ["todos", "data-gane", "hola", "", true],
  ];
  const mide = (hoja: string, [cara, mas, estado, botones]: (typeof CARAS)[number], clase = ""): { fijo: boolean; arriba: number; empieza: number } => {
    document.body.innerHTML = `<main id="vivo" class="${clase}" data-cara="${cara}" ${mas}><div class="espera-top"><p class="jv-red"></p></div><div class="jv-cuerpo"><div class="vv-escena">${botones}</div><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="${estado}"></div></div></div></main>`;
    // Lo que se suma al borde de arriba, que es el mismo para todo.
    const de = (sel: string, que: string): number => {
      const vale = conSuVariable(hoja, document.querySelector(sel) as Element, que);
      return Number((/\+ ([\d.]+)px\)/.exec(vale) ?? /^([\d.]+)px$/.exec(vale))?.[1] ?? 0);
    };
    return { fijo: loQueVale(hoja, document.querySelector(".jv-red") as Element, "position") === "absolute", arriba: de(".jv-red", "top"), empieza: de(".jv-cuerpo", "top") + (de(".jv-cuerpo", "padding-top") || de(".jv-cuerpo", "padding")) };
  };

  it.each([[320, 568], [360, 640], [390, 844], [412, 915]])("en %i por %i baja a su renglón solo si arriba hay otra cosa, y lo que se lee empieza después", (ancho, alto) => {
    const hoja = enPantalla(hojas, ancho, alto);
    for (const c of CARAS) {
      const { fijo, arriba, empieza } = mide(hoja, c), dice = c.join(" ");
      expect([fijo, arriba], dice).toEqual(c[4] ? [true, arriba] : [false, 0]);
      // En dos renglones mide 52. En la espera el micro mide lo que hay, y el cuerpo no ocupa.
      if (c[0] !== "viaje") expect(empieza, dice).toBeGreaterThanOrEqual(c[4] ? arriba + 52 : 52);
      if (!c[4] && c[0] !== "viaje") expect(empieza, dice).toBeLessThan(80);
    }
  });

  it.each([[195, 422], [206, 392], [260, 560]])("con el zoom al 200 %, en %i por %i lo que se lee empieza justo después: ni tapado ni con un hueco arriba", (ancho, alto) => {
    const hoja = enPantalla(hojas, ancho, alto);
    for (const c of CARAS.filter(([cara]) => cara !== "viaje")) {
      const { fijo, arriba, empieza } = mide(hoja, c), dice = c.join(" ");
      expect([fijo, arriba], dice).toEqual(c[4] ? [true, 56] : [false, 0]);
      // Al lado del parlante ocupa hasta cuatro renglones, y en el suyo hasta tres.
      const termina = c[4] ? 56 + 64 : 81;
      expect(empieza, dice).toBeGreaterThanOrEqual(termina);
      expect(empieza, dice).toBeLessThanOrEqual(termina + 14);
    }
  });

  it.each([[560, 600], [600, 680], [690, 700], [700, 620], [720, 660], [600, 800]])("en %i por %i, una ventana ni angosta ni alta, baja sin tapar a quienes ganaron ni dejarles un hueco", (ancho, alto) => {
    const hoja = enPantalla(hojas, ancho, alto);
    for (const c of CARAS.filter(([cara, , , , baja]) => cara !== "viaje" && baja)) {
      const { fijo, arriba, empieza } = mide(hoja, c), dice = c.join(" ");
      // Ahí entra en un renglón: mide 33.
      expect([fijo, empieza >= arriba + 33, empieza <= arriba + 33 + 30], dice).toEqual([true, true, true]);
    }
  });

  it.each([[844, 390], [568, 320], [820, 1180], [1366, 768]])("en %i por %i entra en la fila de arriba: nada baja", (ancho, alto) => {
    const hoja = enPantalla(hojas, ancho, alto);
    for (const c of CARAS) expect(mide(hoja, c).fijo, c.join(" ")).toBe(false);
  });

  it.each([[320, 568], [390, 844]])("en %i por %i, en el viaje la fila que mide el micro llega hasta donde termina el aviso: el nombre del lugar no queda debajo", (ancho, alto) => {
    const hoja = enPantalla(hojas, ancho, alto);
    for (const [mas, estado, baja] of [["data-gane", "hola", true], ["", "mira", true], ["", "hola", false]] as const) for (const red of [true, false]) {
      document.body.innerHTML = `<main id="vivo" data-cara="viaje" ${mas}><div class="espera-top"><p class="jv-red"${red ? "" : " hidden"}></p><button class="vv-gane"></button><button class="jv-sonido"></button></div><div class="jv-cuerpo"><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="${estado}"></div></div></div></main>`;
      // El parlante mide 48, y el aviso baja 56 y mide 33.
      expect(loQueVale(hoja, document.querySelector(".jv-sonido") as Element, "margin-bottom"), `${mas} ${estado} ${red}`).toBe(baja && red ? `var(--baja-el-aviso, ${56 + 33 - 48}px)` : "");
    }
  });

  it("durante el juego queda arriba, aunque haya algo ganado: ahí no hay nada más", () => {
    const hoja = enPantalla(hojas, 390, 844);
    expect(mide(hoja, ["linea", "data-gane", "hola", "", true], "detras").fijo).toBe(false);
  });

  it.each([[320, 568, 52], [390, 844, 33], [844, 390, 33], [195, 422, 91]])("en %i por %i no tapa el renglón que dice que se espera a la sala", (ancho, alto, mide) => {
    const hoja = enPantalla(readFileSync("src/juntos/juntos.css", "utf8") + readFileSync("src/juntos/mundo/noche.css", "utf8"), ancho, alto), arriba = (red: boolean): string => {
      document.body.className = "pagina-viva";
      document.body.innerHTML = `<main id="vivo"><p class="jv-red"${red ? "" : " hidden"}></p></main><div class="cortina espectador-telon renglon"></div>`;
      return loQueVale(hoja, document.querySelector(".cortina") as Element, "top");
    };
    // El aviso y el renglón cuentan desde el mismo borde. El renglón va más adelante, así que empieza donde el aviso termina.
    expect(arriba(false)).toBe("0");
    expect(Number(/\+ ([\d.]+)px\)$/.exec(arriba(true))?.[1])).toBeGreaterThan(mide);
    document.body.className = "";
  });
});

describe("el renglón de esperar a la sala", () => {
  it("no llega al parlante: el sonido se puede apagar mientras dura", () => {
    const hojas = enPantalla(readFileSync("src/juntos/juntos.css", "utf8") + readFileSync("src/juntos/mundo/noche.css", "utf8"), 390, 844);
    document.body.className = "pagina-viva";
    document.body.innerHTML = '<div class="cortina espectador-telon"></div><div class="cortina espectador-telon renglon"></div>';
    const [entero, renglon] = [...document.querySelectorAll(".cortina")] as [Element, Element];
    // Su lugar: 48 px, más lo que lo separa del borde.
    expect(css).toMatch(/#vivo#vivo \.jv-sonido \{[^}]*width: 48px;/);
    expect(Number(/ ([\d.]+)px\)$/.exec(loQueVale(hojas, renglon, "right"))?.[1])).toBeGreaterThanOrEqual(48);
    expect(loQueVale(hojas, entero, "right")).toBe("");
    expect(loQueVale(hojas, renglon, "top")).toBe("0");
    // Con la cara de siempre el parlante lleva su palabra: ahí el renglón va debajo de esa fila, que mide 56 como mucho.
    document.body.className = "";
    expect(Number(/\+ ([\d.]+)px\)/.exec(loQueVale(hojas, renglon, "inset"))?.[1])).toBeGreaterThanOrEqual(56);
  });
});
