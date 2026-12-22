//! Autorizaciones de verdad, sin simular ninguna: pedidos firmados con ed25519 por una cuenta
//! común y por una cuenta de contrato (`__check_auth`), contra el .wasm que se subiría. El mismo
//! pedido con cada argumento cambiado, uno por uno, después de firmar: todos se cortan.
extern crate std;

use crate::testutil::*;
use crate::*;
use ed25519_dalek::{Signer as _, SigningKey};
use sha2::{Digest as _, Sha256};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    crypto::Hash,
    testutils::{EnvTestConfig, Ledger as _},
    xdr::{self, ScAddress, ScVal},
    Address, BytesN, Env, IntoVal, Symbol, TryFromVal, Val, Vec,
};
use std::{
    boxed::Box, collections::BTreeMap, format, rc::Rc, string::String as Text, vec::Vec as List,
};

/// La lista de entradas cerrada, como corre en la red. Cuelga de acá para no tocar `lib.rs`.
#[path = "test_lista.rs"]
mod lista;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum AccountError {
    Unknown = 1,
}

/// Una cuenta de contrato con una sola llave, como la de una passkey pero con ed25519.
#[contract]
pub struct ContractAccount;

#[contractimpl]
impl ContractAccount {
    pub fn __constructor(env: Env, owner: BytesN<32>) {
        env.storage()
            .instance()
            .set(&Symbol::new(&env, "owner"), &owner);
    }
}

#[contractimpl]
impl CustomAccountInterface for ContractAccount {
    type Signature = BytesN<64>;
    type Error = AccountError;
    #[allow(non_snake_case)]
    fn __check_auth(
        env: Env,
        payload: Hash<32>,
        signature: BytesN<64>,
        _contexts: Vec<Context>,
    ) -> Result<(), AccountError> {
        let owner: BytesN<32> = env
            .storage()
            .instance()
            .get(&Symbol::new(&env, "owner"))
            .ok_or(AccountError::Unknown)?;
        env.crypto()
            .ed25519_verify(&owner, &payload.to_bytes().into(), &signature);
        Ok(())
    }
}

/// Quien firma: una cuenta común o una de contrato, con su llave.
struct Who {
    address: Address,
    key: SigningKey,
    contract: bool,
}

fn no_mocks() -> Env {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.ledger().set_timestamp(T0);
    env.ledger().set_sequence_number(1_000);
    env
}

fn classic(env: &Env, seed: u8) -> Who {
    let key = SigningKey::from_bytes(&[seed; 32]);
    let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256(
        key.verifying_key().to_bytes(),
    )));
    let entry = xdr::LedgerEntry {
        last_modified_ledger_seq: 0,
        data: xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: id.clone(),
            balance: 100_000_000,
            seq_num: xdr::SequenceNumber(0),
            num_sub_entries: 0,
            inflation_dest: None,
            flags: 0,
            home_domain: Default::default(),
            thresholds: xdr::Thresholds([1, 0, 0, 0]),
            signers: Default::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
        ext: xdr::LedgerEntryExt::V0,
    };
    let ledger_key = xdr::LedgerKey::Account(xdr::LedgerKeyAccount {
        account_id: id.clone(),
    });
    env.host()
        .add_ledger_entry(&Rc::new(ledger_key), &Rc::new(entry), None)
        .unwrap();
    Who {
        address: Address::try_from_val(env, &ScAddress::Account(id)).unwrap(),
        key,
        contract: false,
    }
}

fn smart(env: &Env, seed: u8) -> Who {
    let key = SigningKey::from_bytes(&[seed; 32]);
    let owner = BytesN::from_array(env, &key.verifying_key().to_bytes());
    Who {
        address: env.register(ContractAccount, (owner,)),
        key,
        contract: true,
    }
}

