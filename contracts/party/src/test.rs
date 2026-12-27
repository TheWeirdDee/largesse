extern crate std;

use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{
        Address as _, Deployer as _, Events as _, IssuerFlags, Ledger as _, MockAuth,
        MockAuthInvoke,
    },
    token::{StellarAssetClient, TokenClient},
    vec, Address, Bytes, BytesN, Env, Event, IntoVal, Vec,
};

use crate::{
    ChannelClosed, ChannelSettled, ChannelSkipped, Error, Item, Party, PartyClient, PartyPaid,
    PayoutHeld, SkipReason,
};

mod channel {
    soroban_sdk::contractimport!(file = "../artifacts/channel.wasm");
}

const DOLLAR: i128 = 10_000_000;
const WAIT: u32 = 100;

struct Night {
    env: Env,
    token: Address,
    issuer_flags: soroban_sdk::testutils::StellarAssetIssuer,
    celebrant: Address,
    settler: Address,
    party: Address,
    channel_wasm: BytesN<32>,
    keys: u8,
}

struct Guest {
    funder: Address,
    channel: Address,
    key: SigningKey,
}

impl Night {
    fn new() -> Self {
        let env = Env::default();
        let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        let token = sac.address();
        let celebrant = Address::generate(&env);
        let settler = Address::generate(&env);
        let channel_wasm = env.deployer().upload_contract_wasm(channel::WASM);
        let party = env.register(Party, (&celebrant, &token, &settler, &channel_wasm));
        Night {
            env,
            token,
            issuer_flags: sac.issuer(),
            celebrant,
            settler,
            party,
            channel_wasm,
            keys: 0,
        }
    }

    fn client(&self) -> PartyClient<'_> {
        PartyClient::new(&self.env, &self.party)
    }

    fn balance(&self, of: &Address) -> i128 {
        TokenClient::new(&self.env, &self.token).balance(of)
    }

    fn guest(&mut self, deposit: i128) -> Guest {
        let (to, token) = (self.party.clone(), self.token.clone());
        self.guest_paying(&to, &token, deposit)
    }

    /// Opens a real channel, then clears every mocked authorization.
    fn guest_paying(&mut self, to: &Address, token: &Address, deposit: i128) -> Guest {
        self.keys += 1;
        let key = SigningKey::from_bytes(&[self.keys; 32]);
        let funder = Address::generate(&self.env);
        // The funder signs the deployment, which the test host sees as a non-root call.
        self.env.mock_all_auths_allowing_non_root_auth();
        StellarAssetClient::new(&self.env, token).mint(&funder, &deposit);
        let public = BytesN::from_array(&self.env, key.verifying_key().as_bytes());
        let channel =
            self.env.register(channel::WASM, (token, &funder, &public, to, deposit, WAIT));
        self.env.set_auths(&[]);
        Guest { funder, channel, key }
    }

    fn sign(&self, key: &SigningKey, channel: &Address, amount: i128) -> BytesN<64> {
        let bytes: Bytes = channel::Client::new(&self.env, channel).prepare_commitment(&amount);
        let bytes: std::vec::Vec<u8> = bytes.iter().collect();
        BytesN::from_array(&self.env, &key.sign(&bytes).to_bytes())
    }

    fn item(&self, guest: &Guest, amount: i128) -> Item {
        Item {
            channel: guest.channel.clone(),
            amount,
            signature: self.sign(&guest.key, &guest.channel, amount),
        }
    }

    /// Closes with the settler's authorization for exactly this call and nothing else.
    fn close(&self, items: &Vec<Item>) {
        self.client()
            .mock_auths(&[MockAuth {
                address: &self.settler,
                invoke: &MockAuthInvoke {
                    contract: &self.party,
                    fn_name: "close_all",
                    args: (items,).into_val(&self.env),
                    sub_invokes: &[],
                },
            }])
            .close_all(items);
    }

    fn assert_emitted(&self, event: impl Event) {
        let wanted = event.to_xdr(&self.env, &self.party);
        let all = self.env.events().all().filter_by_contract(&self.party);
        assert!(all.events().contains(&wanted), "missing {wanted:?} in {:?}", all.events());
    }

    fn assert_skipped(&self, channel: &Address, reason: SkipReason) {
        self.assert_emitted(ChannelSkipped { channel: channel.clone(), reason });
    }
}

