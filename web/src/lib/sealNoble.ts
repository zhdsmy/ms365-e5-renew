/**
 * sealWithWebCrypto in plain JavaScript, for pages served over plain HTTP,
 * where browsers do not offer WebCrypto. Loaded only on such pages.
 */
import { gcm } from "@noble/ciphers/aes.js";
import { p256 } from "@noble/curves/nist.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { randomBytes } from "@noble/hashes/utils.js";
import type { SealedSecret, TransitKey } from "../api/types";
import { base64UrlDecode, base64UrlEncode, TRANSIT_INFO, transitAad } from "./seal";

export function sealWithNoble(
  key: TransitKey,
  name: string,
  secret: string,
): SealedSecret {
  const privateKey = p256.utils.randomSecretKey();
  const publicKey = p256.getPublicKey(privateKey, false);
  // The compressed shared point; its x coordinate follows the prefix byte.
  const shared = p256
    .getSharedSecret(privateKey, base64UrlDecode(key.public_key), true)
    .subarray(1);
  const aesKey = hkdf(
    sha256,
    shared,
    undefined,
    new TextEncoder().encode(TRANSIT_INFO),
    32,
  );
  const iv = randomBytes(12);
  const ct = gcm(aesKey, iv, transitAad(key.kid, name)).encrypt(
    new TextEncoder().encode(secret),
  );
  return {
    kid: key.kid,
    epk: base64UrlEncode(publicKey),
    iv: base64UrlEncode(iv),
    ct: base64UrlEncode(ct),
  };
}
