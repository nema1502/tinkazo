//! Las pruebas que faltaban. Salieron de cambiar el contrato a propósito, línea por línea, y
//! mirar qué cambios no hacían fallar a ninguna: cada una falla con el cambio que dice su
//! comentario. El resumen con los números está en `docs/deployments.md`.
extern crate std;

use crate::testutil::*;
use crate::*;
use crate::{absences, drand, lines::Lines};
use soroban_sdk::{
    testutils::{storage::Temporary as _, Ledger as _},
    vec,
};

/// Con 300 premios, la ausencia 300 es la primera posición que no existe: se rechaza, sin leer
/// afuera de la memoria. Falla si `a < prizes` pasa a ser `a <= prizes`.
#[test]
fn the_absence_right_after_300_prizes_is_rejected() {
    let env = Env::default();
    assert!(absences::resolve(300, 0, &vec![&env, 300u32]).is_none());
    assert!(absences::resolve(300, 0, &vec![&env, 299u32]).is_some());
}

/// La marca de un premio sin dueño no es un suplente. Cuando se acabaron los suplentes, nombrarla
/// como ausencia es `BadDeclaration`. Falla si `prizes <= a && a < next` pasa a ser un «o».
#[test]
fn the_mark_of_a_prize_without_owner_is_not_an_absence() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let absent = u32s(&fx.env, &[0, absences::NO_OWNER]);
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::BadDeclaration))
    );
    fx.c().close(&fx.org, &id, &T0, &1, &u32s(&fx.env, &[0]));
}

/// Una línea guardada vuelve igual con sus cuatro bytes, también después de la 65.535. Falla si
/// `unpack` lee mal cualquiera de los cuatro.
#[test]
fn lines_past_65535_come_back_the_same() {
    let env = Env::default();
    let lines = [0x01, 0x0203, 0x04_0506, 0x0708_090a, u32::MAX];
    let packed = Lines::from_distinct(&lines).unwrap().pack(&env);
    assert_eq!(Lines::unpack(&packed).as_slice(), lines);
}

/// En el segundo justo del génesis ya se puede pedir una ronda: con margen 30 es la 11. Falla si
/// `now < GENESIS_TIME` pasa a ser `now <= GENESIS_TIME`.
#[test]
fn a_round_on_demand_at_the_genesis_second() {
    let fx = Fx::new();
    fx.at(drand::GENESIS_TIME);
    let id = fx.open(&fx.setup());
    assert_eq!(fx.c().seal(&fx.org, &id, &1, &fx.args()), 11);
}

/// Cualquiera puede estirar la vida de una tanda, y una clave que no es durable se vuelve a abrir
/// cuando su evento vence. La tanda vieja que quedó viva no es del evento nuevo: no se graba, y el
/// primer sello la pisa. Falla si `draw` deja de mirar cuántas tandas tiene el evento.
#[test]
fn a_batch_that_outlived_its_event_is_not_drawn_in_the_new_one() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.tail_days = 1;
    let id = fx.open_and_seal(&s, &fx.args());
    let batch_key = DataKey::Batch(id.clone(), 1);
    let left = fx.env.as_contract(&fx.contract, || {
        let st = fx.env.storage().temporary();
        let max = fx.env.storage().max_ttl();
        st.extend_ttl(&batch_key, max, max);
        st.get_ttl(&DataKey::Event(id.clone()))
    });
    let seq = fx.env.ledger().sequence();
    fx.env.ledger().set_sequence_number(seq + left + 1);
    fx.env.ledger().set_timestamp(s.ends_at + 2 * 86_400);
    assert!(fx.c().get_event(&id).is_none());

    assert_eq!(fx.open(&fx.setup()), id);
    let old: Batch = fx.env.as_contract(&fx.contract, || {
        fx.env.storage().temporary().get(&batch_key).unwrap()
    });
    assert_eq!(old.round, R0);
    assert_eq!(
        fx.c().try_draw(&id, &1, &beacon_signature(&fx.env, R0)),
        Err(Ok(Error::NotFound))
    );
    let round = fx.c().seal(&fx.org, &id, &1, &fx.args());
    assert_ne!(round, R0);
    assert_eq!(fx.c().get_batch(&id, &1).unwrap().round, round);
}

/// Un evento sin tandas dice cero personas y una huella en ceros, con su clave y sus bases. Falla
/// si la apertura guarda otra cosa.
#[test]
fn an_event_without_batches_says_nobody() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.terms = b32(&fx.env, V2_HASH);
    let e = fx.c().get_event(&fx.open(&s)).unwrap();
    assert_eq!((e.batches, e.count), (0, 0));
    assert_eq!(e.commitment, zero32(&fx.env));
    assert_eq!((e.key, e.terms), (fx.key.clone(), s.terms));
}

