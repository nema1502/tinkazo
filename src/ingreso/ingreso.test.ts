import { describe, expect, it } from "vitest";
import { CLAVE_DEL_PILOTO_DEL_INGRESO, VIDA_DEL_PILOTO_DEL_INGRESO_MS, ingresoPropioALaVista, marcaDelPilotoDelIngreso, valorDelIngreso, type PestanaDelIngreso } from "./bandera";
import { BANDERAS_DE_LA_ENTRADA, esModuloDeLaHuella, esModuloDelIngreso, huellaEnElArmado, ingresoEnElArmado, problemasDeLaHuella, problemasDelIngreso } from "./en-el-build";
import { ofertaAlAbrir, ofertaEnElResultado, pasoDespuesDeGoogle, teclaAntesDelToque, toqueDe, type AparatoDelMomento, type EstadoDelMomento, type SesionDelMomento } from "./momento";
import {
  MARGEN_PARA_USARLA_MS,
  claveDeLaSesionPropia,
  clavePersona,
  esClavePropia,
  guardarSesionPropia,
  hastaCuandoCreaConLaSesion,
  olvidarSesionesPropias,
  porVencer,
  sesionPropia,
  type SesionPropia,
} from "./sesion-propia";
import * as toques from "./toques";
import { CON_LA_CUENTA_LISTA, META_PRIMERA_VEZ, PRIMERA_VEZ, contar, despuesDeSellar } from "./toques";
import { sorteosDelSello } from "../stellar/acceso-oficial";

function almacen(): Storage & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    key: (i: number) => [...datos.keys()][i] ?? null,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, String(v)),
    removeItem: (k: string) => void datos.delete(k),
  };
}

const CON_LLAVE = { VITE_LLAVE: "1", VITE_GOOGLE_CLIENT_ID: "x.apps.googleusercontent.com" };

describe("la bandera VITE_INGRESO_PROPIO", () => {
  it("apagada sin definir, vacía, 0 o false, y sin la llave aunque diga 1", () => {
    for (const v of [undefined, "", "0", "false", "si"]) expect(valorDelIngreso({ ...CON_LLAVE, VITE_INGRESO_PROPIO: v })).toBeNull();
    expect(valorDelIngreso({ VITE_INGRESO_PROPIO: "1" })).toBeNull();
    expect(valorDelIngreso({ VITE_LLAVE: "1", VITE_INGRESO_PROPIO: "1" })).toBe("1");
    expect(valorDelIngreso({ VITE_LLAVE: "prueba", VITE_INGRESO_PROPIO: "piloto" })).toBe("piloto");
  });

  it("con 1 vale para todos, con piloto solo con la marca", () => {
    const sin: PestanaDelIngreso = { location: { search: "" }, localStorage: almacen() };
    expect(ingresoPropioALaVista({ VITE_LLAVE: "1", VITE_INGRESO_PROPIO: "1" }, sin)).toBe(true);
    expect(ingresoPropioALaVista({ VITE_LLAVE: "1", VITE_INGRESO_PROPIO: "piloto" }, sin)).toBe(false);
    expect(ingresoPropioALaVista({ VITE_LLAVE: "1", VITE_INGRESO_PROPIO: "piloto" }, { location: { search: "?piloto=ingreso" }, localStorage: almacen() })).toBe(true);
    expect(ingresoPropioALaVista({ VITE_INGRESO_PROPIO: "1" }, sin)).toBe(false);
  });

  it("?piloto=ingreso guarda la marca y sale de la dirección, ?piloto=no la borra, y vence a los 30 días", () => {
    const a = almacen();
    let url = "";
    const p: PestanaDelIngreso = {
      location: { search: "?piloto=ingreso&lang=en", pathname: "/", hash: "#sortear" },
      localStorage: a,
      history: { state: null, replaceState: (_d, _u, u) => void (url = u ?? "") },
      ahora: () => 1_000,
    };
    expect(marcaDelPilotoDelIngreso(p)).toBe(true);
    expect(a.getItem(CLAVE_DEL_PILOTO_DEL_INGRESO)).toBe("1000");
    expect(url).toBe("/?lang=en#sortear");
    expect(marcaDelPilotoDelIngreso({ location: { search: "" }, localStorage: a, ahora: () => 1_000 + VIDA_DEL_PILOTO_DEL_INGRESO_MS - 1 })).toBe(true);
    expect(marcaDelPilotoDelIngreso({ location: { search: "" }, localStorage: a, ahora: () => 1_000 + VIDA_DEL_PILOTO_DEL_INGRESO_MS })).toBe(false);
    expect(a.getItem(CLAVE_DEL_PILOTO_DEL_INGRESO)).toBeNull();
    marcaDelPilotoDelIngreso({ location: { search: "?piloto=ingreso" }, localStorage: a });
    expect(marcaDelPilotoDelIngreso({ location: { search: "?piloto=no" }, localStorage: a })).toBe(false);
    expect(a.getItem(CLAVE_DEL_PILOTO_DEL_INGRESO)).toBeNull();
  });

  it("la marca de la venta no prende el ingreso, y un almacén que falla no rompe", () => {
    expect(marcaDelPilotoDelIngreso({ location: { search: "?piloto=compra" }, localStorage: almacen() })).toBe(false);
    const roto = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => undefined,
    };
    expect(marcaDelPilotoDelIngreso({ location: { search: "" }, localStorage: roto })).toBe(false);
    expect(marcaDelPilotoDelIngreso({ location: { search: "?piloto=ingreso" }, localStorage: roto })).toBe(true);
  });
});

