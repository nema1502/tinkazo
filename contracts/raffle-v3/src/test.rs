//! Una prueba por cada fila de cada tabla de comprobaciones de `docs/protocolo-v3.md` (§5.2,
//! §5.5, §9 y `draw`), con su error, el camino feliz de cada función, el orden de cada tabla,
//! las autorizaciones, la vida de las entradas y lo que no puede hacer entrar en pánico al
//! contrato.
extern crate std;

use crate::testutil::*;
use crate::*;
use crate::{drand, lines::Lines, select};
use soroban_sdk::{
    symbol_short,
    testutils::{
        storage::{Instance as _, Temporary as _},
        Address as _, Deployer as _, Events as _, Ledger as _,
    },
    Address, BytesN, Env, String, Vec,
};

fn meta_of(env: &Env, bytes: usize) -> String {
    // Eñes de dos bytes, y una «a» si el largo es impar.
    let mut s = std::string::String::new();
    for _ in 0..bytes / 2 {
        s.push('ñ');
    }
    if bytes % 2 == 1 {
        s.push('a');
    }
    String::from_str(env, &s)
}

// ------------------------------------------------------------------ open, §5.2

#[test]
fn open_happy_path_stores_the_event_and_takes_the_room() {
    let fx = Fx::new();
    assert_eq!(fx.c().next_room(), FIRST_ROOM);
    let mut setup = fx.setup();
    setup.devices = u32s_addr(&fx.env, &[&fx.phone, &fx.laptop]);
    setup.meta = String::from_str(&fx.env, "Noche de sorteos");
    let receipt = fx.c().open(&fx.org, &fx.key, &setup, &None, &(T0 + 240));
    assert_eq!(receipt.room, FIRST_ROOM);
    assert_eq!(receipt.round, None);
    assert_eq!(receipt.id, fx.id());
    assert_eq!(fx.c().next_room(), FIRST_ROOM + 1);

    let e = fx.c().get_event(&receipt.id).unwrap();
    assert_eq!(e.organizer, fx.org);
    assert_eq!(e.room, FIRST_ROOM);
    assert_eq!(e.devices, setup.devices);
    assert_eq!(e.max_batches, MAX_BATCHES);
    assert_eq!(e.batches, 0);
    assert!(!e.closed);
    assert_eq!(e.won.len(), 0);
    assert_eq!(e.retired.len(), 0);

    // Otra clave de la misma cuenta es otro evento, con la sala siguiente.
    let other = BytesN::from_array(&fx.env, &[0x22; 32]);
    let r2 = fx
        .c()
        .open(&fx.org, &other, &fx.setup(), &None, &(T0 + 240));
    assert_eq!(r2.room, FIRST_ROOM + 1);
    assert_ne!(r2.id, receipt.id);
}

fn u32s_addr(env: &Env, items: &[&Address]) -> Vec<Address> {
    let mut v = Vec::new(env);
    for a in items {
        v.push_back((*a).clone());
    }
    v
}

#[test]
fn open_with_first_seals_batch_one_in_the_same_call() {
    let fx = Fx::new();
    let a = fx.args();
    let first = FirstBatch {
        add_count: a.add_count,
        add_hash: a.add_hash.clone(),
        retire: a.retire.clone(),
        absent: a.absent.clone(),
        prizes: 3,
        alternates: 2,
        pool: a.pool,
        when: a.when,
        program: a.program.clone(),
        meta: a.meta.clone(),
    };
    let r = fx
        .c()
        .open(&fx.org, &fx.key, &fx.setup(), &Some(first), &(T0 + 240));
    assert_eq!(r.round, Some(R0));
    let b = fx.c().get_batch(&r.id, &1).unwrap();
    assert_eq!((b.round, b.count, b.prizes, b.alternates), (R0, 18, 3, 2));
    assert_eq!(fx.c().get_event(&r.id).unwrap().batches, 1);
    // Los elegidos son los de la cuenta con la huella de este evento.
    let selected = fx.draw_r0(&r.id);
    assert_eq!(selected, fx.chosen_r0(&r.id, 5));

    // Si la tanda 1 falla, la apertura da ese error y no se abre nada: la clave queda libre.
    let fx = Fx::new();
    let a = fx.args();
    let bad = FirstBatch {
        add_count: 1,
        add_hash: a.add_hash,
        retire: a.retire,
        absent: a.absent,
        prizes: 3,
        alternates: 2,
        pool: a.pool,
        when: a.when,
        program: a.program,
        meta: a.meta,
    };
    assert_eq!(
        fx.c()
            .try_open(&fx.org, &fx.key, &fx.setup(), &Some(bad), &(T0 + 240)),
        Err(Ok(Error::TooFewEntries))
    );
    assert!(fx.c().get_event(&fx.id()).is_none());
    assert_eq!(fx.c().next_room(), FIRST_ROOM);
    fx.open(&fx.setup());
}

#[test]
fn open_1_event_exists() {
    let fx = Fx::new();
    fx.open(&fx.setup());
    assert_eq!(
        fx.c()
            .try_open(&fx.org, &fx.key, &fx.setup(), &None, &(T0 + 240)),
        Err(Ok(Error::EventExists))
    );
    // Otra cuenta con la misma clave es otro evento.
    fx.c()
        .open(&fx.phone, &fx.key, &fx.setup(), &None, &(T0 + 240));
}

#[test]
fn open_2_3_request_expired_and_deadline_cap() {
    let fx = Fx::new();
    let s = fx.setup();
    let c = fx.c();
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &0),
        Err(Ok(Error::RequestExpired))
    );
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 - 1)),
        Err(Ok(Error::RequestExpired))
    );
    // La hora límite no puede estar a más de 600 segundos (paso 3).
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 601)),
        Err(Ok(Error::BadArguments))
    );
    c.open(&fx.org, &fx.key, &s, &None, &(T0 + 600));
    let other = BytesN::from_array(&fx.env, &[0x33; 32]);
    // Justo en la hora límite todavía vale.
    c.open(&fx.org, &other, &s, &None, &T0);
}

#[test]
fn open_4_devices() {
    let fx = Fx::new();
    let c = fx.c();
    let mut s = fx.setup();
    let mut six = Vec::new(&fx.env);
    for _ in 0..6 {
        six.push_back(Address::generate(&fx.env));
    }
    s.devices = six.clone();
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::BadArguments))
    );
    s.devices = u32s_addr(&fx.env, &[&fx.phone, &fx.phone]);
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::BadArguments))
    );
    s.devices = u32s_addr(&fx.env, &[&fx.phone, &fx.org]);
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::BadArguments))
    );
    six.pop_back();
    s.devices = six;
    c.open(&fx.org, &fx.key, &s, &None, &(T0 + 240));
}

#[test]
fn open_5_flags() {
    let fx = Fx::new();
    let c = fx.c();
    let mut s = fx.setup();
    for bad in [8u32, 16, 1 << 31, u32::MAX] {
        s.flags = bad;
        assert_eq!(
            c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
            Err(Ok(Error::BadArguments))
        );
    }
    // FIXED_LIST, DURABLE_KEY y EVERYONE_ROUNDS.
    s.flags = FIXED_LIST | DURABLE_KEY | EVERYONE_ROUNDS;
    c.open(&fx.org, &fx.key, &s, &None, &(T0 + 240));
}

#[test]
fn open_6_max_batches() {
    let fx = Fx::new();
    let c = fx.c();
    let mut s = fx.setup();
    s.max_batches = 65;
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::BadArguments))
    );
    s.max_batches = 64;
    let id = c.open(&fx.org, &fx.key, &s, &None, &(T0 + 240)).id;
    assert_eq!(c.get_event(&id).unwrap().max_batches, 64);
}

#[test]
fn open_7_tail_days() {
    let fx = Fx::new();
    let c = fx.c();
    let mut s = fx.setup();
    for bad in [0u32, 31] {
        s.tail_days = bad;
        assert_eq!(
            c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
            Err(Ok(Error::BadArguments))
        );
    }
    s.tail_days = 30;
    c.open(&fx.org, &fx.key, &s, &None, &(T0 + 240));
    s.tail_days = 1;
    c.open(
        &fx.org,
        &BytesN::from_array(&fx.env, &[9; 32]),
        &s,
        &None,
        &(T0 + 240),
    );
}

#[test]
fn open_8_window() {
    let fx = Fx::new();
    let c = fx.c();
    let mut s = fx.setup();
    s.ends_at = T0 - 1;
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::BadArguments))
    );
    s.ends_at = T0 + MAX_LEAD + 1;
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::BadArguments))
    );
    s.ends_at = T0 + 100;
    s.not_before = T0 + 101;
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::BadArguments))
    );
    // Los bordes valen: ends_at = T + 45 días, y not_before = ends_at.
    s.ends_at = T0 + MAX_LEAD;
    s.not_before = T0 + MAX_LEAD;
    c.open(&fx.org, &fx.key, &s, &None, &(T0 + 240));
    s.ends_at = T0;
    s.not_before = 0;
    c.open(
        &fx.org,
        &BytesN::from_array(&fx.env, &[9; 32]),
        &s,
        &None,
        &(T0 + 240),
    );
}

#[test]
fn open_9_meta_counts_bytes() {
    let fx = Fx::new();
    let c = fx.c();
    let mut s = fx.setup();
    s.meta = meta_of(&fx.env, 161);
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::MetaTooLong))
    );
    // 80 eñes son 160 bytes: entran.
    s.meta = meta_of(&fx.env, 160);
    assert_eq!(s.meta.len(), 160);
    c.open(&fx.org, &fx.key, &s, &None, &(T0 + 240));
}

#[test]
fn open_10_list_lock_needs_two() {
    let fx = Fx::new();
    let c = fx.c();
    let mut s = fx.setup();
    s.list_lock = ListLock::Announced(b32(&fx.env, V2_HASH), 1);
    assert_eq!(
        c.try_open(&fx.org, &fx.key, &s, &None, &(T0 + 240)),
        Err(Ok(Error::TooFewEntries))
    );
    s.list_lock = ListLock::Announced(b32(&fx.env, V2_HASH), 2);
    c.open(&fx.org, &fx.key, &s, &None, &(T0 + 240));
}

