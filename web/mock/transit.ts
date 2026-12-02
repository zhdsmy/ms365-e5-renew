/**
 * The mock service's side of the secret transport in docs/api.md: a P-256
 * key pair and the matching open step, with Node's WebCrypto.
 */
import type { SealedSecret, TransitKey } from "../src/api/types";

const curve = { name: "ECDH", namedCurve: "P-256" } as const;
const INFO = new TextEncoder().encode("ms365-e5-renew transit v1");

export class TransitKeyChanged extends Error {}
export class SecretUnreadable extends Error {}

export interface MockTransitKey {
  response: TransitKey;
  open: (sealed: SealedSecret, name: string) => Promise<string>;
}

function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function unb64(text: unknown): Uint8Array<ArrayBuffer> {
  if (typeof text !== "string") throw new SecretUnreadable();
  const buf = Buffer.from(text, "base64url");
  return new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
}

export async function createTransitKey(): Promise<MockTransitKey> {
  const subtle = globalThis.crypto.subtle;
  const pair = (await subtle.generateKey(curve, false, ["deriveBits"])) as CryptoKeyPair;
  const pub = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  const digest = new Uint8Array(await subtle.digest("SHA-256", pub));
  const response: TransitKey = { kid: b64(digest.subarray(0, 9)), public_key: b64(pub) };

  async function open(sealed: SealedSecret, name: string): Promise<string> {
    if (sealed.kid !== response.kid) throw new TransitKeyChanged();
    try {
      const epk = await subtle.importKey("raw", unb64(sealed.epk), curve, false, []);
      const shared = await subtle.deriveBits(
        { name: "ECDH", public: epk },
        pair.privateKey,
        256,
      );
      const hkdfKey = await subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
      const aesKey = await subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: INFO },
        hkdfKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["decrypt"],
      );
      const plain = await subtle.decrypt(
        {
          name: "AES-GCM",
          iv: unb64(sealed.iv),
          additionalData: new TextEncoder().encode(`${sealed.kid}:${name}`),
        },
        aesKey,
        unb64(sealed.ct),
      );
      return new TextDecoder("utf-8", { fatal: true }).decode(plain);
    } catch {
      throw new SecretUnreadable();
    }
  }

  return { response, open };
}