/// Los retiros de varias tandas se suman: 600 y después 500 pasan de 1.024 y dan `LimitExceeded`,
/// aunque cada lista entre sola. Falla si esa unión da otro error.
#[test]
fn retirements_of_two_batches_add_up_to_the_limit() {
    let fx = Fx::new();
    let mut a = fx.args();
    a.add_count = 3_000;
    let id = fx.open_and_seal(&fx.setup(), &a);
    let w = fx.draw_r0(&id).get(0).unwrap();
    let lines: std::vec::Vec<u32> = (0..3_000).filter(|x| *x != w).collect();
    let mut a = fx.args_next();
    a.when = When::At(R1);
    a.retire = u32s(&fx.env, &lines[..600]);
    fx.c().seal(&fx.org, &id, &2, &a);
    fx.at(R1_TIME);
    let mut a = fx.args_next();
    a.prev_signature = Some(beacon_signature(&fx.env, R1));
    a.retire = u32s(&fx.env, &lines[600..1_100]);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &3, &a),
        Err(Ok(Error::LimitExceeded))
    );
}

/// Cualquiera puede estirar solo el evento y dejar vencer su última tanda. Lo que la necesita (el
/// sello siguiente, grabarla o declarar sus ausencias) da `NotFound`, sin cortar la llamada.
#[test]
fn without_its_last_batch_the_event_answers_not_found() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.env.as_contract(&fx.contract, || {
        let key = DataKey::Batch(id.clone(), 1);
        fx.env.storage().temporary().remove(&key);
    });
    fx.at(R0_TIME);
    let c = fx.c();
    let gone = Error::NotFound;
    let signature = beacon_signature(&fx.env, R0);
    assert_eq!(c.try_seal(&fx.org, &id, &2, &fx.args_next()), Err(Ok(gone)));
    assert_eq!(c.try_draw(&id, &1, &signature), Err(Ok(gone)));
    assert_eq!(
        c.try_close(&fx.org, &id, &T0, &1, &u32s(&fx.env, &[0])),
        Err(Ok(gone))
    );
}

#[test]
fn closing_an_event_that_does_not_exist_is_not_found() {
    let fx = Fx::new();
    assert_eq!(
        fx.c()
            .try_close(&fx.org, &fx.id(), &T0, &0, &Vec::new(&fx.env)),
        Err(Ok(Error::NotFound))
    );
}

/// El sello de la tanda 3 con la firma de la 2 graba la 2, y la 1 queda como estaba. Falla si la
/// firma se guarda en otra tanda que la anterior.
#[test]
fn the_seal_of_batch_three_records_batch_two() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let first = fx.c().get_batch(&id, &1).unwrap();
    let mut a = fx.args_next();
    a.when = When::At(R1);
    fx.c().seal(&fx.org, &id, &2, &a);
    fx.at(R1_TIME);
    let mut a = fx.args_next();
    a.prev_signature = Some(beacon_signature(&fx.env, R1));
    fx.c().seal(&fx.org, &id, &3, &a);
    assert_eq!(fx.c().get_batch(&id, &1).unwrap(), first);
    let second = fx.c().get_batch(&id, &2).unwrap();
    assert_eq!(second.round, R1);
    let (w1, w2) = (first.selected.unwrap(), second.selected.unwrap());
    let won = [w1.get(0).unwrap(), w2.get(0).unwrap()];
    assert_ne!(won[0], won[1]);
    assert_eq!(
        fx.c().get_event(&id).unwrap().won,
        Lines::from_distinct(&won).unwrap().pack(&fx.env)
    );
}

fn ttl_of(fx: &Fx, key: &DataKey) -> u32 {
    fx.env
        .as_contract(&fx.contract, || fx.env.storage().temporary().get_ttl(key))
}

/// Un evento anunciado, todavía sin tandas, ya nace con toda su vida: el plazo más la cola. Falla
/// si solo los sellos la estiran, que lo dejaría vencer en un día.
#[test]
fn an_event_without_batches_lives_its_whole_life() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    assert_eq!(
        ttl_of(&fx, &DataKey::Event(id)),
        ((12 * 3_600 + 7 * 86_400) * 2 / 5) as u32
    );
}

/// Junto al mayor u64 la vida se corta en el tope y no da la vuelta: quedan 100 segundos, 40
/// bloques.
#[test]
fn the_lifetime_next_to_the_largest_u64_does_not_wrap() {
    let fx = Fx::new();
    let mut s = fx.setup();
    fx.at(u64::MAX - 100);
    s.ends_at = u64::MAX;
    let id = fx.c().open(&fx.org, &fx.key, &s, &None, &u64::MAX).id;
    assert_eq!(ttl_of(&fx, &DataKey::Event(id)), 40);
    assert_eq!(ledgers_for(1 << 63, 3_110_400), 3_110_400);
}