#[test]
fn open_checks_go_in_the_order_of_the_table() {
    let fx = Fx::new();
    let c = fx.c();
    fx.open(&fx.setup());
    // Todo mal a la vez: cada vez que se arregla una cosa aparece el error del paso siguiente.
    let mut s = fx.setup();
    s.devices = u32s_addr(&fx.env, &[&fx.org]);
    s.flags = 8;
    s.max_batches = 65;
    s.tail_days = 0;
    s.ends_at = T0 - 1;
    s.meta = meta_of(&fx.env, 161);
    s.list_lock = ListLock::Announced(zero32(&fx.env), 1);
    let mut key = fx.key.clone();
    let mut valid_until = 0u64;
    let expect = |s: &Setup, key: &BytesN<32>, vu: u64, e: Error| {
        assert_eq!(c.try_open(&fx.org, key, s, &None, &vu), Err(Ok(e)));
    };
    expect(&s, &key, valid_until, Error::EventExists);
    key = BytesN::from_array(&fx.env, &[0x44; 32]);
    expect(&s, &key, valid_until, Error::RequestExpired);
    valid_until = T0 + 601;
    expect(&s, &key, valid_until, Error::BadArguments); // la hora límite, paso 3
    valid_until = T0 + 240;
    expect(&s, &key, valid_until, Error::BadArguments); // los aparatos
    s.devices = Vec::new(&fx.env);
    expect(&s, &key, valid_until, Error::BadArguments); // las banderas
    s.flags = 0;
    expect(&s, &key, valid_until, Error::BadArguments); // el tope de tandas
    s.max_batches = 0;
    expect(&s, &key, valid_until, Error::BadArguments); // la vida
    s.tail_days = 7;
    expect(&s, &key, valid_until, Error::BadArguments); // la ventana
    s.ends_at = T0 + 100;
    expect(&s, &key, valid_until, Error::MetaTooLong);
    s.meta = meta_of(&fx.env, 0);
    expect(&s, &key, valid_until, Error::TooFewEntries);
    s.list_lock = ListLock::Unannounced;
    c.open(&fx.org, &key, &s, &None, &valid_until);
}

// ------------------------------------------------------------------ seal, §9

#[test]
fn seal_happy_path_returns_the_on_demand_round() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let a = fx.args();
    assert_eq!(fx.c().seal(&fx.org, &id, &1, &a), R0);
    let b = fx.c().get_batch(&id, &1).unwrap();
    assert_eq!(b.commitment, b32(&fx.env, V2_HASH));
    assert_eq!(b.selected, None);
    let e = fx.c().get_event(&id).unwrap();
    assert_eq!((e.batches, e.count), (1, 18));
    assert_eq!(e.commitment, b32(&fx.env, V2_HASH));
}

#[test]
fn seal_1_not_found() {
    let fx = Fx::new();
    let a = fx.args();
    assert_eq!(
        fx.c().try_seal(&fx.org, &fx.id(), &1, &a),
        Err(Ok(Error::NotFound))
    );
}

#[test]
fn seal_2_event_closed() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    fx.c().close(&fx.org, &id, &T0, &0, &Vec::new(&fx.env));
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &fx.args()),
        Err(Ok(Error::EventClosed))
    );
}

#[test]
fn seal_3_not_operator_and_devices_can_seal() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.devices = u32s_addr(&fx.env, &[&fx.phone]);
    let id = fx.open(&s);
    assert_eq!(
        fx.c().try_seal(&fx.stranger, &id, &1, &fx.args()),
        Err(Ok(Error::NotOperator))
    );
    assert_eq!(
        fx.c().try_seal(&fx.laptop, &id, &1, &fx.args()),
        Err(Ok(Error::NotOperator))
    );
    assert_eq!(fx.c().seal(&fx.phone, &id, &1, &fx.args()), R0);
}

#[test]
fn seal_4_wrong_batch() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    for bad in [0u32, 2, u32::MAX] {
        assert_eq!(
            fx.c().try_seal(&fx.org, &id, &bad, &fx.args()),
            Err(Ok(Error::WrongBatch))
        );
    }
    fx.c().seal(&fx.org, &id, &1, &fx.args());
    // El reintento de una tanda que ya entró.
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &fx.args()),
        Err(Ok(Error::WrongBatch))
    );
}

#[test]
fn seal_5_max_batches() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.max_batches = 1;
    let id = fx.open_and_seal(&s, &fx.args());
    fx.draw_r0(&id);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &fx.args_next()),
        Err(Ok(Error::LimitExceeded))
    );
}

#[test]
fn seal_6_7_request_expired_and_deadline_cap() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.valid_until = 0;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::RequestExpired))
    );
    a.valid_until = T0 - 1;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::RequestExpired))
    );
    // La hora límite no puede estar a más de 600 segundos (paso 7).
    a.valid_until = T0 + 601;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::BadArguments))
    );
    a.valid_until = T0;
    fx.c().seal(&fx.org, &id, &1, &a);
}

#[test]
fn seal_8_outside_window() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.not_before = T0 + 10;
    s.ends_at = T0 + 20;
    let id = fx.open(&s);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &fx.args()),
        Err(Ok(Error::OutsideWindow))
    );
    fx.at(T0 + 21);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &fx.args()),
        Err(Ok(Error::OutsideWindow))
    );
    // Los bordes valen.
    fx.at(T0 + 10);
    fx.c().seal(&fx.org, &id, &1, &fx.args());
    let fx = Fx::new();
    let mut s = fx.setup();
    s.not_before = T0 + 10;
    s.ends_at = T0 + 20;
    let id = fx.open(&s);
    fx.at(T0 + 20);
    fx.c().seal(&fx.org, &id, &1, &fx.args());
}

#[test]
fn seal_9_previous_round_pending() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.at(R0_TIME - 1);
    let mut a = fx.args_next();
    a.prev_signature = Some(beacon_signature(&fx.env, R0));
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::PreviousRoundPending))
    );
    fx.at(R0_TIME);
    let a = SealArgs {
        valid_until: R0_TIME + 240,
        ..a
    };
    fx.c().seal(&fx.org, &id, &2, &a);
}

#[test]
fn seal_10_previous_not_drawn_or_its_signature() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.at(R0_TIME);
    let mut a = fx.args_next();
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::PreviousNotDrawn))
    );
    a.prev_signature = Some(b96(&fx.env, G1_GENERATOR));
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::InvalidSignature))
    );
    // Con la firma buena, la anterior se graba en la misma llamada.
    a.prev_signature = Some(beacon_signature(&fx.env, R0));
    fx.c().seal(&fx.org, &id, &2, &a);
    let b1 = fx.c().get_batch(&id, &1).unwrap();
    let winner = b1.selected.unwrap();
    assert_eq!(winner, fx.chosen_r0(&id, 1));
    assert_eq!(
        fx.c().get_event(&id).unwrap().won,
        Lines::from_distinct(&to_std(&winner))
            .unwrap()
            .pack(&fx.env)
    );
}

#[test]
fn seal_10_signature_is_ignored_when_the_previous_is_drawn() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    a.prev_signature = Some(b96(&fx.env, G1_GENERATOR));
    fx.c().seal(&fx.org, &id, &2, &a);
}

#[test]
fn seal_10_a_failing_seal_does_not_keep_the_previous_draw() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.at(R0_TIME);
    let mut a = fx.args_next();
    a.prev_signature = Some(beacon_signature(&fx.env, R0));
    a.prizes = 0;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::BadWinnerCount))
    );
    assert_eq!(fx.c().get_batch(&id, &1).unwrap().selected, None);
}

#[test]
fn seal_11_meta_counts_bytes() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.meta = meta_of(&fx.env, 161);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::MetaTooLong))
    );
    a.meta = meta_of(&fx.env, 160);
    fx.c().seal(&fx.org, &id, &1, &a);
}

#[test]
fn seal_12_first_batch_list() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.list_lock = ListLock::Announced(b32(&fx.env, V2_HASH), 18);
    let id = fx.open(&s);
    let mut a = fx.args();
    a.add_count = 1;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::TooFewEntries))
    );
    a.add_count = 17;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::ListMismatch))
    );
    a.add_count = 18;
    a.add_hash = zero32(&fx.env);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::ListMismatch))
    );
    fx.c().seal(&fx.org, &id, &1, &fx.args());
}

#[test]
fn seal_13_later_batches_list() {
    // Sin la bandera de lista cerrada se suman nombres y la huella se encadena.
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    a.add_hash = program(&fx.env);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::ListMismatch))
    );
    let v = vectors();
    let c = &v["commitment"][0]["batches"];
    a.add_count = 3;
    a.add_hash = b32(&fx.env, c[1]["add_hash"].as_str().unwrap());
    fx.c().seal(&fx.org, &id, &2, &a);
    let b2 = fx.c().get_batch(&id, &2).unwrap();
    assert_eq!(b2.count, 21);
    assert_eq!(
        b2.commitment,
        b32(&fx.env, c[1]["commitment"].as_str().unwrap())
    );

    // Con la bandera, ninguna tanda después de la 1 suma nombres.
    let fx = Fx::new();
    let mut s = fx.setup();
    s.flags = FIXED_LIST;
    let id = fx.open_and_seal(&s, &fx.args());
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    a.add_count = 3;
    a.add_hash = b32(&fx.env, c[1]["add_hash"].as_str().unwrap());
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::ListMismatch))
    );
    fx.c().seal(&fx.org, &id, &2, &fx.args_next());

    // Una suma que no entra en 32 bits es ListMismatch, nunca un pánico.
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    a.add_count = u32::MAX;
    a.add_hash = program(&fx.env);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::ListMismatch))
    );
}

