//! # Party
//!
//! The recipient of every guest's payment channel at one Largesse party. It collects what each
//! guest sprayed and passes it to the celebrant.
//!
//! The celebrant, the token, the settler and the channel code are fixed at creation. There is no
//! admin, no upgrade and no way to send money anywhere but to the celebrant.
//!
//! ## Why there are two ways to settle
//!
//! A commitment is a signed running total, and every older one a guest signed stays valid. The
//! channel's `close` pays one commitment and refunds the rest in the same call, so closing with
//! an old commitment would underpay the celebrant for good. The channel's `settle` pays without
//! refunding, so an old commitment there does no harm: a newer one still collects the difference.
//!
//! - `settle_all` can be called by anyone, at any time.
//! - `close_all` can only be called by the settler.
//!
//! If the settler disappears, anyone holding the latest commitments can still pay the celebrant
//! with `settle_all`, and each guest gets the rest back through the channel's own
//! `close_start` and `refund`.

#![no_std]

mod event;
#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, token::TokenClient,
    Address, BytesN, Env, Executable, Vec,
};

pub use event::{ChannelClosed, ChannelSettled, ChannelSkipped, PartyPaid, PayoutHeld};

/// The parts of the one-way channel contract that the party calls.
#[contractclient(name = "ChannelClient")]
pub trait Channel {
    fn token(env: Env) -> Address;
    fn from(env: Env) -> Address;
    fn to(env: Env) -> Address;
    fn settle(env: Env, amount: i128, sig: BytesN<64>);
    fn close(env: Env, amount: i128, sig: BytesN<64>);
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// The celebrant's account can't take the payout, for example because its trustline is gone.
    CelebrantCannotReceive = 1,
}

/// Why an item was passed over. The rest of the batch still settles.
#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum SkipReason {
    /// The address doesn't run the channel code fixed at creation.
    NotAChannel = 1,
    /// The channel pays someone else, or in another token.
    NotOurs = 2,
    /// The channel holds nothing, so it was closed already.
    Empty = 3,
    /// The channel refused the commitment: bad signature, or more than it holds.
    Refused = 4,
}

/// One guest's channel with the commitment to settle it by.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Item {
    pub channel: Address,
    pub amount: i128,
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub celebrant: Address,
    pub token: Address,
    pub settler: Address,
    pub channel_wasm: BytesN<32>,
}

#[contracttype]
enum DataKey {
    Config,
}

#[contract]
pub struct Party;

#[contractimpl]
impl Party {
    pub fn __constructor(
        env: Env,
        celebrant: Address,
        token: Address,
        settler: Address,
        channel_wasm: BytesN<32>,
    ) {
        let config = Config { celebrant, token, settler, channel_wasm };
        env.storage().instance().set(&DataKey::Config, &config);
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&DataKey::Config).unwrap()
    }

    /// Collects what each commitment is worth and leaves the channels open. Anyone may call.
    pub fn settle_all(env: Env, items: Vec<Item>) {
        let config = Self::config(env.clone());
        for item in items.iter() {
            match collect(&env, &config, &item, ChannelClient::try_settle) {
                Ok(moved) if moved.paid > 0 => {
                    ChannelSettled { channel: item.channel, paid: moved.paid }.publish(&env)
                }
                Ok(_) => {}
                Err(reason) => ChannelSkipped { channel: item.channel, reason }.publish(&env),
            }
        }
        pay_or_hold(&env, &config);
    }

    /// Closes each channel: the committed amount goes to the celebrant and the rest goes back to
    /// the guest. Only the settler may call, because closing with an old commitment is final.
    pub fn close_all(env: Env, items: Vec<Item>) {
        let config = Self::config(env.clone());
        config.settler.require_auth();
        for item in items.iter() {
            match collect(&env, &config, &item, ChannelClient::try_close) {
                Ok(moved) => ChannelClosed {
                    channel: item.channel,
                    funder: moved.funder,
                    paid: moved.paid,
                    refunded: moved.refunded,
                    held: moved.held,
                }
                .publish(&env),
                Err(reason) => ChannelSkipped { channel: item.channel, reason }.publish(&env),
            }
        }
        pay_or_hold(&env, &config);
    }

    /// Sends everything the party holds to the celebrant. Anyone may call. Needed only when an
    /// earlier payout was held, or when someone sent the token here directly.
    pub fn pay_out(env: Env) -> Result<i128, Error> {
        let config = Self::config(env.clone());
        send(&env, &config).map_err(|_| Error::CelebrantCannotReceive)
    }
}

/// What a channel call really moved, measured in token balances and not taken from the channel.
struct Moved {
    funder: Address,
    paid: i128,
    refunded: i128,
    held: i128,
}

type TryCall<'a> = fn(
    &ChannelClient<'a>,
    &i128,
    &BytesN<64>,
) -> Result<
    Result<(), soroban_sdk::ConversionError>,
    Result<soroban_sdk::Error, soroban_sdk::InvokeError>,
>;

fn collect<'a>(
    env: &Env,
    config: &Config,
    item: &Item,
    call: TryCall<'a>,
) -> Result<Moved, SkipReason> {
    // Code first: nothing below may run in a contract we don't know.
    if item.channel.executable() != Some(Executable::Wasm(config.channel_wasm.clone())) {
        return Err(SkipReason::NotAChannel);
    }
    let channel = ChannelClient::new(env, &item.channel);
    let party = env.current_contract_address();
    if channel.try_to() != Ok(Ok(party.clone()))
        || channel.try_token() != Ok(Ok(config.token.clone()))
    {
        return Err(SkipReason::NotOurs);
    }
    let Ok(Ok(funder)) = channel.try_from() else {
        return Err(SkipReason::NotOurs);
    };

    let token = TokenClient::new(env, &config.token);
    let channel_before = token.balance(&item.channel);
    if channel_before == 0 {
        return Err(SkipReason::Empty);
    }
    let party_before = token.balance(&party);
    if call(&channel, &item.amount, &item.signature) != Ok(Ok(())) {
        return Err(SkipReason::Refused);
    }
    let paid = token.balance(&party) - party_before;
    let held = token.balance(&item.channel);
    Ok(Moved { funder, paid, refunded: channel_before - paid - held, held })
}

/// Sends the party's whole balance to the celebrant.
fn send(env: &Env, config: &Config) -> Result<i128, i128> {
    let token = TokenClient::new(env, &config.token);
    let party = env.current_contract_address();
    let amount = token.balance(&party);
    if amount == 0 {
        return Ok(0);
    }
    match token.try_transfer(&party, &config.celebrant, &amount) {
        Ok(Ok(())) => {
            PartyPaid { celebrant: config.celebrant.clone(), amount }.publish(env);
            Ok(amount)
        }
        _ => Err(amount),
    }
}

/// A celebrant who can't receive must not stop guests from getting their money back, so the
/// payout waits here and `pay_out` sends it once the account is fixed.
fn pay_or_hold(env: &Env, config: &Config) {
    if let Err(amount) = send(env, config) {
        PayoutHeld { celebrant: config.celebrant.clone(), amount }.publish(env);
    }
}