describe("el armado con el ingreso propio", () => {
  it("apagada no pide nada", () => {
    for (const v of [undefined, "", "0", "false"]) expect(problemasDelIngreso({ VITE_INGRESO_PROPIO: v })).toEqual([]);
  });

  it("otro valor frena", () => {
    expect(problemasDelIngreso({ VITE_INGRESO_PROPIO: "si" })).toHaveLength(1);
  });

  it("prendida pide la llave y el cliente de Google, sin escribir sus valores", () => {
    const p = problemasDelIngreso({ VITE_INGRESO_PROPIO: "1", VITE_GOOGLE_CLIENT_ID: "" });
    expect(p).toHaveLength(2);
    expect(problemasDelIngreso({ VITE_INGRESO_PROPIO: "piloto", ...CON_LLAVE })).toEqual([]);
    expect(problemasDelIngreso({ VITE_INGRESO_PROPIO: "1", VITE_LLAVE: "prueba", VITE_GOOGLE_CLIENT_ID: "secreto-que-no-sale" }).join(" ")).not.toContain("secreto");
    expect(ingresoEnElArmado({ VITE_INGRESO_PROPIO: "piloto" })).toBe(true);
    expect(ingresoEnElArmado({ VITE_INGRESO_PROPIO: "0" })).toBe(false);
  });

  it("las banderas de lo que sigue en la entrada valen 1 o nada, y piden la llave y el ingreso propio prendidos", () => {
    const completo = { ...CON_LLAVE, VITE_INGRESO_PROPIO: "1" };
    expect(BANDERAS_DE_LA_ENTRADA).toEqual(["VITE_SELLA_TINKAZO", "VITE_CORREO_PROPIO", "VITE_UNA_CUENTA", "VITE_PUERTAS", "VITE_SIN_PROVEEDOR"]);
    for (const b of BANDERAS_DE_LA_ENTRADA) {
      for (const v of [undefined, "", "0", "false"]) expect(problemasDelIngreso({ [b]: v }), `${b} ${v}`).toEqual([]);
      expect(problemasDelIngreso({ ...completo, [b]: "1" }), b).toEqual([]);
      expect(problemasDelIngreso({ ...completo, VITE_INGRESO_PROPIO: "piloto", [b]: "1" }), b).toEqual([]);
      for (const mal of [{ ...completo, [b]: "secreto-que-no-sale" }, { [b]: "1" }, { ...CON_LLAVE, [b]: "1" }, { VITE_INGRESO_PROPIO: "0", VITE_LLAVE: "0", [b]: "1" }]) {
        const p = problemasDelIngreso(mal);
        expect(p, `${b} ${JSON.stringify(mal)}`).toHaveLength(1);
        expect(p[0]).toContain(b);
        expect(p[0]).not.toContain("secreto");
      }
    }
  });

  it("reconoce los módulos de la carpeta", () => {
    expect(esModuloDelIngreso("C:\\repo\\src\\ingreso\\ventana.ts")).toBe(true);
    expect(esModuloDelIngreso("/repo/src/ingreso/bandera.ts?v=1")).toBe(true);
    expect(esModuloDelIngreso("/repo/src/llave/ingreso.ts")).toBe(false);
  });
});