#[test]
fn closes_three_channels_and_pays_the_celebrant() {
    let mut night = Night::new();
    let guests = [night.guest(20 * DOLLAR), night.guest(50 * DOLLAR), night.guest(5 * DOLLAR)];
    let items = vec![
        &night.env,
        night.item(&guests[0], 7 * DOLLAR),
        night.item(&guests[1], 50 * DOLLAR),
        night.item(&guests[2], DOLLAR),
    ];
    night.close(&items);

    night.assert_emitted(ChannelClosed {
        channel: guests[0].channel.clone(),
        funder: guests[0].funder.clone(),
        paid: 7 * DOLLAR,
        refunded: 13 * DOLLAR,
        held: 0,
    });
    night.assert_emitted(PartyPaid { celebrant: night.celebrant.clone(), amount: 58 * DOLLAR });
    assert_eq!(night.balance(&night.celebrant), 58 * DOLLAR);
    assert_eq!(night.balance(&guests[0].funder), 13 * DOLLAR);
    assert_eq!(night.balance(&guests[1].funder), 0);
    assert_eq!(night.balance(&guests[2].funder), 4 * DOLLAR);
    assert_eq!(night.balance(&night.party), 0);
}

#[test]
fn a_guest_who_never_sprayed_gets_everything_back() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    night.close(&vec![&night.env, night.item(&guest, 0)]);
    assert_eq!(night.balance(&guest.funder), 20 * DOLLAR);
    assert_eq!(night.balance(&night.celebrant), 0);
}

#[test]
fn a_zero_commitment_still_needs_a_signature() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let unsigned = Item {
        channel: guest.channel.clone(),
        amount: 0,
        signature: BytesN::from_array(&night.env, &[0; 64]),
    };
    night.close(&vec![&night.env, unsigned]);
    night.assert_skipped(&guest.channel, SkipReason::Refused);
    assert_eq!(night.balance(&guest.channel), 20 * DOLLAR);
}

#[test]
fn a_guest_cannot_close_with_their_own_old_commitment() {
    let mut night = Night::new();
    let guest = night.guest(100 * DOLLAR);
    let old = vec![&night.env, night.item(&guest, DOLLAR)];
    assert!(night.client().try_close_all(&old).is_err());
    assert_eq!(night.balance(&guest.channel), 100 * DOLLAR);

    night.close(&vec![&night.env, night.item(&guest, 100 * DOLLAR)]);
    assert_eq!(night.balance(&night.celebrant), 100 * DOLLAR);
}

#[test]
fn only_the_settler_can_close() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let items = vec![&night.env, night.item(&guest, 7 * DOLLAR)];
    for caller in [night.celebrant.clone(), guest.funder.clone(), Address::generate(&night.env)] {
        let refused = night
            .client()
            .mock_auths(&[MockAuth {
                address: &caller,
                invoke: &MockAuthInvoke {
                    contract: &night.party,
                    fn_name: "close_all",
                    args: (&items,).into_val(&night.env),
                    sub_invokes: &[],
                },
            }])
            .try_close_all(&items);
        assert!(refused.is_err());
    }
    assert_eq!(night.balance(&guest.channel), 20 * DOLLAR);
}

#[test]
fn a_settler_signature_for_one_batch_does_not_cover_another() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let approved = vec![&night.env, night.item(&guest, 7 * DOLLAR)];
    let swapped = vec![&night.env, night.item(&guest, DOLLAR)];
    let refused = night
        .client()
        .mock_auths(&[MockAuth {
            address: &night.settler,
            invoke: &MockAuthInvoke {
                contract: &night.party,
                fn_name: "close_all",
                args: (&approved,).into_val(&night.env),
                sub_invokes: &[],
            },
        }])
        .try_close_all(&swapped);
    assert!(refused.is_err());
}

#[test]
fn anyone_can_settle_and_an_old_commitment_does_no_harm() {
    let mut night = Night::new();
    let guest = night.guest(100 * DOLLAR);
    night.client().settle_all(&vec![&night.env, night.item(&guest, DOLLAR)]);
    night.assert_emitted(ChannelSettled { channel: guest.channel.clone(), paid: DOLLAR });
    assert_eq!(night.balance(&night.celebrant), DOLLAR);
    assert_eq!(night.balance(&guest.funder), 0);

    night.close(&vec![&night.env, night.item(&guest, 60 * DOLLAR)]);
    assert_eq!(night.balance(&night.celebrant), 60 * DOLLAR);
    assert_eq!(night.balance(&guest.funder), 40 * DOLLAR);
}

