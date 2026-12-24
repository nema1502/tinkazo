/**
 * Las listas escritas a mano con las que `scripts/aprender-nombres.mjs` completa los registros públicos: lo que en ellos es raro o no
 * está. Lo que dice acá le gana al registro cuando el registro casi no tiene casos, y `nombres-de-aca.test.mjs` comprueba que cada
 * palabra se lea como dice su lista.
 */
const w = (t) => t.trim().split(/\s+/);

/** Nombres que en Bolivia se ven y en los registros de afuera son pocos o ninguno. */
export const DE_VARON = w(`mateo santiago sebastian matias liam lucas leonardo diego daniel alejandro samuel benjamin joaquin emiliano
maximiliano gabriel ian dylan adrian bruno facundo valentin lautaro bautista tomas agustin franco juan jose luis carlos jorge pedro miguel
manuel francisco antonio javier fernando roberto ricardo eduardo alberto raul mario sergio marcelo pablo andres rodrigo gonzalo ivan oscar
hugo victor hector ruben cesar edgar edwin freddy alfredo enrique ernesto guillermo gustavo jaime julio marco marcos martin mauricio milton
nelson nestor omar orlando patricio rafael ramiro rene rolando ronald salvador simon teodoro vicente vladimir wilder wilson walter william
willy wilfredo wilber wilbert wilmer wilmar wilman wilton zenon abel abraham adalberto ademar adhemar adolfo agapito albino alcides aldo alex
alexander alexis alvaro amadeo americo amilcar anderson angel anibal anthony aristides armando arnold arturo augusto aurelio axel ayrton
basilio beimar benito bernabe bernardo boris branko brandon brayan brian bryan calixto camilo celestino cesario christian christopher cirilo
claudio clemente cristian cristhian cristobal cristofer damian dante dario darwin david deivid deivis delfin demetrio denilson dilan dionicio
edmundo edson efrain eleuterio eliezer elias eliseo elmer eloy elvis emanuel emerson emilio enzo erick erik erland erlan ervin erwin esdras
esteban eugenio eulogio eusebio evaristo ever everth ezequiel fabian fabio fabricio fausto favio federico felipe felix fermin fidel filemon
flavio florencio florentino fortunato franklin franz froilan gael gary gaston genaro gerardo german gerson gian gilberto gino giovanni
gregorio grover gualberto gunnar harold harry heber helmer henry herbert heriberto herlan herland herman hernan hernando hilarion hipolito
homero horacio huascar humberto ignacio iker imanol isaac isaias isidro ismael israel iver ives jair jairo jared jason jefferson jeison
jeremias jeronimo jerson jhair jhamil jhasmani jhasmany jhoel jhon jhonatan jhonny jhordan jhosep jhostin jimmy joel johan john jonas jonathan
joseph josue juvenal kelvin keneth kenneth kevin leandro leon leonel limber limbert lionel lisandro lizandro lorenzo luciano
macario marcelino marcial mariano marlon marvin mauro max maximo maykol melvin mijail misael moises nahuel nataniel neymar nicanor nilo
nilton nolberto norberto octavio oliver orestes osmar osvaldo oswaldo pascual pastor paul paulino percy placido policarpo ponciano porfirio
primo ramon ramses randy raymundo reinaldo remberto renan renato reynaldo richard rimer rodolfo roger rogelio roly rolly roman romario romel
romulo ronny roque rosendo rufino sabino samir santos saul severo silverio silvestre silvio sixto stalin steven stiven tadeo teofilo thiago
timoteo tito tobias toribio tupac amaru ubaldo ulises urbano uriel valerio vidal virgilio wagner waldir waldo wenceslao yair yamil yamir
yahir yecid yeison yerko yerson yesid yoshua joshua yostin zacarias zaid zenobio atahualpa huayna ollanta frank hans johans williams baltazar baltasar marcel giovanny derek adam andrew andre eleazar james
aquiles alain charles alexandre matia peter
wilfred piter pavel jeremy yimmy gunther dorian lian isaid selim yasser luca seth julen gorka kepa gaizka wesley stanley stanly bradley bradly`);
export const DE_MUJER = w(`maria sofia valentina isabella camila valeria mariana gabriela daniela victoria martina lucia ximena sara samantha
luciana fernanda antonella emma mia zoe renata paula alejandra natalia andrea carolina juliana ana rosa carmen juana elena teresa patricia
sandra monica claudia veronica silvia gloria marta martha beatriz susana norma lidia lydia rosario roxana ruth miriam mirtha nancy nelly nora
olga pamela paola pilar raquel rebeca reina rocio rosmery rosemary sabina shirley sonia tania tatiana vanessa vilma virginia viviana wendy
yolanda zulma abigail adela adelaida adriana agustina aida alba alicia alison allison allyson alisson amalia amanda amelia anabel anahi angela
angelica antonia araceli aracely arminda aurora azucena aynara barbara belen bertha betty blanca brenda brisa carla carlota carminia casandra
catalina cecilia celia cinthia cindy clara constanza cristina dafne daisy dalia damaris danitza dayana deysi delia denisse diana dina dolores
dora doris edith elba eliana elisa elizabeth elsa elva emilia encarnacion erica erika ericka erlinda esmeralda esperanza estefania estefany
estela esther eugenia eulalia eva evelin evelyn fabiola fatima felicidad felipa fidelia filomena fiorella flora florencia francisca
geraldine gimena giovana giovanna gisela giselle gladys graciela grecia griselda guadalupe guisela gumercinda helen helena heidy hilda iliana
ines ingrid irene iris irma isabel isidora itziar ivana iveth ivette ivonne jacqueline janeth janneth jazmin jenny jennifer jessica
jesica jhanneth jhenny jhoana jhoselin jhoselyn jhovana jimena johana josefa josefina joselin judith julia julieta karen karin karina karla
karol karolay katherine katerin katerine kathia katia katy keila kelly kenia kiara killa kimberlin kimberly lady laura lauren leidy lely
leonarda leonor leslie leticia leyla lia liliana lilian lily lizbet lizbeth lizet lizeth lorena lourdes luisa luz luzmila mabel macarena
madelein madeleine magaly magdalena maite malena marcela margarita margoth maribel maricela maricruz mariel marielena mariela marilyn marina
marisabel marisol maritza marlene maya mayerli mayerlin melany melani melissa melina mercedes meybol micaela michelle milagros milena milenka
mildred mireya mirian mirna nadia naomi narda natali nataly nayeli nayra neida nelida nicol nicole nicolle nieves nikol nikoll nilda ninfa
ninoska noelia noemi nohemi odalis ofelia olivia paloma paulina perla petrona petronila primitiva priscila rachel ramona regina reyna rita
romina rosalia rosalva ruby salome samira sarah sarai saray saturnina selena selene shantal sharon sheila silvana silveria simona soledad
stefany stephanie sumaya susan talia teodora thais thalia toribia trinidad valery vania vaneza verenice vicenta violeta vivian wara wilma
yalile yalili yamile yaneth yanet yanneth yaqueline yaritza yasmin yenny yesenia yesica yessica yhoselin yoselin yovana yudith yuli yuliana
zaida zarela zdenka zenobia zoila zulema rosio rossio yeni ivon sandy
itzel ailin gretel megan merly neli stephany kimberley eslendy celeste jael liseth lisseth yisseth gisseth ambar colomba rayen sayen lesly
lucy liz grace ashley astrid margot amy jeniffer jenniffer aylin ayleen aylen eileen aileen mayte natalie nathalie nathaly anahis marisel massiel judit
katherin karem nury estefani stefani eimy mitzi jade daphne marlen magali abril desiree miryam myrian monserrat monserrath jocelin jocelyn yocelin gertrudis denise
dennise maureen yeny haydee remedios betzabe betsabe isis amber madison ilse amparo socorro consuelo`);
/** Lo que no sale en ningún registro: los apodos con los que la gente se anota, y papá, mamá y los abuelos. */
export const APODO_DE_VARON = w(`beto pepe quique kike lucho nacho pancho memo checo chema josema juanca juanpa juanjo juanma juanito javi rafa santi santy mati nico seba sebas gonza rodri edu fede maxi
facu migue manu manolo teo leo charly billy bily willy wily jhony johnny jony yony fredy fredi rolo tito tincho goyo guille pedrito pablito
carlitos luisito miguelito robert beny tomi tommy lalo lolo nando pipe pocho richi richy ricky riki rulo toby tony vico walo alejo cacho cholo gabo gus joaco
jorgito marquitos mauri moncho nano rony papa papi papito tata tatita abuelo abuelito`);
export const APODO_DE_MUJER = w(`vicky viki susy susi rosy rosi chayo flo fio flor angie ruthy lupe lupita paty pati pao paolita meche charito charo chio lau laurita romi cami camu sofi sofy vale vero verito carito chayito rosarito
maju majo mafer marifer nati naty caro kari moni pili tere rochi rochy isa anita mica lili lily guada ceci meli mely fanny jime jessy yesi yessi bety vivi cata katy
maru mariu pame sari sole tati vane yoli deysi any fati mama mami mamita abuela abuelita`);
/** Los que usan los dos, y otras palabras con las que se anota algo que no es una persona (las demás las mira `genero.ts`): nunca dicen nada. */
export const DE_NADIE = w(`ale gabi gaby dani cris chris criss fer andy sam pau lu eli emi mar agus juli marce charlie noah denis dennis eddy rudy ruddy
katari illari joseth josseth jhoseth yoseth empresa stand sala banda tropa comparsa promo clase aula team amigos hermanos primos tios invitado anonimo participante persona jugador cliente prueba test ejemplo uno dos
tres azul rojo verde amarillo gato perro cielo tinkazo`);
/** Los apellidos de Bolivia, con los más comunes adelante. */
export const APELLIDOS = w(`mamani quispe flores condori choque vargas rojas gutierrez cruz lopez garcia fernandez rodriguez perez gonzales sanchez torrez ramos rocha vasquez apaza
huanca mendoza chavez villca suarez romero martinez aguilar ortiz ticona castro colque calle rivera herrera guzman soliz morales arias salazar medina vaca
nina poma gomez justiniano alvarez espinoza montano limachi copa cuellar marca mejia luna paz leon mercado roca moreno soto ayala zeballos camacho miranda
rios caceres velasco laura villarroel arce duran aguirre valencia ribera ochoa zambrana sandoval orellana salvatierra barrientos claros peredo escobar
cespedes navarro cardozo tapia molina heredia saavedra zarate arancibia antezana vega franco roman santos callisaya tito yujra patino escalante pacheco
villalba siles claure balderrama teran oropeza padilla nogales fuentes cortez silva parra encinas tejerina cadima loayza yucra zenteno baptista bustillos
echeverria hidalgo lara lujan magne mariscal montecinos nava ojeda patzi pinaya portugal revollo sarmiento vallejos vidal viscarra zegarra zuniga vera pena
loza mesa villa montero antelo parada saucedo beltran galvan bazan terrazas salas cuevas arenas armas navas rivas palacios barrios campos bustos matos
calderon alarcon chacon rincon tovar bolivar villar soler ferrer oliver marin guillen roldan jordan robles paredes villegas montes torres reyes jimenez prado
pardo blanco zapata avila zabala lozada ortega pinto arteaga coca zurita ledezma camargo baldiviezo urquidi canedo veizaga cartagena grageda verduguez iriarte
gamboa galarza olivera figueroa cardenas callejas alvarado hurtado guerra salinas toledo cabrera bravo ibanez carvajal acosta aliaga aruquipa chambi chura
alanoca maldonado mollinedo murillo nunez olmos pereira pinedo quiroga sejas serrano sosa tellez trujillo ugarte uribe urquizo valdez valenzuela valverde
velarde velasquez villalobos yapu zamora lima pedraza banegas eguez hinojosa jaldin landivar melgar moron paniagua mayta huaman tarqui machaca cutipa coaquira
choquehuanca sirpa tola laruta condarco ticonipa huaylla huallpa callahuara`);
