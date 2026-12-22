/**
 * Los dibujos de los premios: puros datos. Un dibujo es un texto de 16 renglones de 16 letras, y cada letra es un cuadrito. El
 * punto no pinta nada, cada ojo son dos `e`, una arriba de la otra, y las demás salen de `PALETA`.
 *
 * Sumar uno es escribir su texto acá, sumarle un renglón en `catalogo.ts` con su nombre y sus palabras. El paso a paso está en
 * docs/premios-vivos.md. Los mismos colores valen de noche y de día, porque el borde de afuera se distingue en los dos.
 */

/** El borde de afuera, el mismo de noche y de día: es lo que recorta el dibujo de cualquier fondo. */
export const BORDE = "#857b99";

/**
 * Los colores. En minúscula el claro y en mayúscula su sombra. No hay amarillo, porque en Tinkazo es solo de quien ganó.
 */
export const PALETA = {
  k: "#171126",
  w: "#fff6e9",
  s: "#d3c3a6",
  l: "#ffb3da",
  m: "#ff5cb3",
  M: "#c23a83",
  p: "#9b7bff",
  P: "#6c4ce0",
  r: "#ff6b6b",
  R: "#c8434f",
  o: "#ff8b3d",
  O: "#d2611b",
  b: "#b9794a",
  B: "#84522f",
  g: "#6ccf6a",
  G: "#3f9448",
  t: "#22cdbb",
  T: "#0e8f83",
  c: "#7fd3ff",
  C: "#3d9bd1",
  n: "#a39ab4",
  N: "#6f6784",
} as const;