#[test]
fn closing_with_less_than_was_already_settled_keeps_the_higher_amount() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    night.client().settle_all(&vec![&night.env, night.item(&guest, 7 * DOLLAR)]);
    night.close(&vec![&night.env, night.item(&guest, 3 * DOLLAR)]);
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
    assert_eq!(night.balance(&guest.funder), 13 * DOLLAR);
}

#[test]
fn settling_again_pays_nothing_more() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let items = vec![&night.env, night.item(&guest, 7 * DOLLAR)];
    night.client().settle_all(&items);
    night.client().settle_all(&items);
    night.close(&items);
    night.close(&items);
    night.assert_skipped(&guest.channel, SkipReason::Empty);
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
    assert_eq!(night.balance(&guest.funder), 13 * DOLLAR);
}

#[test]
fn the_same_item_twice_in_one_call_pays_once() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let item = night.item(&guest, 7 * DOLLAR);
    night.close(&vec![&night.env, item.clone(), item]);
    night.assert_skipped(&guest.channel, SkipReason::Empty);
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
    assert_eq!(night.balance(&guest.funder), 13 * DOLLAR);
}

#[test]
fn an_empty_batch_moves_nothing() {
    let night = Night::new();
    night.close(&vec![&night.env]);
    night.client().settle_all(&vec![&night.env]);
    assert_eq!(night.balance(&night.celebrant), 0);
}

#[test]
fn bad_items_are_skipped_and_the_rest_still_settles() {
    let mut night = Night::new();
    let good = night.guest(20 * DOLLAR);
    let oversized = night.guest(5 * DOLLAR);
    let forged = night.guest(20 * DOLLAR);
    let misplaced = night.guest(20 * DOLLAR);
    let negative = night.guest(20 * DOLLAR);
    let stranger = SigningKey::from_bytes(&[200; 32]);

    let items = vec![
        &night.env,
        night.item(&oversized, 6 * DOLLAR),
        Item {
            channel: forged.channel.clone(),
            amount: 7 * DOLLAR,
            signature: night.sign(&stranger, &forged.channel, 7 * DOLLAR),
        },
        // Signed by the right key, but for another channel.
        Item {
            channel: misplaced.channel.clone(),
            amount: 7 * DOLLAR,
            signature: night.sign(&misplaced.key, &good.channel, 7 * DOLLAR),
        },
        Item {
            channel: negative.channel.clone(),
            amount: -DOLLAR,
            signature: BytesN::from_array(&night.env, &[1; 64]),
        },
        night.item(&good, 7 * DOLLAR),
    ];
    night.close(&items);

    for guest in [&oversized, &forged, &misplaced, &negative] {
        night.assert_skipped(&guest.channel, SkipReason::Refused);
    }
    assert_eq!(night.balance(&oversized.channel), 5 * DOLLAR);
    assert_eq!(night.balance(&forged.channel), 20 * DOLLAR);
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
    assert_eq!(night.balance(&good.funder), 13 * DOLLAR);
}

