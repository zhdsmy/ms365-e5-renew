/**
 * Encrypts a password or client secret for the service before it is sent,
 * as described under "Accounts" in docs/api.md: ECDH P-256 with a one-time
 * key pair, HKDF-SHA256, and AES-256-GCM.
 */
import type { SealedSecret, TransitKey } from "../api/types";

export const TRANSIT_INFO = "ms365-e5-renew transit v1";

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlDecode(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** The additional data that binds the ciphertext to the key and account. */
export function transitAad(kid: string, name: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`${kid}:${name}`);
}

/**
 * Whether the page is served over HTTPS or from localhost. Elsewhere the
 * browser has no WebCrypto, and the admin token and the page itself travel
 * unencrypted.
 */
export function isSecurePage(): boolean {
  return globalThis.isSecureContext !== false && globalThis.crypto?.subtle !== undefined;
}

/**
 * Seals secret for the account name. Uses WebCrypto when the browser offers
 * it, and otherwise a plain-JavaScript implementation that is loaded only then.
 */
export async function sealSecret(
  key: TransitKey,
  name: string,
  secret: string,
): Promise<SealedSecret> {
  if (globalThis.crypto?.subtle !== undefined) {
    return sealWithWebCrypto(key, name, secret);
  }
  const { sealWithNoble } = await import("./sealNoble");
  return sealWithNoble(key, name, secret);
}

export async function sealWithWebCrypto(
  key: TransitKey,
  name: string,
  secret: string,
): Promise<SealedSecret> {
  const subtle = crypto.subtle;
  const curve = { name: "ECDH", namedCurve: "P-256" } as const;
  const serviceKey = await subtle.importKey(
    "raw",
    base64UrlDecode(key.public_key),
    curve,
    false,
    [],
  );
  const pair = (await subtle.generateKey(curve, false, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const shared = await subtle.deriveBits(
    { name: "ECDH", public: serviceKey },
    pair.privateKey,
    256,
  );
  const hkdfKey = await subtle.importKey("raw", shared, "HKDF", false, [
    "deriveKey",
  ]);
  const aesKey = await subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: new TextEncoder().encode(TRANSIT_INFO),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: transitAad(key.kid, name) },
    aesKey,
    new TextEncoder().encode(secret),
  );
  const epk = await subtle.exportKey("raw", pair.publicKey);
  return {
    kid: key.kid,
    epk: base64UrlEncode(new Uint8Array(epk)),
    iv: base64UrlEncode(iv),
    ct: base64UrlEncode(new Uint8Array(ct)),
  };
}
