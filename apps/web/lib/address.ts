const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const VERSIONS = { G: 6 << 3, C: 2 << 3 };

/** Checks a whole address, checksum included, without loading the Stellar SDK. */
function isAddress(text: string, kind: keyof typeof VERSIONS): boolean {
  if (!/^[A-Z2-7]{56}$/.test(text)) return false;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text) {
    buffer = (buffer << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  const [low, high] = bytes.slice(33);
  if (bytes[0] !== VERSIONS[kind] || low === undefined || high === undefined) return false;
  return crc16(bytes.slice(0, 33)) === (low | (high << 8));
}

/** An account, such as a celebrant's. */
export const isAccountAddress = (text: string) => isAddress(text, "G");
/** A contract, such as a guest's budget. */
export const isContractAddress = (text: string) => isAddress(text, "C");

function crc16(bytes: number[]): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc;
}
