use soroban_sdk::{contractevent, Address};

use crate::SkipReason;

/// A channel was closed by its settler.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChannelClosed {
    #[topic]
    pub channel: Address,
    pub funder: Address,
    /// Moved from the channel to the party in this call.
    pub paid: i128,
    /// Moved from the channel back to the funder in this call.
    pub refunded: i128,
    /// Still in the channel because the funder's account couldn't take it. The funder can pull it
    /// with the channel's `refund`.
    pub held: i128,
}

/// A commitment was collected and the channel stays open.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChannelSettled {
    #[topic]
    pub channel: Address,
    pub paid: i128,
}

/// An item was passed over and nothing moved for it.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChannelSkipped {
    #[topic]
    pub channel: Address,
    pub reason: SkipReason,
}

/// The celebrant received the party's balance.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PartyPaid {
    #[topic]
    pub celebrant: Address,
    pub amount: i128,
}

/// The celebrant's account couldn't receive, so the party still holds the money.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayoutHeld {
    #[topic]
    pub celebrant: Address,
    pub amount: i128,
}
