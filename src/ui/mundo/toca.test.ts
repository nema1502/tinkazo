import { describe, expect, it } from "vitest";
import { tx } from "./textos";
import { queToca, queVaAlLado, type Lectura } from "./toca";

/** Qué dice la tecla después de sellar (#773): siempre una sola acción, y siempre la de un botón que ya existe. */
const lectura = (mas: Partial<Lectura> = {}): Lectura => ({
  revelado: false, clase: "sorteo", lanzar: { texto: "Lanzar el sorteo", apagado: true, deSiempre: true }, falta: false, reponiendo: false, volviendo: false, sigue: null, faltaGuardar: false, guardaSolo: false, varios: false, enDuda: false, faltaPagar: false, compartirPrimero: false, conPagos: false, alcanza: true, conRecibo: false, ...mas,
});
const listo = { texto: "Lanzar el sorteo", apagado: false, deSiempre: true };

describe("antes del resultado", () => {
  it("falta un momento, sin contar segundos, y el toque vuelve al viaje", () => {
    const q = queToca(lectura({ falta: true }));
    expect(q).toEqual({ dice: { clave: "espMomento" }, hace: "btn-espera", tambien: "alViaje" });
  });
  it("con el número y nadie que lo abrió, invita a ver el juego", () => {
    expect(queToca(lectura({ lanzar: listo }))).toEqual({ dice: { clave: "verElJuego" }, hace: "btn-draw" });
  });
  it("en un Amigo secreto no hay juego: la tecla dice lo que se abre", () => {
    expect(queToca(lectura({ clase: "amigo", lanzar: listo }))).toEqual({ dice: { clave: "amigoHistEnlaces" }, hace: "btn-draw" });
    expect(tx("amigoHistEnlaces")).toBe("Ver los enlaces");
  });
  it("lo que el botón de siempre dice después de una falla se lee tal cual, y se toca", () => {
    expect(queToca(lectura({ lanzar: { texto: "Reintentar", apagado: false, deSiempre: false } }))).toEqual({ dice: { texto: "Reintentar" }, hace: "btn-draw" });
  });
  it("al recargar, hasta saber si ya había salido no se vuelve a sortear", () => {
    expect(queToca(lectura({ reponiendo: true, lanzar: listo }))).toEqual({ dice: { clave: "espMomento" }, hace: null });
  });
  it("mientras la cuenta vuelve, o se está sorteando, no se toca", () => {
    expect(queToca(lectura({ volviendo: true, lanzar: listo })).hace).toBeNull();
    expect(queToca(lectura()).hace).toBeNull();
  });
  it("con el show corriendo aparte, la tecla vuelve a él, también en el del segundo premio (#955)", () => {
    const vuelve = { dice: { clave: "showVolver" }, hace: "btn-volver-show" };
    expect(queToca(lectura({ aparte: true }))).toEqual(vuelve);
    expect(queToca(lectura({ aparte: true, revelado: true, sigue: "Termo" }))).toEqual(vuelve);
    expect(tx("showVolver")).toBe("Volver al show");
  });
  it("y al lado no va nada mientras corre: Guardar el sorteo abriría su ventana encima (#955)", () => {
    const l = { revelado: true, sigue: "Termo", faltaGuardar: true };
    expect(queVaAlLado(lectura(l))).toEqual(["guardar"]);
    expect(queVaAlLado(lectura({ ...l, aparte: true }))).toEqual([]);
  });
  it("nada va al lado: no se ofrece otra cosa", () => {
    expect(queVaAlLado(lectura({ lanzar: listo }))).toEqual([]);
  });
});