#[test]
fn seal_14_declarations() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.absent = u32s(&fx.env, &[0]);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::BadDeclaration))
    );
    let mut a = fx.args();
    a.retire = u32s(&fx.env, &[0]);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::BadDeclaration))
    );

    // Tanda 1 con 3 premios y 2 suplentes.
    let mut a = fx.args();
    a.prizes = 3;
    a.alternates = 2;
    fx.c().seal(&fx.org, &id, &1, &a);
    let chosen = to_std(&fx.draw_r0(&id));
    let other = (0..18).find(|x| !chosen.contains(x)).unwrap();
    let bad: [&[u32]; 4] = [&[3], &[0, 0], &[5], &[1, 3, 3]];
    for absent in bad {
        let mut a = fx.args_next();
        a.absent = u32s(&fx.env, absent);
        assert_eq!(
            fx.c().try_seal(&fx.org, &id, &2, &a),
            Err(Ok(Error::BadDeclaration)),
            "{absent:?}"
        );
    }
    for retire in [&[18u32][..], &[5, 5], &[u32::MAX]] {
        let mut a = fx.args_next();
        a.retire = u32s(&fx.env, retire);
        assert_eq!(
            fx.c().try_seal(&fx.org, &id, &2, &a),
            Err(Ok(Error::BadDeclaration)),
            "{retire:?}"
        );
    }
    // Las ausencias en el orden del toque: el lugar 1 y después el 0. Quedan en W los tres
    // premios y los dos suplentes llamados. Un retiro, de alguien que no salió.
    let mut a = fx.args_next();
    a.absent = u32s(&fx.env, &[1, 0]);
    a.retire = u32s(&fx.env, &[other]);
    fx.c().seal(&fx.org, &id, &2, &a);
    let e = fx.c().get_event(&id).unwrap();
    assert_eq!(e.won, Lines::from_distinct(&chosen).unwrap().pack(&fx.env));
    assert_eq!(
        e.retired,
        Lines::from_distinct(&[other]).unwrap().pack(&fx.env)
    );
}

#[test]
fn seal_14_retire_again_is_bad() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    a.retire = u32s(&fx.env, &[5]);
    a.when = When::At(R1);
    fx.c().seal(&fx.org, &id, &2, &a);
    fx.at(R1_TIME);
    let mut a = fx.args_next();
    a.retire = u32s(&fx.env, &[5]);
    a.prev_signature = Some(beacon_signature(&fx.env, R1));
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &3, &a),
        Err(Ok(Error::BadDeclaration))
    );
}

#[test]
fn seal_14_more_than_1024_retires_are_a_bad_declaration() {
    let fx = Fx::new();
    let mut a = fx.args();
    a.add_count = 5_000;
    let id = fx.open_and_seal(&fx.setup(), &a);
    fx.draw_r0(&id);
    let retire = |from: u32, to: u32| {
        let mut a = fx.args_next();
        a.retire = u32s(&fx.env, &(from..to).collect::<std::vec::Vec<u32>>());
        a
    };
    let check = |a: &SealArgs, e: Error| {
        assert_eq!(fx.c().try_seal(&fx.org, &id, &2, a), Err(Ok(e)));
    };
    // 1.024 distintos valen como declaración, y los frena el tope de afuera (paso 17).
    check(&retire(100, 1_124), Error::LimitExceeded);
    // Uno más no puede valer nunca: es BadDeclaration, también si no se repite ninguno.
    check(&retire(100, 1_125), Error::BadDeclaration);
    // Es el paso 14: va antes que los premios (15) y que el programa (16), y 1.024 no.
    for (to, e) in [
        (1_125, Error::BadDeclaration),
        (1_124, Error::BadWinnerCount),
    ] {
        let mut a = retire(100, to);
        a.prizes = 0;
        check(&a, e);
    }
    // Con una línea repetida, 1.024 tampoco valen.
    let mut a = retire(100, 1_123);
    a.retire.push_back(700);
    assert_eq!(a.retire.len(), 1_024);
    check(&a, Error::BadDeclaration);
}

#[test]
fn seal_15_bad_winner_count() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    for (p, alt) in [
        (0u32, 3u32),
        (1, 300),
        (301, 0),
        (u32::MAX, 1),
        (2, u32::MAX),
    ] {
        let mut a = fx.args();
        a.prizes = p;
        a.alternates = alt;
        assert_eq!(
            fx.c().try_seal(&fx.org, &id, &1, &a),
            Err(Ok(Error::BadWinnerCount)),
            "{p} {alt}"
        );
    }
    // 300 lugares justos, en una lista de 300.
    let mut a = fx.args();
    a.add_count = 300;
    a.prizes = 1;
    a.alternates = 299;
    fx.c().seal(&fx.org, &id, &1, &a);
}

#[test]
fn seal_17_limit_out() {
    let fx = Fx::new();
    let mut a = fx.args();
    a.add_count = 1_100;
    // Con la bandera de otra vuelta con todos, que se mira antes (paso 16).
    let mut s = fx.setup();
    s.flags = EVERYONE_ROUNDS;
    let id = fx.open_and_seal(&s, &a);
    fx.draw_r0(&id);
    // W tiene 1. Con 1.023 retiros y un lugar son 1.025.
    let mut a = fx.args_next();
    let w = fx
        .c()
        .get_batch(&id, &1)
        .unwrap()
        .selected
        .unwrap()
        .get(0)
        .unwrap();
    let retire: std::vec::Vec<u32> = (0..1_100u32).filter(|x| *x != w).take(1_023).collect();
    a.retire = u32s(&fx.env, &retire);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &a),
        Err(Ok(Error::LimitExceeded))
    );
    // También en otra vuelta con todos: el tope cuenta todo W.
    let mut s_everyone = a.clone();
    s_everyone.pool = Pool::Everyone;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &s_everyone),
        Err(Ok(Error::LimitExceeded))
    );
    // Con 1.022 son 1.024 justos.
    a.retire = u32s(&fx.env, &retire[..1_022]);
    fx.c().seal(&fx.org, &id, &2, &a);
}

#[test]
fn seal_18_not_enough_eligible() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.prizes = 1;
    a.alternates = 18;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::NotEnoughEligible))
    );
    // Tantos que pueden salir como lugares: vale.
    a.alternates = 17;
    fx.c().seal(&fx.org, &id, &1, &a);

    // Con dos líneas y una que ganó queda una sola: menos de 2.
    let fx = Fx::new();
    let mut a = fx.args();
    a.add_count = 2;
    let id = fx.open_and_seal(&fx.setup(), &a);
    fx.draw_r0(&id);
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &2, &fx.args_next()),
        Err(Ok(Error::NotEnoughEligible))
    );
}

#[test]
fn seal_19_round() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let cases = [
        (When::Now(29), Error::BadArguments),
        (When::Now(601), Error::BadArguments),
        (When::Now(0), Error::BadArguments),
        (When::At(0), Error::RoundTooSoon),
        (When::At(R0 - 1), Error::RoundTooSoon),
        (When::At(R0 + MAX_LEAD / 3 + 1), Error::RoundTooFar),
        (When::At(u64::MAX), Error::RoundTooFar),
        (When::At(u64::MAX / 3), Error::RoundTooFar),
    ];
    for (when, err) in cases {
        let mut a = fx.args();
        a.when = when;
        assert_eq!(
            fx.c().try_seal(&fx.org, &id, &1, &a),
            Err(Ok(err)),
            "{when:?}"
        );
    }
    // Los bordes: margen 600, la ronda escrita a 30 segundos justos y a 45 días justos.
    for (when, round) in [
        (When::Now(600), drand::on_demand_round(T0, 600)),
        (When::At(R0), R0),
    ] {
        let fx = Fx::new();
        let id = fx.open(&fx.setup());
        let mut a = fx.args();
        a.when = when;
        assert_eq!(fx.c().seal(&fx.org, &id, &1, &a), round);
    }
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.when = When::At(R0 + MAX_LEAD / 3);
    assert_eq!(
        drand::round_time(R0 + MAX_LEAD / 3),
        Some(T0 + 30 + MAX_LEAD)
    );
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::RoundTooFar))
    );
    a.when = When::At(R0 + MAX_LEAD / 3 - 10);
    fx.c().seal(&fx.org, &id, &1, &a);
}

#[test]
fn seal_19_on_demand_before_genesis_is_bad_arguments() {
    let env = new_env(1_000);
    let contract = register_as(&env, kind());
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let org = Address::generate(&env);
    let key = BytesN::from_array(&env, &[1; 32]);
    let setup = Setup {
        devices: Vec::new(&env),
        flags: 0,
        max_batches: 0,
        not_before: 0,
        ends_at: 2_000,
        tail_days: 1,
        list_lock: ListLock::Unannounced,
        terms: zero32(&env),
        meta: String::from_str(&env, ""),
    };
    let id = c.open(&org, &key, &setup, &None, &1_100).id;
    let a = SealArgs {
        valid_until: 1_100,
        add_count: 18,
        add_hash: b32(&env, V2_HASH),
        retire: Vec::new(&env),
        absent: Vec::new(&env),
        prizes: 1,
        alternates: 0,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(&env),
        meta: String::from_str(&env, ""),
        prev_signature: None,
    };
    assert_eq!(c.try_seal(&org, &id, &1, &a), Err(Ok(Error::BadArguments)));
    // Una ronda escrita se mide con su hora, sin restar nada: la 1 nace en el génesis, que
    // está a más de 45 días de esta hora.
    let a = SealArgs {
        when: When::At(1),
        ..a
    };
    assert_eq!(c.try_seal(&org, &id, &1, &a), Err(Ok(Error::RoundTooFar)));
}

#[test]
fn seal_16_everyone_needs_its_flag_and_prizes_need_a_program() {
    // Decisión 1: sin la bandera EVERYONE_ROUNDS, otra vuelta con todos es BadArguments.
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.pool = Pool::Everyone;
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &a),
        Err(Ok(Error::BadArguments))
    );
    let fx = Fx::new();
    let mut s = fx.setup();
    s.flags = EVERYONE_ROUNDS;
    let id = fx.open(&s);
    let mut a = fx.args();
    a.pool = Pool::Everyone;
    fx.c().seal(&fx.org, &id, &1, &a);

    // El programa no va en ceros, con dos premios ni con uno. Cualquier otra cosa pasa: el
    // contrato no lee las etiquetas.
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let mut a = fx.args();
    a.alternates = 4;
    a.program = zero32(&fx.env);
    for prizes in [1, 2] {
        a.prizes = prizes;
        assert_eq!(
            fx.c().try_seal(&fx.org, &id, &1, &a),
            Err(Ok(Error::BadArguments))
        );
    }
    a.prizes = 1;
    let mut almost = [0u8; 32];
    almost[31] = 1;
    a.program = BytesN::from_array(&fx.env, &almost);
    fx.c().seal(&fx.org, &id, &1, &a);
}