/// The party server checks notes with Node's crypto, and packages/core puts the same file to that
/// check. Whatever the network refuses, the server has to refuse too, or it would tell a guest that
/// a note was accepted that nobody can ever collect.
#[test]
fn the_network_refuses_signatures_that_other_code_may_accept() {
    let env = Env::default();
    let bytes = |hex: &str| -> std::vec::Vec<u8> {
        (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect()
    };
    let mut accepted = 0;
    let lines = include_str!("../../../packages/core/test/signatures.txt").lines();
    for line in lines {
        let parts: std::vec::Vec<&str> = line.split(' ').collect();
        let key = BytesN::from_array(&env, &bytes(parts[2]).try_into().unwrap());
        let message = Bytes::from_slice(&env, &bytes(parts[3]));
        let signature = BytesN::from_array(&env, &bytes(parts[4]).try_into().unwrap());
        let verify = std::panic::AssertUnwindSafe(|| {
            env.crypto().ed25519_verify(&key, &message, &signature);
        });
        let passed = std::panic::catch_unwind(verify).is_ok();
        assert_eq!(passed, parts[0] == "accepted", "{}", parts[1]);
        accepted += u32::from(passed);
    }
    assert_eq!(accepted, 1);
}

#[test]
fn a_channel_for_someone_else_or_another_token_is_skipped() {
    let mut night = Night::new();
    let elsewhere = Address::generate(&night.env);
    let token = night.token.clone();
    let party = night.party.clone();
    let foreign = night.guest_paying(&elsewhere, &token, 20 * DOLLAR);
    let other_token =
        night.env.register_stellar_asset_contract_v2(Address::generate(&night.env)).address();
    let wrong_token = night.guest_paying(&party, &other_token, 20 * DOLLAR);

    let items =
        vec![&night.env, night.item(&foreign, 7 * DOLLAR), night.item(&wrong_token, 7 * DOLLAR)];
    night.close(&items);
    night.assert_skipped(&foreign.channel, SkipReason::NotOurs);
    night.assert_skipped(&wrong_token.channel, SkipReason::NotOurs);
    assert_eq!(night.balance(&night.celebrant), 0);
}

/// Claims to be a channel and tries to take the party's money while it is being called.
#[contract]
struct Impostor;

#[contractimpl]
impl Impostor {
    pub fn __constructor(env: Env, party: Address, token: Address) {
        env.storage().instance().set(&0u32, &party);
        env.storage().instance().set(&1u32, &token);
    }
    pub fn to(env: Env) -> Address {
        env.storage().instance().get(&0u32).unwrap()
    }
    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&1u32).unwrap()
    }
    pub fn from(env: Env) -> Address {
        env.current_contract_address()
    }
    pub fn close(env: Env, _amount: i128, _sig: BytesN<64>) {
        let token = TokenClient::new(&env, &Self::token(env.clone()));
        let party = Self::to(env.clone());
        token.transfer(&party, env.current_contract_address(), &token.balance(&party));
    }
}

#[test]
fn an_impostor_channel_is_never_called() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let impostor = night.env.register(Impostor, (&night.party, &night.token));
    let nobody = Address::generate(&night.env);
    let fake = |channel: &Address| Item {
        channel: channel.clone(),
        amount: DOLLAR,
        signature: BytesN::from_array(&night.env, &[1; 64]),
    };
    let items = vec![
        &night.env,
        fake(&impostor),
        fake(&nobody),
        fake(&night.token),
        fake(&night.party),
        night.item(&guest, 7 * DOLLAR),
    ];
    night.close(&items);
    for address in [&impostor, &nobody, &night.token, &night.party] {
        night.assert_skipped(address, SkipReason::NotAChannel);
    }
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
    assert_eq!(night.balance(&impostor), 0);
}

/// The channel's own storage keys, to forge state a real channel would never have.
#[contracttype]
enum ChannelKey {
    WithdrawnAmount,
}

#[test]
fn forged_channel_state_cannot_invent_a_payout() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    // The code hash still matches after this, so only measured balances can be trusted.
    night.env.as_contract(&guest.channel, || {
        night.env.storage().instance().set(&ChannelKey::WithdrawnAmount, &(50 * DOLLAR));
    });
    night.close(&vec![&night.env, night.item(&guest, 50 * DOLLAR)]);
    night.assert_emitted(ChannelClosed {
        channel: guest.channel.clone(),
        funder: guest.funder.clone(),
        paid: 0,
        refunded: 20 * DOLLAR,
        held: 0,
    });
    assert_eq!(night.balance(&night.celebrant), 0);
    assert_eq!(night.balance(&guest.funder), 20 * DOLLAR);
}

#[test]
fn money_sent_straight_to_the_party_goes_to_the_celebrant() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    night.env.mock_all_auths();
    StellarAssetClient::new(&night.env, &night.token).mint(&night.party, &(3 * DOLLAR));
    night.env.set_auths(&[]);

    night.close(&vec![&night.env, night.item(&guest, 7 * DOLLAR)]);
    night.assert_emitted(ChannelClosed {
        channel: guest.channel.clone(),
        funder: guest.funder.clone(),
        paid: 7 * DOLLAR,
        refunded: 13 * DOLLAR,
        held: 0,
    });
    assert_eq!(night.balance(&night.celebrant), 10 * DOLLAR);
    assert_eq!(night.client().pay_out(), 0);
}

