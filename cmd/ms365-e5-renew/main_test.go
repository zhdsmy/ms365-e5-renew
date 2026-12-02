package main

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"syscall"
	"testing"
	"time"
)

func TestRunSecondSignalForcesImmediateExit(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "config.yaml")
	statePath := filepath.Join(dir, "state.json")

	// Start a blocked round via an immediately-due persisted state? Even simpler:
	// listen on 127.0.0.1:0, send a first SIGTERM while an in-flight round is running,
	// then send a second SIGTERM and verify forceExit is invoked immediately.
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	inGraph := make(chan struct{}, 1)
	release := make(chan struct{})
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case inGraph <- struct{}{}:
		default:
		}
		select {
		case <-r.Context().Done():
		case <-release:
			w.WriteHeader(http.StatusOK)
		}
	}))
	defer graphSrv.Close()

	// Pre-seed a due auto-resume pause so the scheduler starts a probe immediately on Step().
	if err := os.WriteFile(statePath, []byte(`{"version":1,"accounts":{"main":{"last_round_id":1,"next_run_at":"2020-01-01T00:00:00Z","pause":{"code":"AADSTS50126","reason":"err","since":"2020-01-01T00:00:00Z","auto_resume_at":"2020-01-01T00:00:00Z"},"auto_pause_count":1,"days":{},"rounds":[]}}}`), 0o600); err != nil {
		t.Fatal(err)
	}

	// The JSON files of earlier releases are imported into the database on start.
	const key = "test-encryption-key-0123456789abcdef"
	cfgYAML := "listen: 127.0.0.1:0\n" +
		"database: " + filepath.Join(dir, "ms365-e5-renew.db") + "\n" +
		"encryption_key: " + key + "\n"
	if err := os.WriteFile(cfgPath, []byte(cfgYAML), 0o600); err != nil {
		t.Fatal(err)
	}
	writeAccountsFile(t, filepath.Join(dir, "accounts.json"), key, "main", "pw123456")

	sigCh := make(chan os.Signal, 2)
	forced := make(chan int, 1)
	var stdout, stderr bytes.Buffer

	done := make(chan int, 1)
	go func() {
		done <- execute([]string{"run", "-c", cfgPath}, cliEnv{
			stdout:     &stdout,
			stderr:     &stderr,
			authority:  authSrv.URL,
			graphRoot:  graphSrv.URL,
			httpClient: graphSrv.Client(),
			sigCh:      sigCh,
			forceExit: func(code int) {
				forced <- code
				close(release)
			},
		})
	}()

	// Wait until the probe round is blocked in Graph.
	select {
	case <-inGraph:
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting for round to start")
	}

	// First SIGTERM initiates graceful shutdown (waiting on blocked round).
	sigCh <- syscall.SIGTERM
	time.Sleep(30 * time.Millisecond)

	// Second SIGTERM triggers forceExit immediately with 128+SIGTERM (143).
	sigCh <- syscall.SIGTERM
	select {
	case code := <-forced:
		if code != 128+int(syscall.SIGTERM) {
			t.Fatalf("forceExit code = %d, want %d", code, 128+int(syscall.SIGTERM))
		}
	case <-time.After(2 * time.Second):
		t.Fatal("second signal did not trigger immediate exit")
	}

	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("cmdRun did not finish cleanup")
	}
}

func TestHealthcheckAndVersionSubcommands(t *testing.T) {
	var okFlag atomic.Bool
	okFlag.Store(true)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/health" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if !okFlag.Load() {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": true, "version": "1.2.3", "auth_required": false})
	}))
	defer srv.Close()

	var stdout, stderr bytes.Buffer
	if code := execute([]string{"healthcheck", "--url", srv.URL + "/api/health"}, cliEnv{
		stdout:     &stdout,
		stderr:     &stderr,
		httpClient: srv.Client(),
	}); code != 0 {
		t.Fatalf("healthy exit=%d stderr=%s", code, stderr.String())
	}

	okFlag.Store(false)
	stderr.Reset()
	if code := execute([]string{"healthcheck", "--url", srv.URL + "/api/health"}, cliEnv{
		stdout:     &stdout,
		stderr:     &stderr,
		httpClient: srv.Client(),
	}); code != 1 {
		t.Fatalf("unhealthy exit=%d, want 1", code)
	}

	stdout.Reset()
	if code := execute([]string{"version"}, cliEnv{stdout: &stdout, stderr: &stderr}); code != 0 || strings.TrimSpace(stdout.String()) == "" {
		t.Fatalf("version exit=%d out=%q", code, stdout.String())
	}
}