#[test]
fn everyone_round_brings_back_winners_but_never_the_retired() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.flags = EVERYONE_ROUNDS;
    let mut a = fx.args();
    a.prizes = 3;
    let id = fx.open_and_seal(&s, &a);
    let winners = to_std(&fx.draw_r0(&id));
    let gone = (0..18).find(|x| !winners.contains(x)).unwrap();
    let mut a = fx.args_next();
    a.retire = u32s(&fx.env, &[gone]);
    a.pool = Pool::Everyone;
    a.prizes = 17;
    // 18 líneas, una retirada: pueden salir 17, también quienes ganaron.
    a.when = When::At(R1);
    fx.c().seal(&fx.org, &id, &2, &a);
    fx.at(R1_TIME);
    let selected = fx.c().draw(&id, &2, &beacon_signature(&fx.env, R1));
    let got = to_std(&selected);
    assert_eq!(got.len(), 17);
    assert!(!got.contains(&gone));
    for w in winners {
        assert!(got.contains(&w));
    }
}

#[test]
fn seal_checks_go_in_the_order_of_the_table() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.devices = u32s_addr(&fx.env, &[&fx.phone]);
    s.max_batches = 1;
    s.not_before = T0 + 1;
    let id = fx.open(&s);
    let c = fx.c();
    let mut a = fx.args();
    a.valid_until = 0;
    a.meta = meta_of(&fx.env, 161);
    a.add_count = 1;
    a.absent = u32s(&fx.env, &[0]);
    a.prizes = 0;
    a.when = When::Now(1);
    let mut by = fx.stranger.clone();
    let mut batch = 2u32;
    let check = |by: &Address, batch: u32, a: &SealArgs, e: Error| {
        assert_eq!(c.try_seal(by, &id, &batch, a), Err(Ok(e)));
    };
    check(&by, batch, &a, Error::NotOperator);
    by = fx.phone.clone();
    check(&by, batch, &a, Error::WrongBatch);
    batch = 1;
    check(&by, batch, &a, Error::RequestExpired);
    a.valid_until = T0 + 240;
    check(&by, batch, &a, Error::OutsideWindow);
    fx.at(T0 + 1);
    check(&by, batch, &a, Error::MetaTooLong);
    a.meta = meta_of(&fx.env, 0);
    check(&by, batch, &a, Error::TooFewEntries);
    a.add_count = 18;
    check(&by, batch, &a, Error::BadDeclaration);
    a.absent = Vec::new(&fx.env);
    check(&by, batch, &a, Error::BadWinnerCount);
    a.prizes = 2;
    a.alternates = 16;
    a.add_count = 2;
    a.add_hash = b32(&fx.env, V2_HASH);
    a.program = zero32(&fx.env);
    check(&by, batch, &a, Error::BadArguments); // 16, el programa
    a.program = program(&fx.env);
    a.pool = Pool::Everyone;
    check(&by, batch, &a, Error::BadArguments); // 16, la bandera
    a.pool = Pool::Remaining;
    check(&by, batch, &a, Error::NotEnoughEligible); // 18
    a.add_count = 18;
    check(&by, batch, &a, Error::BadArguments); // 19, el margen
    a.when = When::Now(30);
    assert_eq!(
        c.seal(&by, &id, &batch, &a),
        drand::on_demand_round(T0 + 1, 30)
    );
    // Y el tope de tandas va antes que la hora límite.
    fx.at(R0_TIME + 3);
    let mut a = fx.args_next();
    a.valid_until = 0;
    assert_eq!(c.try_seal(&by, &id, &2, &a), Err(Ok(Error::LimitExceeded)));
}

// ------------------------------------------------------------------ draw

#[test]
fn draw_happy_path_needs_no_authorization() {
    let fx = Fx::new();
    let mut a = fx.args();
    a.prizes = 3;
    let id = fx.open_and_seal(&fx.setup(), &a);
    fx.at(R0_TIME);
    let env = &fx.env;
    let selected = fx
        .c()
        .set_auths(&[])
        .draw(&id, &1, &beacon_signature(env, R0));
    assert!(env.auths().is_empty());
    assert_eq!(selected, fx.chosen_r0(&id, 3));
    let b = fx.c().get_batch(&id, &1).unwrap();
    assert_eq!(
        b.randomness,
        Some(b32(
            env,
            "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829"
        ))
    );
    assert_eq!(b.selected, Some(selected));
}

/// Cada sorteo con su propio azar (§7.2): diez pedidos con las mismas personas y el mismo número,
/// cada uno en su evento, no le dan todo a la misma. La huella de la lista es la misma en todos, y
/// así se guarda: es lo que deja ver que alguien selló la misma lista muchas veces.
#[test]
fn events_with_the_same_list_and_number_choose_on_their_own() {
    let fx = Fx::new();
    let ids: std::vec::Vec<BytesN<32>> = (0..10u8)
        .map(|i| {
            let key = BytesN::from_array(&fx.env, &[0x40 + i; 32]);
            let r = fx.c().open(&fx.org, &key, &fx.setup(), &None, &(T0 + 240));
            assert_eq!(fx.c().seal(&fx.org, &r.id, &1, &fx.args()), R0);
            r.id
        })
        .collect();
    fx.at(R0_TIME);
    let mut winners = std::collections::BTreeSet::new();
    let mut seeds = std::collections::BTreeSet::new();
    for id in &ids {
        let selected = fx.c().draw(id, &1, &beacon_signature(&fx.env, R0));
        assert_eq!(selected, fx.chosen_r0(id, 1));
        winners.insert(selected.get(0).unwrap());
        let b = fx.c().get_batch(id, &1).unwrap();
        assert_eq!(b.commitment, b32(&fx.env, V2_HASH));
        seeds.insert(b.randomness.unwrap().to_array());
    }
    assert_eq!(seeds.len(), 1);
    assert!(winners.len() >= 5, "{winners:?}");
}

/// Dos tandas del mismo evento con la misma lista tampoco eligen con la misma huella.
#[test]
fn every_batch_has_its_own_draw_hash() {
    let fx = Fx::new();
    let (id, list) = (fx.id(), b32(&fx.env, V2_HASH));
    let mut seen = std::collections::BTreeSet::new();
    for batch in 1..=MAX_BATCHES {
        assert!(seen.insert(draw_hash(&fx.env, &id, batch, &list).to_array()));
    }
    assert!(!seen.contains(&list.to_array()));
    assert!(seen.insert(draw_hash(&fx.env, &fx.durable_id(), 1, &list).to_array()));
    assert!(seen.insert(draw_hash(&fx.env, &id, 1, &zero32(&fx.env)).to_array()));
}

#[test]
fn draw_1_not_found() {
    let fx = Fx::new();
    let sig = beacon_signature(&fx.env, R0);
    assert_eq!(
        fx.c().try_draw(&fx.id(), &1, &sig),
        Err(Ok(Error::NotFound))
    );
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.at(R0_TIME);
    for bad in [0u32, 2, u32::MAX] {
        assert_eq!(fx.c().try_draw(&id, &bad, &sig), Err(Ok(Error::NotFound)));
    }
}

#[test]
fn draw_2_already_drawn() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    assert_eq!(
        fx.c().try_draw(&id, &1, &beacon_signature(&fx.env, R0)),
        Err(Ok(Error::AlreadyDrawn))
    );
}

#[test]
fn draw_3_round_not_ready() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.at(R0_TIME - 1);
    assert_eq!(
        fx.c().try_draw(&id, &1, &beacon_signature(&fx.env, R0)),
        Err(Ok(Error::RoundNotReady))
    );
}

#[test]
fn draw_4_invalid_signature() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.at(R0_TIME);
    for bad in [b96(&fx.env, G1_GENERATOR), beacon_signature(&fx.env, R1)] {
        assert_eq!(
            fx.c().try_draw(&id, &1, &bad),
            Err(Ok(Error::InvalidSignature))
        );
    }
}

#[test]
fn draw_works_after_close() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.c().close(&fx.org, &id, &T0, &1, &Vec::new(&fx.env));
    fx.draw_r0(&id);
}

#[test]
fn draw_checks_go_in_the_order_of_the_table() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    let bad = b96(&fx.env, G1_GENERATOR);
    assert_eq!(
        fx.c().try_draw(&id, &1, &bad),
        Err(Ok(Error::RoundNotReady))
    );
    fx.at(R0_TIME);
    assert_eq!(
        fx.c().try_draw(&id, &1, &bad),
        Err(Ok(Error::InvalidSignature))
    );
    fx.draw_r0(&id);
    assert_eq!(fx.c().try_draw(&id, &1, &bad), Err(Ok(Error::AlreadyDrawn)));
}

// ------------------------------------------------------------------ close, §5.5

#[test]
fn close_happy_path() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.c().close(&fx.org, &id, &T0, &1, &Vec::new(&fx.env));
    assert!(fx.c().get_event(&id).unwrap().closed);
}

#[test]
fn close_1_not_found() {
    let fx = Fx::new();
    let r = fx
        .c()
        .try_close(&fx.org, &fx.id(), &T0, &0, &Vec::new(&fx.env));
    assert_eq!(r, Err(Ok(Error::NotFound)));
}

#[test]
fn close_2_event_closed() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    fx.c().close(&fx.org, &id, &T0, &0, &Vec::new(&fx.env));
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &0, &Vec::new(&fx.env)),
        Err(Ok(Error::EventClosed))
    );
}