fn scvals(env: &Env, args: &Vec<Val>) -> List<ScVal> {
    args.iter()
        .map(|v| ScVal::try_from_val(env, &v).unwrap())
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Credentials {
    V1,
    /// Las del protocolo 30, con la dirección adentro de lo que se firma.
    V2,
}

/// El pedido firmado de verdad: `function(args)` en `contract`, y nada más.
#[allow(clippy::too_many_arguments)]
fn sign(
    env: &Env,
    who: &Who,
    credentials: Credentials,
    contract: &Address,
    function: &str,
    args: &[ScVal],
    nonce: i64,
    expires: u32,
) -> xdr::SorobanAuthorizationEntry {
    let invocation = xdr::SorobanAuthorizedInvocation {
        function: xdr::SorobanAuthorizedFunction::ContractFn(xdr::InvokeContractArgs {
            contract_address: contract.into(),
            function_name: xdr::ScSymbol(function.try_into().unwrap()),
            args: args.to_vec().try_into().unwrap(),
        }),
        sub_invocations: Default::default(),
    };
    let network_id = xdr::Hash(env.ledger().network_id().to_array());
    let address: ScAddress = (&who.address).into();
    let preimage = match credentials {
        Credentials::V1 => {
            xdr::HashIdPreimage::SorobanAuthorization(xdr::HashIdPreimageSorobanAuthorization {
                network_id,
                nonce,
                signature_expiration_ledger: expires,
                invocation: invocation.clone(),
            })
        }
        Credentials::V2 => xdr::HashIdPreimage::SorobanAuthorizationWithAddress(
            xdr::HashIdPreimageSorobanAuthorizationWithAddress {
                network_id,
                address: address.clone(),
                nonce,
                signature_expiration_ledger: expires,
                invocation: invocation.clone(),
            },
        ),
    };
    let payload = Sha256::digest(raw_xdr(&preimage));
    let raw = who.key.sign(&payload).to_bytes();
    let bytes = |b: &[u8]| ScVal::Bytes(xdr::ScBytes(b.to_vec().try_into().unwrap()));
    let symbol = |s: &str| ScVal::Symbol(xdr::ScSymbol(s.try_into().unwrap()));
    let signature = if who.contract {
        bytes(&raw)
    } else {
        let one = std::vec![
            xdr::ScMapEntry {
                key: symbol("public_key"),
                val: bytes(&who.key.verifying_key().to_bytes()),
            },
            xdr::ScMapEntry {
                key: symbol("signature"),
                val: bytes(&raw),
            },
        ];
        let one = ScVal::Map(Some(xdr::ScMap(one.try_into().unwrap())));
        ScVal::Vec(Some(xdr::ScVec(std::vec![one].try_into().unwrap())))
    };
    let c = xdr::SorobanAddressCredentials {
        address,
        nonce,
        signature_expiration_ledger: expires,
        signature,
    };
    xdr::SorobanAuthorizationEntry {
        credentials: match credentials {
            Credentials::V1 => xdr::SorobanCredentials::Address(c),
            Credentials::V2 => xdr::SorobanCredentials::AddressV2(c),
        },
        root_invocation: invocation,
    }
}

/// Todas las formas de cambiar un solo dato de un argumento, con dónde está.
fn changed(v: &ScVal, path: &str) -> List<(Text, ScVal)> {
    let mut out: List<(Text, ScVal)> = List::new();
    let mut one = |v: ScVal| out.push((path.into(), v));
    match v {
        ScVal::Bool(b) => one(ScVal::Bool(!b)),
        ScVal::Void => one(ScVal::Bytes(xdr::ScBytes(
            std::vec![7; 96].try_into().unwrap(),
        ))),
        ScVal::U32(x) => {
            one(ScVal::U32(x.wrapping_add(1)));
            one(ScVal::U32(x.wrapping_sub(1)));
        }
        ScVal::U64(x) => {
            one(ScVal::U64(x.wrapping_add(1)));
            one(ScVal::U64(x.wrapping_sub(1)));
        }
        ScVal::Bytes(b) => {
            for i in [0, b.0.len() - 1] {
                let mut c = b.0.to_vec();
                c[i] ^= 1;
                one(ScVal::Bytes(xdr::ScBytes(c.try_into().unwrap())));
            }
        }
        ScVal::String(s) => {
            let mut c = s.0.to_vec();
            c.push(b'!');
            one(ScVal::String(xdr::ScString(c.try_into().unwrap())));
        }
        ScVal::Symbol(s) => {
            let other = match s.0.to_utf8_string_lossy().as_str() {
                "Remaining" => "Everyone",
                "Everyone" => "Remaining",
                "Now" => "At",
                _ => "Otra",
            };
            one(ScVal::Symbol(xdr::ScSymbol(other.try_into().unwrap())));
        }
        ScVal::Address(a) => {
            let mut c = a.clone();
            match &mut c {
                ScAddress::Account(xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(k))) => {
                    k.0[31] ^= 1
                }
                ScAddress::Contract(h) => h.0 .0[31] ^= 1,
                other => panic!("{other:?}"),
            }
            one(ScVal::Address(c));
        }
        ScVal::Vec(Some(items)) => {
            // Un elemento de más y uno de menos, y cada elemento cambiado.
            let all = items.0.to_vec();
            let mut more = all.clone();
            more.push(all.last().cloned().unwrap_or(ScVal::U32(0)));
            one(ScVal::Vec(Some(xdr::ScVec(more.try_into().unwrap()))));
            if !all.is_empty() {
                let less = all[..all.len() - 1].to_vec();
                one(ScVal::Vec(Some(xdr::ScVec(less.try_into().unwrap()))));
            }
            for (i, x) in all.iter().enumerate() {
                for (p, y) in changed(x, &format!("{path}[{i}]")) {
                    let mut c = all.clone();
                    c[i] = y;
                    out.push((p, ScVal::Vec(Some(xdr::ScVec(c.try_into().unwrap())))));
                }
            }
        }
        ScVal::Map(Some(m)) => {
            let all = m.0.to_vec();
            for (i, x) in all.iter().enumerate() {
                let ScVal::Symbol(name) = &x.key else {
                    panic!("un campo sin nombre")
                };
                let p = format!("{path}.{}", name.0.to_utf8_string_lossy());
                for (p, y) in changed(&x.val, &p) {
                    let mut c = all.clone();
                    c[i].val = y;
                    out.push((p, ScVal::Map(Some(xdr::ScMap(c.try_into().unwrap())))));
                }
            }
        }
        other => panic!("un argumento sin caso: {other:?}"),
    }
    out
}

