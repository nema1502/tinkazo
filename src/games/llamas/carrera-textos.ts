import { enStand } from "../../ensayo-modo";
import { esResultadoDeTurnos } from "../../modos/turnos";
import type { Textos } from "../pixi/kit";

/**
 * Lo que dice el relator de la carrera: seis palabras o menos, un nombre por
 * línea como mucho y ningún número (los números van en el marcador). El ritmo lo
 * llevan el cuerpo y el sonido, no la voz. Los nombres llegan como corren (el
 * nombre y el primer apellido): el entero es de quien gana.
 *
 * En la final los momentos (se plantó, tropezó, viene de atrás, mano a mano) no
 * llevan nombre: nombrarlos decía quién gana. Los nombres de la final son los de
 * la tribuna (`carHinchada`), sorteados sin mirar quién gana, y los de a quien le
 * pasa un obstáculo, que le toca a cualquiera.
 *
 * "Salida", no "largada", y nada que huela a hipódromo de apuestas.
 */
export const TEXTOS_CARRERA: Textos = {
  es: {
    // Todas las llamas van a la fiesta del pueblo y la primera que llega corta la cinta. En una ronda de stand o en un orden nadie gana: solo se cuenta la llegada.
    carMeta: (cuantos?: number) => (esResultadoDeTurnos() ? "¡El turno uno corta la cinta!" : enStand() ? "¡Sale quien corte la cinta!" : (cuantos ?? 1) > 1 ? "¡Ganan quienes lleguen primero!" : "¡Quien llegue primero abre la fiesta!"),
    carBusquen: "¡Busquen su nombre!",
    carSalida: "¡A la fiesta!",
    carRotuloMeta: "FIESTA",
    carRotuloPunta: "ADELANTE",
    carTramo: (terreno: string) => `¡Ahora, ${terreno}!`,
    carCuesta: "la cuesta",
    carBarro: "el barro",
    carPiedras: "las piedras",
    carViento: "el viento",
    carEcha: (n: string, v: number) => [`¡${n} se queda de picnic!`, `¡${n} tiende su aguayo!`, `¡${n} se sienta a comer!`][v % 3] ?? "",
    carVa: (n: string) => `¡Va adelante ${n}!`,
    carAdelante: (n: string, v: number) => [`¡Pasa adelante ${n}!`, `¡Ahora va ${n}!`, `¡${n} toma la punta!`][v % 3] ?? "",
    carRecta: "¡Ya se oye la banda!",
    carCasi: "¡Ya se ve el arco!",
    carPlantada: "¡Alguien se plantó!",
    carTropiezo: "¡Alguien tropezó!",
    carPique: "¡Alguien viene por afuera!",
    carEscupida: "¡Alguien escupió!",
    carRemonta: "¡Vienen de atrás!",
    carDuelo: "¡Mano a mano!",
    carAprieta: "¡Aprietan los dos!",
    carCuela: "¡Alguien se cuela!",
    carHinchada: (n: string) => `¡Vamos, ${n}!`,
    carHinchadaTodas: "¡Vamos, vamos!",
    carCuidadoPiedras: (n: string) => `¡Cuidado, ${n}: piedras!`,
    carValla: "¡A saltar la valla!",
    carTumbaValla: (n: string) => `¡${n} tumba la valla!`,
    carTumbanValla: "¡Tumban la valla!",
    carRemolino: "¡Viene un remolino!",
    carEscupen: (n: string) => `¡Le escupen a ${n}!`,
    carFoto: "¡Foto finish!",
    carCabeza: "¡Cabeza a cabeza!",
    carTanda: "¡Vienen más llamas!",
    carPasa: (n: string) => `¡Pasa ${n}!`,
    carCierraTanda: "¡Los demás se quedan de picnic!",
    // Mientras falten llamas por correr, solo se queda el resto de las que corrieron recién.
    carCierraGrupo: "¡El resto del grupo, de picnic!",
  },
  en: {
    carMeta: (cuantos?: number) => (esResultadoDeTurnos() ? "Turn one cuts the ribbon!" : enStand() ? "Whoever cuts the ribbon gets picked!" : (cuantos ?? 1) > 1 ? "The first ones there win!" : "First one there opens the party!"),
    carBusquen: "Find your name!",
    carSalida: "To the party!",
    carRotuloMeta: "FIESTA",
    carRotuloPunta: "AHEAD",
    carTramo: (terreno: string) => `Now, ${terreno}!`,
    carCuesta: "the hill",
    carBarro: "the mud",
    carPiedras: "the rocks",
    carViento: "the wind",
    carEcha: (n: string, v: number) => [`${n} stops for a picnic!`, `${n} spreads a blanket!`, `${n} sits down to eat!`][v % 3] ?? "",
    carVa: (n: string) => `${n} is in front!`,
    carAdelante: (n: string, v: number) => [`${n} moves up front!`, `Now ${n} leads!`, `${n} takes the lead!`][v % 3] ?? "",
    carRecta: "You can hear the band!",
    carCasi: "There is the party arch!",
    carPlantada: "Someone dug in!",
    carTropiezo: "Someone stumbled!",
    carPique: "Someone comes wide!",
    carEscupida: "Someone spat!",
    carRemonta: "They come from behind!",
    carDuelo: "Neck and neck!",
    carAprieta: "Both push!",
    carCuela: "Someone sneaks in!",
    carHinchada: (n: string) => `Go, ${n}!`,
    carHinchadaTodas: "Come on, come on!",
    carCuidadoPiedras: (n: string) => `Watch out, ${n}, rocks!`,
    carValla: "Jump the fence!",
    carTumbaValla: (n: string) => `${n} knocks the fence over!`,
    carTumbanValla: "They knock the fence over!",
    carRemolino: "Here comes a dust devil!",
    carEscupen: (n: string) => `${n} gets spat on!`,
    carFoto: "Photo finish!",
    carCabeza: "Head to head!",
    carTanda: "Here come more llamas!",
    carPasa: (n: string) => `${n} gets through!`,
    carCierraTanda: "Everyone else stays for a picnic!",
    carCierraGrupo: "The rest of this group picnics!",
  },
};