#[test]
fn close_3_operator_until_ends_at_then_anyone() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.devices = u32s_addr(&fx.env, &[&fx.phone]);
    let ends = s.ends_at;
    let id = fx.open(&s);
    let none = Vec::new(&fx.env);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &0, &none),
        Err(Ok(Error::NotOperator))
    );
    fx.at(ends);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &0, &none),
        Err(Ok(Error::NotOperator))
    );
    fx.at(ends + 1);
    // Cierra cualquiera, pero con su propia firma: sin ella la llamada se corta, y el aviso
    // nunca nombra a alguien que no cerró.
    let r = fx
        .c()
        .set_auths(&[])
        .try_close(&fx.stranger, &id, &T0, &0, &none);
    assert!(matches!(r, Err(Err(_))), "{r:?}");
    assert!(!fx.c().get_event(&id).unwrap().closed);
    fx.c().close(&fx.stranger, &id, &T0, &0, &none);
    assert_eq!(fx.env.auths()[0].0, fx.stranger);

    // Un aparato cierra antes del plazo, con su autorización.
    let fx2 = Fx::new();
    let mut s = fx2.setup();
    s.devices = u32s_addr(&fx2.env, &[&fx2.phone]);
    let id = fx2.open(&s);
    fx2.c().close(&fx2.phone, &id, &T0, &0, &Vec::new(&fx2.env));
    assert_eq!(fx2.env.auths()[0].0, fx2.phone);
}

/// Las ausencias de la última tanda solo se declaran al cerrar. Si una cuenta ajena pudiera
/// cerrar apenas pasa `ends_at`, le quitaría a quien organiza la media hora para declararlas.
#[test]
fn close_3_a_stranger_waits_half_an_hour_after_the_last_round() {
    let half_hour: u64 = 1_800;
    let fx = Fx::new();
    let s = ends_a_minute_after_t0(&fx);
    let id = fx.open_and_seal(&s, &fx.args());
    fx.draw_r0(&id);
    let none = Vec::new(&fx.env);
    fx.at(s.ends_at + 1);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &1, &none),
        Err(Ok(Error::NotOperator))
    );
    fx.at(R0_TIME + half_hour - 1);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &1, &none),
        Err(Ok(Error::NotOperator))
    );
    // En esa media hora la organizadora declara las ausencias de la última tanda.
    fx.c().close(&fx.org, &id, &T0, &1, &u32s(&fx.env, &[0]));
    assert!(fx.c().get_event(&id).unwrap().closed);

    // Sin nadie que declare, la cuenta ajena cierra a la media hora justa.
    let fx = Fx::new();
    let id = fx.open_and_seal(&ends_a_minute_after_t0(&fx), &fx.args());
    fx.draw_r0(&id);
    fx.at(R0_TIME + half_hour);
    fx.c().close(&fx.stranger, &id, &T0, &1, &Vec::new(&fx.env));
    assert_eq!(fx.env.auths()[0].0, fx.stranger);
}

#[test]
fn close_3_a_stranger_closes_after_the_grace_even_if_the_number_never_came() {
    let half_hour: u64 = 1_800;
    let fx = Fx::new();
    let id = fx.open_and_seal(&ends_a_minute_after_t0(&fx), &fx.args());
    let none = Vec::new(&fx.env);
    fx.at(R0_TIME + half_hour - 1);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &1, &none),
        Err(Ok(Error::NotOperator))
    );
    fx.at(R0_TIME + half_hour);
    fx.c().close(&fx.stranger, &id, &T0, &1, &none);
}

/// Un evento vivo con su última tanda vencida: alguien estiró solo la vida del evento, que la red
/// deja estirar a cualquiera, y la de la tanda pasó. Lo demás queda como lo dejó el sello.
fn event_that_outlives_its_batch(alternates: u32) -> (Fx, BytesN<32>) {
    let fx = Fx::new();
    let mut a = fx.args();
    a.alternates = alternates;
    let s = ends_a_minute_after_t0(&fx);
    let id = fx.open_and_seal(&s, &a);
    fx.draw_r0(&id);
    let ttl = fx.env.as_contract(&fx.contract, || {
        let st = fx.env.storage().temporary();
        let (event, batch) = (DataKey::Event(id.clone()), DataKey::Batch(id.clone(), 1));
        // El sello les dio la misma vida a las dos.
        assert_eq!(st.get_ttl(&event), st.get_ttl(&batch));
        let max = fx.env.storage().max_ttl();
        st.extend_ttl(&event, max, max);
        st.get_ttl(&batch)
    });
    let seq = fx.env.ledger().sequence();
    fx.env.ledger().set_sequence_number(seq + ttl + 1);
    // Con bloques de 2,5 segundos, los más rápidos que cuenta el contrato, ya pasó más de un día
    // desde el número de la última tanda.
    let now = T0 + (ttl as u64 + 1) * 5 / 2;
    assert!(now > R0_TIME + 86_400);
    fx.env.ledger().set_timestamp(now);
    assert!(fx.c().get_batch(&id, &1).is_none());
    assert_eq!(fx.c().get_event(&id).unwrap().batches, 1);
    (fx, id)
}

#[test]
fn close_when_only_the_event_outlived_its_last_batch() {
    // Sin ausencias cierra cualquiera: la media hora pasó hace rato.
    let (fx, id) = event_that_outlives_its_batch(1);
    let none = Vec::new(&fx.env);
    fx.c().close(&fx.stranger, &id, &T0, &1, &none);
    assert!(fx.c().get_event(&id).unwrap().closed);
    let (fx, id) = event_that_outlives_its_batch(1);
    fx.c().close(&fx.org, &id, &T0, &1, &Vec::new(&fx.env));
    assert!(fx.c().get_event(&id).unwrap().closed);

    // Con ausencias no hay contra qué declararlas (paso 6). El paso 5 va antes: una cuenta ajena
    // no declara nunca.
    let (fx, id) = event_that_outlives_its_batch(1);
    let absent = u32s(&fx.env, &[0]);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &1, &absent),
        Err(Ok(Error::BadDeclaration))
    );
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::NotFound))
    );
    assert_eq!(
        fx.c().try_draw(&id, &1, &beacon_signature(&fx.env, R0)),
        Err(Ok(Error::NotFound))
    );
    // Nada de eso cerró el evento, y quien organiza todavía lo cierra sin ausencias.
    assert!(!fx.c().get_event(&id).unwrap().closed);
    fx.c().close(&fx.org, &id, &T0, &1, &Vec::new(&fx.env));
}

/// El camino natural, sin que nadie estire nada, con las vidas de la red principal y bloques de 5
/// segundos: abrir a 30 días, sellar el día 29 y cerrar el 34 desde otra cuenta. La última tanda
/// ya venció, el evento no, y se cierra igual.
#[test]
fn the_last_batch_can_expire_before_its_event_by_itself() {
    let fx = Fx::new();
    fx.env.ledger().with_mut(|l| {
        l.min_persistent_entry_ttl = 2_073_600;
        l.min_temp_entry_ttl = 17_280;
        l.max_entry_ttl = 3_110_400;
    });
    let start = fx.env.ledger().sequence();
    let day = |n: u64| {
        fx.env.ledger().set_timestamp(T0 + n * 86_400);
        fx.env
            .ledger()
            .set_sequence_number(start + (n * 86_400 / 5) as u32);
    };
    let mut s = fx.setup();
    s.ends_at = T0 + 30 * 86_400;
    s.tail_days = 1;
    let id = fx.open(&s);
    day(29);
    let round = fx.c().seal(&fx.org, &id, &1, &fx.args());
    // Un día después del plazo las dos siguen vivas, que es lo que se prometió.
    day(31);
    assert_eq!(fx.c().get_batch(&id, &1).unwrap().round, round);
    day(34);
    assert!(fx.c().get_batch(&id, &1).is_none());
    assert_eq!(fx.c().get_event(&id).unwrap().batches, 1);
    // Con ausencias no hay contra qué declararlas. Sin ellas cierra cualquiera.
    assert_eq!(
        fx.c()
            .try_close(&fx.org, &id, &T0, &1, &u32s(&fx.env, &[0])),
        Err(Ok(Error::NotFound))
    );
    fx.c().close(&fx.stranger, &id, &T0, &1, &Vec::new(&fx.env));
    assert!(fx.c().get_event(&id).unwrap().closed);
}

/// Un evento que termina un minuto después de `T0`: su tanda 1 nace a `R0_TIME`, antes del
/// plazo, y la media hora de gracia termina mucho después.
fn ends_a_minute_after_t0(fx: &Fx) -> Setup {
    let mut s = fx.setup();
    s.ends_at = T0 + 60;
    s
}

#[test]
fn close_4_wrong_batch() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    let none = Vec::new(&fx.env);
    for bad in [0u32, 2] {
        assert_eq!(
            fx.c().try_close(&fx.org, &id, &T0, &bad, &none),
            Err(Ok(Error::WrongBatch))
        );
    }
}

#[test]
fn close_5_absences_only_from_operators_with_batches() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let absent = u32s(&fx.env, &[0]);
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &0, &absent),
        Err(Ok(Error::BadDeclaration))
    );

    let fx = Fx::new();
    let s = fx.setup();
    let absent = u32s(&fx.env, &[0]);
    let id = fx.open_and_seal(&s, &fx.args());
    fx.draw_r0(&id);
    fx.at(s.ends_at + 1);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &1, &absent),
        Err(Ok(Error::BadDeclaration))
    );
    // Después del plazo la organizadora todavía puede declarar, con su autorización.
    fx.c().close(&fx.org, &id, &T0, &1, &absent);
    assert_eq!(fx.env.auths()[0].0, fx.org);
}

#[test]
fn close_7_8_9_absences_of_the_last_batch() {
    let fx = Fx::new();
    let mut a = fx.args();
    a.prizes = 3;
    a.alternates = 2;
    let id = fx.open_and_seal(&fx.setup(), &a);
    let absent = u32s(&fx.env, &[1, 0]);
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::PreviousRoundPending))
    );
    fx.at(R0_TIME);
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::PreviousNotDrawn))
    );
    fx.draw_r0(&id);
    assert_eq!(
        fx.c()
            .try_close(&fx.org, &id, &T0, &1, &u32s(&fx.env, &[3])),
        Err(Ok(Error::BadDeclaration))
    );
    fx.c().close(&fx.org, &id, &T0, &1, &absent);
}