describe("con el resultado", () => {
  const salio = (mas: Partial<Lectura>): Lectura => lectura({ revelado: true, ...mas });
  it("si queda un premio, la tecla lo nombra", () => {
    expect(queToca(salio({ sigue: "Polera", varios: true }))).toEqual({ dice: { clave: "elQueSigue", premio: "Polera" }, hace: "btn-again-sin" });
    expect(queToca(salio({ sigue: "" })).dice).toEqual({ clave: "otroMasSale" });
  });
  it("si no queda ninguno, Otro sorteo. Sin gente para otro, el mismo botón vuelve a la lista", () => {
    expect(tx("againSin")).toBe("Otro sorteo");
    expect(queToca(salio({}))).toEqual({ dice: { clave: "againSin" }, hace: "btn-again-sin" });
    expect(queToca(salio({ alcanza: false }))).toEqual({ dice: { clave: "againSin" }, hace: "btn-again-nueva" });
  });
  it("con el resultado para comprobar, va al lado, después de Compartir. Con premios por salir o en duda, no", () => {
    expect(queVaAlLado(salio({ conRecibo: true }))).toEqual(["todos", "mandar", "comprobar"]);
    expect(queVaAlLado(salio({ conRecibo: true, clase: "turnos" }))).toEqual(["todos", "mandar", "comprobar", "deNuevo"]);
    expect(queVaAlLado(salio({ conRecibo: true, sigue: "Bici" }))).toEqual([]);
    expect(queVaAlLado(salio({ conRecibo: true, enDuda: true }))).toEqual([]);
    expect(queVaAlLado(salio({ conRecibo: true, clase: "ensayo" }))).not.toContain("comprobar");
  });
  it("si falta guardar, eso es lo primero, y con premios por salir va al lado", () => {
    const lanzar = { texto: "Guardar el sorteo", apagado: false, deSiempre: false };
    expect(queToca(salio({ faltaGuardar: true, lanzar }))).toEqual({ dice: { texto: "Guardar el sorteo" }, hace: "btn-draw" });
    expect(queVaAlLado(salio({ faltaGuardar: true, lanzar }))).toEqual(["todos", "mandar", "otro"]);
    expect(queVaAlLado(salio({ faltaGuardar: true, lanzar, sigue: "Bici" }))).toEqual(["guardar"]);
  });
  it("si se guarda solo en cuanto se pueda, la tecla sigue con lo suyo y Guardar queda al lado para probar ya", () => {
    const lanzar = { texto: "Guardar el sorteo", apagado: false, deSiempre: false }, espera = { guardaSolo: true, lanzar };
    expect(queToca(salio(espera))).toEqual({ dice: { clave: "againSin" }, hace: "btn-again-sin" });
    expect(queVaAlLado(salio(espera))).toEqual(["todos", "mandar", "guardar"]);
    expect(queToca(salio({ ...espera, sigue: "Bici" })).hace).toBe("btn-again-sin");
    expect(queVaAlLado(salio({ ...espera, sigue: "Bici" }))).toEqual(["guardar"]);
    // En un Amigo secreto la tecla manda a cada quien: Guardar no tiene otro lugar que el costado.
    expect(queVaAlLado(salio({ ...espera, clase: "amigo" }))).toEqual(["otro", "guardar"]);
    expect(queVaAlLado(salio({ faltaGuardar: true, lanzar, clase: "amigo" }))).toEqual(["otro", "guardar"]);
  });
  it("si falta pagar un premio en dinero, eso es la tecla: Otro sorteo soltaría el único lugar donde se paga, y baja al lado", () => {
    expect(queToca(salio({ faltaPagar: true, compartirPrimero: true }))).toEqual({ dice: { clave: "plBoton" }, hace: "pagos" });
    expect(queVaAlLado(salio({ faltaPagar: true, compartirPrimero: true }))).toEqual(["todos", "mandar", "otro"]);
    // Si además falta guardar, primero se guarda, y pagar queda al lado.
    const lanzar = { texto: "Guardar el sorteo", apagado: false, deSiempre: false };
    expect(queToca(salio({ faltaPagar: true, compartirPrimero: true, faltaGuardar: true, lanzar })).hace).toBe("btn-draw");
    expect(queVaAlLado(salio({ faltaPagar: true, compartirPrimero: true, faltaGuardar: true, lanzar }))).toEqual(["pagar", "todos", "mandar", "otro"]);
    expect(queVaAlLado(salio({ faltaPagar: true, enDuda: true }))).toEqual([]);
    // Lo que no se pudo mirar se va a ver. Si otro falta de verdad, ese manda.
    expect(queVaAlLado(salio({ conPagos: true }))).toEqual(["verPagos", "todos", "mandar"]);
    expect(queToca(salio({ conPagos: true })).hace).toBe("btn-again-sin");
    expect(queToca(salio({ conPagos: true, faltaPagar: true })).hace).toBe("pagos");
  });
  it("cuando la página pone Compartir primero (otra cuenta, una campaña), la tecla es Compartir y Otro sorteo baja al lado", () => {
    const l = salio({ compartirPrimero: true, conRecibo: true });
    expect(queToca(l)).toEqual({ dice: { clave: "shareProof" }, hace: "btn-proof" });
    expect(queVaAlLado(l)).toEqual(["todos", "comprobar", "otro"]);
    // Reintentando solo, Guardar sigue a mano, y nada se repite.
    expect(queVaAlLado(salio({ compartirPrimero: true, guardaSolo: true }))).toEqual(["todos", "otro", "guardar"]);
    // Con premios por salir, o en duda, manda lo de siempre.
    expect(queToca(salio({ compartirPrimero: true, sigue: "Bici" })).hace).toBe("btn-again-sin");
    expect(queToca(salio({ compartirPrimero: true, enDuda: true })).hace).toBe("btn-again-sin");
    expect(queVaAlLado(salio({ compartirPrimero: true, enDuda: true }))).toEqual([]);
  });
  it("si lo grabado no coincide no se ofrece mostrarlo ni mandarlo: esos botones no harían nada", () => {
    expect(queVaAlLado(salio({ enDuda: true, varios: true }))).toEqual([]);
    expect(queToca(salio({ enDuda: true, clase: "amigo" }))).toEqual({ dice: { clave: "againSin" }, hace: "btn-again-sin" });
    expect(queVaAlLado(salio({ enDuda: true, clase: "amigo" }))).toEqual([]);
  });
  it("la demo invita a hacerlo con tu lista, y al lado va otro juego", () => {
    expect(queToca(salio({ clase: "demo" })).hace).toBe("demo");
    expect(queVaAlLado(salio({ clase: "demo" }))).toEqual(["otroJuego"]);
    expect(queVaAlLado(salio({ clase: "demo", varios: true }))).toEqual(["otroJuego", "todos"]);
    // Con premios por salir todavía no hay a todos para ver.
    expect(queVaAlLado(salio({ clase: "demo", varios: true, sigue: "Termo" }))).toEqual(["otroJuego"]);
    expect(queToca(salio({ clase: "ensayo" })).hace).toBe("ens-mio");
    // Del ejemplo se sale también después de verlo con otro juego, sin buscarlo en Detalles.
    expect(queVaAlLado(salio({ clase: "ensayo" }))).toEqual(["otroJuego", "salir"]);
    expect(queVaAlLado(salio({ clase: "ensayo", varios: true }))).toEqual(["otroJuego", "todos", "salir"]);
  });
  it("en un Amigo secreto se manda a cada quien, y un orden de turnos se ve entero", () => {
    expect(queToca(salio({ clase: "amigo" })).hace).toBe("todos");
    // Ahí nadie tiene su ventana, que es donde vive Verlo de nuevo.
    expect(queVaAlLado(salio({ clase: "turnos", varios: true }))).toEqual(["todos", "mandar", "deNuevo"]);
  });
});
