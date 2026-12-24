// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DEL_BORRADOR as BORRADOR, CLAVE_DE_LA_CUENTA_DEL_BORRADOR as CUENTA_DEL_BORRADOR } from "../campana/borrador";
import { CLAVE_DE_GUARDADO, MAXIMO_DEL_NOMBRE as TOPE_DEL_NOMBRE, formularioInicial } from "../campana/crear/estado";
import { huellaLogo } from "../logo";
import { LOGO_DE_PRUEBA } from "../logo-guardado";

/**
 * La marca de una empresa: queda en el aparato atada a la cuenta, se arma sola con la última campaña, y el logo va en un sorteo solo
 * con ella puesta. El logo que alguien ya tenía sigue puesto, ahora como el de su marca.
 */

const h = vi.hoisted(() => ({ cuenta: null as string | null }));
vi.mock("../campana/en-curso", () => ({ cuentaConectada: () => h.cuenta }));

type M = typeof import("./marca");
type A = typeof import("./activa");
type G = typeof import("../logo-guardado");
let M: M, A: A, G: G;
const ANA = "GANA", BETO = "GBETO";
const LOGO = LOGO_DE_PRUEBA;
const OTRO = { t: "image/png" as const, b: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  h.cuenta = null;
  history.replaceState(null, "", "/");
  M = await import("./marca");
  A = await import("./activa");
  G = await import("../logo-guardado");
});

describe("las claves y los topes son los mismos que los de las campañas", () => {
  it("el formulario, el borrador, su cuenta y el largo del nombre", () => {
    expect([M.CLAVE_DEL_FORMULARIO, M.CLAVE_DEL_BORRADOR, M.CLAVE_DE_LA_CUENTA_DEL_BORRADOR, M.MAXIMO_DEL_NOMBRE]).toEqual([CLAVE_DE_GUARDADO, BORRADOR, CUENTA_DEL_BORRADOR, TOPE_DEL_NOMBRE]);
  });
});

describe("de quién es la marca", () => {
  it("la de una cuenta no se ve desde otra, y no se borra", () => {
    h.cuenta = ANA;
    M.guardarMarca({ nombre: "Café Nora", color: "verde", logo: LOGO });
    expect(M.leerMarca()).toMatchObject({ nombre: "Café Nora", color: "verde", logo: LOGO });
    h.cuenta = BETO;
    expect(M.leerMarca()).toBeNull();
    M.guardarMarca({ nombre: "Pan de Beto" });
    expect(M.leerMarca()?.nombre).toBe("Pan de Beto");
    h.cuenta = ANA;
    expect(M.leerMarca()?.nombre).toBe("Café Nora");
  });

  it("la que se armó sin entrar es de la primera cuenta que entra", () => {
    M.guardarMarca({ nombre: "Café Nora" });
    A.sortearConMiMarca();
    h.cuenta = ANA;
    M.anotarDuena(ANA);
    expect(M.marcaActiva()?.nombre).toBe("Café Nora");
    h.cuenta = BETO;
    expect(M.leerMarca()).toBeNull();
    expect(M.marcaActiva()).toBeNull();
  });

  it("lo guardado roto o a mano no rompe nada, y un enlace que no es https no entra", () => {
    localStorage.setItem(M.CLAVE_DE_LA_MARCA, "{no");
    expect(M.leerMarca()).toBeNull();
    localStorage.setItem(M.CLAVE_DE_LA_MARCA, JSON.stringify({ marcas: [{ nombre: 4, logo: { t: "image/svg+xml", b: "PHN2Zz4=" }, color: "fucsia", redes: [{ tipo: "instagram", url: "javascript:alert(1)" }] }] }));
    expect(M.leerMarca()).toEqual(M.marcaVacia());
  });
});