#[test]
fn close_checks_go_in_the_order_of_the_table() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    let absent = u32s(&fx.env, &[7]);
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &T0, &2, &absent),
        Err(Ok(Error::NotOperator))
    );
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &2, &absent),
        Err(Ok(Error::WrongBatch))
    );
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::PreviousRoundPending))
    );
    fx.at(R0_TIME);
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::PreviousNotDrawn))
    );
    fx.draw_r0(&id);
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::BadDeclaration))
    );
    fx.c().close(&fx.org, &id, &T0, &1, &u32s(&fx.env, &[0]));
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &absent),
        Err(Ok(Error::EventClosed))
    );
}

/// El cierre es de una apertura (§5.5). El que se firmó para la primera no cierra la segunda de la
/// misma clave, y con una hora equivocada no cambia nada. Responde `NotFound`, antes que cualquier
/// otra comprobación.
#[test]
fn a_close_belongs_to_its_opening() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.tail_days = 1;
    let mut a = fx.args();
    a.alternates = 1;
    let id = fx.open_and_seal(&s, &a);
    fx.draw_r0(&id);
    let ttl = fx.env.as_contract(&fx.contract, || {
        let st = fx.env.storage().temporary();
        st.get_ttl(&DataKey::Event(id.clone()))
    });
    let seq = fx.env.ledger().sequence();
    fx.env.ledger().set_sequence_number(seq + ttl + 1);
    let second = s.ends_at + 2 * 86_400;
    fx.env.ledger().set_timestamp(second);

    // La segunda apertura, con una tanda también, y su número ya nacido.
    let mut s = fx.setup();
    s.ends_at = second + 3_600;
    let receipt = fx.c().open(&fx.org, &fx.key, &s, &None, &(second + 240));
    assert_eq!((receipt.id, receipt.opened_at), (id.clone(), second));
    fx.c().seal(&fx.org, &id, &1, &fx.args());
    let before = state(&fx.env, &fx.contract);
    // El cierre viejo dice la misma cantidad de tandas y una ausencia: lo frena su hora.
    let absent = u32s(&fx.env, &[0]);
    let none = Vec::new(&fx.env);
    for wrong in [T0, second - 1, second + 1, 0, u64::MAX] {
        for (by, batches, absent) in [
            (&fx.org, 1, &absent),
            (&fx.org, 1, &none),
            (&fx.stranger, 9, &absent),
        ] {
            assert_eq!(
                fx.c().try_close(by, &id, &wrong, &batches, absent),
                Err(Ok(Error::NotFound))
            );
        }
    }
    assert_eq!(state(&fx.env, &fx.contract), before);
    assert_eq!(fx.c().get_event(&id).unwrap().opened_at, second);
    fx.c().close(&fx.org, &id, &second, &1, &none);
    // Cerrado, el de la otra apertura sigue sin encontrarlo.
    assert_eq!(
        fx.c().try_close(&fx.org, &id, &T0, &1, &none),
        Err(Ok(Error::NotFound))
    );
}

/// `get_batch` no devuelve una tanda que no es del evento que hay: la 0, una de más, o una vieja
/// de otra apertura de la misma clave que alguien estiró.
#[test]
fn get_batch_only_answers_for_the_event_that_is_there() {
    let fx = Fx::new();
    assert!(fx.c().get_batch(&fx.id(), &1).is_none());
    let mut s = fx.setup();
    s.tail_days = 1;
    let id = fx.open_and_seal(&s, &fx.args());
    assert!(fx.c().get_batch(&id, &0).is_none());
    assert!(fx.c().get_batch(&id, &2).is_none());
    assert_eq!(fx.c().get_batch(&id, &1).unwrap().round, R0);
    let left = fx.env.as_contract(&fx.contract, || {
        let st = fx.env.storage().temporary();
        let max = fx.env.storage().max_ttl();
        st.extend_ttl(&DataKey::Batch(id.clone(), 1), max, max);
        st.get_ttl(&DataKey::Event(id.clone()))
    });
    let seq = fx.env.ledger().sequence();
    fx.env.ledger().set_sequence_number(seq + left + 1);
    fx.env.ledger().set_timestamp(s.ends_at + 2 * 86_400);
    // La tanda vieja sigue en el estado, y sin su evento no se devuelve.
    let there = fx.env.as_contract(&fx.contract, || {
        let st = fx.env.storage().temporary();
        st.has(&DataKey::Batch(id.clone(), 1))
    });
    assert!(there);
    assert!(fx.c().get_batch(&id, &1).is_none());
    // Tampoco con otro evento abierto con la misma clave.
    assert_eq!(fx.open(&fx.setup()), id);
    assert!(fx.c().get_batch(&id, &1).is_none());
}

/// Una tanda vieja que ya venció no corta el sello siguiente: `keep_alive` estira las que quedan.
#[test]
fn a_seal_goes_on_without_an_old_batch() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    a.when = When::At(R1);
    fx.c().seal(&fx.org, &id, &2, &a);
    fx.env.as_contract(&fx.contract, || {
        let st = fx.env.storage().temporary();
        st.remove(&DataKey::Batch(id.clone(), 1));
    });
    fx.at(R1_TIME);
    let mut a = fx.args_next();
    a.prev_signature = Some(beacon_signature(&fx.env, R1));
    fx.c().seal(&fx.org, &id, &3, &a);
    assert!(fx.c().get_batch(&id, &1).is_none());
    assert_eq!(fx.c().get_event(&id).unwrap().batches, 3);
    // Las que quedan viven lo que prometió este sello: hasta el plazo más la cola.
    let promised = ledgers_for(12 * 3_600 + 7 * 86_400 - (R1_TIME - T0), 3_110_400);
    fx.env.as_contract(&fx.contract, || {
        let st = fx.env.storage().temporary();
        for b in 2..=3 {
            assert!(st.get_ttl(&DataKey::Batch(id.clone(), b)) >= promised);
        }
    });
}

/// `close` no lleva hora límite: un pedido viejo que llega tarde dice cuántas tandas había cuando
/// se firmó, y falla si después se selló otra (§5.5).
#[test]
fn an_old_close_does_not_close_an_event_that_went_on() {
    let fx = Fx::new();
    let id = fx.open_and_seal(&fx.setup(), &fx.args());
    fx.draw_r0(&id);
    let absent = u32s(&fx.env, &[0]);
    fx.c().seal(&fx.org, &id, &2, &fx.args_next());
    for old in [&absent, &Vec::new(&fx.env)] {
        assert_eq!(
            fx.c().try_close(&fx.org, &id, &T0, &1, old),
            Err(Ok(Error::WrongBatch))
        );
    }
    assert!(!fx.c().get_event(&id).unwrap().closed);
}

// ------------------------------------------------------------------ autorizaciones

fn auth_fn(env: &Env, i: usize) -> (Address, soroban_sdk::Symbol) {
    let (who, inv) = env.auths()[i].clone();
    match inv.function {
        soroban_sdk::testutils::AuthorizedFunction::Contract((_, f, _)) => (who, f),
        _ => panic!("una autorización que no es de una llamada al contrato"),
    }
}

#[test]
fn each_call_asks_the_right_authorization() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.devices = u32s_addr(&fx.env, &[&fx.phone]);
    let id = fx.open(&s);
    assert_eq!(auth_fn(&fx.env, 0), (fx.org.clone(), symbol_short!("open")));
    fx.c().seal(&fx.phone, &id, &1, &fx.args());
    assert_eq!(fx.env.auths().len(), 1);
    assert_eq!(
        auth_fn(&fx.env, 0),
        (fx.phone.clone(), symbol_short!("seal"))
    );
    fx.draw_r0(&id);
    assert!(fx.env.auths().is_empty());
    fx.c().close(&fx.org, &id, &T0, &1, &Vec::new(&fx.env));
    assert_eq!(
        auth_fn(&fx.env, 0),
        (fx.org.clone(), symbol_short!("close"))
    );
}

#[test]
fn without_the_signature_of_the_operator_nothing_is_sealed() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    // Nadie firmó: la llamada se corta y no queda nada.
    let r = fx.c().set_auths(&[]).try_seal(&fx.org, &id, &1, &fx.args());
    assert!(matches!(r, Err(Err(_))), "{r:?}");
    assert_eq!(fx.c().get_event(&id).unwrap().batches, 0);
    let r = fx.c().set_auths(&[]).try_open(
        &fx.org,
        &BytesN::from_array(&fx.env, &[5; 32]),
        &fx.setup(),
        &None,
        &(T0 + 240),
    );
    assert!(matches!(r, Err(Err(_))), "{r:?}");
    let r = fx
        .c()
        .set_auths(&[])
        .try_close(&fx.org, &id, &T0, &0, &Vec::new(&fx.env));
    assert!(matches!(r, Err(Err(_))), "{r:?}");
    assert!(!fx.c().get_event(&id).unwrap().closed);
}

// ------------------------------------------------------------------ avisos

#[test]
fn each_call_publishes_its_notice() {
    let fx = Fx::new();
    let id = fx.open(&fx.setup());
    let topics = |env: &Env| -> std::vec::Vec<std::string::String> {
        env.events()
            .all()
            .events()
            .iter()
            .map(|e| {
                let soroban_sdk::xdr::ContractEventBody::V0(body) = &e.body;
                match &body.topics[0] {
                    soroban_sdk::xdr::ScVal::Symbol(s) => {
                        std::string::String::from_utf8(s.0.as_slice().to_vec()).unwrap()
                    }
                    other => panic!("un tema que no es un nombre: {other:?}"),
                }
            })
            .collect()
    };
    assert_eq!(topics(&fx.env), ["opened"]);
    fx.c().seal(&fx.org, &id, &1, &fx.args());
    assert_eq!(topics(&fx.env), ["sealed"]);
    fx.at(R0_TIME);
    let mut a = fx.args_next();
    a.valid_until = R0_TIME + 240;
    a.prev_signature = Some(beacon_signature(&fx.env, R0));
    fx.c().seal(&fx.org, &id, &2, &a);
    assert_eq!(topics(&fx.env), ["drawn", "sealed"]);
    fx.c().close(&fx.org, &id, &T0, &2, &Vec::new(&fx.env));
    assert_eq!(topics(&fx.env), ["closed"]);
}