/// Llama con esos permisos y nada más. Devuelve el error crudo de la red o del contrato.
fn call(
    env: &Env,
    contract: &Address,
    function: &str,
    args: &[ScVal],
    auths: &[xdr::SorobanAuthorizationEntry],
) -> Result<Val, soroban_sdk::Error> {
    env.set_auths(auths);
    raw_call(env, contract, function, args)
}

fn raw_call(
    env: &Env,
    contract: &Address,
    function: &str,
    args: &[ScVal],
) -> Result<Val, soroban_sdk::Error> {
    let mut v: Vec<Val> = Vec::new(env);
    for a in args {
        v.push_back(Val::try_from_val(env, a).unwrap());
    }
    match env.try_invoke_contract::<Val, soroban_sdk::Error>(
        contract,
        &Symbol::new(env, function),
        v,
    ) {
        Ok(Ok(x)) => Ok(x),
        Err(Ok(e)) => Err(e),
        other => panic!("{function}: {other:?}"),
    }
}

type Tally = BTreeMap<Text, u32>;

/// El pedido firmado pasa solo tal cual se firmó: con cada dato cambiado, sin firma, con la de
/// otra cuenta, vencido o en otro contrato se corta y no queda nada. Después pasa, una sola vez.
#[allow(clippy::too_many_arguments)]
fn only_as_signed(
    env: &Env,
    kind: Kind,
    contract: &Address,
    other_contract: &Address,
    who: &Who,
    thief: &Who,
    credentials: Credentials,
    function: &str,
    args: &[ScVal],
    nonce: i64,
    tally: &mut Tally,
) {
    let seq = env.ledger().sequence();
    let signed = sign(
        env,
        who,
        credentials,
        contract,
        function,
        args,
        nonce,
        seq + 50,
    );
    let before = state(env, contract);
    // El mismo pedido cambiado en una copia del mundo donde todo está firmado: muestra que lo que
    // lo cortó es la firma, y no que el pedido no valía de por sí.
    let mut otherwise: Tally = Tally::new();
    let mut in_a_signed_world = |args: &[ScVal]| {
        if kind == Kind::Native {
            return;
        }
        let mut copy = Env::from_snapshot(env.to_snapshot());
        copy.set_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        copy.mock_all_auths();
        let at = contract_address(&copy, &BytesN::from_array(&copy, &[0x33; 32]));
        let what = match raw_call(&copy, &at, function, args) {
            Ok(_) => "habría pasado".into(),
            Err(e) if e.is_type(xdr::ScErrorType::Contract) => format!("error {}", e.get_code()),
            Err(_) => "mal formado".into(),
        };
        *otherwise
            .entry(format!("{function}, sin mirar la firma: {what}"))
            .or_default() += 1;
    };
    let mut cut = |what: Text, r: Result<Val, soroban_sdk::Error>| {
        let e = match r {
            Ok(_) => panic!("{function} pasó con {what}"),
            Err(e) => e,
        };
        assert!(
            !e.is_type(xdr::ScErrorType::Contract),
            "{function} con {what} llegó a contestar {e:?}"
        );
        *tally
            .entry(format!("{function}, con la firma: {e:?}"))
            .or_default() += 1;
        assert_eq!(state(env, contract), before, "{function} con {what}");
    };

    for (i, a) in args.iter().enumerate() {
        for (path, v) in changed(a, &format!("arg{i}")) {
            let mut other = args.to_vec();
            other[i] = v;
            in_a_signed_world(&other);
            cut(
                format!("{path} cambiado"),
                call(
                    env,
                    contract,
                    function,
                    &other,
                    core::slice::from_ref(&signed),
                ),
            );
        }
    }
    cut(
        "ninguna firma".into(),
        call(env, contract, function, args, &[]),
    );
    // La firma de otra cuenta con el nombre de esta.
    let fake = Who {
        address: who.address.clone(),
        key: thief.key.clone(),
        contract: who.contract,
    };
    let bad = sign(
        env,
        &fake,
        credentials,
        contract,
        function,
        args,
        nonce,
        seq + 50,
    );
    cut(
        "la llave de otro".into(),
        call(env, contract, function, args, &[bad]),
    );
    // La de otra cuenta con su propio nombre.
    let bad = sign(
        env,
        thief,
        credentials,
        contract,
        function,
        args,
        nonce,
        seq + 50,
    );
    cut(
        "la firma de otra cuenta".into(),
        call(env, contract, function, args, &[bad]),
    );
    let bad = sign(
        env,
        who,
        credentials,
        contract,
        function,
        args,
        nonce,
        seq - 1,
    );
    cut(
        "una firma vencida".into(),
        call(env, contract, function, args, &[bad]),
    );
    let bad = sign(
        env,
        who,
        credentials,
        other_contract,
        function,
        args,
        nonce,
        seq + 50,
    );
    cut(
        "la firma para otro contrato".into(),
        call(env, contract, function, args, &[bad]),
    );
    let bad = sign(
        env,
        who,
        credentials,
        contract,
        "draw",
        args,
        nonce,
        seq + 50,
    );
    cut(
        "la firma para otra función".into(),
        call(env, contract, function, args, &[bad]),
    );
    // La misma cambiada de red: la de prueba no sirve en la principal.
    let mut info = env.ledger().get();
    let here = info.network_id;
    info.network_id = [0xEE; 32];
    env.ledger().set(info.clone());
    cut(
        "la firma de otra red".into(),
        call(
            env,
            contract,
            function,
            args,
            core::slice::from_ref(&signed),
        ),
    );
    info.network_id = here;
    env.ledger().set(info);

    for (k, n) in otherwise {
        *tally.entry(k).or_default() += n;
    }
    if let Err(e) = call(
        env,
        contract,
        function,
        args,
        core::slice::from_ref(&signed),
    ) {
        panic!("{function} tal cual se firmó: {e:?}");
    }
    let after = state(env, contract);
    assert_ne!(after, before, "{function} no dejó nada");
    // El reintento (§9.7). Otra vez el mismo pedido firmado: el número de uso ya se gastó, y la red
    // lo corta antes de que conteste el contrato. El kit envuelve el error de la red, así que el
    // motivo sale de sus avisos de diagnóstico.
    let retry = |auth: xdr::SorobanAuthorizationEntry| {
        let e = call(env, contract, function, args, &[auth]).unwrap_err();
        assert_eq!(state(env, contract), after, "{function}: {e:?}");
        e
    };
    let why = || format!("{:?}", env.host().get_diagnostic_events().unwrap());
    let spent = retry(signed.clone());
    assert!(!spent.is_type(xdr::ScErrorType::Contract), "{spent:?}");
    let said = why();
    assert!(said.contains("nonce already exists for address"), "{said}");
    assert!(said.contains("ExistingValue"), "{said}");
    // Lo mismo firmado de nuevo sí llega, y el contrato dice que ya está.
    let already = match function {
        "open" => Error::EventExists,
        "seal" => Error::WrongBatch,
        _ => Error::EventClosed,
    };
    let fresh = sign(
        env,
        who,
        credentials,
        contract,
        function,
        args,
        nonce + 1_000,
        seq + 50,
    );
    assert_eq!(
        retry(fresh),
        soroban_sdk::Error::from_contract_error(already as u32)
    );
    // Con la firma ya vencida contesta otra cosa, igual que uno que nunca entró: no dice nada.
    env.ledger().set_sequence_number(seq + 51);
    let late = retry(signed);
    assert!(!late.is_type(xdr::ScErrorType::Contract), "{late:?}");
    let said = why();
    assert!(said.contains("signature has expired"), "{said}");
    assert!(!said.contains("nonce already exists"), "{said}");
    env.ledger().set_sequence_number(seq);
}

