// Parts of the game that open up as the player rises. The yard itself does not know about levels:
// this only decides what the player is offered.
export const FEATURES = {
  slotting: 6,   // moving products between storage areas
  accounts: 8,   // signing customers
  transfers: 20, // sending stock from one site to another
  hub: 25,       // opening the fourth site
};
export type Feature = keyof typeof FEATURES;
