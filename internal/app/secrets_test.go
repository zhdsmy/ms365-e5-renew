package app

import (
	"crypto/ecdh"
	"encoding/json"
	"errors"
	"os"
	"testing"
)

// TestBrowserSealedVectors opens secrets sealed by the frontend code
// (web/src/lib/seal.ts with WebCrypto, and sealNoble.ts).
func TestBrowserSealedVectors(t *testing.T) {
	raw, err := os.ReadFile("testdata/transit-vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var v struct {
		PrivateKey string `json:"private_key"`
		Kid        string `json:"kid"`
		PublicKey  string `json:"public_key"`
		Cases      []struct {
			Impl   string       `json:"impl"`
			Name   string       `json:"name"`
			Secret string       `json:"secret"`
			Sealed SealedSecret `json:"sealed"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	d, err := b64.DecodeString(v.PrivateKey)
	if err != nil {
		t.Fatal(err)
	}
	priv, err := ecdh.P256().NewPrivateKey(d)
	if err != nil {
		t.Fatal(err)
	}
	if got := b64.EncodeToString(priv.PublicKey().Bytes()); got != v.PublicKey {
		t.Fatalf("public key = %s, want %s", got, v.PublicKey)
	}
	k := &transitKey{priv: priv, kid: v.Kid, pub: v.PublicKey}
	if len(v.Cases) != 2 {
		t.Fatalf("cases = %d", len(v.Cases))
	}
	for _, c := range v.Cases {
		got, err := k.open(c.Sealed, c.Name)
		if err != nil || got != c.Secret {
			t.Errorf("%s: open = %q, %v; want %q", c.Impl, got, err, c.Secret)
		}
		if _, err := k.open(c.Sealed, c.Name+"x"); !errors.Is(err, errSecretUnreadable) {
			t.Errorf("%s: open with another name: %v", c.Impl, err)
		}
	}
}

func TestTransitKeyRejectsBadInput(t *testing.T) {
	k, err := newTransitKey()
	if err != nil {
		t.Fatal(err)
	}
	good, err := SealSecret(k.response(), "main", "pw")
	if err != nil {
		t.Fatal(err)
	}
	if got, err := k.open(good, "main"); err != nil || got != "pw" {
		t.Fatalf("open = %q, %v", got, err)
	}
	stale := good
	stale.Kid = "other"
	if _, err := k.open(stale, "main"); !errors.Is(err, ErrTransitKeyChanged) {
		t.Fatalf("stale kid: %v", err)
	}
	for name, mutate := range map[string]func(*SealedSecret){
		"epk not on curve": func(s *SealedSecret) { s.Epk = b64.EncodeToString(make([]byte, 65)) },
		"short iv":         func(s *SealedSecret) { s.IV = b64.EncodeToString(make([]byte, 8)) },
		"bad base64":       func(s *SealedSecret) { s.CT = "***" },
		"tampered":         func(s *SealedSecret) { s.CT = "A" + s.CT[1:] },
	} {
		s := good
		mutate(&s)
		if _, err := k.open(s, "main"); !errors.Is(err, errSecretUnreadable) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestSecretBox(t *testing.T) {
	box, err := newSecretBox("test-encryption-key-0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	sealed := box.seal("main", "pw")
	if sealed == box.seal("main", "pw") {
		t.Fatal("seal reuses a nonce")
	}
	if got, err := box.open("main", sealed); err != nil || got != "pw" {
		t.Fatalf("open = %q, %v", got, err)
	}
	if _, err := box.open("backup", sealed); err == nil {
		t.Fatal("opened with another account name")
	}
	other, _ := newSecretBox("another-encryption-key-0123456789abc")
	if _, err := other.open("main", sealed); err == nil {
		t.Fatal("opened with another key")
	}
	if _, err := box.open("main", "short"); err == nil {
		t.Fatal("opened a short value")
	}
}

func TestSignInErrorMessage(t *testing.T) {
	for _, c := range []struct {
		err  SignInError
		want string
	}{
		{SignInError{Rejected: true, Code: "AADSTS50126", Reason: "Incorrect username or password"}, "AADSTS50126: Incorrect username or password"},
		{SignInError{Rejected: true, Code: "AADSTS50059", Reason: "Sign-in failed (AADSTS50059)"}, "Sign-in failed (AADSTS50059)"},
		{SignInError{Reason: "request timed out"}, "Could not complete sign-in test (request timed out)"},
	} {
		if got := c.err.Error(); got != c.want {
			t.Errorf("Error() = %q, want %q", got, c.want)
		}
	}
}
