import { describe, expect, it } from "vitest";
import type { SealedSecret, TransitKey } from "../api/types";
import {
  base64UrlDecode,
  base64UrlEncode,
  sealSecret,
  sealWithWebCrypto,
  TRANSIT_INFO,
  transitAad,
} from "./seal";
import { sealWithNoble } from "./sealNoble";

const curve = { name: "ECDH", namedCurve: "P-256" } as const;

/** A service key pair and an opener that mirrors the Go backend. */
async function serviceKey(): Promise<{
  key: TransitKey;
  open: (sealed: SealedSecret, name: string) => Promise<string>;
}> {
  const pair = (await crypto.subtle.generateKey(curve, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const key = { kid: "test-kid-123", public_key: base64UrlEncode(raw) };
  async function open(sealed: SealedSecret, name: string): Promise<string> {
    const epk = await crypto.subtle.importKey(
      "raw",
      base64UrlDecode(sealed.epk),
      curve,
      false,
      [],
    );
    const shared = await crypto.subtle.deriveBits(
      { name: "ECDH", public: epk },
      pair.privateKey,
      256,
    );
    const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, [
      "deriveKey",
    ]);
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new Uint8Array(0),
        info: new TextEncoder().encode(TRANSIT_INFO),
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: base64UrlDecode(sealed.iv),
        additionalData: transitAad(sealed.kid, name),
      },
      aesKey,
      base64UrlDecode(sealed.ct),
    );
    return new TextDecoder().decode(plain);
  }
  return { key, open };
}

describe("base64url", () => {
  it("round-trips without padding", () => {
    for (const len of [0, 1, 2, 3, 65]) {
      const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 250) % 256);
      const text = base64UrlEncode(bytes);
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(base64UrlDecode(text)).toEqual(bytes);
    }
  });
});

describe.each([
  ["WebCrypto", sealWithWebCrypto],
  ["noble", async (k: TransitKey, n: string, s: string) => sealWithNoble(k, n, s)],
  ["sealSecret", sealSecret],
] as const)("%s", (_label, seal) => {
  it("produces a secret the service can open", async () => {
    const { key, open } = await serviceKey();
    const secret = "p@ss wörd 密码 ";
    const sealed = await seal(key, "main", secret);
    expect(sealed.kid).toBe(key.kid);
    expect(base64UrlDecode(sealed.epk)).toHaveLength(65);
    expect(base64UrlDecode(sealed.iv)).toHaveLength(12);
    expect(base64UrlDecode(sealed.ct)).toHaveLength(
      new TextEncoder().encode(secret).length + 16,
    );
    await expect(open(sealed, "main")).resolves.toBe(secret);
  });

  it("binds the secret to the account name", async () => {
    const { key, open } = await serviceKey();
    const sealed = await seal(key, "main", "secret");
    await expect(open(sealed, "other")).rejects.toThrow();
  });
});