const SUJETO = "a".repeat(64);
const SESION: SesionPropia = {
  sesion: "tk1.Y2FyZ2E.bWFj",
  vence: 30 * 86_400_000 + 1_000,
  sujeto: SUJETO,
  google: 1_000,
  acepto: 1_000,
  nombre: "Ana Flores",
  foto: "https://lh3.googleusercontent.com/a/foto",
  correo: "ana@example.org",
};

describe("la sesión propia en el almacén del navegador", () => {
  it("se guarda y se lee por red, y otra pestaña la ve igual", () => {
    const a = almacen();
    expect(guardarSesionPropia("mainnet", SESION, a)).toBe(true);
    expect(sesionPropia("mainnet", 2_000, a)).toEqual(SESION);
    expect(sesionPropia("testnet", 2_000, a)).toBeNull();
    expect(a.datos.has(claveDeLaSesionPropia("mainnet"))).toBe(true);
  });

  it("vencida, con su margen, o rota, se borra", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", SESION, a);
    expect(sesionPropia("mainnet", SESION.vence - MARGEN_PARA_USARLA_MS, a)).toBeNull();
    expect(a.datos.size).toBe(0);
    a.setItem(claveDeLaSesionPropia("mainnet"), "{rota");
    expect(sesionPropia("mainnet", 0, a)).toBeNull();
    expect(a.datos.size).toBe(0);
  });

  it("no guarda lo que no tiene la forma: otra sesión, una foto que no es https, un sujeto en claro", () => {
    const a = almacen();
    expect(guardarSesionPropia("mainnet", { ...SESION, sesion: "pollar-xyz" }, a)).toBe(false);
    expect(guardarSesionPropia("mainnet", { ...SESION, foto: "javascript:alert(1)" }, a)).toBe(false);
    expect(guardarSesionPropia("mainnet", { ...SESION, sujeto: "1234567890" }, a)).toBe(false);
    expect(guardarSesionPropia("mainnet", { ...SESION, foto: "" }, a)).toBe(true);
  });

  it("Salir olvida las dos redes", () => {
    const a = almacen();
    guardarSesionPropia("mainnet", SESION, a);
    guardarSesionPropia("testnet", SESION, a);
    olvidarSesionesPropias(a);
    expect(a.datos.size).toBe(0);
  });

  it("sin almacén no guarda ni lee, y no lanza", () => {
    expect(guardarSesionPropia("mainnet", SESION, null)).toBe(false);
    expect(sesionPropia("mainnet", 0, null)).toBeNull();
  });

  it("la clave de la persona es el resumen de su cuenta, con su prefijo, y nunca una cuenta G", () => {
    expect(clavePersona(SESION)).toBe(`tk:${SUJETO}`);
    expect(esClavePropia(clavePersona(SESION))).toBe(true);
    expect(esClavePropia("GABC")).toBe(false);
  });

  it("por vencer con menos de 3 días, y preparar sin otro Google solo poco después de entrar", () => {
    expect(porVencer(SESION, SESION.vence - 4 * 86_400_000)).toBe(false);
    expect(porVencer(SESION, SESION.vence - 2 * 86_400_000)).toBe(true);
    // El servicio acepta crear con la sesión hasta 180 s después del Google: se deja margen para el desbloqueo y el viaje.
    expect(hastaCuandoCreaConLaSesion(SESION)).toBe(SESION.google + 135_000);
  });
});