export const DIBUJOS = {
  // Merch
  polera: `
................
...kkk....kkk...
..kmmmkkkkmmmk..
.kmmmmmwwmmmmmk.
kmmmmmmmmmmmmMMk
kmmmkmmmmmmkmMMk
.kkkmmmmmmmMkkk.
...kmmemmemMk...
...kmmemmemMk...
...kmmmmmmmMk...
...kmmmkkmmMk...
...kmmmmmmmMk...
...kmmmmmmmMk...
...kMMMMMMMMk...
...kkkkkkkkkk...
................`,
  stickers: `
.kkkkkkkkkkkkkk.
kwwwwwwwwwwwwwsk
kwttwwwwwwmwmwsk
kwttwwwwwwmmmwsk
kwwwwwoOwwwmwwsk
kwwwwoooOwwwwwsk
koooooooooooOwsk
kwoooooooooOwwsk
kwwooeooeoOwwwsk
kwwooeooeoOwwwsk
kwwoookkookkkkkk
kwoooooooOknnnNk
kwoooOwwoOknnNk.
koOOwwwwwOknNk..
kssssssssskNk...
.kkkkkkkkkkk....`,
  taza: `
....w...w.......
....w...w.......
................
.kkkkkkkkkkk....
.koooooooOOk....
.koooooooOOkkk..
.koooooooOOkook.
.koeoooeoOOk.ok.
.koeoooeoOOk.ok.
.koookkooOOkook.
.koooooooOOkkk..
.koooooooOOk....
.kwwwwwwwssk....
.koooooooOOk....
.kOOOOOOOOOk....
..kkkkkkkkk.....`,
  termo: `
.....kkkkkk.....
.....kwwwsk.....
.....kwwwsk.....
....kkkkkkkk....
....kttttTTk....
....kttttTTk....
....ktettetk....
....ktettetk....
....kttttTTk....
....kttkktTk....
....kttttTTk....
....kwwwwssk....
....kttttTTk....
....kttttTTk....
....kTTTTTTk....
.....kkkkkk.....`,
  gorra: `
................
................
......kk........
...kkkmmkkk.....
..krrrrrrrRk....
.krrrrrrrrrRk...
.krrrerrrrerRk..
krrrrerrrrerRk..
krrrrrrkkrrrRRk.
krrrrrrrrrrrRRk.
kmmmmmmmmmmmMMkk
kkkkkkkmmmmmmmmk
......kkMMMMMMMk
........kkkkkkk.
................
................`,
  buzo: `
....kkkkkkkk....
...kPPPPPPPPk...
..kPPkkkkkkPPk..
.kpppkPPPPkpppk.
kppppppkkppppPPk
kpppppppppppPPPk
kppkppppppppkPPk
kppkpeppppepkPPk
kppkpeppppepkPPk
kppkppppppppkPPk
kwwkpppkkpppkwwk
.kkkpppppppPkkk.
...kpPppppPpk...
...kpPPPPPPpk...
...kwwwwwwwsk...
...kkkkkkkkkk...`,
  bolsa: `
....kkkkkkkk....
...kwwwwwwwsk...
...kwkkkkkksk...
...kwk....ksk...
...kwk....ksk...
.kkkwkkkkkkskkk.
.kwwwwwwwwwwwsk.
.kwwwwwwwwwwwsk.
.kwwwewwwwewwsk.
.kwwwewwwwewwsk.
.kwwwwwkkwwwwsk.
.kwwwwwwwwwwwsk.
.ktttttttttttTk.
.ktttttttttttTk.
.kwwwwwwwwwwwsk.
.kkkkkkkkkkkkkk.`,
  libreta: `
...k..k..k..k...
..knkknkknkknk..
.kknkknkknkknkk.
.kpnppnppnppnPk.
.kppppppppppPPk.
.kwwwwwwwwwwwsk.
.kwcccccccccwsk.
.kwwwewwwwewwsk.
.kwwwewwwwewwsk.
.kwwwwwkkwwwwsk.
.kwcccccccccwsk.
.kwwwwwwwwwwwsk.
.kwcccccwwwwwsk.
.kwwwwwwwwwwssk.
.kkkkkkkkkkkkkk.
................`,
  lapicera: `
.....kkkkkk.....
.....kwwwsk.....
....kkkkkkkkkk..
....kmmmmmMkwk..
....kmemmeMkwk..
....kmemmeMkwk..
....kmmkkmMkwk..
....kmmmmmMkwk..
....kmmmmmMkkk..
....kwwwwwsk....
....kmmmmmMk....
....kkkkkkkk....
.....kwwwsk.....
......kwsk......
......kttk......
.......kk.......`,
  medias: `
....kkkkkkk.....
....kwwwwsk.....
....kwwwwsk.....
....kkkkkkk.....
....kttttTk.....
....kmmmmMk.....
....kttttTk.....
....ktetetk.....
....ktetetk.....
....kttttTkkk...
....kttttttttkk.
....kttkkttttmmk
....kttttttttmmk
....kTTTTTTTmMMk
.....kkkkkkkkkk.
................`,
  llavero: `
....kkkkkk......
...knnnnnnk.....
..knnkkkknNk....
..knk....kNk....
..knk....kNk....
..knnkkkknNkkk..
...knnNNNNkoook.
.kkkkknNkkooOook
kggggggGkkokkook
kgeggegGkkookook
kgeggegGk.kooOk.
kggggggGk.koook.
kggkkggGk.kookk.
kggggggGk.koook.
kGGGGGGGk.kookk.
.kkkkkkk...kk...`,
  mochila: `
.....kkkkkk.....
....kk....kk....
...kkkkkkkkkk...
..krrrrrrrrrrk..
.krrrrrrrrrrrrk.
.krrrerrrrerrrk.
.krrrerrrrerrrk.
.krrrrrrrrrrrrk.
.krrrrrkkrrrrrk.
.krkkkkkkkkkkrk.
.krkoooooooOkrk.
.krkoooooooOkrk.
.krkoooooooOkrk.
.krkkkkkkkkkkrk.
..kkkkkkkkkkkk..
................`,
  lentes: `
................
................
................
................
.kkk........kkk.
kmmmkkkkkkkkmmMk
kmmmmmmkkmmmmmMk
kmccccCmmccccCMk
kmcecccmmccecCMk
kmceccckkccecCMk
kmccccCkkccccCMk
kmmccCMk.kmccMMk
.kmmmMk...kmmMk.
..kkkk.....kkk..
................
................`,
  paraguas: `
.......kk.......
.....kkwwkk.....
...kkmmwwmmkk...
..kmmmmwwmmmMk..
.kmmmmwwwwmmmMk.
.kmmemwwwwmemMk.
kmmmemwwwwmemmMk
kmmmmmwkkwmmmmMk
kkmkkwwwwwwkkmkk
.kkkkkkkkkkkkkk.
.......kbk......
.......kbk......
...kk..kbk......
...kbkkkbk......
...kkbbbkk......
....kkkkk.......`,
  // Plata
  usdc: `
.....kkkkkk.....
...kkTTwwTTkk...
..kTTttwwttTTk..
.kTttwwwwwwttTk.
.kTttwwwwwwttTk.
kTtttwwttttttttk
kTtettwwwwttetTk
kTtetttwwwwtetTk
kTtttttttwwtttTk
kTtttwwwwwwtttTk
kTtttwwwwwwtttTk
.kTttttwwttttTk.
.kTttttwwttttTk.
..kTTttttttTTk..
...kkTTTTTTkk...
.....kkkkkk.....`,
  vale: `
................
................
................
.kkkkkkkkkkkkkk.
ktttmtttttttttTk
.kwwmwwwwwwwwwk.
kmmwmwmmwewwewsk
kmmmMmmmwewwewsk
.kmwmwmwwwkkwwk.
kwwwmwwwwwwwwwsk
kwwwmwwwtttttwsk
.kwwmwwwwwwwwwk.
kTTTMTTTTTTTTTTk
.kkkkkkkkkkkkkk.
................
................`,
  descuento: `
......kkkk......
.....kmmmMk.....
....kmmkkmMk....
...kmmmkkmmMk...
..kmmmmmmmmmMk..
.kmmmemmmmemmMk.
.kmmmemmmmemmMk.
.kmmmmmkkmmmmMk.
.kmmmmmmmmmmmMk.
.kmmwwmmmwwmmMk.
.kmmwwmmwwmmmMk.
.kmmmmmwwmmmmMk.
.kmmmmwwmmwwmMk.
.kmmmwwmmmwwmMk.
.kMMMMMMMMMMMMk.
.kkkkkkkkkkkkkk.`,
  efectivo: `
................
....kkkkkkkkkkkk
....kggggggggGGk
..kkkkkkkkkkkkkk
..kggggggggggGGk
..kggggggggggGGk
kkkkkkkkkkkkkkGk
kgggGGwwGGgggkGk
kgegGwwwwGgegkGk
kgegGwwGGGgegkGk
kgggGwwwwGgggkGk
kgggGGGwwGgggkkk
kgggGwwwwGgggk..
kGGGGGwwGGGGGk..
kkkkkkkkkkkkkk..
................`,
  // Tecno
  auris: `
....kkkkkkkk....
...kpppppppPk...
..kppkkkkkkPPk..
.kppkkwwwwkkPPk.
.kpkwwwwwwwskPk.
.kpkwwwwwwwskPk.
kkkkwwwwwwwskkkk
kmmkwewwwweskmMk
kmmkwewwwweskmMk
kmmkwwwkkwwskmMk
kmmkwwwwwwwskmMk
kMMkwwwwwwwskMMk
.kkkkwwwwwskkkk.
....kkkkkkkk....
................
................`,
  celular: `
...kkkkkkkkkk...
..knnnnkknnnnk..
..kkkkkkkkkkkk..
..kccccccccCCk..
..kccccccccCCk..
..kccecccecCCk..
..kccecccecCCk..
..kcclccclcCCk..
..kccckkkccCCk..
..kccccccccCCk..
..kccccccccCCk..
..kcccccccCCCk..
..kkkkkkkkkkkk..
..knnnnkknnnnk..
...kkkkkkkkkk...
................`,
  parlante: `
....kkkkkkkk....
...kppppppPPk...
...kppkkkkpPk...
...kpknnnnkPk...
...kknennenkk...
...kknennenkk...
...kpknkknkPk...
...kppkkkkpPk...
...kpppppppPk...
...kpkkkkkkPk...
...kknnnnnnkk...
...kknnwwnnkk...
...kknnwwnnkk...
...kknnnnnnkk...
...kPkkkkkkPk...
....kkkkkkkk....`,
  cargador: `
.....kkkkkk.....
.....knnnNk.....
...kkkkkkkkkk...
...kggggggGGk...
...kggggggGGk...
...kgeggegGGk...
...kgeggegGGk...
...kggkkggGGk...
...kgggggwGGk...
...kggggwwGGk...
...kgggwwggGk...
...kggwwwwgGk...
...kggggwwgGk...
...kgggwwggGk...
...kGGGwGGGGk...
...kkkkkkkkkk...`,
  reloj: `
.....kkkkkk.....
.....kmmmMk.....
.....kmmmMk.....
....kkkkkkkk....
...kwwwwwwwsk...
...kwttttTTsk...
...kwtettetskk..
...kwtettetskk..
...kwttttTTsk...
...kwttkktTsk...
...kwwwwwwwsk...
....kkkkkkkk....
.....kmmmMk.....
.....kmmmMk.....
.....kkkkkk.....
................`,
  laptop: `
................
..kkkkkkkkkkkk..
..knnnnnnnnnnk..
..kncccccccCnk..
..knceccceCCnk..
..knceccceCCnk..
..knccckkcCCnk..
..kncccccCCCnk..
..knnnnnnnnnnk..
..kkkkkkkkkkkk..
.kwwwwwwwwwwwwk.
kwsswsswsswsswsk
kwwwwwwwwwwwwwwk
kkkkkkkkkkkkkkkk
................
................`,
  tele: `
....k......k....
.....k....k.....
......k..k......
.kkkkkkkkkkkkkk.
kNNNNNNNNNNNNNNk
kNkkkkkkkkkkkkNk
kNkcccccccccckNk
kNkccecccceCCkNk
kNkccecccceCCkNk
kNkccccccccCCkNk
kNkccckkcccCCkNk
kNkcccccccCCCkNk
kNkkkkkkkkkkkkNk
kNNNNNNNNNNNNNNk
.kkkkkkkkkkkkkk.
...kk......kk...`,
  consola: `
................
................
................
..kkkk....kkkk..
.kttttkkkkttttk.
kttttttttttttTTk
kttwttettetmttTk
ktwwwtettettmtTk
kttwttttttttttTk
ktttttwwwwtttTTk
ktttTkkkkkktttTk
kttTk......kttTk
.kkk........kkk.
................
................
................`,
  camara: `
................
.....kkkkkk.....
..kkkknnnnkkkk..
.knnnnnnnnnnnNk.
.kwwnnkkkkknoNk.
.knnnkcccccknNk.
.knnkcceccecknk.
.knnkcceccecknk.
.knnkcccccccknk.
.knnkccckkccknk.
.knnnkcccccknNk.
.knnnnkkkkknnNk.
.kNNNNNNNNNNNNk.
..kkkkkkkkkkkk..
................
................`,
  // Salidas
  entrada: `
................
................
.kkkkkkkkkkkkkk.
koooooooookoowOk
kooooooooowoowOk
kooeoooeookoowOk
kkoeoooeoowookk.
.koooooooooookk.
.kooookkoowookk.
kkoooooooookowOk
koooooooooowowOk
kowwwwwwwookowOk
kOOOOOOOOOwOOOOk
.kkkkkkkkkkkkkk.
................
................`,
  pizza: `
................
.kkkkkkkkkkkkkk.
kbbbbbbbbbbbbbBk
kBoooooooooooOBk
.koorroooorroOk.
.kooooooooooOOk.
..kooeooooeoOk..
..kooeooooeoOk..
...koookkooOk...
...koroooooOk...
....koorooOk....
.....koooOk.....
......koOk......
.......kk.......
................
................`,
  cine: `
....kk.kkk.kk...
...kwwkwwwkwwk..
..kwwwwwwwwwwwk.
..kwwswwwswwswk.
..kkkkkkkkkkkkk.
..krrwwrrwwrrrk.
..krewwrrwewrrk.
..krewwrrwewrrk.
..krrwwrrwwrrrk.
..krrwwkkwwrrrk.
...krwwrrwwrrk..
...krwwrrwwrrk..
...krwwrrwwrrk..
....kkkkkkkkk...
................
................`,
  viaje: `
.....kkkkkk.....
.....kBBBBk.....
.....kk..kk.....
.kkkkkkkkkkkkkk.
kbbbbbbbbbbbbbBk
kbbmbbbbbbbbtbBk
kbbbbebbbbebbbBk
kbbbbebbbbebbbBk
kbbbbbbbbbbbbbBk
kwwwwwwkkwwwwwsk
kbbbbbbbbbbbbbBk
kbboobbbbbbbbbBk
kBBBBBBBBBBBBBBk
.kkkkkkkkkkkkkk.
..kk........kk..
................`,
  curso: `
................
.......kk.......
.....kkPPkk.....
...kkPPPPPPkk...
.kkPPPPPPPPPPkk.
kPPPPPPPPPPPPPPk
.kkPPPPPPPPPPkk.
...kkPPPPPPkkok.
..kwwkkkkkkwwkok
..kwwwwwwwwwskok
..kwwwewwewwskok
..kwwwewwewwskoo
..kwwwwkkwwwsk..
...kwwwwwwwsk...
....kkkkkkkk....
................`,
  mentoria: `
................
....kkkkkkkkkkk.
...kcccccccccCCk
...kcwwwwwwwcCCk
...kcccccccccCCk
.kkkkkkkkkkccCCk
kmmmmmmmmmMkcCCk
kmmmmmmmmmMkcCCk
kmmemmmemmMkcCk.
kmmemmmemmMkkkk.
kmmmmkkmmmMkcCk.
kmmmmmmmmmMkkCk.
kMMmmmMMMMMk.kk.
.kkkmmkkkkk.....
..kmmk..........
..kkk...........`,
  credencial: `
.....kmmmMk.....
.....kmmmMk.....
.....kkkkkk.....
......knNk......
..kkkkkkkkkkkk..
.kPwPwPwPwwwPPk.
.kPwPwPwPwPwPPk.
.kPwPwPwPwwwPPk.
.kPwPwPwPwPPPPk.
.kPPwPPwPwPPPPk.
.kPPPPPPPPPPPPk.
.kwwwewwwwewwsk.
.kwwwewwwwewwsk.
.kwwwwwkkwwwwsk.
.kwwwwwwwwwwwsk.
.kkkkkkkkkkkkkk.`,
  foto: `
.kkkkkkkkkkkkkk.
.kwwwwwwwwwwwsk.
.kwccccccccccsk.
.kwccbbcckkccsk.
.kwcbbbbkkkkcsk.
.kwcblllkbbkcsk.
.kwcclllcbbccsk.
.kwcooootttttsk.
.kwoooootttttsk.
.kwwwwwwwwwwwsk.
.kwwwewwwwewwsk.
.kwwwewwwwewwsk.
.kwwwwwkkwwwwsk.
.kwwwwwwwwwwwsk.
.kssssssssssssk.
.kkkkkkkkkkkkkk.`,
  gimnasio: `
................
...kkk....kkk...
...kpk....kpk...
.kkkpk....kpkkk.
.kPkpk....kpkPk.
.kPkpkkkkkkpkPk.
kkPkpwwwwwwpkPkk
knPkpwewwewpkPnk
knPkpwewwewpkPnk
kkPkpwwkkwwpkPkk
.kPkpsssssspkPk.
.kPkpkkkkkkpkPk.
.kkkpk....kpkkk.
...kpk....kpk...
...kkk....kkk...
................`,
  // Casa
  peluche: `
..kkk......kkk..
.kbbbk....kbbbk.
.kblbkkkkkkblbk.
.kbbbbbbbbbbbBk.
..kbbbbbbbbbBk..
..kbbebbbbebBk..
..kbbebbbbebBk..
..kbbbwwwwbbBk..
..kblbwkkwblBk..
...kbbwwwwbbk...
..kkkkkkkkkkkk..
.kbbbbwwwwbbbBk.
.kbbkbwwwwbkbBk.
.kkkkbwwwwbkkkk.
...kBBBBBBBBk...
...kkkk..kkkk...`,
  torta: `
.......oo.......
.......oo.......
......kwwk......
......kwwk......
..kkkkkwwkkkkk..
.kmmmmmmmmmmmMk.
.kmlmmmmlmmmlMk.
.kwmmwwmmwwmmsk.
.kwwwewwwwewwsk.
.kwwwewwwwewwsk.
.kwwwwwkkwwwwsk.
.kmmmmmmmmmmmMk.
.kwwwwwwwwwwwsk.
.kkkkkkkkkkkkkk.
kwwwwwwwwwwwwwsk
.kkkkkkkkkkkkkk.`,
  canasta: `
.....kkkkkk.....
....kb....bk....
...kb.g.r..bk...
...k.gg.rr..k...
..kkwwggrroookk.
..kwwwggrrooook.
kkkkkkkkkkkkkkkk
kbBbBbBbBbBbBbBk
kBbebBbBbBebBbbk
.kbeBbBbBbeBbBk.
.kBbBbBkkBbBbBk.
.kbBbBbBbBbBbBk.
..kBbBbBbBbBbk..
..kkkkkkkkkkkk..
................
................`,
  chocolate: `
................
...kkkkkkkkkk...
...kBbBbBbBbk...
...kbbbbbbbbk...
...kBbBbBbBbk...
...kkkkkkkkkk...
..kmmmmmmmmMMk..
..kmmemmmmeMMk..
..kmmemmmmeMMk..
..kmmmmmmmmMMk..
..kmmmmkkmmMMk..
..kmwwwwwwwwMk..
..kmmmmmmmmMMk..
..kMMMMMMMMMMk..
..kkkkkkkkkkkk..
................`,
  cafe: `
..kkkkkkkkkkkk..
..kBBBBBBBBBBk..
..kbbbbbbbbbBk..
...kkkkkkkkkk...
..kbbbbbbbbbBk..
..kbebbbbebbBk..
..kbebbbbebbBk..
..kbbbkkbbbbBk..
.kbbbbbbbbbbBBk.
.kwwwwwwwwwwwsk.
.kwwwwkBBkwwwsk.
.kwwwkBBkBkwwsk.
.kwwwkBkBBkwwsk.
.kwwwwkBBkwwwsk.
.kbbbbbkkbbbBBk.
..kkkkkkkkkkkk..`,
  licuadora: `
....kkkkkkkk....
....kNNNNNNk....
...kkkkkkkkkkk..
...kwwwwwwwskkk.
...kwwwwwwwsk.k.
...kwmmmmmmMk.k.
...kwmemmemMk.k.
...kwmemmemMkkk.
...kwmmkkmmMkk..
....kmmmmmMk....
....kmmmmmMk....
...kkkkkkkkkk...
...knnnnnnnNk...
..knnnwwwnnnNk..
..knnnwwwnnnNk..
..kkkkkkkkkkkk..`,
  ollas: `
......kkkk......
......knNk......
...kkkkkkkkkk...
..krrrrrrrrRRk..
.krrwrrrrrrrRRk.
.kkkkkkkkkkkkkk.
..krrrrrrrrrRk..
kkkrrrrrrrrrRkkk
nnkrrerrrrerRknN
kkkrrerrrrerRkkk
..krrrrkkrrrRk..
..krrrrrrrrrRk..
..krrrrrrrrrRk..
..kRRRRRRRRRRk..
...kkkkkkkkkk...
................`,
  manta: `
................
.kkkkkkkkkkkkkk.
kmmmmmmmmmmmmMMk
kototototototoOk
kmmmmmmmmmmmmMMk
kPPPPPPPPPPPPPPk
kpppeppppeppppPk
kpppeppppeppppPk
kpppppkkppppppPk
kPPPPPPPPPPPPPPk
kmmmmmmmmmmmmMMk
kgwgwgwgwgwgwgGk
kmmmmmmmmmmmmMMk
kkkkkkkkkkkkkkkk
kmkokmkokmkokmkk
.k.k.k.k.k.k.k..`,
  colores: `
..k..k..k..k....
.kmkkokktkkpkk..
.kmkkokktkkpkgk.
kmmkookttkppkggk
kwwkwwkwwkwwkwwk
kmMkoOktTkpPkgGk
kmMkoOktTkpPkgGk
kkkkkkkkkkkkkkkk
kccccccccccccCCk
kccceccccecccCCk
kccceccccecccCCk
kccccckkcccccCCk
kwwwwwwwwwwwwwwk
kccccccccccccCCk
kCCCCCCCCCCCCCCk
.kkkkkkkkkkkkkk.`,
  perfume: `
......kkkk......
.k.k..knNk......
....kkknNkk.....
.k.k.knnnNk.....
.....kkkkkk.....
......koOk......
..kkkkkkkkkkkk..
.kwllllllllllmk.
.kwllllllllllmk.
.kwlelllllelllk.
.kwlelllllelllk.
.kwllllkkllllmk.
.kwllllllllllmk.
.kwllllllllllmk.
.kmmmmmmmmmmmMk.
..kkkkkkkkkkkk..`,
  bici: `
................
..kkkk....kkk...
...kk.......k...
....m......mm...
....mmmmmmmm....
...mm.m...m.m...
...m..mm.mm..m..
..kkk..mmm.kkk..
.kwwwk..m.kwwwk.
kwwewwk..kwwewwk
kwwewwk..kwwewwk
kwwwwwk..kwwwwwk
.kwwwk....kwwwk.
..kkk......kkk..
................
................`,
  pelota: `
.....kkkkkk.....
...kkwwwwwwkk...
..kwwwkkkkwwwk..
.kwwwwkkkkwwwsk.
.kwwwwwkkwwwwsk.
kwwwwwwssswwwwsk
kwkwwewwwwewwksk
kkkkwewwwwewkkkk
kkkkwwwkkwwwkkkk
kwkwwwwwwwwwwksk
kwwwwwwwwwwwwwsk
.kwwkkwwwwkkwsk.
.kwwkkkwwkkkwsk.
..kwwkkwwkkwsk..
...kkwwwwsskk...
.....kkkkkk.....`,
  zapas: `
................
................
................
..kkkkk.........
.kwwwwwk........
.kwmmwwwk.......
.kwwmmwwwkk.....
.kwwwewwwewkkk..
.kwwwewwwewwwwk.
.kmwwwwkkwwwwwwk
.kmmwwwwwwwwwwsk
.kkkkkkkkkkkkkkk
.kttttttttttttTk
.kkkkkkkkkkkkkkk
................
................`,
  libro: `
................
..kkkkkkkkkkkkk.
.kGggggggggggGk.
.kGggggggggggGk.
.kGgwwwwwwwwgGk.
.kGgggggggggggk.
.kGggeggggeggGk.
.kGggeggggeggGk.
.kGggggggggggGk.
.kGggggkkggggGk.
.kGggggggggggGk.
.kGGGGGGGGGGGGk.
.kwwwwwwwwwwwsk.
.kwsssssssssssk.
.kkkkkkkkkkkkkk.
................`,
  planta: `
......kk.kk.....
....kkggkggkk...
...kgggGkgGggk..
...kgGgkkgggGk..
....kkgggggkk...
.....kkGgGkk....
.......kgk......
..kkkkkkkkkkkk..
..koooooooooOk..
...kooooooooOk..
...koeooooeoOk..
...koeooooeoOk..
...koookkoooOk..
....kooooooOk...
....kOOOOOOOk...
.....kkkkkkk....`,
  sorpresa: `
....kkk..kkk....
...kmlmkkmlmk...
...kmkmmmmkmk...
....kkkmmkkk....
.kkkkkkmmkkkkkk.
kpppppkmmkppppPk
kpppppkmmkppppPk
kkkkkkkmmkkkkkkk
.kpppppmmppppPk.
.kppeppmmppepPk.
.kppeppmmppepPk.
.kpppppkkppppPk.
.kpppppmmppppPk.
.kpppppmmppppPk.
.kPPPPPMMPPPPPk.
.kkkkkkkkkkkkkk.`,
} as const;

export type Dibujo = keyof typeof DIBUJOS;

/**
 * La otra cara de la moneda del USDC: una estrella de cuatro puntas y su órbita, dibujadas por Tinkazo. Es un guiño a la red
 * Stellar y no su logo, que por su política de marca solo se usa tal como es (docs/marca.md). El frente tampoco copia el ícono del
 * USDC: es una moneda turquesa con el signo de dólar.
 */
export const REVERSO = `
.....kkkkkk.....
...kkPPPPPPkk...
..kPPPPwwPPPPk..
.kPPlppwwpplPPk.
.kPlPPPwwPPPlPk.
kPPpPPwwwwPPpPPk
kPpPPwwwwwwPPpPk
kPwwwwewwewwwwPk
kPwwwwewwewwwwPk
kPpPPwwwwwwPPpPk
kPPpPPwwwwPPpPPk
.kPlPPPwwPPPlPk.
.kPPlppwwpplPPk.
..kPPPPwwPPPPk..
...kkPPPPPPkk...
.....kkkkkk.....`;