/// El aviso de apertura y el estado cuentan lo mismo: con `max_batches = 0` los dos dicen 64, y
/// un tercero que los cruza campo a campo no da rojo en un evento que vale (§13.2, paso 9).
#[test]
fn the_opened_notice_says_what_the_state_says() {
    use soroban_sdk::Event as _;
    let fx = Fx::new();
    let s = fx.setup();
    assert_eq!(s.max_batches, 0);
    let id = fx.open(&s);
    let got = fx.env.events().all().events()[0].clone();
    let e = fx.c().get_event(&id).unwrap();
    assert_eq!(e.max_batches, MAX_BATCHES);
    let want = Opened {
        id: id.clone(),
        organizer: fx.org.clone(),
        room: FIRST_ROOM,
        opened_at: T0,
        devices: e.devices,
        flags: e.flags,
        max_batches: e.max_batches,
        not_before: e.not_before,
        ends_at: e.ends_at,
        tail_days: e.tail_days,
        list_lock: e.list_lock,
        terms: e.terms,
        meta: e.meta,
        valid_until: T0 + 240,
    }
    .to_xdr(&fx.env, &fx.contract);
    assert_eq!(got, want);
}

// ------------------------------------------------------------------ la vida de las entradas

/// La instancia (el contador de salas) y el código del contrato los estira cualquiera, sin
/// permiso, como en la v2: hasta 120 días cuando les quedan menos de 60. Abrir o sellar no
/// paga nunca esa renta por sorpresa. Los días se cuentan como la vida de los eventos, un
/// bloque cada 2,5 segundos, y nunca pasan del máximo de la red.
#[test]
fn anyone_extends_the_instance_and_the_code() {
    let fx = Fx::new();
    let ttl = || {
        fx.env
            .as_contract(&fx.contract, || fx.env.storage().instance().get_ttl())
    };
    let max = fx
        .env
        .as_contract(&fx.contract, || fx.env.storage().max_ttl());
    let threshold = ledgers_for(60 * 86_400, max);
    let extend_to = ledgers_for(120 * 86_400, max);
    // Con bloques de 2,5 segundos: 60 días son 2.073.600 bloques y 120 días, 4.147.200.
    assert_eq!(ledgers_for(60 * 86_400, u32::MAX), 2_073_600);
    assert_eq!(ledgers_for(120 * 86_400, u32::MAX), 4_147_200);
    let before = ttl();
    assert!(before < threshold, "{before}");
    fx.open_and_seal(&fx.setup(), &fx.args());
    assert_eq!(ttl(), before, "abrir y sellar no la estiran");
    fx.c().set_auths(&[]).extend();
    assert!(fx.env.auths().is_empty());
    assert_eq!(ttl(), extend_to);
    // Con más de 60 días por delante no la toca.
    let seq = fx.env.ledger().sequence();
    fx.env
        .ledger()
        .set_sequence_number(seq + extend_to - threshold - 1);
    fx.c().extend();
    assert_eq!(ttl(), threshold + 1);
    fx.env
        .ledger()
        .set_sequence_number(seq + extend_to - threshold + 1);
    fx.c().extend();
    assert_eq!(ttl(), extend_to);
}

/// La instancia y el código son dos entradas con dos vidas, y sin cualquiera de las dos el contrato
/// se frena: `extend` lleva las dos al mismo lugar. Con el .wasm, porque el nativo no tiene código.
#[test]
fn extend_reaches_the_instance_and_the_code() {
    let env = new_env(T0);
    env.ledger().with_mut(|l| {
        l.min_persistent_entry_ttl = 2_073_600;
        l.max_entry_ttl = 3_110_400;
    });
    let contract = register_as(&env, Kind::Wasm);
    let lives = || {
        let d = env.deployer();
        (
            d.get_contract_instance_ttl(&contract),
            d.get_contract_code_ttl(&contract),
        )
    };
    let (instance, code) = lives();
    assert!(
        instance < 2_073_600 && code < 2_073_600,
        "{instance} {code}"
    );
    TinkazoRaffleV3Client::new(&env, &contract).extend();
    assert_eq!(lives(), (3_110_399, 3_110_399));
}

/// Con el máximo de la red principal (3.110.400 bloques), `extend` lleva la instancia al
/// máximo: 120 días de bloques de 2,5 segundos no entran.
#[test]
fn extend_never_passes_the_network_maximum() {
    let fx = Fx::new();
    fx.env.ledger().with_mut(|l| {
        l.min_persistent_entry_ttl = 2_073_600;
        l.max_entry_ttl = 3_110_400;
    });
    fx.c().extend();
    let ttl = fx
        .env
        .as_contract(&fx.contract, || fx.env.storage().instance().get_ttl());
    let max = fx
        .env
        .as_contract(&fx.contract, || fx.env.storage().max_ttl());
    assert_eq!(ttl, max);
    // Con bloques de 5 segundos el umbral son 120 días de verdad, no 60: por debajo, al máximo.
    let seq = fx.env.ledger().sequence();
    for (left, after) in [(2_073_601, 2_073_601), (2_073_600, max)] {
        fx.env.ledger().set_sequence_number(seq + max - left);
        fx.c().extend();
        let ttl = fx
            .env
            .as_contract(&fx.contract, || fx.env.storage().instance().get_ttl());
        assert_eq!(ttl, after, "a {left} bloques del final");
    }
}

#[test]
fn every_entry_of_the_event_lives_until_the_last_round_plus_tail_days() {
    let fx = Fx::new();
    let s = fx.setup();
    let id = fx.open_and_seal(&s, &fx.args());
    let max = fx
        .env
        .as_contract(&fx.contract, || fx.env.storage().max_ttl());
    let expected = ledgers_for(s.ends_at + 7 * 86_400 - T0, max);
    let ttl_event = fx.env.as_contract(&fx.contract, || {
        fx.env
            .storage()
            .temporary()
            .get_ttl(&DataKey::Event(id.clone()))
    });
    let ttl_batch = fx.env.as_contract(&fx.contract, || {
        fx.env
            .storage()
            .temporary()
            .get_ttl(&DataKey::Batch(id.clone(), 1))
    });
    assert_eq!(ttl_event, expected);
    assert_eq!(ttl_batch, expected);
    // 12 horas más 7 días, a un bloque cada 2,5 segundos.
    assert_eq!(expected, ((12 * 3_600 + 7 * 86_400) * 2 / 5) as u32);

    // Una ronda escrita a 20 días estira todo el evento, también la tanda 1.
    fx.draw_r0(&id);
    let mut a = fx.args_next();
    a.valid_until = R0_TIME + 240;
    let far = R0 + 20 * 86_400 / 3;
    a.when = When::At(far);
    fx.c().seal(&fx.org, &id, &2, &a);
    let horizon = drand::round_time(far).unwrap() + 7 * 86_400;
    let expected = ledgers_for(horizon - R0_TIME, max);
    for key in [
        DataKey::Event(id.clone()),
        DataKey::Batch(id.clone(), 1),
        DataKey::Batch(id.clone(), 2),
    ] {
        let ttl = fx
            .env
            .as_contract(&fx.contract, || fx.env.storage().temporary().get_ttl(&key));
        assert_eq!(ttl, expected);
    }
}

#[test]
fn the_lifetime_never_passes_the_network_maximum() {
    assert_eq!(ledgers_for(0, 100), 0);
    assert_eq!(ledgers_for(5, 100), 2);
    assert_eq!(ledgers_for(6, 100), 3);
    assert_eq!(ledgers_for(u64::MAX, 3_110_399), 3_110_399);
    // Lo más largo que se puede pedir, 45 días de plazo o de ronda y 30 de cola, entra entero.
    assert_eq!(MAX_LEAD + 30 * 86_400, 75 * 86_400);
    assert_eq!(ledgers_for(75 * 86_400, 3_110_399), 2_592_000);
}

#[test]
fn an_expired_event_is_gone_and_its_key_can_be_opened_again() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.tail_days = 1;
    let id = fx.open(&s);
    let ttl = fx.env.as_contract(&fx.contract, || {
        fx.env
            .storage()
            .temporary()
            .get_ttl(&DataKey::Event(id.clone()))
    });
    let seq = fx.env.ledger().sequence();
    fx.env.ledger().set_sequence_number(seq + ttl + 1);
    fx.env.ledger().set_timestamp(s.ends_at + 2 * 86_400);
    assert!(fx.c().get_event(&id).is_none());
    assert_eq!(
        fx.c().try_seal(&fx.org, &id, &1, &fx.args()),
        Err(Ok(Error::NotFound))
    );
    let r = fx
        .c()
        .open(&fx.org, &fx.key, &fx.setup(), &None, &(fx.now() + 240));
    assert_eq!(r.id, id);
    assert_eq!(r.room, FIRST_ROOM + 1);
}

#[test]
fn a_durable_key_is_never_used_again() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.flags = DURABLE_KEY;
    s.tail_days = 1;
    let id = fx.open(&s);
    // Pasa la vida del evento y también la de la marca: la marca queda archivada.
    let seq = fx.env.ledger().sequence();
    let max = fx.env.ledger().get().max_entry_ttl;
    fx.env.ledger().set_sequence_number(seq + max + 10);
    fx.env.ledger().set_timestamp(s.ends_at + 400 * 86_400);
    assert!(fx.c().get_event(&id).is_none());
    let mut s2 = fx.setup();
    s2.flags = DURABLE_KEY;
    assert_eq!(
        fx.c()
            .try_open(&fx.org, &fx.key, &s2, &None, &(fx.now() + 240)),
        Err(Ok(Error::EventExists))
    );
    // Y se puede leer: la clave ya se usó.
    assert!(fx.c().durable_key_used(&id));
    // Sin la bandera, la misma clave es otro evento, con otro número.
    assert_eq!(fx.open(&fx.setup()), fx.id());
    assert_ne!(fx.id(), id);
}