const BASE: EstadoDelMomento = { oficial: true, sesion: "propia", llave: true, aparato: "sirve", quedan: 5, delMes: false, ahoraNo: false, redCaida: false, ganadores: 1 };

describe("el momento del sorteo: la tecla lo dice antes del toque, y el toque hace eso", () => {
  it("en Prueba no cambia nada", () => {
    expect(teclaAntesDelToque({ ...BASE, oficial: false, sesion: "ninguna" })).toBeNull();
  });

  it("sin sesión dice Entrar, y el toque abre la ventana de entrar", () => {
    const tecla = teclaAntesDelToque({ ...BASE, sesion: "ninguna" });
    expect(tecla).toBe("entrar");
    expect(toqueDe(tecla ?? "sellar")).toBe("abrir-entrar");
  });

  it("con la sesión y la llave dice Sellar, y el toque solo sella", () => {
    expect(teclaAntesDelToque(BASE)).toBe("sellar");
    expect(toqueDe("sellar")).toBe("sellar");
  });

  it("sin la llave en este aparato, preparar se ofrece antes del toque y nunca en él", () => {
    expect(teclaAntesDelToque({ ...BASE, llave: false })).toBe("preparar");
    expect(teclaAntesDelToque({ ...BASE, llave: false, ahoraNo: true })).toBe("proveedor");
    expect(teclaAntesDelToque({ ...BASE, llave: false, aparato: "sin-bloqueo" })).toBe("proveedor");
    expect(teclaAntesDelToque({ ...BASE, llave: false, aparato: "app" })).toBe("navegador");
    // Con la llave en un aparato que ya no puede desbloquear, tampoco dice Sellar: su toque no tendría con qué.
    expect(teclaAntesDelToque({ ...BASE, aparato: "sin-bloqueo" })).toBe("proveedor");
  });

  it("con una lista de campaña, la tecla dice que entra para sellar esa lista, y el toque abre la cuenta del proveedor", () => {
    expect(teclaAntesDelToque({ ...BASE, campana: true })).toBe("campana");
    expect(toqueDe("campana")).toBe("abrir-proveedor");
    expect(teclaAntesDelToque({ ...BASE, campana: true, aparato: "app" })).toBe("navegador");
  });

  it("sin sorteos que alcancen, la tecla lo dice: los del mes si están para pedir, si no Sumar sorteos", () => {
    expect(teclaAntesDelToque({ ...BASE, quedan: 0, delMes: true })).toBe("recibir-del-mes");
    expect(teclaAntesDelToque({ ...BASE, quedan: 0 })).toBe("sumar");
    // Un sello gasta un sorteo hasta 50 ganadores y dos de 51 a 300, como cuenta el servicio: no uno por ganador.
    expect(teclaAntesDelToque({ ...BASE, quedan: 1, ganadores: 3 })).toBe("sellar");
    expect(teclaAntesDelToque({ ...BASE, quedan: 2, ganadores: 3 })).toBe("sellar");
    expect(teclaAntesDelToque({ ...BASE, quedan: 1, ganadores: 50 })).toBe("sellar");
    expect(teclaAntesDelToque({ ...BASE, quedan: 1, ganadores: 51 })).toBe("sumar");
    expect(teclaAntesDelToque({ ...BASE, quedan: 2, ganadores: 51 })).toBe("sellar");
    // Lo que no se sabe no frena: el servicio dice el no si hace falta.
    expect(teclaAntesDelToque({ ...BASE, quedan: null })).toBe("sellar");
  });

  it("los sorteos que hacen falta son los mismos que cobra el sello, para cualquier cantidad de ganadores", () => {
    for (let ganadores = 1; ganadores <= 300; ganadores++) {
      const hacenFalta = sorteosDelSello(ganadores);
      expect(teclaAntesDelToque({ ...BASE, quedan: hacenFalta, ganadores }), `${ganadores}`).toBe("sellar");
      expect(teclaAntesDelToque({ ...BASE, quedan: hacenFalta - 1, ganadores }), `${ganadores}`).toBe("sumar");
    }
  });

  it("contando el evento entero como uno, el que entra en el de hoy se sella sin que quede ninguno, y el que no entra lo dice la tecla", () => {
    const evento = { prendida: true, horas: 12, tandas: 8, premios: 50, lugar: true, abierto: { termina: Date.now() + 3_600_000, lleva: 1, quedan: 7 }, usa: [{ hasta: 40, usa: 0 }, { hasta: 300, usa: 1 }], cortesia: 0, tope: { quedan: 11, max: 12, vuelve: null } };
    expect(teclaAntesDelToque({ ...BASE, quedan: 0, ganadores: 40, evento })).toBe("sellar");
    expect(teclaAntesDelToque({ ...BASE, quedan: 0, ganadores: 41, evento })).toBe("sumar");
    expect(teclaAntesDelToque({ ...BASE, quedan: 0, ganadores: 41, delMes: true, evento })).toBe("recibir-del-mes");
    expect(teclaAntesDelToque({ ...BASE, quedan: 1, ganadores: 41, evento })).toBe("sellar");
    // Con las tandas de más, pasa igual.
    expect(teclaAntesDelToque({ ...BASE, quedan: 0, ganadores: 41, evento: { ...evento, cortesia: 1 } })).toBe("sellar");
    // El tope de la persona no se arregla sumando: se dice antes del toque, y la tecla lleva a Prueba. Cuando vuelve, sella.
    for (const quedan of [0, 5]) {
      expect(teclaAntesDelToque({ ...BASE, quedan, evento: { ...evento, lugar: false } })).toBe("en-prueba");
      const lleno = { ...BASE, quedan, evento: { ...evento, tope: { quedan: 0, max: 12, vuelve: Date.now() + 3_600_000 } } };
      expect(teclaAntesDelToque(lleno)).toBe("en-prueba");
      expect(teclaAntesDelToque({ ...lleno, sinGrabar: true })).toBeNull();
      expect(teclaAntesDelToque({ ...lleno, evento: { ...lleno.evento, tope: { ...lleno.evento.tope, vuelve: Date.now() - 1 } } })).toBe("sellar");
    }
    expect(toqueDe("en-prueba")).toBe("abrir-prueba");
  });

  it("en la demo, el ensayo y el stand, que no graban nada, la tecla es la de siempre", () => {
    expect(teclaAntesDelToque({ ...BASE, llave: false, sinGrabar: true })).toBeNull();
    expect(teclaAntesDelToque({ ...BASE, sesion: "ninguna", sinGrabar: true })).toBeNull();
    expect(teclaAntesDelToque({ ...BASE, quedan: 0, sinGrabar: true })).toBeNull();
    expect(teclaAntesDelToque({ ...BASE, llave: false, leida: false, sinGrabar: true })).toBeNull();
    expect(ofertaAlAbrir({ ...BASE, llave: false, sinGrabar: true })).toBeNull();
  });

  it("retomando no sella, y con el navegador diciendo que no hay red se intenta igual: el error de verdad es el que frena", () => {
    expect(toqueDe(teclaAntesDelToque({ ...BASE, sesion: "retomando" }) ?? "sellar")).toBe("nada");
    // El aviso del navegador falla (un portal de wifi, una red privada, un Android que no avisa que volvió): nunca apaga la tecla.
    expect(teclaAntesDelToque({ ...BASE, redCaida: true })).toBe("sellar");
    expect(teclaAntesDelToque({ ...BASE, sesion: "proveedor", llave: false, redCaida: true })).toBe("sellar");
  });

  it("si la lectura no contestó, la tecla ofrece probar de nuevo y su toque vuelve a leer", () => {
    expect(teclaAntesDelToque({ ...BASE, llave: false, leida: false })).toBe("retomando");
    expect(teclaAntesDelToque({ ...BASE, llave: false, leida: false, fallo: true })).toBe("reintentar");
    expect(toqueDe("reintentar")).toBe("releer");
    // Con su llave en este aparato la lectura no frena: sella.
    expect(teclaAntesDelToque({ ...BASE, leida: false, fallo: true })).toBe("sellar");
  });

  it("con la cuenta del proveedor, la tecla de siempre y sin ofertas al tocar", () => {
    expect(teclaAntesDelToque({ ...BASE, sesion: "proveedor", llave: false })).toBe("sellar");
  });

  it("en ningún estado una tecla que dice Sellar abre algo al tocarla", () => {
    const sesiones: SesionDelMomento[] = ["ninguna", "retomando", "propia", "proveedor"];
    const aparatos: AparatoDelMomento[] = ["sin-mirar", "sirve", "sin-bloqueo", "app"];
    for (const sesion of sesiones)
      for (const aparato of aparatos)
        for (const llave of [true, false])
          for (const ahoraNo of [true, false])
            for (const quedan of [null, 0, 1, 9])
              for (const delMes of [true, false])
                for (const redCaida of [true, false]) {
                  const e: EstadoDelMomento = { ...BASE, sesion, aparato, llave, ahoraNo, quedan, delMes, redCaida };
                  const tecla = teclaAntesDelToque(e);
                  if (tecla === "sellar") expect(toqueDe(tecla)).toBe("sellar");
                  else if (tecla !== null) expect(toqueDe(tecla)).not.toBe("sellar");
                  // Una sesión propia nunca dice Sellar sin una llave que este aparato pueda usar.
                  if (sesion === "propia" && (!llave || aparato === "sin-bloqueo" || aparato === "app")) expect(tecla).not.toBe("sellar");
                }
  });

  it("preparar se ofrece al abrir a quien entró con el ingreso propio y no lo tiene, y en el resultado a quien selló por el proveedor", () => {
    expect(ofertaAlAbrir({ ...BASE, llave: false })).toBe("preparar");
    expect(ofertaAlAbrir({ ...BASE, llave: false, ahoraNo: true })).toBeNull();
    expect(ofertaAlAbrir({ ...BASE, llave: false, aparato: "app" })).toBeNull();
    expect(ofertaAlAbrir(BASE)).toBeNull();
    expect(ofertaEnElResultado({ ...BASE, sesion: "proveedor", llave: false })).toBe("preparar");
    expect(ofertaEnElResultado({ ...BASE, sesion: "proveedor", llave: false, aparato: "sin-mirar" })).toBeNull();
    expect(ofertaEnElResultado({ ...BASE, llave: false })).toBeNull();
  });

  it("después de Google, en la misma ventana: preparar, el aviso de la app, la cuenta del proveedor o listo", () => {
    expect(pasoDespuesDeGoogle({ llave: false, aparato: "sirve" })).toBe("preparar");
    expect(pasoDespuesDeGoogle({ llave: false, aparato: "sin-mirar" })).toBe("preparar");
    expect(pasoDespuesDeGoogle({ llave: true, aparato: "sirve" })).toBe("listo");
    expect(pasoDespuesDeGoogle({ llave: false, aparato: "sin-bloqueo" })).toBe("proveedor");
    expect(pasoDespuesDeGoogle({ llave: true, aparato: "app" })).toBe("navegador");
  });
});

