// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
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

describe("el viaje sin el micro", () => {
  it("la frase de la espera se ve, y sola: si la persona se está buscando, le deja el lugar", () => {
    const regla = /\n(#vivo#vivo\[data-cara="viaje"\]\[data-sin-micro\] > \.espera-reloj) \{([^}]*)\}/.exec(css);
    expect(regla?.[2]).toMatch(/clip-path: none/);
    expect(regla?.[2]).toMatch(/width: auto/);
    // La que la esconde pide :has: donde no existe, que es donde el micro no se dibuja, la frase tiene que quedar.
    const esconde = css.split("\n").filter((l) => l.includes("[data-sin-micro]") && l.includes(":has("));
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
    const angosta = noche.slice(noche.indexOf("\n@media (max-width: 260px) {"));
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

describe("con un premio solo, a quien no se buscó", () => {
  const noche = readFileSync("src/juntos/mundo/noche.css", "utf8");
  /** Lo último que dicen las reglas de fuera de una pantalla chica sobre si se ve Buscarme. */
  const seVe = (botones: string, estado: string, busca = false): boolean => {
    document.body.innerHTML = `<main id="vivo" data-cara="gano"${busca ? " data-busca" : ""}><div class="vv-fondo"></div><div class="jv-cuerpo"><div class="vv-escena">${botones}</div><div class="jv-soy-lugar" data-va><div class="jv-soy" data-estado="${estado}"></div></div></div></main>`;
    const lugar = document.querySelector(".jv-soy-lugar") as HTMLElement;
    return !/display: none/.test([...`${css}\n${noche}`.matchAll(/^(#vivo[^{\n]*\.jv-soy-lugar\S*) \{([^}]*display[^}]*)\}/gm)].filter(([, sel]) => lugar.matches(sel as string)).at(-1)?.[2] ?? "");
  };
  const FIN = '<div class="vv-acciones"><button data-otra-vez></button></div>', VARIOS = '<div class="vv-acciones"><button data-otra-vez></button><button class="vv-ver-todos"></button></div>';

  it("Buscarme queda a la vista debajo de los botones. Con premios por salir, con otros por ver o si ya se encontró, no", () => {
    expect(seVe(FIN, "mira")).toBe(true);
    expect(seVe(FIN, "hola")).toBe(false);
    expect(seVe(VARIOS, "mira")).toBe(false);
    expect(seVe('<div class="vv-acciones vv-sola"></div>', "mira")).toBe(false);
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