describe("se arma sola con la última campaña", () => {
  const formulario = { ...formularioInicial("America/La_Paz", "abcd"), nombre: "Café Nora", color: "azul" as const, logo: { tipo: LOGO.t, datos: LOGO.b }, pasos: [{ tipo: "instagram", url: "https://www.instagram.com/cafenora", texto: { es: "", en: "" } }] };

  it("con su nombre, su logo, su color y sus redes, y sin bases si nadie las escribió", () => {
    localStorage.setItem(CLAVE_DE_GUARDADO, JSON.stringify(formulario));
    expect(M.leerMarca()).toEqual({ nombre: "Café Nora", logo: LOGO, oscuro: null, color: "azul", redes: [{ tipo: "instagram", url: "https://www.instagram.com/cafenora" }], bases: null });
  });

  it("con las bases, si las escribió a mano", () => {
    localStorage.setItem(CLAVE_DE_GUARDADO, JSON.stringify({ ...formulario, bases: { es: "Mis bases", en: null, moldeEs: "x", moldeEn: null } }));
    expect(M.leerMarca()?.bases).toEqual({ es: "Mis bases", en: "Mis bases" });
  });

  it("también con la que quedó por activar, y no con la de otra cuenta", () => {
    localStorage.setItem(BORRADOR, JSON.stringify({ evento: "cafe", empresa: { nombre: "Café Nora", logo: { tipo: LOGO.t, datos: LOGO.b }, color: "rojo" }, pasos: [] }));
    localStorage.setItem(CUENTA_DEL_BORRADOR, ANA);
    h.cuenta = BETO;
    expect(M.leerMarca()).toBeNull();
    h.cuenta = ANA;
    expect(M.leerMarca()).toMatchObject({ nombre: "Café Nora", color: "rojo", logo: LOGO });
  });

  it("un formulario vacío no es una marca", () => {
    localStorage.setItem(CLAVE_DE_GUARDADO, JSON.stringify(formularioInicial("America/La_Paz", "abcd")));
    expect(M.leerMarca()).toBeNull();
  });
});

