package config_test

import (
	"bytes"
	"log/slog"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/config"
)

// baseYAML is the smallest valid config.
const baseYAML = "encryption_key: 0123456789abcdef0123456789abcdef\n"

func TestParseDefaultsAndEnvExpansion(t *testing.T) {
	t.Setenv("TZ", "Asia/Shanghai")
	t.Setenv("TEST_TOKEN", "p@ss: #word 001")
	t.Setenv("TEST_KEY", "00123456789012345678901234567890123")

	yamlData := `
# Comment referencing ${UNSET_COMMENT_VAR} must be ignored.
admin_token: ${TEST_TOKEN}
encryption_key: ${TEST_KEY}
`
	cfg, err := config.Parse([]byte(yamlData), "test.yaml")
	if err != nil {
		t.Fatalf("Parse: %v", err)
	}
	if cfg.Listen != "127.0.0.1:8080" {
		t.Errorf("Listen = %q, want 127.0.0.1:8080", cfg.Listen)
	}
	if cfg.Timezone != "Asia/Shanghai" {
		t.Errorf("Timezone = %q, want Asia/Shanghai", cfg.Timezone)
	}
	if cfg.Location().String() != "Asia/Shanghai" {
		t.Errorf("Location = %q", cfg.Location())
	}
	if cfg.Database != "ms365-e5-renew.db" {
		t.Errorf("Database = %q", cfg.Database)
	}
	if cfg.IntervalMin != 1000*time.Second || cfg.IntervalMax != 2000*time.Second {
		t.Errorf("intervals = %v..%v", cfg.IntervalMin, cfg.IntervalMax)
	}
	if cfg.ResumeAfter != 24*time.Hour || cfg.Concurrency != 8 {
		t.Errorf("resume=%v concurrency=%d", cfg.ResumeAfter, cfg.Concurrency)
	}
	if cfg.AdminToken != "p@ss: #word 001" || cfg.EncryptionKey != "00123456789012345678901234567890123" {
		t.Errorf("expanded values were not kept as strings")
	}
}

func TestParseTimezoneFallsBackToUTC(t *testing.T) {
	t.Setenv("TZ", "")
	cfg, err := config.Parse([]byte(baseYAML), "test.yaml")
	if err != nil {
		t.Fatalf("Parse: %v", err)
	}
	if cfg.Timezone != "UTC" {
		t.Errorf("Timezone = %q, want UTC", cfg.Timezone)
	}
}

func TestParseLoopbackAndAdminTokenPolicy(t *testing.T) {
	base := baseYAML
	allowedNoToken := []string{"127.0.0.1:8080", "localhost:8080", "[::1]:8080", "127.0.0.2:0"}
	for _, listen := range allowedNoToken {
		y := "listen: \"" + listen + "\"\n" + base
		if _, err := config.Parse([]byte(y), "test.yaml"); err != nil {
			t.Errorf("listen=%q without admin_token should succeed, got: %v", listen, err)
		}
	}

	refusedNoToken := []string{"0.0.0.0:8080", ":8080", "[::]:8080", "192.168.1.10:8080", "example.com:8080"}
	for _, listen := range refusedNoToken {
		y := "listen: \"" + listen + "\"\n" + base
		_, err := config.Parse([]byte(y), "test.yaml")
		if err == nil || !strings.Contains(err.Error(), "admin_token") {
			t.Errorf("listen=%q without admin_token should fail with admin_token error, got: %v", listen, err)
		}
		yWithToken := "listen: \"" + listen + "\"\nadmin_token: tok-123\n" + base
		if _, err := config.Parse([]byte(yWithToken), "test.yaml"); err != nil {
			t.Errorf("listen=%q with admin_token should succeed, got: %v", listen, err)
		}
	}
}