describe("los toques", () => {
  it("la primera vez son 6 toques y 2 desbloqueos, y la meta con el botón de Google en la portada es 5", () => {
    expect(contar(PRIMERA_VEZ)).toEqual({ toques: 6, desbloqueos: 2 });
    expect(contar(META_PRIMERA_VEZ)).toEqual({ toques: 5, desbloqueos: 2 });
  });

  it("con la cuenta lista son 2 toques y el desbloqueo", () => {
    expect(contar(CON_LA_CUENTA_LISTA)).toEqual({ toques: 2, desbloqueos: 1 });
  });

  it("en una ventana angosta cada recorrido suma Traé a tu gente, justo antes de Pegar la lista", () => {
    for (const r of [PRIMERA_VEZ, META_PRIMERA_VEZ, CON_LA_CUENTA_LISTA, toques.SIN_LA_LLAVE, toques.CON_AHORA_NO]) {
      const angosto = toques.enAngosto(r), i = angosto.findIndex((p) => p.tipo === "toque" && p.que === toques.TOQUE_EN_ANGOSTO);
      expect(contar(angosto)).toEqual({ toques: contar(r).toques + 1, desbloqueos: contar(r).desbloqueos });
      expect(angosto[i + 1]).toEqual({ tipo: "toque", que: "Pegar la lista" });
    }
  });

  it("entre Sellar y el show, solo el desbloqueo", () => {
    for (const r of [PRIMERA_VEZ, META_PRIMERA_VEZ, CON_LA_CUENTA_LISTA]) expect(despuesDeSellar(r)).toEqual([{ tipo: "desbloqueo" }]);
  });
  it("en un aparato que no guarda la llave también está contado: 7 toques, sin desbloqueo, y la meta es 6", () => {
    const t = toques as unknown as Record<string, readonly toques.Paso[] | undefined>;
    const sinLlave = t.SIN_LA_LLAVE;
    const meta = t.META_SIN_LA_LLAVE;
    expect(sinLlave).toBeDefined();
    expect(contar(sinLlave ?? [])).toEqual({ toques: 7, desbloqueos: 0 });
    expect(contar(meta ?? [])).toEqual({ toques: 6, desbloqueos: 0 });
    // Entre Sellar y el show no aparece nada: sella la cuenta del proveedor.
    expect(despuesDeSellar(sinLlave ?? [])).toEqual([]);
    // Con Ahora no en Preparar, que solo cierra, dos más: ese, y el de la tecla que abre la otra forma de sellar (#792).
    expect(contar(t.CON_AHORA_NO ?? [])).toEqual({ toques: 9, desbloqueos: 0 });
  });

  it("con los sorteos del mes por pedir también está contado: un toque más, antes de Sellar, una vez por mes", () => {
    const t = toques as unknown as Record<string, readonly toques.Paso[] | undefined>;
    const delMes = t.CON_LOS_DEL_MES_POR_PEDIR;
    expect(delMes).toBeDefined();
    expect(contar(delMes ?? [])).toEqual({ toques: 3, desbloqueos: 1 });
    expect(despuesDeSellar(delMes ?? [])).toEqual([{ tipo: "desbloqueo" }]);
    expect(delMes?.findIndex((p) => p.tipo === "toque" && p.que === "Recibir mis sorteos del mes")).toBeLessThan(delMes?.findIndex((p) => p.tipo === "toque" && p.que === toques.TOQUE_DE_SELLAR) ?? -1);
  });
});

