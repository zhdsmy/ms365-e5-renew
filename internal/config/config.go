// Package config loads the YAML configuration.
package config

import (
	"bytes"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/netip"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"go.yaml.in/yaml/v3"

	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

// Config is the whole configuration file.
type Config struct {
	// Listen is the HTTP address for the API and status page.
	Listen string `yaml:"listen"`
	// AdminToken protects /api/* routes (except /api/health). Required when
	// Listen is not a loopback address. Usually "${ENV_VAR}".
	AdminToken string `yaml:"admin_token"`
	// EncryptionKey encrypts the passwords and client secrets saved in the
	// database. At least MinEncryptionKeyLen characters. Usually
	// "${ENV_VAR}".
	EncryptionKey string `yaml:"encryption_key"`
	// Timezone is an IANA time zone name used for today/yesterday rollovers.
	// Defaults to TZ when set, else UTC.
	Timezone string `yaml:"timezone"`
	// Database is the SQLite file that stores accounts, schedule, pause
	// state, history and settings saved in the web UI.
	Database string `yaml:"database"`
	// IntervalMin and IntervalMax bound the random wait between rounds.
	IntervalMin time.Duration `yaml:"interval_min"`
	IntervalMax time.Duration `yaml:"interval_max"`
	// ResumeAfter is how long a paused account waits before one retry.
	ResumeAfter time.Duration `yaml:"resume_after"`
	// Concurrency bounds parallel requests in one round.
	Concurrency int    `yaml:"concurrency"`
	Notify      Notify `yaml:"notify"`

	loc *time.Location
}

// Location returns the loaded time.Location for Timezone, defaulting to UTC.
func (c *Config) Location() *time.Location {
	if c.loc != nil {
		return c.loc
	}
	if c.Timezone != "" {
		if loc, err := time.LoadLocation(c.Timezone); err == nil {
			return loc
		}
	}
	return time.UTC
}

// Notify configures notifications. BarkURL is optional.
type Notify struct {
	BarkURL string `yaml:"bark_url"`
}

// MinEncryptionKeyLen is the shortest accepted encryption_key.
const MinEncryptionKeyLen = 32

var envRef = regexp.MustCompile(`\$\{([A-Za-z_][A-Za-z0-9_]*)\}`)

// Load reads path, expands ${VAR} references, applies defaults, and validates.
func Load(path string) (*Config, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return Parse(raw, path)
}

// Parse parses YAML bytes, expands ${VAR} references in scalar nodes, applies
// defaults, and validates the configuration.
func Parse(raw []byte, source string) (*Config, error) {
	var doc yaml.Node
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		return nil, fmt.Errorf("parse %s: %w", source, err)
	}
	// Checked before expansion so that old secret references do not fail first.
	if hasTopLevelKey(&doc, "accounts") {
		return nil, fmt.Errorf("parse %s: accounts are no longer set in the config file; "+
			"remove the accounts block and add the accounts in the web UI", source)
	}
	if hasTopLevelKey(&doc, "state_file") {
		return nil, fmt.Errorf("parse %s: state_file was replaced by database; "+
			"set database to a file in the same directory, for example /data/ms365-e5-renew.db. "+
			"The JSON files there are imported on the first start", source)
	}
	var missing []string
	seenMissing := map[string]bool{}
	expandNode(&doc, "", &missing, seenMissing)
	if len(missing) > 0 {
		return nil, fmt.Errorf("environment variables not set: %s", strings.Join(missing, ", "))
	}

	var expanded []byte
	if doc.Kind != 0 {
		var err error
		expanded, err = yaml.Marshal(&doc)
		if err != nil {
			return nil, fmt.Errorf("parse %s: %w", source, err)
		}
	}

	cfg := &Config{}
	if len(expanded) > 0 {
		dec := yaml.NewDecoder(bytes.NewReader(expanded))
		dec.KnownFields(true)
		if err := dec.Decode(cfg); err != nil {
			return nil, fmt.Errorf("parse %s: %w", source, err)
		}
	}
	cfg.applyDefaults()
	if err := cfg.validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

func hasTopLevelKey(doc *yaml.Node, key string) bool {
	if doc.Kind != yaml.DocumentNode || len(doc.Content) == 0 || doc.Content[0].Kind != yaml.MappingNode {
		return false
	}
	m := doc.Content[0]
	for i := 0; i+1 < len(m.Content); i += 2 {
		if m.Content[i].Value == key {
			return true
		}
	}
	return false
}

func expandNode(n *yaml.Node, parentKey string, missing *[]string, seenMissing map[string]bool) {
	if n == nil {
		return
	}
	switch n.Kind {
	case yaml.DocumentNode, yaml.SequenceNode:
		for _, child := range n.Content {
			expandNode(child, parentKey, missing, seenMissing)
		}
	case yaml.MappingNode:
		for i := 0; i+1 < len(n.Content); i += 2 {
			k := n.Content[i]
			v := n.Content[i+1]
			expandNode(v, k.Value, missing, seenMissing)
		}
	case yaml.ScalarNode:
		if !strings.Contains(n.Value, "${") {
			return
		}
		origStyle := n.Style
		n.Value = envRef.ReplaceAllStringFunc(n.Value, func(m string) string {
			name := envRef.FindStringSubmatch(m)[1]
			v, ok := os.LookupEnv(name)
			if !ok && !seenMissing[name] {
				seenMissing[name] = true
				*missing = append(*missing, name)
			}
			return v
		})
		if parentKey == "concurrency" && origStyle == 0 {
			n.Tag = ""
		} else {
			n.Tag = "!!str"
		}
	}
}

func (c *Config) applyDefaults() {
	if c.Listen == "" {
		c.Listen = "127.0.0.1:8080"
	}
	if c.Timezone == "" {
		rawTZ := strings.TrimSpace(os.Getenv("TZ"))
		tz := strings.TrimPrefix(rawTZ, ":")
		if tz == "" {
			c.Timezone = "UTC"
		} else if loc, err := time.LoadLocation(tz); err == nil {
			c.Timezone = tz
			c.loc = loc
		} else {
			slog.Warn("invalid TZ environment variable, falling back to UTC", "tz", rawTZ, "err", err)
			c.Timezone = "UTC"
			c.loc = time.UTC
		}
	}
	if c.Database == "" {
		c.Database = "ms365-e5-renew.db"
	}
	if c.IntervalMin == 0 {
		c.IntervalMin = 1000 * time.Second
	}
	if c.IntervalMax == 0 {
		c.IntervalMax = 2000 * time.Second
	}
	if c.ResumeAfter == 0 {
		c.ResumeAfter = 24 * time.Hour
	}
	if c.Concurrency == 0 {
		c.Concurrency = 8
	}
}

func (c *Config) validate() error {
	var errs []error
	host, portStr, err := net.SplitHostPort(c.Listen)
	if err != nil {
		errs = append(errs, fmt.Errorf("listen must be host:port: %w", err))
	} else {
		p, err := strconv.Atoi(portStr)
		if err != nil || p < 0 || p > 65535 {
			errs = append(errs, fmt.Errorf("listen has invalid port %q", portStr))
		}
		if !IsLoopbackHost(host) && c.AdminToken == "" {
			errs = append(errs, errors.New("admin_token is required when listen is not a loopback address"))
		}
	}
	loc, err := time.LoadLocation(c.Timezone)
	if err != nil {
		errs = append(errs, fmt.Errorf("invalid timezone %q: %w", c.Timezone, err))
	} else {
		c.loc = loc
	}
	if c.Notify.BarkURL != "" {
		if err := notify.ValidateURL(c.Notify.BarkURL); err != nil {
			errs = append(errs, fmt.Errorf("notify.bark_url: %w", err))
		}
	}
	if c.IntervalMin <= 0 || c.IntervalMax <= c.IntervalMin {
		errs = append(errs, errors.New("interval_max must be greater than interval_min > 0"))
	}
	if c.ResumeAfter < time.Minute {
		errs = append(errs, errors.New("resume_after must be at least 1m"))
	}
	if c.Concurrency < 1 {
		errs = append(errs, errors.New("concurrency must be at least 1"))
	}
	if len(c.EncryptionKey) < MinEncryptionKeyLen {
		errs = append(errs, fmt.Errorf("encryption_key must be at least %d characters (for example: openssl rand -hex 32)", MinEncryptionKeyLen))
	}
	return errors.Join(errs...)
}

// IsLoopbackHost reports whether host refers to a loopback address.
func IsLoopbackHost(host string) bool {
	if host == "" {
		return false
	}
	if strings.EqualFold(strings.TrimSuffix(host, "."), "localhost") {
		return true
	}
	if ip, err := netip.ParseAddr(host); err == nil {
		return ip.IsLoopback()
	}
	if ip := net.ParseIP(host); ip != nil {
		return ip.IsLoopback()
	}
	return false
}

// MaskUsername hides most of the local part of an email address while keeping
// the domain readable, e.g. "admin@contoso.onmicrosoft.com" ->
// "ad***@contoso.onmicrosoft.com".
func MaskUsername(username string) string {
	local, domain, ok := strings.Cut(username, "@")
	if !ok {
		runes := []rune(username)
		if len(runes) > 2 {
			return string(runes[:2]) + "***"
		}
		return "***"
	}
	runes := []rune(local)
	switch {
	case len(runes) > 2:
		return string(runes[:2]) + "***@" + domain
	case len(runes) == 2:
		return string(runes[:1]) + "***@" + domain
	default:
		return "***@" + domain
	}
}
