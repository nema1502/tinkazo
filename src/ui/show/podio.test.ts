// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { conSuNumero, dePregunta } from "./ganaron";
import { altoConLista, entranAlPie, letraAlPie, libreParaElPodio, llevarAlPie, loQueRodeaLaLista } from "./podio";

describe("todos juntos en el mundo del juego", () => {
  it("en el celular parado, con más de tres los nombres van en la lista", () => {
    expect([1, 3, 4].map((n) => entranAlPie(n, true))).toEqual([true, true, false]);
    expect([3, 6, 7].map((n) => entranAlPie(n, false))).toEqual([true, true, false]);
  });

  it("el podio deja lugar abajo para los nombres y los botones", () => {
    for (const [W, H] of [[1366, 768], [390, 844], [844, 390], [1920, 1080]] as const) for (const alPie of [true, false]) {
      const { libre } = libreParaElPodio(W, H, { titulo: H * 0.12, botones: H * 0.86, alPie });
      // Debajo del título: la gente de atrás no queda detrás de sus letras.
      expect(libre.y).toBeGreaterThan(H * 0.12);
      expect(libre.h).toBeGreaterThan(H * 0.19);
      expect(libre.y + libre.h).toBeLessThan(H * 0.86 - H * 0.12);
    }
  });

  it("con No está en cada nombre, el podio deja lugar para el botón", () => {
    for (const [W, H, botones] of [[1366, 768, 690], [390, 844, 694], [844, 390, 330]] as const) {
      const { libre } = libreParaElPodio(W, H, { titulo: H * 0.14, botones, alPie: true, conBoton: true });
      expect(botones - (libre.y + libre.h), `${W}x${H}`).toBeGreaterThanOrEqual(130);
      expect(libre.h).toBeGreaterThan(H * 0.3);
    }
  });

  it("con los nombres en la lista, ella va entera primero y el podio usa lo que sobra", () => {
    const en = { titulo: 100, botones: 680, quiere: 420 };
    expect(altoConLista(844, { ...en, pide: 200 })).toBe(420);
    expect(altoConLista(844, { ...en, pide: 380 })).toBe(300);
    // Si queda una franja, no hay podio que ver.
    expect(altoConLista(844, { ...en, pide: 450 })).toBeNull();
  });

  it("en el celular, con la lista que se recorre con el dedo, el podio nunca desaparece", () => {
    // Siete personas con su No está ocupan más que lo que hay.
    const en = { titulo: 96, botones: 690, quiere: 420, pide: 480 };
    expect(altoConLista(844, en)).toBeNull();
    const alto = altoConLista(844, { ...en, conElDedo: true }) as number;
    expect(alto - en.titulo).toBeGreaterThanOrEqual(844 * 0.28);
    // Y debajo se ven varios renglones enteros.
    expect(en.botones - alto).toBeGreaterThan(54 * 5);
    // Si con todo entra, no cambia nada.
    expect(altoConLista(844, { ...en, pide: 200, conElDedo: true })).toBe(420);
    // En uno de 320 por 568 la franja cede un poco: se ven los dos, el podio y tres renglones.
    expect(altoConLista(568, { titulo: 112, botones: 455, quiere: 300, pide: 620, conElDedo: true })).toBe(265);
    // Con el zoom al doble casi no hay alto: los nombres van primero.
    expect(altoConLista(422, { titulo: 90, botones: 280, quiere: 210, pide: 400, conElDedo: true })).toBeNull();
  });

  it("a la lista se le guarda también su relleno y sus márgenes, que en una pantalla enorme son más", () => {
    // Lo que dice la hoja: .4em arriba y abajo, y hasta 2 % del alto debajo.
    for (const [H, letra] of [[844, 18], [1080, 28], [1440, 37], [1600, 42], [2160, 56]] as const) {
      expect(loQueRodeaLaLista(letra, H), String(H)).toBeGreaterThanOrEqual(0.8 * letra + 0.02 * H);
      // Y lo que la columna deja arriba y abajo de ella.
      expect(loQueRodeaLaLista(letra, H, 14) - loQueRodeaLaLista(letra, H), String(H)).toBe(28);
    }
  });

  it("el número de dos que se llaman igual va con su apellido, y el nombre se lee igual", () => {
    const b = document.createElement("b");
    b.append(...conSuNumero("Carlos Choque 2"));
    expect(b.textContent).toBe("Carlos Choque 2");
    expect(b.querySelector(".sg-junto")?.textContent).toBe("Choque 2");
    expect(conSuNumero("Carlos Choque")).toEqual(["Carlos Choque"]);
    expect(conSuNumero("Persona 14")).toEqual(["Persona 14"]);
  });

  it("si al pie los nombres no llegan a la letra que se lee desde lejos, van en la lista", () => {
    const tabla = document.createElement("ol"), podios = [{ x: 300, y: 400, ancho: 200 }, { x: 600, y: 420, ancho: 200 }];
    tabla.innerHTML = "<li><b>Ana</b></li><li><b>Beto</b></li>";
    // Cada nombre pide diez letras de ancho: en su lugar de 200 entra hasta en 20.
    for (const li of tabla.children) Object.defineProperties(li, { clientWidth: { value: 200 }, scrollWidth: { get: () => parseFloat(tabla.style.getPropertyValue("--l")) * 10 } });
    expect(letraAlPie(tabla, podios, 700, 54, 18)).toBeGreaterThanOrEqual(18);
    expect(letraAlPie(tabla, podios, 700, 54, 28)).toBeNull();
  });

  it("si uno solo se llama larguísimo se achica él, y los demás se leen igual de grandes", () => {
    const tabla = document.createElement("ol"), podios = [300, 600, 900].map((x) => ({ x, y: 400, ancho: 200 }));
    tabla.innerHTML = "<li><b>Ana</b></li><li><b>Beto Maximiliano</b></li><li><b>Nora</b></li>";
    const letraDe = (li: Element): number => parseFloat((li as HTMLElement).style.fontSize || tabla.style.getPropertyValue("--l"));
    // El del medio pide el doble de ancho que los demás.
    [5, 10, 5].forEach((letras, i) => Object.defineProperties(tabla.children[i]!, { clientWidth: { value: 200 }, scrollWidth: { get: () => letraDe(tabla.children[i]!) * letras } }));
    const letra = letraAlPie(tabla, podios, 700, 54, 18) as number;
    tabla.style.setProperty("--l", `${letra}px`);
    expect(letra).toBeGreaterThan(36);
    expect([...tabla.children].map(letraDe)).toEqual([letra, 20, letra]);
    for (const li of tabla.children) expect(li.scrollWidth).toBeLessThanOrEqual(201);
    // Al medir otra vez da lo mismo: no parte de lo que quedó puesto.
    expect(letraAlPie(tabla, podios, 700, 54, 18)).toBe(letra);
  });

  it("el nombre no se come el aire de su cartel: se achica hasta entrar en su lugar, y queda centrado", () => {
    const tabla = document.createElement("ol"), podios = [{ x: 300, y: 400, ancho: 200 }];
    tabla.innerHTML = "<li><b>Mariel Valdivia</b></li>";
    const b = tabla.querySelector("b")!, letra = (): number => parseFloat(tabla.style.getPropertyValue("--l"));
    // El cartel mide 200 y su aire se lleva 40. Lo que el nombre se pasa sobre ese aire, el renglón no lo cuenta.
    Object.defineProperties(tabla.children[0]!, { clientWidth: { value: 200 }, scrollWidth: { get: () => Math.max(200, 20 + letra() * 5) } });
    Object.defineProperties(b, { clientWidth: { value: 160 }, scrollWidth: { get: () => Math.max(160, letra() * 5) } });
    expect((letraAlPie(tabla, podios, 700, 54, 18) as number) * 5).toBeLessThanOrEqual(161);
  });

  it("cada nombre queda centrado debajo de su podio", () => {
    const tabla = document.createElement("ol");
    tabla.innerHTML = "<li></li><li></li>";
    llevarAlPie(tabla, [{ x: 300, y: 400, ancho: 100 }, { x: 500, y: 420, ancho: 100 }]);
    const [a, b] = [...tabla.children] as [HTMLElement, HTMLElement];
    expect(a.style.width).toBe("95px");
    expect(a.style.transform).toBe("translate(252.5px, 405.0px)");
    expect(b.style.transform).toBe("translate(452.5px, 425.0px)");
  });

  it("la pregunta de quien está al costado se corre hacia adentro, y la del medio no se mueve", () => {
    const tabla = document.createElement("ol");
    tabla.innerHTML = "<li></li><li></li><li></li>";
    llevarAlPie(tabla, [60, innerWidth / 2, innerWidth - 60].map((x) => ({ x, y: 400, ancho: 100 })));
    const corre = [...tabla.children].map((li) => parseFloat((li as HTMLElement).style.getPropertyValue("--corre")));
    expect(corre).toEqual([108, 0, -108]);
    // En un celular angosto mide lo que hay, y entra igual.
    const antes = innerWidth;
    vi.stubGlobal("innerWidth", 320);
    try {
      llevarAlPie(tabla, [60, 160, 260].map((x) => ({ x, y: 400, ancho: 100 })));
      for (const [i, li] of ([...tabla.children] as HTMLElement[]).entries()) {
        const mitad = dePregunta() / 2, medio = 60 + i * 100 + parseFloat(li.style.getPropertyValue("--corre"));
        expect(medio - mitad).toBeGreaterThanOrEqual(0);
        expect(medio + mitad).toBeLessThanOrEqual(320);
      }
    } finally {
      vi.stubGlobal("innerWidth", antes);
    }
  });
});