describe("VITE_HUELLA_ENTRA en el armado", () => {
  const CON_TODO = { VITE_LLAVE: "1", VITE_INGRESO_PROPIO: "1" };

  it("apagada no pide nada, y un valor mal escrito frena", () => {
    for (const v of [undefined, "", "0", "false"]) {
      expect(problemasDeLaHuella({ VITE_HUELLA_ENTRA: v })).toEqual([]);
      expect(huellaEnElArmado({ VITE_HUELLA_ENTRA: v })).toBe(false);
    }
    expect(problemasDeLaHuella({ ...CON_TODO, VITE_HUELLA_ENTRA: "si" })).toHaveLength(1);
  });

  it("prendida pide la llave y el ingreso propio", () => {
    for (const v of ["1", "piloto"]) {
      expect(huellaEnElArmado({ VITE_HUELLA_ENTRA: v })).toBe(true);
      expect(problemasDeLaHuella({ ...CON_TODO, VITE_HUELLA_ENTRA: v })).toEqual([]);
      expect(problemasDeLaHuella({ VITE_LLAVE: "prueba", VITE_INGRESO_PROPIO: "piloto", VITE_HUELLA_ENTRA: v })).toEqual([]);
      expect(problemasDeLaHuella({ VITE_HUELLA_ENTRA: v })).toHaveLength(2);
      expect(problemasDeLaHuella({ VITE_LLAVE: "1", VITE_HUELLA_ENTRA: v })).toHaveLength(1);
    }
  });

  it("reconoce sus archivos, y solo los suyos", () => {
    expect(esModuloDeLaHuella("C:\\x\\src\\entrar-con-la-huella\\pedir.ts")).toBe(true);
    expect(esModuloDeLaHuella("/x/src/ingreso/entrada.ts?v=1")).toBe(false);
  });
});
