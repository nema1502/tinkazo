import { nameKey } from "./csv";

/**
 * Los nombres de pila y apodos más comunes, para dos dudas de una lista pegada (`lista-pegada.ts`): si unos renglones son de personas o
 * de cosas («1. Refrescos»), y cuál es el apellido en «Mamani, Juan». Nunca saca a nadie: que falte uno solo cuesta una pregunta de más
 * o que algo quede a la vista sin marcar. No están los que también son apellido (Cruz, Santos, León).
 */
const COMUNES = new Set(
  ("ana anita maria mary mariana marianela marisol maribel marina mariela marta martha lucia luciana lucy elena helena sofia valeria valentina vale camila cami paola pao pamela daniela dani carmen rosa juana " +
    "patricia paty laura andrea gabriela gabi gaby carla karla carolina caro fernanda fer isabel isabella veronica vero claudia monica moni silvia sandra natalia nati alejandra ale adriana beatriz bea lorena cecilia ceci " +
    "teresa tere julia juliana julieta raquel ruth noemi miriam lourdes ines rocio consuelo soledad gladys nelly jazmin yasmin abigail ximena jimena yesenia yessica jessica wendy evelyn ingrid kelly nicole " +
    "michelle stephanie estefania fanny milagros belen catalina florencia flor agustina antonella martina renata emilia emily guadalupe lupe noelia nora norma olga roxana tatiana vanessa viviana vivi zulema esther edith " +
    "elizabeth eli lizeth liz jhoselin yovana giovana susana silvana tania tamara rosario charo margarita cristina cris angela angelica erika diana fabiola liliana lili yolanda socorro eva sara sarah rebeca " +
    "leticia leti irene ivonne paula pilar amparo mercedes dolores lola luisa luz magaly nadia pia rita sonia victoria vicky wara nayra amanda alicia alice amelia anna aline bruna bianca larissa rafaela " +
    "jorge carlos charly diego pablo rodrigo miguel migue andres franco oscar juan juanito juancho jose pepe luis lucho pedro mario fernando ricardo roberto beto sergio javier javi alejandro alex daniel david eduardo edu " +
    "gustavo hugo ivan jaime julio marco marcos mauricio raul rene victor wilson wilmer freddy fredy jhonny johnny edwin edgar alvaro boris cristian christian gonzalo gonza gerardo hector ignacio nacho " +
    "joaquin kevin leonardo leo manuel manu martin matias mati orlando rafael rafa ramiro ruben samuel santiago santi sebastian seba tomas tommy vladimir walter william willy adrian antonio toni tony armando arturo " +
    "benjamin benja bruno cesar emilio enrique quique esteban felipe francisco pancho fito gabriel guillermo guille jesus jonathan josue marcelo mateo omar patricio pato rolando ronaldo teodoro vicente elias isaac " +
    "noel angel dario efrain eloy ernesto fabian fidel grover henry jhon john lucas luca nestor ronald rudy simon yerko limbert nelson wilfredo alfredo alberto agustin alan bernardo braulio brayan bryan damian dante " +
    "domingo emanuel erick eric ezequiel federico fede german gilberto gregorio humberto ismael ivar jacob joel julian lautaro lorenzo maximo maxi milton oliver osvaldo pascual ramon rodolfo rogelio salvador saul " +
    "thiago ulises valentin wilder xavier michael mike james robert thomas peter paul mark steven brian george mohammed mohamed ahmed ali joao joana rui tiago paulo fabio marcia mateus matheus vitor caio " +
    "olivia noah liam emma sophia mia charlotte jack joseph charles anthony matthew joshua andrew ryan nicholas tyler brandon alexander jennifer linda susan karen lisa nancy betty ashley kimberly " +
    "melissa deborah rebecca sharon cynthia kathleen amy helen rachel megan hannah chloe zoe sean patrick timothy jeffrey gary stephen larry scott gregory frank raymond jerry dennis philip carol donna julie heather " +
    "mariel yalile brenda melany melanie ariel ariana yamil yamile allison heidy heidi katherine katerine kathy karina karin jhoana johana maritza mirtha mirna mabel ninoska nataly nathaly romina sabrina " +
    "shirley vania yasmina yoselin zaida ronal roly roger ruddy rodny marvin jairo jhoel jhonatan jimmy eliseo eulogio eusebio eddy elvis erwin favio froilan hernan israel jordan luciano natanael oswaldo percy " +
    "reynaldo richard roy sixto wilman yeison zulma delia celia aurora irma elsa flora gloria dora hilda teofilo felix").split(" "),
);

const palabrasClave = (s: string): string[] => nameKey(s).split(/[^\p{L}]+/u).filter(Boolean);

/** ¿Alguna de sus palabras es un nombre de pila común? */
export const traeNombreDePila = (s: string): boolean => palabrasClave(s).some((p) => COMUNES.has(p));
/** ¿Empieza con uno? «Ana Paz» sí, «Mamani Quispe Juan» no. */
export const empiezaConNombreDePila = (s: string): boolean => COMUNES.has(palabrasClave(s)[0] ?? "");

/** Los que también son un apellido común: solos y delante de una coma no dicen cuál de los dos son («Franco, Juan»). */
const TAMBIEN_APELLIDO = new Set("franco martin jaime vicente salvador simon pascual lorenzo marcos domingo santiago bernardo".split(" "));
/** ¿Empieza con un nombre de pila, sin duda? */
export const nombreDePilaSeguro = (s: string): boolean => empiezaConNombreDePila(s) && !(palabrasClave(s).length === 1 && TAMBIEN_APELLIDO.has(palabrasClave(s)[0] ?? ""));

/** Los apellidos más comunes de por acá: con un nombre que no se conoce («Wayra Condori»), dicen que es una persona y no un premio. */
const APELLIDOS = new Set(
  ("mamani quispe condori choque huanca apaza poma ticona colque copa cusi limachi laura callisaya chambi aruquipa calle yujra flores rojas vargas gutierrez lopez garcia fernandez rodriguez gonzales gonzalez perez sanchez " +
    "martinez gomez diaz torres ramirez cruz morales ortiz mendoza castro suarez romero alvarez ruiz jimenez moreno munoz soto vega aguilar guzman salazar rivera paz luna roca soria vaca arce zeballos villca ramos").split(" "),
);
/** ¿Alguna de sus palabras, después de la primera, es un apellido común? */
export const traeApellido = (s: string): boolean => palabrasClave(s).slice(1).some((p) => APELLIDOS.has(p));