func TestBackupSubcommand(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "config.yaml")
	dbPath := filepath.Join(dir, "ms365-e5-renew.db")
	const key = "test-encryption-key-0123456789abcdef"
	if err := os.WriteFile(cfgPath, []byte("listen: 127.0.0.1:0\ndatabase: "+dbPath+"\nencryption_key: "+key+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	writeAccountsFile(t, filepath.Join(dir, "accounts.json"), key, "main", "pw123456")

	var stdout, stderr bytes.Buffer
	dest := filepath.Join(dir, "copy.db")
	// No database yet.
	if code := execute([]string{"backup", "-c", cfgPath, dest}, cliEnv{stdout: &stdout, stderr: &stderr}); code != 1 {
		t.Fatalf("backup without a database exit=%d", code)
	}
	if code := execute([]string{"backup", "-c", cfgPath}, cliEnv{stdout: &stdout, stderr: &stderr}); code != 2 {
		t.Fatalf("backup without a file exit=%d", code)
	}

	// Start once so the database exists (and accounts.json is imported).
	sigCh := make(chan os.Signal, 1)
	sigCh <- syscall.SIGTERM
	stderr.Reset()
	if code := execute([]string{"run", "-c", cfgPath}, cliEnv{stdout: &stdout, stderr: &stderr, sigCh: sigCh}); code != 0 {
		t.Fatalf("run exit=%d stderr=%s stdout=%s", code, stderr.String(), stdout.String())
	}
	if _, err := os.Stat(filepath.Join(dir, "accounts.json.imported")); err != nil {
		t.Fatalf("accounts.json was not imported: %v", err)
	}

	stdout.Reset()
	if code := execute([]string{"backup", "-c", cfgPath, dest}, cliEnv{stdout: &stdout, stderr: &stderr}); code != 0 {
		t.Fatalf("backup exit=%d stderr=%s", code, stderr.String())
	}
	info, err := os.Stat(dest)
	if err != nil || info.Mode().Perm() != 0o600 || !strings.Contains(stdout.String(), dest) {
		t.Fatalf("backup file: %v %v out=%q", info, err, stdout.String())
	}
	stderr.Reset()
	if code := execute([]string{"backup", "-c", cfgPath, dest}, cliEnv{stdout: &stdout, stderr: &stderr}); code != 1 || !strings.Contains(stderr.String(), "already exists") {
		t.Fatalf("backup over a file exit=%d stderr=%s", code, stderr.String())
	}
}

func TestRemovedSubcommands(t *testing.T) {
	for _, sub := range []string{"check", "import-csv"} {
		var stdout, stderr bytes.Buffer
		if code := execute([]string{sub}, cliEnv{stdout: &stdout, stderr: &stderr}); code != 2 {
			t.Errorf("%s exit=%d, want 2", sub, code)
		}
	}
}

// writeAccountsFile writes one password account to accounts.json in the
// format described in docs/api.md ("Accounts").
func writeAccountsFile(t *testing.T, path, encryptionKey, name, secret string) {
	t.Helper()
	key, err := hkdf.Key(sha256.New, []byte(encryptionKey), nil, "ms365-e5-renew accounts v1", 32)
	if err != nil {
		t.Fatal(err)
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		t.Fatal(err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatal(err)
	}
	nonce := make([]byte, aead.NonceSize())
	_, _ = rand.Read(nonce)
	sealed := base64.RawURLEncoding.EncodeToString(aead.Seal(nonce, nonce, []byte(secret), []byte(name)))
	data, err := json.Marshal(map[string]any{
		"version": 1,
		"accounts": []map[string]string{{
			"name": name, "auth": "password", "username": "admin@contoso.onmicrosoft.com",
			"client_id": "11111111-1111-1111-1111-111111111111", "tenant": "", "secret": sealed,
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
}