#[test]
fn signed_calls_pass_only_as_they_were_signed() {
    let mut tally = Tally::new();
    for smart_account in [false, true] {
        for credentials in [Credentials::V1, Credentials::V2] {
            for kind in [Kind::Native, Kind::Wasm] {
                one_signed_night(smart_account, credentials, kind, &mut tally);
            }
        }
    }
    for (what, n) in &tally {
        std::println!("{n:5} {what}");
    }
}

fn one_signed_night(smart_account: bool, credentials: Credentials, kind: Kind, tally: &mut Tally) {
    let env = no_mocks();
    let contract = register_as(&env, kind);
    let other = env.register(TinkazoRaffleV3, (FIRST_ROOM,));
    let make = |seed: u8| {
        if smart_account {
            smart(&env, seed)
        } else {
            classic(&env, seed)
        }
    };
    let (org, phone, thief) = (make(1), make(2), make(3));
    let c = TinkazoRaffleV3Client::new(&env, &contract);
    let key = BytesN::from_array(&env, &[0x11; 32]);
    let id = c.event_id(&org.address, &key, &false);
    let mut devices = Vec::new(&env);
    devices.push_back(phone.address.clone());
    let args = SealArgs {
        valid_until: T0 + 240,
        add_count: 18,
        add_hash: b32(&env, V2_HASH),
        retire: Vec::new(&env),
        absent: Vec::new(&env),
        prizes: 2,
        alternates: 1,
        pool: Pool::Remaining,
        when: When::Now(30),
        program: program(&env),
        meta: String::from_str(&env, "Tanda"),
        prev_signature: None,
    };
    let first = FirstBatch {
        add_count: args.add_count,
        add_hash: args.add_hash.clone(),
        retire: args.retire.clone(),
        absent: args.absent.clone(),
        prizes: args.prizes,
        alternates: args.alternates,
        pool: args.pool,
        when: args.when,
        program: args.program.clone(),
        meta: args.meta.clone(),
    };
    let setup = Setup {
        devices,
        flags: EVERYONE_ROUNDS,
        max_batches: 5,
        not_before: T0 - 5,
        ends_at: T0 + 7_200,
        tail_days: 7,
        list_lock: ListLock::Announced(b32(&env, V2_HASH), 18),
        terms: program(&env),
        meta: String::from_str(&env, "Noche"),
    };
    // La organizadora abre con la tanda 1.
    let open: Vec<Val> = (
        org.address.clone(),
        key.clone(),
        setup,
        Some(first),
        T0 + 240,
    )
        .into_val(&env);
    only_as_signed(
        &env,
        kind,
        &contract,
        &other,
        &org,
        &thief,
        credentials,
        "open",
        &scvals(&env, &open),
        1,
        tally,
    );
    // Cualquiera graba, sin ningún permiso.
    env.ledger().set_timestamp(R0_TIME);
    env.ledger().set_sequence_number(1_010);
    env.set_auths(&[]);
    let selected = c.draw(&id, &1, &beacon_signature(&env, R0));
    assert_eq!(selected.len(), 3);
    // El aparato sella la tanda 2, con una ausencia y un retiro.
    let loser = (0..18).find(|x| !selected.contains(x)).unwrap();
    let mut a2 = args.clone();
    a2.valid_until = R0_TIME + 240;
    a2.add_count = 1;
    a2.absent = u32s(&env, &[1]);
    a2.retire = u32s(&env, &[loser]);
    a2.when = When::At(R1);
    a2.prev_signature = Some(beacon_signature(&env, R0));
    let seal: Vec<Val> = (phone.address.clone(), id.clone(), 2u32, a2).into_val(&env);
    only_as_signed(
        &env,
        kind,
        &contract,
        &other,
        &phone,
        &thief,
        credentials,
        "seal",
        &scvals(&env, &seal),
        2,
        tally,
    );
    env.ledger().set_timestamp(R1_TIME);
    env.ledger().set_sequence_number(1_020);
    env.set_auths(&[]);
    c.draw(&id, &2, &beacon_signature(&env, R1));
    // Y cierra la organizadora, con una ausencia de la última.
    let close: Vec<Val> =
        (org.address.clone(), id.clone(), T0, 2u32, u32s(&env, &[0])).into_val(&env);
    only_as_signed(
        &env,
        kind,
        &contract,
        &other,
        &org,
        &thief,
        credentials,
        "close",
        &scvals(&env, &close),
        3,
        tally,
    );
    assert!(c.get_event(&id).unwrap().closed);
    let _ = Box::new(());
}