/// Una línea repetida se busca hasta en la lista más larga que se recorre, 1.024 retiros, aunque
/// las dos estén en las puntas. Falla si se busca solo entre vecinas de la lista como vino.
#[test]
fn repeated_retirements_are_searched_in_the_longest_list() {
    let fx = Fx::new();
    let mut a = fx.args();
    a.add_count = 20_000;
    let id = fx.open_and_seal(&fx.setup(), &a);
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    // Todas distintas, salvo la última, que repite la primera.
    let mut lines: std::vec::Vec<u32> = (0..1_023).collect();
    lines.push(0);
    a.retire = u32s(&fx.env, &lines);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::BadDeclaration))
    );
    a.retire.set(1_023, 1_023);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::LimitExceeded))
    );
}

/// Con el último número de sala, la apertura da `LimitExceeded` y no se abre nada: el contador
/// nunca vuelve a cero.
#[test]
fn the_room_counter_never_goes_back_to_zero() {
    let mut fx = Fx::new();
    fx.contract = register_other(&fx.env, u64::MAX);
    assert_eq!(
        fx.c()
            .try_open(&fx.org, &fx.key, &fx.setup(), &None, &(T0 + 240)),
        Err(Ok(Error::LimitExceeded))
    );
    assert!(fx.c().get_event(&fx.id()).is_none());
    assert_eq!(fx.c().next_room(), u64::MAX);
}

/// `x < p` y `y < p` miran los 48 bytes: `p - 1` vale en las dos mitades y `p` en ninguna. Falla
/// si la comparación mira solo el primer byte, que rechazaría una de cada 600 firmas buenas.
#[test]
fn a_coordinate_goes_up_to_p_minus_one() {
    let mut below = drand::P;
    below[47] -= 1;
    let point = |x: [u8; 48], y: [u8; 48]| {
        let mut out = [0u8; 96];
        out[..48].copy_from_slice(&x);
        out[48..].copy_from_slice(&y);
        out
    };
    assert!(drand::well_formed(&point(below, below)));
    assert!(!drand::well_formed(&point(drand::P, below)));
    assert!(!drand::well_formed(&point(below, drand::P)));
}

/// La bandera de signo se prende recién después de `(p - 1) / 2`: en el valor justo sigue apagada.
/// Falla si la comparación mira solo el primer byte, que daría otra semilla.
#[test]
fn the_sign_flag_starts_after_half_of_p() {
    let env = Env::default();
    let flag = |y: [u8; 48]| {
        let mut raw = [0u8; 96];
        raw[48..].copy_from_slice(&y);
        let out = drand::compress_g1(&env, &BytesN::from_array(&env, &raw));
        out.to_array()[0]
    };
    let half = drand::P_MINUS_1_HALF;
    let mut above = half;
    above[47] += 1;
    assert_eq!(flag(half), 0x80);
    assert_eq!(flag(above), 0xa0);
}

/// Cuando un pedido falla en dos pasos seguidos de una tabla (§5.5 y §9.1), responde el primero.
/// Las pruebas del orden de `test.rs` arreglan un paso por vez y no juntaban estos pares.
#[test]
fn when_two_steps_fail_the_first_one_answers() {
    // Cerrado y ajeno a la vez: pasos 2 y 3 del sello, y 1 y 2 del cierre.
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let none = Vec::new(&fx.env);
    fx.c().close(&fx.org, &id, &T0, &0, &none);
    assert_eq!(
        fx.c().try_seal(&fx.stranger, &id, &1, &fx.args()),
        Err(Ok(Error::EventClosed))
    );
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &0, &none),
        Err(Ok(Error::EventClosed))
    );

    let fx = Fx::new();
    let mut s = fx.setup();
    s.ends_at = T0 + 10;
    let id = fx.open(&s);
    // Pasos 7 y 8: una hora límite muy lejos, fuera de la ventana.
    let mut a = fx.args();
    a.valid_until = T0 + 11 + 601;
    fx.at(T0 + 11);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::BadArguments))
    );
    // Pasos 8 y 9: fuera de la ventana, con el número de la anterior por nacer.
    fx.at(T0 + 10);
    fx.c().seal(&fx.org, &id, &1, &fx.args());
    fx.at(T0 + 11);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &fx.args_next()),
        Err(Ok(Error::OutsideWindow))
    );

    // Pasos 10 y 11: la anterior sin grabar y un texto largo.
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.at(R0_TIME);
    let mut a = fx.args_next();
    a.meta = String::from_bytes(&fx.env, &[b'a'; 161]);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::PreviousNotDrawn))
    );

    // Pasos 15 y 16: 301 premios sin programa.
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.prizes = 301;
    a.program = zero32(&fx.env);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::BadWinnerCount))
    );
}