describe("el logo va solo con la marca puesta", () => {
  it("sin marca no se ofrece, con ella sí, y Sin mi marca la saca sin borrarla", () => {
    expect(M.conLogoALaMano()).toBe(false);
    expect(A.sortearConMiMarca()).toBe(false);
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    expect(M.conLogoALaMano()).toBe(false);
    expect(A.sortearConMiMarca()).toBe(true);
    expect(M.conLogoALaMano()).toBe(true);
    expect(G.logoParaSellar()).toBe(huellaLogo(LOGO));
    A.sortearSinMiMarca();
    expect(M.marcaActiva()).toBeNull();
    expect(G.logoParaSellar()).toBeUndefined();
    expect(M.leerMarca()?.logo).toEqual(LOGO);
  });

  it("en la demostración nunca hay marca", () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    history.replaceState(null, "", "/?demo=race");
    expect(M.marcaActiva()).toBeNull();
    expect(M.conLogoALaMano()).toBe(false);
  });

  it("en la demostración no se toca nada: ni la marca puesta, ni su logo, ni un logo de antes", () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    const foto = (): string => JSON.stringify(Object.entries(localStorage).sort());
    const antes = foto();
    history.replaceState(null, "", "/?demo=race");
    A.iniciarLaMarca();
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    A.sortearSinMiMarca();
    expect(foto()).toBe(antes);
    history.replaceState(null, "", "/");
    expect(G.logoParaSellar()).toBe(huellaLogo(LOGO));
    localStorage.clear();
    G.guardarLogo({ logo: LOGO, w: 128, h: 64 });
    const conElDeAntes = foto();
    history.replaceState(null, "", "/?demo=race");
    A.iniciarLaMarca();
    expect(foto()).toBe(conElDeAntes);
  });

  it("el logo de antes sigue puesto, como el de Tu marca, y se dice una vez", () => {
    G.guardarLogo({ logo: LOGO, w: 128, h: 64 });
    A.iniciarLaMarca();
    expect(G.logoParaSellar()).toBe(huellaLogo(LOGO));
    expect(M.marcaActiva()?.logo).toEqual(LOGO);
    expect(M.avisoDeLaMarca()).toBe("puesto");
    M.ponerAvisoDeLaMarca(null);
    A.iniciarLaMarca();
    expect(M.avisoDeLaMarca()).toBeNull();
    expect(G.logoParaSellar()).toBe(huellaLogo(LOGO));
  });

  it("con una campaña guardada de otro logo, el de antes también queda en la marca, con el nombre de la campaña", () => {
    localStorage.setItem(CLAVE_DE_GUARDADO, JSON.stringify({ ...formularioInicial("America/La_Paz", "abcd"), nombre: "Café Nora", logo: { tipo: OTRO.t, datos: OTRO.b } }));
    G.guardarLogo({ logo: LOGO, w: 128, h: 64 });
    A.iniciarLaMarca();
    expect(M.marcaActiva()).toMatchObject({ nombre: "Café Nora", logo: LOGO });
    expect(G.logoParaSellar()).toBe(huellaLogo(LOGO));
  });

  it("si Tu marca ya tenía otro logo, el de antes queda en Tus logos y la línea sigue hasta que se resuelve", () => {
    M.guardarMarca({ nombre: "Café Nora", logo: OTRO });
    G.guardarLogo({ logo: LOGO, w: 128, h: 64 });
    A.iniciarLaMarca();
    expect(M.marcaActiva()).toBeNull();
    expect(M.leerMarca()?.logo).toEqual(OTRO);
    expect(G.huellasGuardadas().map((g) => g.huella)).toContain(huellaLogo(LOGO));
    expect(M.avisoDeLaMarca()).toBe("espera");
    A.sortearConMiMarca();
    expect(M.avisoDeLaMarca()).toBeNull();
  });

  it("sin lugar para guardar la marca, el logo de antes no se saca", () => {
    G.guardarLogo({ logo: LOGO, w: 128, h: 64 });
    const guardar = Storage.prototype.setItem;
    const lleno = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === M.CLAVE_DE_LA_MARCA) throw new DOMException("lleno", "QuotaExceededError");
      guardar.call(this, k, v);
    });
    A.iniciarLaMarca();
    lleno.mockRestore();
    expect(localStorage.getItem(M.CLAVE_DE_LA_MARCA)).toBeNull();
    expect(G.logoParaSellar()).toBe(huellaLogo(LOGO));
    // Con lugar otra vez, lo que valía hasta recargar queda guardado.
    M.ponerAvisoDeLaMarca(null);
    expect(localStorage.getItem(M.CLAVE_DE_LA_MARCA)).toContain(LOGO.b);
  });

  it("el logo de la marca de otra cuenta no pasa a ser de quien entra después", () => {
    h.cuenta = ANA;
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    h.cuenta = BETO;
    A.iniciarLaMarca();
    expect(M.leerMarca()).toBeNull();
    expect(G.logoActual()).toBeNull();
  });

  it("al volver al otro día la marca espera, pero no se va con un sorteo en curso", () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    const x = JSON.parse(localStorage.getItem(M.CLAVE_DE_LA_MARCA) ?? "{}") as { activa: { desde: number } };
    x.activa.desde -= M.DURA_ACTIVA + 1000;
    localStorage.setItem(M.CLAVE_DE_LA_MARCA, JSON.stringify(x));
    A.iniciarLaMarca(() => true);
    expect(M.marcaActiva()).not.toBeNull();
    A.iniciarLaMarca();
    expect(M.marcaActiva()).toBeNull();
    expect(G.logoActual()).toBeNull();
    expect(M.leerMarca()?.nombre).toBe("Café Nora");
    // No se va callada: la herramienta ofrece ponerla otra vez.
    expect(M.avisoDeLaMarca()).toBe("vencida");
  });

  it("sellar con la marca puesta hace empezar el día otra vez", () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    const manana = Date.now() + M.DURA_ACTIVA + 60_000;
    expect(M.activaVencida(manana)).toBe(true);
    M.renovarActiva(manana - 3_600_000);
    expect(M.activaVencida(manana)).toBe(false);
  });

  it("editar el logo con la marca puesta cambia el de la marca", () => {
    M.guardarMarca({ nombre: "Café Nora" });
    A.sortearConMiMarca();
    A.iniciarLaMarca();
    G.guardarLogo({ logo: LOGO, w: 128, h: 64 });
    expect(M.leerMarca()?.logo).toEqual(LOGO);
  });

  it("entra otra cuenta: la marca de la anterior no va en sus sorteos", () => {
    h.cuenta = ANA;
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    A.iniciarLaMarca();
    h.cuenta = BETO;
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    expect(G.logoActual()).toBeNull();
    h.cuenta = ANA;
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    expect(G.logoActual()?.huella).toBe(huellaLogo(LOGO));
  });
});

describe("la versión para lo oscuro", () => {
  it("va en el show del sorteo de la marca, y en otro sorteo va el suyo", () => {
    const otro = { t: LOGO.t, b: LOGO.b };
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO, oscuro: otro });
    A.sortearConMiMarca();
    expect(M.logoSobreLoOscuro(huellaLogo(LOGO), null)).toEqual(otro);
    expect(M.logoSobreLoOscuro("AAAAAAAAAAAAAAAAAAAAAA", null)).toBeNull();
    A.sortearSinMiMarca();
    expect(M.logoSobreLoOscuro(huellaLogo(LOGO), LOGO)).toEqual(LOGO);
  });
});