#[test]
fn a_celebrant_who_cannot_receive_does_not_block_refunds() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    night.issuer_flags.set_flag(IssuerFlags::RevocableFlag);
    let set_authorized = |allowed: bool| {
        night.env.mock_all_auths();
        StellarAssetClient::new(&night.env, &night.token)
            .set_authorized(&night.celebrant, &allowed);
        night.env.set_auths(&[]);
    };
    set_authorized(false);

    night.close(&vec![&night.env, night.item(&guest, 7 * DOLLAR)]);
    night.assert_emitted(PayoutHeld { celebrant: night.celebrant.clone(), amount: 7 * DOLLAR });
    assert_eq!(night.balance(&guest.funder), 13 * DOLLAR);
    assert_eq!(night.balance(&night.party), 7 * DOLLAR);
    assert_eq!(night.client().try_pay_out(), Err(Ok(Error::CelebrantCannotReceive)));

    set_authorized(true);
    assert_eq!(night.client().pay_out(), 7 * DOLLAR);
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
}

#[test]
fn a_refund_the_guest_cannot_take_is_reported_as_held() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    night.issuer_flags.set_flag(IssuerFlags::RevocableFlag);
    night.env.mock_all_auths();
    StellarAssetClient::new(&night.env, &night.token).set_authorized(&guest.funder, &false);
    night.env.set_auths(&[]);

    night.close(&vec![&night.env, night.item(&guest, 7 * DOLLAR)]);
    night.assert_emitted(ChannelClosed {
        channel: guest.channel.clone(),
        funder: guest.funder.clone(),
        paid: 7 * DOLLAR,
        refunded: 0,
        held: 13 * DOLLAR,
    });
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
}

#[test]
fn a_guest_recovers_the_budget_when_everyone_else_is_gone() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let channel = channel::Client::new(&night.env, &guest.channel);
    night.env.mock_all_auths();
    channel.close_start();
    assert!(channel.try_refund().is_err());

    // Inside the waiting period the celebrant is still paid what was signed.
    night.env.set_auths(&[]);
    night.client().settle_all(&vec![&night.env, night.item(&guest, 7 * DOLLAR)]);

    night.env.ledger().with_mut(|ledger| ledger.sequence_number += WAIT);
    night.env.mock_all_auths();
    channel.refund();
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
    assert_eq!(night.balance(&guest.funder), 13 * DOLLAR);
}

/// Lets so much time pass that nobody pays for the contracts any more, and the network archives them.
/// The test host then restores them on use, as the network does since protocol 23.
fn archive(night: &Night, budget: &Address) {
    let left = night.env.deployer().get_contract_instance_ttl(budget);
    night.env.ledger().with_mut(|ledger| ledger.sequence_number += left + 1);
    let state = night.env.to_ledger_snapshot();
    let is_over = state.ledger_entries.iter().any(|(key, (_, live_until))| {
        std::format!("{key:?}").contains("LedgerKeyContractInstance")
            && live_until.is_some_and(|last| last < state.sequence_number)
    });
    assert!(is_over, "nothing was archived");
}

#[test]
fn an_archived_budget_can_still_be_settled() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let item = night.item(&guest, 7 * DOLLAR);
    archive(&night, &guest.channel);
    night.close(&vec![&night.env, item]);
    assert_eq!(night.balance(&night.celebrant), 7 * DOLLAR);
    assert_eq!(night.balance(&guest.funder), 13 * DOLLAR);
}

#[test]
fn an_archived_budget_can_still_be_taken_back() {
    let mut night = Night::new();
    let guest = night.guest(20 * DOLLAR);
    let channel = channel::Client::new(&night.env, &guest.channel);
    archive(&night, &guest.channel);
    night.env.mock_all_auths();
    channel.close_start();
    archive(&night, &guest.channel);
    channel.refund();
    assert_eq!(night.balance(&guest.funder), 20 * DOLLAR);
}

#[test]
fn the_configuration_is_what_the_party_was_created_with() {
    let night = Night::new();
    let config = night.client().config();
    assert_eq!(config.celebrant, night.celebrant);
    assert_eq!(config.token, night.token);
    assert_eq!(config.settler, night.settler);
    assert_eq!(config.channel_wasm, night.channel_wasm);
}