/// Un número durable nace siempre con su marca. Quien gasta la clave sin la bandera, mira el
/// resultado, espera a que el evento venza y la vuelve a abrir con ella, recibe otro número: no
/// puede hacer pasar la segunda vez por la primera (§5.1).
#[test]
fn a_durable_number_is_never_born_without_its_mark() {
    let fx = Fx::new();
    let mut s = fx.setup();
    s.tail_days = 1;
    let common = fx.open_and_seal(&s, &fx.args());
    assert_eq!(common, fx.id());
    assert!(!fx.c().durable_key_used(&fx.durable_id()));
    let seq = fx.env.ledger().sequence();
    let max = fx.env.ledger().get().max_entry_ttl;
    fx.env.ledger().set_sequence_number(seq + max + 10);
    fx.env.ledger().set_timestamp(s.ends_at + 2 * 86_400);
    let mut again = fx.setup();
    again.flags = DURABLE_KEY;
    let durable = fx.open(&again);
    assert_eq!(durable, fx.durable_id());
    assert_ne!(durable, common);
    assert!(fx.c().durable_key_used(&durable));
    assert!(fx.c().get_event(&common).is_none());
    // Y al revés: con el durable vivo, la misma clave sin la bandera abre el común.
    assert_eq!(fx.open(&fx.setup()), common);
    assert_eq!(
        fx.c()
            .try_open(&fx.org, &fx.key, &again, &None, &(fx.now() + 240)),
        Err(Ok(Error::EventExists))
    );
}

/// La lectura de la marca: sin la bandera no queda ninguna, con ella sí, y una apertura que
/// falla no la deja.
#[test]
fn durable_key_used_reads_the_mark() {
    let fx = Fx::new();
    let id = fx.durable_id();
    assert!(!fx.c().durable_key_used(&id));
    let mut s = fx.setup();
    s.flags = DURABLE_KEY;
    s.tail_days = 0;
    assert_eq!(
        fx.c()
            .try_open(&fx.org, &fx.key, &s, &None, &(fx.now() + 240)),
        Err(Ok(Error::BadArguments))
    );
    assert!(!fx.c().durable_key_used(&id));
    s.tail_days = 1;
    fx.open(&s);
    assert!(fx.c().durable_key_used(&id));
    // El número común de esa misma clave no tiene marca, tampoco si se abre.
    assert!(!fx.c().durable_key_used(&fx.id()));
    // Otra clave de la misma cuenta, sin la bandera: no deja marca.
    let other = BytesN::from_array(&fx.env, &[0x22; 32]);
    let r = fx
        .c()
        .open(&fx.org, &other, &fx.setup(), &None, &(fx.now() + 240));
    assert!(!fx.c().durable_key_used(&r.id));
}

/// `round_at` y `round_time` se leen del contrato y dan lo mismo que en la v2.
#[test]
fn round_at_and_round_time_read_like_v2() {
    let fx = Fx::new();
    let c = fx.c();
    let g = drand::GENESIS_TIME;
    assert_eq!(c.round_time(&R0), R0_TIME);
    assert_eq!(c.round_time(&R1), R1_TIME);
    assert_eq!(c.round_time(&1), g);
    assert_eq!(c.round_time(&0), g);
    assert_eq!(c.round_time(&u64::MAX), u64::MAX);
    assert_eq!(c.round_at(&R0_TIME), R0);
    assert_eq!(c.round_at(&(R0_TIME + 2)), R0);
    assert_eq!(c.round_at(&(R0_TIME + 3)), R0 + 1);
    assert_eq!(c.round_at(&(R0_TIME - 1)), R0 - 1);
    assert_eq!(c.round_at(&0), 1);
    assert_eq!(c.round_at(&g), 1);
    assert_eq!(c.round_at(&u64::MAX), (u64::MAX - g) / 3 + 1);
    // La ronda a pedido con margen 30 es la que sigue a la vigente 30 segundos después, o
    // esa misma si nace justo a esa hora.
    for t in [T0, T0 + 1, T0 + 2] {
        let r = drand::on_demand_round(t, 30);
        assert!(c.round_time(&r) >= t + 30 && c.round_time(&r) <= t + 32);
    }
}

/// Las horas junto al mayor u64 (§2): ni la ronda a pedido ni la espera del cierre desbordan.
#[test]
fn hours_next_to_the_largest_u64_never_panic() {
    let near = u64::MAX - 100;
    let r = drand::on_demand_round(near, 600);
    assert_eq!(
        drand::born_at(r),
        drand::GENESIS_TIME as u128 + (r as u128 - 1) * 3
    );
    assert!(drand::born_at(r) >= near as u128 + 600);
    assert!(drand::born_at(r) > u64::MAX as u128);
    assert_eq!(drand::born_at(0), 0);

    // Un evento entero a esa hora: abrir, sellar a pedido y que la tanda espere su número.
    let fx = Fx::new();
    let mut s = fx.setup();
    let mut a = fx.args();
    fx.at(near);
    s.ends_at = u64::MAX;
    let id = fx.c().open(&fx.org, &fx.key, &s, &None, &u64::MAX).id;
    a.valid_until = u64::MAX;
    a.when = When::Now(600);
    assert_eq!(fx.c().seal(&fx.org, &id, &1, &a), r);
    fx.at(u64::MAX);
    assert_eq!(
        fx.c().try_draw(&id, &1, &beacon_signature(&fx.env, R0)),
        Err(Ok(Error::RoundNotReady))
    );
    let none = Vec::new(&fx.env);
    // Cerrar con ausencias espera el número, que no nace nunca.
    assert_eq!(
        fx.c()
            .try_close(&fx.org, &id, &near, &1, &u32s(&fx.env, &[0])),
        Err(Ok(Error::PreviousRoundPending))
    );
    // El plazo es el mayor u64, así que nadie de afuera cierra.
    assert_eq!(
        fx.c().try_close(&fx.stranger, &id, &near, &1, &none),
        Err(Ok(Error::NotOperator))
    );
    fx.c().close(&fx.org, &id, &near, &1, &none);
}

/// La espera del cierre se cuenta sin tope: con el número de la última tanda por nacer después
/// del mayor u64, una cuenta ajena no cierra nunca, aunque haya pasado `ends_at`.
#[test]
fn close_grace_is_counted_without_a_cap() {
    let fx = Fx::new();
    let near = u64::MAX - 1_000;
    let mut s = fx.setup();
    let mut a = fx.args();
    fx.at(near);
    s.ends_at = near;
    let id = fx.open(&s);
    a.valid_until = near + 1;
    a.when = When::Now(600);
    fx.c().seal(&fx.org, &id, &1, &a);
    fx.at(u64::MAX);
    assert_eq!(
        fx.c()
            .try_close(&fx.stranger, &id, &near, &1, &Vec::new(&fx.env)),
        Err(Ok(Error::NotOperator))
    );
}

// ------------------------------------------------------------------ las piezas

#[test]
fn p_is_twice_the_sign_threshold_plus_one() {
    let mut twice = [0u8; 48];
    let mut carry = 1u16;
    for i in (0..48).rev() {
        let v = drand::P_MINUS_1_HALF[i] as u16 * 2 + carry;
        twice[i] = v as u8;
        carry = v >> 8;
    }
    assert_eq!(carry, 0);
    assert_eq!(twice, drand::P);
}

#[test]
fn round_time_never_overflows() {
    assert_eq!(drand::round_time(0), None);
    assert_eq!(drand::round_time(1), Some(drand::GENESIS_TIME));
    assert_eq!(drand::round_time(R0), Some(R0_TIME));
    assert_eq!(drand::round_time(u64::MAX), None);
}

#[test]
fn lines_pack_union_and_contains() {
    let env = Env::default();
    let a = Lines::from_distinct(&[9, 1, 5]).unwrap();
    let b = Lines::from_distinct(&[5, 2]).unwrap();
    let u = Lines::union(&a, &b).unwrap();
    assert_eq!(u.as_slice(), [1, 2, 5, 9]);
    assert_eq!(Lines::union_len(&a, &b), 4);
    assert!(u.contains(9) && !u.contains(3));
    let packed = u.pack(&env);
    assert_eq!(packed.len(), 16);
    assert_eq!(Lines::unpack(&packed).as_slice(), u.as_slice());
    let full: std::vec::Vec<u32> = (0..1_024).collect();
    let f = Lines::from_distinct(&full).unwrap();
    assert!(Lines::union(&f, &Lines::from_distinct(&[5_000]).unwrap()).is_none());
    assert!(Lines::from_distinct(&(0..1_025).collect::<std::vec::Vec<u32>>()).is_none());
}

#[test]
fn the_binary_search_gives_the_line_of_section_7_2() {
    // Todas las posiciones de varios conjuntos afuera, también los bordes y 1.024 justos.
    let sets: std::vec::Vec<std::vec::Vec<u32>> = std::vec![
        std::vec![],
        std::vec![0],
        std::vec![1],
        std::vec![0, 1, 2],
        std::vec![0, 2, 4, 6, 8],
        std::vec![5, 6, 7, 30, 31, 90],
        (0..1_024).collect(),
        (0..1_024).map(|x| x * 3).collect(),
        (0..1_024).map(|x| 5_000 - 1_024 + x).collect(),
    ];
    for out in &sets {
        let count = 5_000u32;
        for p in 0..(count - out.len() as u32) {
            assert_eq!(
                select::line_of(p, out),
                select::line_of_position(p, out),
                "{p} {out:?}"
            );
        }
    }
    // Y con números al azar.
    let mut x: u64 = 0x2545_f491_4f6c_dd1d;
    for _ in 0..200 {
        let mut out: std::vec::Vec<u32> = (0..64)
            .map(|_| {
                x ^= x << 13;
                x ^= x >> 7;
                x ^= x << 17;
                (x % 300) as u32
            })
            .collect();
        out.sort_unstable();
        out.dedup();
        for p in 0..(300 - out.len() as u32) {
            assert_eq!(select::line_of(p, &out), select::line_of_position(p, &out));
        }
    }
}