func TestParseValidationErrors(t *testing.T) {
	tests := []struct {
		name string
		yaml string
		want string
	}{
		{
			name: "missing env var",
			yaml: "admin_token: ${DOES_NOT_EXIST_XYZ}\n" + baseYAML,
			want: "DOES_NOT_EXIST_XYZ",
		},
		{
			name: "missing encryption key",
			yaml: "listen: 127.0.0.1:8080\n",
			want: "encryption_key",
		},
		{
			name: "short encryption key",
			yaml: "encryption_key: 0123456789abcdef0123456789abcde\n",
			want: "encryption_key must be at least 32",
		},
		{
			name: "accounts block",
			yaml: baseYAML + "accounts:\n  - name: main\n    secret: ${UNSET_OLD_SECRET}\n",
			want: "add the accounts in the web UI",
		},
		{
			name: "state_file of earlier releases",
			yaml: baseYAML + "state_file: /data/state.json\n",
			want: "state_file was replaced by database",
		},
		{
			name: "unknown field",
			yaml: "unknown_key: 1\n",
			want: "unknown_key",
		},
		{
			name: "invalid timezone",
			yaml: "timezone: Mars/Olympus\n" + baseYAML,
			want: "timezone",
		},
		{
			name: "invalid bark url",
			yaml: "notify:\n  bark_url: ftp://bad\n" + baseYAML,
			want: "bark_url",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := config.Parse([]byte(tc.yaml), "test.yaml")
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("err = %v, want substring %q", err, tc.want)
			}
		})
	}
}

func TestMaskUsername(t *testing.T) {
	cases := map[string]string{
		"admin@contoso.onmicrosoft.com": "ad***@contoso.onmicrosoft.com",
		"ops@fabrikam.onmicrosoft.com":  "op***@fabrikam.onmicrosoft.com",
		"ab@example.com":                "a***@example.com",
		"a@example.com":                 "***@example.com",
		"no-at-sign":                    "no***",
	}
	for in, want := range cases {
		if got := config.MaskUsername(in); got != want {
			t.Errorf("MaskUsername(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestShippedConfigsValid(t *testing.T) {
	t.Setenv("ADMIN_TOKEN", "example-admin-token")
	t.Setenv("ENCRYPTION_KEY", "example-encryption-key-0123456789abcdef")
	for _, name := range []string{"config.example.yaml", "docker/config.yaml"} {
		cfg, err := config.Load(filepath.Join("..", "..", filepath.FromSlash(name)))
		if err != nil {
			t.Fatalf("%s failed to load: %v", name, err)
		}
		if cfg.Database != "/data/ms365-e5-renew.db" || cfg.Listen != "0.0.0.0:8080" {
			t.Fatalf("%s: database=%q listen=%q", name, cfg.Database, cfg.Listen)
		}
	}
}

func TestTZEnvToleranceAndExplicitTimezoneStrict(t *testing.T) {
	// Leading ":" in TZ (POSIX format) is stripped and accepted.
	t.Run("TZ with leading colon", func(t *testing.T) {
		t.Setenv("TZ", ":Asia/Shanghai")
		cfg, err := config.Parse([]byte(baseYAML), "test.yaml")
		if err != nil {
			t.Fatalf("Parse: %v", err)
		}
		if cfg.Timezone != "Asia/Shanghai" || cfg.Location().String() != "Asia/Shanghai" {
			t.Fatalf("got timezone=%q loc=%q, want Asia/Shanghai", cfg.Timezone, cfg.Location())
		}
	})

	// Invalid TZ env falls back to UTC with a warning log.
	t.Run("invalid TZ falls back to UTC with warn", func(t *testing.T) {
		t.Setenv("TZ", ":Not/A_Real_Zone")
		var logs bytes.Buffer
		orig := slog.Default()
		slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
		t.Cleanup(func() { slog.SetDefault(orig) })

		cfg, err := config.Parse([]byte(baseYAML), "test.yaml")
		if err != nil {
			t.Fatalf("Parse should fall back on invalid TZ, got err: %v", err)
		}
		if cfg.Timezone != "UTC" || cfg.Location() != time.UTC {
			t.Fatalf("got timezone=%q loc=%v, want UTC", cfg.Timezone, cfg.Location())
		}
		if !strings.Contains(logs.String(), "level=WARN") || !strings.Contains(logs.String(), "invalid TZ") {
			t.Fatalf("expected WARN log for invalid TZ, got: %s", logs.String())
		}
	})

	// Explicit invalid timezone in YAML still fails validation (even with leading ":").
	t.Run("explicit invalid timezone in YAML errors", func(t *testing.T) {
		t.Setenv("TZ", "UTC")
		for _, bad := range []string{"Mars/Olympus", ":Asia/Shanghai"} {
			_, err := config.Parse([]byte("timezone: \""+bad+"\"\n"+baseYAML), "test.yaml")
			if err == nil || !strings.Contains(err.Error(), "timezone") {
				t.Fatalf("explicit timezone=%q should error, got: %v", bad, err)
			}
		}
	})
}
