package app

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	cryptorand "crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"unicode/utf8"
)

// HKDF info strings. See "Accounts" in docs/api.md.
const (
	accountsKeyInfo = "ms365-e5-renew accounts v1"
	transitKeyInfo  = "ms365-e5-renew transit v1"
	transitIVSize   = 12
)

var b64 = base64.RawURLEncoding

// ErrTransitKeyChanged reports a secret sealed with a transit key from an
// earlier process. The client fetches the new key and seals again.
var ErrTransitKeyChanged = errors.New("transit key changed")

// errSecretUnreadable is returned when a sealed secret does not decrypt.
var errSecretUnreadable = &InputError{
	Code:    "secret_unreadable",
	Message: "Could not decrypt password or client secret. Refresh the page and try again.",
}

func newGCM(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// secretBox encrypts the account secrets saved in the database.
type secretBox struct{ aead cipher.AEAD }

func newSecretBox(encryptionKey string) (*secretBox, error) {
	key, err := hkdf.Key(sha256.New, []byte(encryptionKey), nil, accountsKeyInfo, 32)
	if err != nil {
		return nil, err
	}
	aead, err := newGCM(key)
	if err != nil {
		return nil, err
	}
	return &secretBox{aead: aead}, nil
}

// seal returns base64url(nonce || ciphertext) with name as additional data.
func (b *secretBox) seal(name, plain string) string {
	nonce := make([]byte, b.aead.NonceSize())
	_, _ = cryptorand.Read(nonce)
	return b64.EncodeToString(b.aead.Seal(nonce, nonce, []byte(plain), []byte(name)))
}

func (b *secretBox) open(name, sealed string) (string, error) {
	raw, err := b64.DecodeString(sealed)
	n := b.aead.NonceSize()
	if err != nil || len(raw) < n+b.aead.Overhead() {
		return "", errors.New("malformed secret")
	}
	plain, err := b.aead.Open(nil, raw[:n], raw[n:], []byte(name))
	if err != nil {
		return "", err
	}
	return string(plain), nil
}

// transitKey is the ECDH key pair the browser seals secrets to. It lives only
// in memory and changes on every start.
type transitKey struct {
	priv *ecdh.PrivateKey
	kid  string
	pub  string
}

func newTransitKey() (*transitKey, error) {
	priv, err := ecdh.P256().GenerateKey(cryptorand.Reader)
	if err != nil {
		return nil, err
	}
	pub := priv.PublicKey().Bytes()
	sum := sha256.Sum256(pub)
	return &transitKey{priv: priv, kid: b64.EncodeToString(sum[:9]), pub: b64.EncodeToString(pub)}, nil
}

func (k *transitKey) response() TransitKeyResponse {
	return TransitKeyResponse{Kid: k.kid, PublicKey: k.pub}
}

// open decrypts a secret sealed for the account name. It returns
// ErrTransitKeyChanged for another kid and errSecretUnreadable otherwise.
func (k *transitKey) open(s SealedSecret, name string) (string, error) {
	if s.Kid != k.kid {
		return "", ErrTransitKeyChanged
	}
	epkRaw, err1 := b64.DecodeString(s.Epk)
	iv, err2 := b64.DecodeString(s.IV)
	ct, err3 := b64.DecodeString(s.CT)
	if err := errors.Join(err1, err2, err3); err != nil || len(iv) != transitIVSize {
		return "", errSecretUnreadable
	}
	epk, err := ecdh.P256().NewPublicKey(epkRaw)
	if err != nil {
		return "", errSecretUnreadable
	}
	shared, err := k.priv.ECDH(epk)
	if err != nil {
		return "", errSecretUnreadable
	}
	aead, err := transitAEAD(shared)
	if err != nil {
		return "", err
	}
	plain, err := aead.Open(nil, iv, ct, transitAAD(s.Kid, name))
	if err != nil || !utf8.Valid(plain) {
		return "", errSecretUnreadable
	}
	return string(plain), nil
}

func transitAEAD(shared []byte) (cipher.AEAD, error) {
	key, err := hkdf.Key(sha256.New, shared, nil, transitKeyInfo, 32)
	if err != nil {
		return nil, err
	}
	return newGCM(key)
}

func transitAAD(kid, name string) []byte { return []byte(kid + ":" + name) }

// SealSecret encrypts secret for the account name to key, the same way the
// browser does. Tests and tools use it.
func SealSecret(key TransitKeyResponse, name, secret string) (SealedSecret, error) {
	pubRaw, err := b64.DecodeString(key.PublicKey)
	if err != nil {
		return SealedSecret{}, err
	}
	pub, err := ecdh.P256().NewPublicKey(pubRaw)
	if err != nil {
		return SealedSecret{}, err
	}
	eph, err := ecdh.P256().GenerateKey(cryptorand.Reader)
	if err != nil {
		return SealedSecret{}, err
	}
	shared, err := eph.ECDH(pub)
	if err != nil {
		return SealedSecret{}, err
	}
	aead, err := transitAEAD(shared)
	if err != nil {
		return SealedSecret{}, err
	}
	iv := make([]byte, transitIVSize)
	_, _ = cryptorand.Read(iv)
	return SealedSecret{
		Kid: key.Kid,
		Epk: b64.EncodeToString(eph.PublicKey().Bytes()),
		IV:  b64.EncodeToString(iv),
		CT:  b64.EncodeToString(aead.Seal(nil, iv, []byte(secret), transitAAD(key.Kid, name))),
	}, nil
}
