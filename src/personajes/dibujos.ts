/**
 * Los dibujos de las figuras: puros datos. Quién lleva qué lo decide `motor.ts`, y `piezas.ts` los lee.
 *
 * Una vez que las figuras estén a la vista, nada de este archivo se cambia, tampoco el orden: la pieza de cada persona sale de
 * su lugar en la lista, así que sumar, sacar o mover una le cambia la figura a todos. `vectores.json` lo cuida.
 *
 * Un renglón por grupo: su nombre y, por cada pieza, el nombre, el dibujo grande y el chico. Un dibujo son rectángulos de cuatro
 * letras: tono con alto, columna, filas desde el rectángulo anterior y ancho. Con un signo de exclamación adelante siguen tres
 * más: cuántas veces se repite y cada cuánto, en columnas y en filas.
 */
export const DIBUJOS = `cabezas recta w10BH18BM0[D*22>yHG-@L8),K-),J)),H)*HIP->N))IH^)6K** M++/J2(*14+)+3)) suave w10B418B*2+?*3)<*4):*6)7*8)2yHG-6K8),I+*,G)*,F)*,E)*HIQ->N))IH^)6K** C++/*,..*-),E2W*14+),2+),1))+3[) redonda w10CC18C]0X)H/*)*22@*5)9yHG-@L8),K-),J)),F)*HIP->N))IH^)6K** H++/4*+)*,,.J2W*14+)+3)) larga w10?418?C2(A*3.<*4):*6)6*9)0yHE-#K8)1I,*,G**,F)*,D)*HIO->N))IH^)6K** H++/*,/.*-),E2V*14+),2+),1*)+3Z)
pelos raya (4+=(1)CA0)FA/*)AH+.<0)+(3(*(>(2(B).):W182))!?6[)*<-+7--+<)/ (+)1-*)3-**)(/(+-2(+0-[))/)+ jopo (.):<,)@2@)47-)HA0)FAH-.<0)*(2(-)/V0)6).)#)-+2)0+9)/+?)-?J() -)(1(1)+-*)3-**)-2(+)*[+ puntas !(6(,*/(!(4)-+/(!(3)-,/(!(1)/,/(!(0)/,/(A0)FAH-.<0)+!(3(-*/((A(/!(4)+*/((C(,!:6V)+/(!)2)*+/(?J+) !(,()++(!(+)*,+(-*)3-**)(-(*-2(+ mechon -3*?F0*EK/*)AH,.<0)+(3(*(>(2(C)-!)>U,+,)!)5),,,):4*)+9*-?J() (+(12*)3-*+)-2(+!).[**)) cortina (3*>(0)CA/)Fa.*,uH*/-H8/22P+(:(6(=)3(@)0(C)-<-)+I8R)+:+.?3))!+?(,*+*)<[/B0-)dK*) (,(/2*)32)**(0)*<2(+).[+ melena (4*<(1)B</)FKH+/P.)--3).-@(1(3*+(D(,U-*,UI)/K,,,KK(.)?O.=1*)?:])+<+-+A),+4)+SK+)IN/) (+(12*)3A))*<4)*(2)*),[+53,) flequillo (>(,(<),(5)9(2)@-0)EA/*G</.,(3(-(:(,(@(07H(.)3W/=1*)!:>Y)*..??-)IJ():9)) (/(*(,)/2*)3-*+)(2(+),[+ rulos <<(172)1P6)?P.*0aH)1F,+/KM)-(8*-(@(07-,-)>P,)4),)G)+)0*+).,*!5#W)*1*!55+)*=++6(-+>*.+J(,:3*)+M++5M)) !(+(**/((.(+2*)37))*72(,(-**)+]* ondas (4)#-1)A</*FA-,.71(-2=(4AH(0(D+-A,*-<J(07--,7J(.7++-7K(0)4L/8/-)!?=X)*94+A+.+8)-!:K+)**350+)?.-) (,(/-*)3!-)*+*2,-0(-(**)-3(*2))*),Y+04+) alto (4(8U2)>(1)AF0)DFH--<0**(2).(<(-)5T0!08,),-(IJ()!07*),-(!+5**,-( (,(.2*)2(*+)-2(*),[*00() revuelto -=(,(J)*!(1),*>(79(022)@A0*F-,)+2-)--O(*7N)*AH*.7.),!-2(-*9((:(/(<)+!(-)**.(-N(*)#T+!)3)+*9()0,*:AY)!58))*-+?J,) !(,(**.(!(/()*.*!-)))*)+2*(3()+*!(-()*0((0()-2(+),[) gorra E02,EH(.*3T#R1)>TG(.JF)0-*0F())6!+=T)**(0=),IG()+=**!+I(,+(*08)/!08*)**(!0<()**(+1*? E2(+1*,)4+Z/((+2+/[)+-)+ sombrero E02,14(-EH(.(7T6-4)=73*?.3,?-,*O!-)).*O(+?V-+=)++3+?0C)))7Y- 1*,)12(+-,Z/),*/(()7 boina E02,14(-EH(.(:T7(5)?-2)E70*I21,I(K+.11]A)6X/+E)/+L*++@)3+1)@ 1*,)12(+(-Z/2*)4,**1 chulo )#(*)?(,)E())9)5.7)9-?^)!(:)**1((=))(5)=-2)C=0*F+0(F!+2)*,0(!+4)*,0(!+8(*+0(!+6)*+0(e-*-jH(/!*-0)+*(!*H(),*(!*.))**(!*I()+*( )-(-(,)0)*)3!+,()++((*)3@*))@3(* lana E02,14(-EH(.(6T:-3)A71*F=/+H!:8Y)+.(+/,H!51*)0,( 1*,)12(+(,Z0(+)2.*)3!+,))++( vincha 7:)123)?U?)570)E700,(4(.7H(.)<T+)5)+80-I=N++!:9V)*0(+0,F5M))!+3)*/,(!+5)*.,( !(,(+*,((*)3-*+)-2(+.*]385)) auriculares J0,F#H..@0)+,3(0,C(-+5Z1+<*0-2VB-0)F-/)+7M(*P.**KN)*+2[@+2)B!N0))*D(+1()P-1+hI^/]H)1SJ)-FK)++-*+ (+(17*))24()6+(1,2+*++[02),)>3^+54))
ojos abiertos !+45-*3(!D5*,*3(!/6))*3(!,7+)*3( !0,-)*,( detras !?58,*3(!/6))*3(  felices !+46-*3(!+5+,*3(!04))*3(!09()*3( !++.**-( serenos !+45-*3(!+4-)*3(!+9()*3(!+5),*3( !++.**-( firmes !+46.*3(!?5*,*3(!/6))*3(!,7*)*3( !++,+*,(!0,))*,( costado !+44-*3)!D7+,*3(!/9))*3(!,8+)*3( !0--)*,( grandes !+44-*3(!N5*,*3(!D4).*3(!/5)**3(!,7+**3( !5,,)*,(
bocas sonrisa !+6B)*3(+7)2 !+,0)*,(+-)+ risa 56@4+7+2+8)0+9).*7Z2,:+, +,0-+-)+ chica !+8B)*/(+9). !+-0)*+(+.)* amplia !05A)*5(!+6***2(+8)0 !++0)*.(+,)- dientes 05@6+6*4+7)2+9).*6[4*7)2*9). ++0/+,)-*,^-
lentes redondos 434<!+5*-*3(!+4))*3(!+:()*3(!?3))*3(!?#()*3(+<)*+G(-!+4,)*3(!+:()*3(!+5)-*3( !++,**-(!0*),*-(!/+(**-(!,+***-(+.]) cuadrados 434<!03)1*3(!N3))*3(!N#()*3(+<**+G(-!+3.1*3( !5*,,*-(!*+)**-(+.() sol 434<02+C!:3*0*3(!+4,.*3(!*5Z**3(!*4)**3(!,8^)*3(!,7))*3( +*,2!0+)+*,(!,,()*,(
cuerpos remera u2ND(.)L(,)P-+)R7**TH+,.HO(,JS(*>9Q5@C(+!08+)*6(+9*5!.7^)*8(!)8))*6():)3!)*-0*L(!+*)0*L(!I1))*E(!)@Y)**(.@),)D)).@)+.:))3#)0!3#+)**(!3@()**( A+42(*)4-))6!/)***4(!0+()*1(*-Z-,-)- campera 77K9(2+D(.)L(+)Qf*)T!-))V+(-+7Z9!+,/P*(-!)7[.+(-x@X)0@8)3?R+!S1-)*E( (+42-))6(()8-(*8))^650[))-(+ buzo ,2ND,.)L,,)P1+)R_**T>9U5@C(+!-5(,*:(!23*.*<(25+>!:8Y)*6(!02+)*C(!+9))*4(!+3)**@(+:(3!+5*+*#(+8)8!S1+)*E(+7,9!+6))*:(!55))*<( ,*54#))6-+]1*-(-!,,()*-(!0*,)*2(+-(- camisa (2ND(.)L(,)P-+)RZ**T!g.])-/(!)++N+(,!76U,*7(2:*3x?()+?8)!+6P,*7(+:)3!S1-)*E( (+42(*)47))6!))(6*(*!8,()+,(*.]++.)+ saco (1NF(,)P-+)Ra**Tm9V5@C(++9-5!+:+3*(.+#+1!35U+,)+3G(+3F++3E++3D++!?8U)*6(!:9-)*)+:E()XD+)0?.*.JX,!S1))*E( (*44<))6/-^-!),(*,)))1(*)1)).0+) poncho (6L<(3)B(/)J-,)P7**TP),V49S56C(+.9+5!+8^)*6(!+9)**3(+#)1)++R8*)T++]R!+/**-0(!+-)*-0(!+1(*-0(!++)*.0(+**T))*V.)*V (,4/(*)4())62()8+.[+.)+6!++(),,(!+))),,( tejido (3NB(0)H(.)L--)N2,*PK++R87T949]56C(+!+8*)*6(+9)5+7+9!I2/)*C(!.0Y,,0(!.,*,-0()+-R!)-**2,( (+42(*)47))6)-]-!)+**+,(!)))*,,())*6 chalina (2ND(.)L(,)P-+)RZ**Td1^)!0A***(-SN)).6S#35*=.7+9+7[1+?)0+9*082)/80,/./,.!(/()+*(!(0))+*(!02U)*/(08*)!00*)*/(!0/*)*/(!0.*)*/(+.*0(1W.(0+. -*447)*6.,]0+-),.,)+.+*+
detalles mochila !q3O,*=(!n2))*-(!nG()*-(!+3+,*=( !=,5)*.( credencial !=:P)*2(S:-3M#)16=)-+=-- .07* camara !57N)*8(!08+)*6(0<(/X7*9.=^-L8*7*9)*N=^-D<)/E>(+#=)-:>(+/>() ).5+3,)/5.(+)/))
base cuello ]9F5_C(+ /-2- nariz #<#*,:+*
gestos saluda !<OP/*)-7Q2/+OS/!>MQ**+(9S)*/V**/J)*>M)34K)*4P,-,P]-  gana !/R<)**(4R*.>R++/K+*9K*2+TW)6M/-!+N))**(!9L+)**(!9Q()**(`;

/** Los ojos, la boca y los lentes de cada cara, y después lo que cambia con cada gesto. El orden es parte del dibujo. */
export const CARAS: Readonly<Record<string, readonly string[]>> = {
  alegre: ["abiertos", "sonrisa", "", "amplia", "risa"],
  risa: ["felices", "risa", "", "risa", "risa"],
  radiante: ["abiertos", "dientes", "", "dientes", "risa"],
  firme: ["firmes", "chica", "", "amplia", "dientes", "abiertos"],
  curiosa: ["costado", "sonrisa", "", "amplia", "dientes"],
  serena: ["felices", "sonrisa", "", "amplia", "dientes"],
  maravilla: ["grandes", "sonrisa", "", "amplia", "risa"],
  carcajada: ["abiertos", "risa", "", "risa", "risa", "felices"],
  redondos: ["detras", "sonrisa", "redondos", "amplia", "dientes"],
  cuadrados: ["detras", "chica", "cuadrados", "dientes", "risa"],
  contenta: ["felices", "risa", "redondos", "risa", "risa"],
  sol: ["", "sonrisa", "sol", "amplia", "dientes"],
};
