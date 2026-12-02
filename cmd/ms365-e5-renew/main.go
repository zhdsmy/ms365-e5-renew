package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/zhdsmy/ms365-e5-renew/internal/app"
	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
	"github.com/zhdsmy/ms365-e5-renew/internal/web"
)

// version and commit are set at build time with -ldflags "-X main.version=… -X main.commit=…".
var (
	version = "dev"
	commit  = ""
)

type cliEnv struct {
	stdout     io.Writer
	stderr     io.Writer
	authority  string
	graphRoot  string
	httpClient *http.Client
	sigCh      chan os.Signal
	forceExit  func(int)
}

func main() {
	env := cliEnv{
		stdout: os.Stdout,
		stderr: os.Stderr,
	}
	os.Exit(execute(os.Args[1:], env))
}

func execute(args []string, env cliEnv) int {
	if len(args) == 0 {
		printUsage(env.stderr)
		return 2
	}
	switch args[0] {
	case "run":
		return cmdRun(args[1:], env)
	case "healthcheck":
		return cmdHealthcheck(args[1:], env)
	case "backup":
		return cmdBackup(args[1:], env)
	case "version":
		if commit != "" {
			_, _ = fmt.Fprintf(env.stdout, "%s (%s)\n", version, commit)
		} else {
			_, _ = fmt.Fprintln(env.stdout, version)
		}
		return 0
	case "-h", "--help", "help":
		printUsage(env.stdout)
		return 0
	default:
		_, _ = fmt.Fprintf(env.stderr, "unknown subcommand %q\n", args[0])
		printUsage(env.stderr)
		return 2
	}
}

func printUsage(w io.Writer) {
	_, _ = fmt.Fprintln(w, `Usage: ms365-e5-renew <subcommand> [flags]

Subcommands:
  run         -c config.yaml                                Start the renewal service and status page
  backup      -c config.yaml <file>                         Copy the database to a new file (safe while running)
  healthcheck [--url http://127.0.0.1:8080/api/health]      Check /api/health and exit 0 or 1
  version                                                   Print version

Accounts are added in the web UI.`)
}

func cmdRun(args []string, env cliEnv) int {
	fs := flag.NewFlagSet("run", flag.ContinueOnError)
	fs.SetOutput(env.stderr)
	cfgPath := fs.String("c", "config.yaml", "path to YAML configuration file")
	if err := fs.Parse(args); err != nil {
		return 2
	}

	logger := slog.New(slog.NewTextHandler(env.stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	cfg, err := config.Load(*cfgPath)
	if err != nil {
		logger.Error("load config failed", "err", err)
		return 1
	}

	svc, err := app.New(cfg, app.Options{
		Version:    version,
		Commit:     commit,
		Logger:     logger,
		HTTPClient: env.httpClient,
		GraphRoot:  env.graphRoot,
		Authority:  env.authority,
	})
	if err != nil {
		logger.Error("initialize service failed", "err", err)
		return 1
	}
	// Runs last: after the scheduler and the web server have stopped.
	defer func() {
		if err := svc.Close(); err != nil {
			logger.Warn("close database failed", "err", err)
		}
	}()

	handler, err := web.NewHandler(svc, web.Options{
		AdminToken: cfg.AdminToken,
		Logger:     logger,
	})
	if err != nil {
		logger.Error("initialize http handler failed", "err", err)
		return 1
	}

	ln, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		logger.Error("listen failed", "listen", cfg.Listen, "err", err)
		return 1
	}

	srv := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	sigCh := env.sigCh
	if sigCh == nil {
		sigCh = make(chan os.Signal, 2)
		signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
		defer signal.Stop(sigCh)
	}
	forceExit := env.forceExit
	if forceExit == nil {
		forceExit = os.Exit
	}

	doneCh := make(chan struct{})
	sigDone := make(chan struct{})
	go func() {
		defer close(sigDone)
		select {
		case sig := <-sigCh:
			logger.Info("received signal, shutting down gracefully", "signal", sig.String())
			cancel()
		case <-doneCh:
			return
		}
		select {
		case sig := <-sigCh:
			logger.Warn("received second signal, exiting immediately", "signal", sig.String())
			code := 1
			if s, ok := sig.(syscall.Signal); ok {
				code = 128 + int(s)
			}
			forceExit(code)
		case <-doneCh:
			return
		}
	}()
	defer func() {
		close(doneCh)
		<-sigDone
	}()

	logger.Info("service starting",
		"version", version,
		"commit", commit,
		"catalog", graph.CatalogSource,
		"endpoints", len(graph.Endpoints),
		"listen", ln.Addr().String(),
		"timezone", cfg.Timezone,
		"auth_required", cfg.AdminToken != "",
	)

	httpErrCh := make(chan error, 1)
	go func() {
		err := srv.Serve(ln)
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			httpErrCh <- err
			cancel()
			return
		}
		httpErrCh <- nil
	}()

	svcErr := svc.Run(ctx)

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Warn("http server shutdown error", "err", err)
	}

	httpErr := <-httpErrCh
	if httpErr != nil {
		logger.Error("http server error", "err", httpErr)
		return 1
	}
	if svcErr != nil {
		return 1
	}
	logger.Info("service stopped")
	return 0
}

func cmdBackup(args []string, env cliEnv) int {
	fs := flag.NewFlagSet("backup", flag.ContinueOnError)
	fs.SetOutput(env.stderr)
	cfgPath := fs.String("c", "config.yaml", "path to YAML configuration file")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	if fs.NArg() != 1 {
		_, _ = fmt.Fprintln(env.stderr, "Usage: ms365-e5-renew backup -c config.yaml <file>")
		return 2
	}
	cfg, err := config.Load(*cfgPath)
	if err != nil {
		_, _ = fmt.Fprintf(env.stderr, "load config failed: %v\n", err)
		return 1
	}
	dest := fs.Arg(0)
	if err := app.Backup(cfg.Database, dest); err != nil {
		_, _ = fmt.Fprintf(env.stderr, "backup failed: %v\n", err)
		return 1
	}
	_, _ = fmt.Fprintf(env.stdout, "Copied %s to %s\n", cfg.Database, dest)
	return 0
}

func cmdHealthcheck(args []string, env cliEnv) int {
	fs := flag.NewFlagSet("healthcheck", flag.ContinueOnError)
	fs.SetOutput(env.stderr)
	target := fs.String("url", "http://127.0.0.1:8080/api/health", "health endpoint URL")
	if err := fs.Parse(args); err != nil {
		return 2
	}

	httpClient := env.httpClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 5 * time.Second}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, *target, nil)
	if err != nil {
		_, _ = fmt.Fprintf(env.stderr, "healthcheck failed: %v\n", err)
		return 1
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		_, _ = fmt.Fprintf(env.stderr, "healthcheck failed: %v\n", err)
		return 1
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		_, _ = fmt.Fprintf(env.stderr, "healthcheck failed: status %d\n", resp.StatusCode)
		return 1
	}
	var hr app.HealthResponse
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&hr); err != nil || !hr.OK {
		_, _ = fmt.Fprintln(env.stderr, "healthcheck failed: unhealthy response")
		return 1
	}
	return 0
}
