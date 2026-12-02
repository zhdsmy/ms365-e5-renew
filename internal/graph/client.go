package graph

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"math/rand/v2"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// DefaultRoot is the Microsoft Graph host.
const DefaultRoot = "https://graph.microsoft.com"

// Outcome classifies one request.
type Outcome int

const (
	// OK is a 2xx response.
	OK Outcome = iota
	// Rejected is a 4xx response other than 429: the endpoint refused the
	// call, usually for a missing permission.
	Rejected
	// Transient is a 5xx response, 429 after retries, a timeout or a network
	// error. It says nothing about the account and never causes a pause.
	Transient
)

func (o Outcome) String() string {
	switch o {
	case OK:
		return "ok"
	case Rejected:
		return "rejected"
	default:
		return "transient"
	}
}

// Result is the outcome of one request.
type Result struct {
	Path    string
	Method  string
	Version string
	Status  int
	Outcome Outcome
	Code    string
	Elapsed time.Duration
	AuthErr *AuthError
}

// Client sends Graph requests.
type Client struct {
	HTTP *http.Client
	Root string
	// MaxRetries bounds retries after 429 responses.
	MaxRetries int
	// MaxRetryWait caps the wait taken from a Retry-After header.
	MaxRetryWait time.Duration
}

// Call sends one request for ep. When appUser is set, "/me/" is rewritten to
// "/users/<appUser>/" for application tokens.
func (c *Client) Call(ctx context.Context, ts *TokenSource, ep Endpoint, appUser string) Result {
	start := time.Now()
	res := Result{
		Path:    ep.Path,
		Method:  ep.Method,
		Version: ep.Version(),
	}
	c.send(ctx, ts, &res, c.url(ep, appUser))
	res.Elapsed = time.Since(start)
	return res
}

// Get sends a v1.0 GET for path with the same token and retry handling as
// Call. On a 2xx response it decodes the JSON body into out; the error is
// non-nil only when that decoding fails. Otherwise check Result.Outcome.
func (c *Client) Get(ctx context.Context, ts *TokenSource, path string, out any) (Result, error) {
	ep := Endpoint{Path: path, Method: http.MethodGet}
	start := time.Now()
	res := Result{
		Path:    ep.Path,
		Method:  ep.Method,
		Version: ep.Version(),
	}
	body := c.send(ctx, ts, &res, c.url(ep, ""))
	res.Elapsed = time.Since(start)
	if res.Outcome != OK {
		return res, nil
	}
	return res, json.Unmarshal(body, out)
}

// send runs the request loop for res.Method on target: it refreshes the token
// once after a 401 and retries 429 responses. It fills res and returns the
// response body of a 2xx response.
func (c *Client) send(ctx context.Context, ts *TokenSource, res *Result, target string) []byte {
	var (
		tok       string
		refreshed bool
		retries   int
	)
	for {
		if tok == "" {
			var err error
			tok, err = ts.Token(ctx)
			if err != nil {
				setTokenErr(res, err)
				return nil
			}
		}
		status, code, retryAfter, body, err := c.do(ctx, tok, res.Method, target)
		res.Status, res.Code = status, code
		switch {
		case err != nil:
			res.Outcome, res.Code = Transient, ErrKind(err)
		case status >= 200 && status < 300:
			res.Outcome = OK
			return body
		case status == http.StatusUnauthorized && !refreshed:
			refreshed = true
			tok, err = ts.Refresh(ctx, tok)
			if err != nil {
				setTokenErr(res, err)
				return nil
			}
			continue
		case status == http.StatusTooManyRequests && retries < c.MaxRetries:
			retries++
			if !sleep(ctx, c.retryWait(retryAfter)) {
				res.Outcome, res.Code = Transient, ErrKind(ctx.Err())
				return nil
			}
			tok = ""
			continue
		case status == http.StatusTooManyRequests || status >= 500:
			res.Outcome = Transient
		default:
			res.Outcome = Rejected
		}
		return nil
	}
}

func setTokenErr(res *Result, err error) {
	res.Status = 0
	res.Outcome, res.Code = Transient, "token"
	switch {
	case errors.Is(err, context.Canceled):
		res.Code = "canceled"
	case errors.Is(err, context.DeadlineExceeded):
		res.Code = "timeout"
	}
	var ae *AuthError
	if errors.As(err, &ae) {
		res.Outcome, res.Code, res.AuthErr = Rejected, ae.Code, ae
	}
}

func (c *Client) url(ep Endpoint, appUser string) string {
	path := ep.Path
	if appUser != "" && strings.HasPrefix(path, "/me/") {
		path = "/users/" + url.PathEscape(appUser) + path[len("/me"):]
	}
	root := c.Root
	if root == "" {
		root = DefaultRoot
	}
	return root + "/" + ep.Version() + path
}

func (c *Client) do(ctx context.Context, tok, method, target string) (status int, code, retryAfter string, data []byte, err error) {
	var body io.Reader
	if method == http.MethodPut {
		body = strings.NewReader(randomText(20 + rand.IntN(10)))
	}
	req, err := http.NewRequestWithContext(ctx, method, target, body)
	if err != nil {
		return 0, "", "", nil, err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	if body != nil {
		req.Header.Set("Content-Type", "text/plain")
	}
	httpClient := c.HTTP
	if httpClient == nil {
		httpClient = http.DefaultClient
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return 0, "", "", nil, err
	}
	defer resp.Body.Close()
	data, _ = io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 300 {
		var e struct {
			Error struct {
				Code string `json:"code"`
			} `json:"error"`
		}
		if json.Unmarshal(data, &e) == nil {
			code = e.Error.Code
		}
	}
	return resp.StatusCode, code, resp.Header.Get("Retry-After"), data, nil
}

const maxDurationSeconds = int64(math.MaxInt64 / time.Second)

func (c *Client) retryWait(header string) time.Duration {
	maxWait := c.MaxRetryWait
	wait := 2 * time.Second
	h := strings.TrimSpace(header)
	if h != "" {
		if s, err := strconv.ParseInt(h, 10, 64); err == nil {
			if s >= 0 {
				// Compare against cap in seconds before multiplying to avoid int64 overflow.
				if maxWait > 0 && s > int64(maxWait/time.Second) {
					return maxWait
				}
				if s >= maxDurationSeconds {
					wait = time.Duration(math.MaxInt64)
				} else {
					wait = time.Duration(s) * time.Second
				}
			}
		} else if errors.Is(err, strconv.ErrRange) && !strings.HasPrefix(h, "-") {
			if maxWait > 0 {
				return maxWait
			}
			return time.Duration(math.MaxInt64)
		} else if t, err := http.ParseTime(h); err == nil {
			wait = max(time.Until(t), 0)
		}
	}
	if maxWait > 0 && wait > maxWait {
		wait = maxWait
	}
	return wait
}

// ErrKind classifies a transport or context error into a short result code.
func ErrKind(err error) string {
	var ue *url.Error
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case errors.Is(err, context.Canceled):
		return "canceled"
	case errors.As(err, &ue) && ue.Timeout():
		return "timeout"
	default:
		return "network"
	}
}

func sleep(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"

func randomText(n int) string {
	b := make([]byte, n)
	for i := range b {
		b[i] = letters[rand.IntN(len(letters))]
	}
	return string(b)
}