/// Cómo lee el contrato un pedido armado a mano, sin el kit: un campo que falta corta la llamada,
/// salvo uno opcional, que vale como si no viniera, y un campo que el contrato no conoce no se
/// mira. Los tipos y los nombres mal puestos cortan. El estado no cambia en ninguno que corta.
#[test]
fn requests_with_missing_or_unknown_fields() {
    let with = |edit: &dyn Fn(&mut List<xdr::ScMapEntry>)| -> Result<Val, soroban_sdk::Error> {
        let env = no_mocks();
        env.mock_all_auths();
        let contract = register_as(&env, Kind::Wasm);
        let fx = Fx {
            org: Address::try_from_val(
                &env,
                &ScAddress::Contract(xdr::ContractId(xdr::Hash([8; 32]))),
            )
            .unwrap(),
            phone: contract.clone(),
            laptop: contract.clone(),
            stranger: contract.clone(),
            key: program(&env),
            contract: contract.clone(),
            env: env.clone(),
        };
        let id = fx.open(&fx.setup());
        let args: Vec<Val> = (fx.org.clone(), id, 1u32, fx.args()).into_val(&env);
        let mut args = scvals(&env, &args);
        let ScVal::Map(Some(m)) = &args[3] else {
            panic!()
        };
        let mut entries = m.0.to_vec();
        edit(&mut entries);
        entries.sort_by(|a, b| a.key.cmp(&b.key));
        args[3] = ScVal::Map(Some(xdr::ScMap(entries.try_into().unwrap())));
        let before = state(&env, &contract);
        let r = raw_call(&env, &contract, "seal", &args);
        if r.is_err() {
            assert_eq!(state(&env, &contract), before);
        }
        r
    };
    let named = |e: &xdr::ScMapEntry, n: &str| matches!(&e.key, ScVal::Symbol(s) if s.0.to_utf8_string_lossy() == n);
    assert!(with(&|_| {}).is_ok(), "el pedido de siempre");
    for field in [
        "absent",
        "add_count",
        "add_hash",
        "alternates",
        "meta",
        "pool",
        "prizes",
        "program",
        "retire",
        "valid_until",
        "when",
    ] {
        assert!(
            with(&|m| m.retain(|e| !named(e, field))).is_err(),
            "sin {field}"
        );
    }
    assert!(
        with(&|m| m.retain(|e| !named(e, "prev_signature"))).is_ok(),
        "sin prev_signature"
    );
    let extra = with(&|m| {
        m.push(xdr::ScMapEntry {
            key: ScVal::Symbol(xdr::ScSymbol("winner".try_into().unwrap())),
            val: ScVal::U32(7),
        })
    });
    std::println!(
        "con un campo de más: {}",
        if extra.is_ok() { "pasa" } else { "se corta" }
    );
    assert!(extra.is_ok());
}
