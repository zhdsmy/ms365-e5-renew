import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import {
  LOCALES,
  LOCALE_NAMES,
  LOCALE_STORAGE_KEY,
} from "../src/i18n/locales.ts";
import { startAppServer } from "./appServer.mjs";

const WEB_DIR = path.resolve(import.meta.dirname, "..");

const LOCALE_SELECTORS = {
  en: {
    accountsHeading: "Accounts",
    settingsBtn: "Settings",
    globalNotifyHeading: "Global notifications",
    addNextBtn: "Next: Sign-in mode",
    loginSubmit: "Verify and sign in",
    addAccountBtn: "Add account",
    runNowBtn: "Run now",
    pauseBtn: "Pause",
    resumeBtn: "Resume",
  },
  "zh-CN": {
    accountsHeading: "账号状态",
    settingsBtn: "设置",
    globalNotifyHeading: "全局推送",
    addNextBtn: "下一步：选择登录方式",
    loginSubmit: "验证并登录",
    addAccountBtn: "添加账号",
    runNowBtn: "立即运行",
    pauseBtn: "暂停",
    resumeBtn: "恢复",
  },
  "zh-TW": {
    accountsHeading: "帳號狀態",
    settingsBtn: "設定",
    globalNotifyHeading: "全域通知",
    addNextBtn: "下一步：選擇登入方式",
    loginSubmit: "驗證並登入",
    addAccountBtn: "新增帳號",
    runNowBtn: "立即執行",
    pauseBtn: "暫停",
    resumeBtn: "恢復",
  },
  ja: {
    accountsHeading: "アカウント状態",
    settingsBtn: "設定",
    globalNotifyHeading: "グローバル通知",
    addNextBtn: "次へ：認証方式を選択",
    loginSubmit: "認証してサインイン",
    addAccountBtn: "アカウントを追加",
    runNowBtn: "今すぐ実行",
    pauseBtn: "一時停止",
    resumeBtn: "再開",
  },
};

function parseOutDir() {
  const idx = process.argv.indexOf("--out");
  if (idx !== -1 && process.argv[idx + 1]) {
    return path.resolve(process.argv[idx + 1]);
  }
  return path.join(WEB_DIR, "test-results");
}

async function auditLayoutAndA11y(page, label, { expectedLocale } = {}) {
  const result = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const overflow = scrollWidth > innerWidth + 1;
    const htmlLang = document.documentElement.lang;

    const clippedControls = [];
    const unlabeledIconButtons = [];

    for (const el of document.querySelectorAll("button, a[href]")) {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      if (rect.left < -1 || rect.right > innerWidth + 1) {
        clippedControls.push({
          tag: el.tagName,
          text: (el.textContent ?? "").trim().slice(0, 40),
          ariaLabel: el.getAttribute("aria-label"),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          innerWidth,
        });
      }

      if (el.tagName === "BUTTON") {
        const text = (el.textContent ?? "").trim();
        const ariaLabel = (el.getAttribute("aria-label") ?? "").trim();
        const ariaLabelledBy = (el.getAttribute("aria-labelledby") ?? "").trim();
        const title = (el.getAttribute("title") ?? "").trim();
        const hasLabelElement = (el.labels?.length ?? 0) > 0;
        if (!text && !ariaLabel && !ariaLabelledBy && !title && !hasLabelElement) {
          unlabeledIconButtons.push(el.outerHTML.slice(0, 120));
        }
      }
    }

    // Verify top header stays single-row without wrapping controls onto a second line.
    let headerWrapped = false;
    let headerDebug = null;
    const header = document.querySelector("header");
    if (header) {
      const items = [];
      for (const el of header.querySelectorAll("button, a[href]")) {
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        items.push({
          tag: el.tagName,
          label: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30),
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
        });
      }
      if (items.length > 1) {
        const minTop = Math.min(...items.map((i) => i.top));
        const maxTop = Math.max(...items.map((i) => i.top));
        if (maxTop - minTop > 16) {
          headerWrapped = true;
          headerDebug = items;
        }
      }
    }

    return {
      innerWidth,
      scrollWidth,
      overflow,
      htmlLang,
      clippedControls,
      unlabeledIconButtons,
      headerWrapped,
      headerDebug,
    };
  });

  if (expectedLocale && result.htmlLang !== expectedLocale) {
    throw new Error(
      `[${label}] Expected <html lang="${expectedLocale}">, got "${result.htmlLang}"`,
    );
  }
  if (result.overflow) {
    throw new Error(
      `[${label}] Horizontal overflow detected: scrollWidth=${result.scrollWidth} > innerWidth=${result.innerWidth}`,
    );
  }
  if (result.clippedControls.length > 0) {
    throw new Error(
      `[${label}] Clipped controls detected: ${JSON.stringify(result.clippedControls)}`,
    );
  }
  if (result.unlabeledIconButtons.length > 0) {
    throw new Error(
      `[${label}] Icon-only buttons missing accessible label: ${JSON.stringify(result.unlabeledIconButtons)}`,
    );
  }
  if (result.headerWrapped) {
    throw new Error(
      `[${label}] Header controls wrapped onto multiple rows: ${JSON.stringify(result.headerDebug)}`,
    );
  }
}

async function captureView(
  browser,
  {
    baseUrl,
    hash,
    clickButton,
    mode,
    width,
    readyText,
    label,
    locale = "en",
    pinLocale = false,
  },
) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: mode,
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "Asia/Shanghai",
  });
  if (pinLocale) {
    await context.addInitScript(
      ([key, value]) => {
        localStorage.setItem(key, value);
      },
      [LOCALE_STORAGE_KEY, locale],
    );
  }

  const page = await context.newPage();
  const pageErrors = [];
  const externalRequests = [];

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("request", (req) => {
    const url = req.url();
    if (!url.startsWith("http://127.0.0.1:") && !url.startsWith("data:")) {
      externalRequests.push(url);
    }
  });

  try {
    await page.goto(`${baseUrl}${hash}`, { waitUntil: "networkidle" });
    if (clickButton) {
      await page.getByRole("button", { name: clickButton, exact: true }).click();
    }
    await page
      .getByText(readyText)
      .and(page.locator(":visible"))
      .first()
      .waitFor({ timeout: 10_000 });
    await page.waitForTimeout(150);

    const appliedMode = await page.evaluate(
      () => document.documentElement.dataset.mode,
    );
    if (appliedMode !== mode) {
      throw new Error(`[${label}] Expected data-mode=${mode}, got ${appliedMode}`);
    }

    await auditLayoutAndA11y(page, label, { expectedLocale: locale });

    if (pageErrors.length > 0) {
      throw new Error(`[${label}] Page errors: ${pageErrors.join("; ")}`);
    }
    if (externalRequests.length > 0) {
      throw new Error(
        `[${label}] External origin requests forbidden by CSP: ${externalRequests.join(", ")}`,
      );
    }

    const png = await page.screenshot({
      fullPage: true,
      animations: "disabled",
    });
    return png;
  } finally {
    await context.close();
  }
}

async function composeContactSheet(browser, { title, panels, outPath }) {
  // panels: Array<{ mode: 'light'|'dark', width: number, png: Buffer }>
  // 2 rows (Light, Dark), 3 columns scaled so total sheet width is 1960px (<= 2000px).
  const sheetWidth = 1960;
  const colWidths = { 1280: 960, 768: 576, 375: 320 };

  const lightPanels = [1280, 768, 375].map((w) =>
    panels.find((p) => p.mode === "light" && p.width === w),
  );
  const darkPanels = [1280, 768, 375].map((w) =>
    panels.find((p) => p.mode === "dark" && p.width === w),
  );

  function renderRow(rowTitle, rowPanels) {
    const cards = rowPanels
      .map((p) => {
        const displayW = colWidths[p.width];
        const b64 = p.png.toString("base64");
        return `
          <div class="panel" style="width:${displayW}px">
            <div class="panel-label">${rowTitle} · ${p.width}px</div>
            <img src="data:image/png;base64,${b64}" style="width:${displayW}px;height:auto;display:block" />
          </div>
        `;
      })
      .join("");
    return `<div class="row">${cards}</div>`;
  }

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px;
    width: ${sheetWidth}px;
    background: #18181b;
    color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  }
  h1 {
    margin: 0 0 18px 0;
    font-size: 20px;
    font-weight: 600;
  }
  .row {
    display: flex;
    align-items: flex-start;
    gap: 20px;
    margin-bottom: 24px;
  }
  .row:last-child { margin-bottom: 0; }
  .panel {
    border: 1px solid #3f3f46;
    border-radius: 8px;
    overflow: hidden;
    background: #09090b;
    flex: 0 0 auto;
  }
  .panel-label {
    padding: 6px 10px;
    font-size: 13px;
    font-weight: 600;
    background: #27272a;
    border-bottom: 1px solid #3f3f46;
    color: #e4e4e7;
  }
</style>
</head>
<body>
  <h1>${title}</h1>
  ${renderRow("Light", lightPanels)}
  ${renderRow("Dark", darkPanels)}
</body>
</html>`;

  const context = await browser.newContext({
    viewport: { width: sheetWidth, height: 1000 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    await page.screenshot({ path: outPath, fullPage: true });
    const info = await stat(outPath);
    const dims = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }));
    if (dims.width > 2000) {
      throw new Error(`Contact sheet ${outPath} width ${dims.width} > 2000px`);
    }
    console.log(
      `Saved ${path.basename(outPath)} (${dims.width}x${dims.height}, ${(info.size / 1024).toFixed(1)} KB)`,
    );
  } finally {
    await context.close();
  }
}

async function runLocaleAudit(browser) {
  console.log("Running 4-locale × 4-width layout & a11y audit...");
  const widths = [320, 375, 768, 1280];

  const appSrv = await startAppServer();
  const authSrv = await startAppServer({
    initialConfig: { unauthorized: true },
  });

  try {
    for (const locale of LOCALES) {
      const sel = LOCALE_SELECTORS[locale];
      for (const width of widths) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          colorScheme: "light",
          reducedMotion: "reduce",
          locale: "en-US",
          timezoneId: "Asia/Shanghai",
        });
        await context.addInitScript(
          ([key, value]) => {
            localStorage.setItem(key, value);
          },
          [LOCALE_STORAGE_KEY, locale],
        );

        const page = await context.newPage();
        const pageErrors = [];
        const externalRequests = [];
        page.on("pageerror", (err) => pageErrors.push(err.message));
        page.on("request", (req) => {
          const url = req.url();
          if (!url.startsWith("http://127.0.0.1:") && !url.startsWith("data:")) {
            externalRequests.push(url);
          }
        });

        try {
          // 1. Overview (verify entry points remain visible at every width)
          await page.goto(`${appSrv.baseUrl}#/`, { waitUntil: "networkidle" });
          await page
            .getByRole("heading", { name: sel.accountsHeading })
            .waitFor({ timeout: 10_000 });
          await page
            .getByRole("link", { name: sel.addAccountBtn })
            .and(page.locator(":visible"))
            .first()
            .waitFor();
          await page
            .getByRole("button", { name: sel.runNowBtn })
            .and(page.locator(":visible"))
            .first()
            .waitFor();
          await page
            .getByRole("button", { name: sel.pauseBtn, exact: true })
            .and(page.locator(":visible"))
            .first()
            .waitFor();
          await page
            .getByRole("button", { name: sel.resumeBtn, exact: true })
            .and(page.locator(":visible"))
            .first()
            .waitFor();
          await auditLayoutAndA11y(page, `audit:${locale}:overview:${width}`, {
            expectedLocale: locale,
          });

          // 2. Settings dialog (opened from overview header)
          await page
            .getByRole("button", { name: sel.settingsBtn, exact: true })
            .click();
          await page
            .getByRole("heading", { name: sel.globalNotifyHeading })
            .waitFor({ timeout: 10_000 });
          await auditLayoutAndA11y(page, `audit:${locale}:settings:${width}`, {
            expectedLocale: locale,
          });
          await page.keyboard.press("Escape");
          await page
            .getByRole("dialog", { name: sel.settingsBtn, exact: true })
            .waitFor({ state: "detached" });

          // 3. Account detail (active: main)
          await page.goto(`${appSrv.baseUrl}#/accounts/main`, {
            waitUntil: "networkidle",
          });
          await page
            .getByText("#21", { exact: true })
            .and(page.locator(":visible"))
            .first()
            .waitFor({ timeout: 10_000 });
          await auditLayoutAndA11y(
            page,
            `audit:${locale}:detail-main:${width}`,
            { expectedLocale: locale },
          );

          // 4. Account detail (paused: backup)
          await page.goto(`${appSrv.baseUrl}#/accounts/backup`, {
            waitUntil: "networkidle",
          });
          await page
            .getByText("AADSTS7000215")
            .and(page.locator(":visible"))
            .first()
            .waitFor({ timeout: 10_000 });
          await auditLayoutAndA11y(
            page,
            `audit:${locale}:detail-backup:${width}`,
            { expectedLocale: locale },
          );

          // 5. Add account
          await page.goto(`${appSrv.baseUrl}#/add`, {
            waitUntil: "networkidle",
          });
          await page
            .getByRole("button", { name: sel.addNextBtn })
            .waitFor({ timeout: 10_000 });
          await auditLayoutAndA11y(page, `audit:${locale}:add:${width}`, {
            expectedLocale: locale,
          });

          // 6. Login (401)
          await page.goto(`${authSrv.baseUrl}#/`, { waitUntil: "networkidle" });
          await page
            .getByRole("button", { name: sel.loginSubmit })
            .waitFor({ timeout: 10_000 });
          await auditLayoutAndA11y(page, `audit:${locale}:login:${width}`, {
            expectedLocale: locale,
          });

          if (pageErrors.length > 0) {
            throw new Error(
              `[audit:${locale}:${width}] Page errors: ${pageErrors.join("; ")}`,
            );
          }
          if (externalRequests.length > 0) {
            throw new Error(
              `[audit:${locale}:${width}] External requests: ${externalRequests.join(", ")}`,
            );
          }
        } finally {
          await context.close();
        }
      }
      console.log(`  OK: ${locale} audited at 320 / 375 / 768 / 1280 px (6 views)`);
    }
  } finally {
    await appSrv.close();
    await authSrv.close();
  }
}

async function runInteractiveChecks(browser) {
  console.log("Running interactive, keyboard, i18n, and edge-case checks...");

  // 1. Auth login + logout + localStorage persistence + 320px header with logout visible
  {
    const srv = await startAppServer({
      initialConfig: { unauthorized: true },
      validToken: "secret-test-token",
    });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "en-US",
      timezoneId: "Asia/Shanghai",
    });
    const page = await context.newPage();
    try {
      await page.goto(srv.baseUrl, { waitUntil: "networkidle" });
      await page.getByRole("heading", { name: "Admin token required" }).waitFor();

      // Language menu works on login page too
      await page.getByRole("button", { name: "Switch language" }).waitFor();

      // Wrong token shows error
      await page.getByLabel("Admin token").fill("wrong-token");
      await page.getByRole("button", { name: "Verify and sign in" }).click();
      await page.getByText("Incorrect admin token").waitFor();

      // Valid token logs in and stores in localStorage
      await page.getByLabel("Admin token").fill("secret-test-token");
      await page.getByRole("button", { name: "Verify and sign in" }).click();
      await page.getByRole("heading", { name: "Accounts" }).waitFor();

      const stored = await page.evaluate(() =>
        localStorage.getItem("ms365_e5_renew_admin_token"),
      );
      if (stored !== "secret-test-token") {
        throw new Error(`Expected token in localStorage, got ${stored}`);
      }

      // Check 320px header with ALL controls including Logout button visible & single-row
      await page.setViewportSize({ width: 320, height: 900 });
      await page
        .getByRole("button", { name: "Sign out" })
        .and(page.locator(":visible"))
        .first()
        .waitFor();
      await auditLayoutAndA11y(page, "auth-header-320", { expectedLocale: "en" });
      await page.setViewportSize({ width: 1280, height: 900 });

      // Logout button visible because auth_required is true
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.getByRole("heading", { name: "Admin token required" }).waitFor();
      const cleared = await page.evaluate(() =>
        localStorage.getItem("ms365_e5_renew_admin_token"),
      );
      if (cleared !== null) {
        throw new Error("Expected localStorage token to be cleared on logout");
      }
      console.log("  OK: Login, 320px auth header, localStorage persistence, and logout");
    } finally {
      await context.close();
      await srv.close();
    }
  }

  // 2. Browser language detection (unsaved) + explicit menu switch (live re-render + saved)
  {
    const srv = await startAppServer();
    const jaCtx = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "ja-JP",
      timezoneId: "Asia/Shanghai",
    });
    const frCtx = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "fr-FR",
      timezoneId: "Asia/Shanghai",
    });
    try {
      const page = await jaCtx.newPage();
      await page.goto(srv.baseUrl, { waitUntil: "networkidle" });
      await page.getByRole("heading", { name: "アカウント状態" }).waitFor();
      const detected = await page.evaluate((key) => ({
        lang: document.documentElement.lang,
        stored: localStorage.getItem(key),
      }), LOCALE_STORAGE_KEY);
      if (detected.lang !== "ja" || detected.stored !== null) {
        throw new Error(
          `Expected detected ja without saving to storage, got ${JSON.stringify(detected)}`,
        );
      }

      // Switch via language menu -> live re-render without reload and persists in localStorage
      await page.getByRole("button", { name: "言語を切り替え" }).click();
      await page
        .getByRole("menuitemradio", { name: LOCALE_NAMES["zh-TW"] })
        .click();
      await page.getByRole("heading", { name: "帳號狀態" }).waitFor();
      const switched = await page.evaluate((key) => ({
        lang: document.documentElement.lang,
        stored: localStorage.getItem(key),
      }), LOCALE_STORAGE_KEY);
      if (switched.lang !== "zh-TW" || switched.stored !== "zh-TW") {
        throw new Error(`Language switch failed: ${JSON.stringify(switched)}`);
      }

      // Reload keeps explicit saved choice over browser locale
      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("heading", { name: "帳號狀態" }).waitFor();

      // Unsupported browser locale falls back to en without saving
      const frPage = await frCtx.newPage();
      await frPage.goto(srv.baseUrl, { waitUntil: "networkidle" });
      await frPage.getByRole("heading", { name: "Accounts" }).waitFor();
      const fallback = await frPage.evaluate((key) => ({
        lang: document.documentElement.lang,
        stored: localStorage.getItem(key),
      }), LOCALE_STORAGE_KEY);
      if (fallback.lang !== "en" || fallback.stored !== null) {
        throw new Error(
          `Expected fallback en without saving, got ${JSON.stringify(fallback)}`,
        );
      }
      console.log("  OK: Browser locale detection, fallback, and language menu persistence");
    } finally {
      await jaCtx.close();
      await frCtx.close();
      await srv.close();
    }
  }

  // 3. Dialog focus trap, Escape close, pause/resume/run + 409 busy toast, non-blocking refresh error, sorting, endpoints, push locale, theme persistence
  {
    const srv = await startAppServer({ runDurationMs: 4000 });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "en-US",
      timezoneId: "Asia/Shanghai",
    });
    const page = await context.newPage();
    try {
      await page.goto(`${srv.baseUrl}#/accounts/main`, {
        waitUntil: "networkidle",
      });
      await page.getByRole("heading", { name: "main", exact: true }).waitFor();

      // Open pause dialog & verify keyboard focus trap + Escape close
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();

      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        // Base UI FloatingFocusManager wraps focus guards via requestAnimationFrame.
        await page.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        const inside = await page.evaluate(() => {
          const dlg = document.querySelector('[role="dialog"]');
          return Boolean(dlg && dlg.contains(document.activeElement));
        });
        if (!inside) {
          throw new Error(`Focus escaped pause dialog after ${i + 1} Tab presses`);
        }
      }
      await page.keyboard.press("Shift+Tab");
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      const insideAfterShiftTab = await page.evaluate(() => {
        const dlg = document.querySelector('[role="dialog"]');
        return Boolean(dlg && dlg.contains(document.activeElement));
      });
      if (!insideAfterShiftTab) {
        throw new Error("Focus escaped pause dialog after Shift+Tab");
      }

      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      console.log("  OK: Pause dialog traps Tab focus and closes on Escape");

      // Pause with reason (user free text preserved verbatim)
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await page.getByLabel("Pause reason").fill("Routine key rotation");
      await page.getByRole("button", { name: "Confirm pause" }).click();
      await page.getByText("Account paused: Routine key rotation").waitFor();
      await page.getByText("Manual pause, no auto-resume").waitFor();
      const runDisabledWhenPaused = await page
        .getByRole("button", { name: "Run now" })
        .isDisabled();
      if (!runDisabledWhenPaused) {
        throw new Error("Expected Run now to be disabled while paused");
      }

      // Resume account
      await page.getByRole("button", { name: "Resume", exact: true }).click();
      await page
        .getByText("Account paused: Routine key rotation")
        .waitFor({ state: "hidden" });
      await page.getByText('Resumed "main"').waitFor();

      // Run now -> becomes running -> button disabled
      await page.getByRole("button", { name: "Run now" }).click();
      await page.getByText('Triggered run for "main"').waitFor();
      await page.getByText("Running").first().waitFor();
      const runDisabledWhenRunning = await page
        .getByRole("button", { name: "Run now" })
        .isDisabled();
      if (!runDisabledWhenRunning) {
        throw new Error("Expected Run now to be disabled while running");
      }

      // Trigger a 409 busy response while a stale UI still thinks main is idle
      const srvBusy = await startAppServer({ runDurationMs: 10_000 });
      const busyCtx = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        locale: "en-US",
        timezoneId: "Asia/Shanghai",
      });
      const busyPage = await busyCtx.newPage();
      try {
        await busyPage.goto(srvBusy.baseUrl, { waitUntil: "networkidle" });
        await busyPage.getByRole("heading", { name: "Accounts" }).waitFor();
        // Start run server-side so UI button is still enabled before next poll
        await fetch(`${srvBusy.baseUrl}api/accounts/main/run`, { method: "POST" });
        await busyPage.getByRole("button", { name: "Run now" }).first().click();
        await busyPage.getByText("This account is currently running").waitFor();
      } finally {
        await busyCtx.close();
        await srvBusy.close();
      }
      console.log("  OK: Pause (with reason), Resume, Run now + 409 busy toast");

      // Endpoint stats tab sorting
      await page.getByRole("tab", { name: /Endpoint stats/ }).click();
      await page.getByRole("button", { name: /Avg latency/ }).first().click();
      const firstAvgRowEndpoint = await page
        .locator("tbody tr")
        .first()
        .locator("td")
        .first()
        .innerText();
      if (firstAvgRowEndpoint !== "#23") {
        throw new Error(
          `Expected slowest avg_ms endpoint first (#23), got ${firstAvgRowEndpoint}`,
        );
      }
      console.log("  OK: Endpoint stats sorting");

      // Non-blocking refresh error keeps data visible
      srv.controller.setConfig({ error: true });
      await page.getByRole("button", { name: "Refresh now" }).click();
      await page.getByText(/Refresh failed:/).waitFor();
      await page.getByRole("heading", { name: "main", exact: true }).waitFor();
      srv.controller.setConfig({ error: false });
      console.log("  OK: Failed refresh keeps last data visible with non-blocking notice");

      // Add-account walk-through: step 2 warns when the build uses the example catalog
      await page.goto(`${srv.baseUrl}#/add`);
      await page.getByRole("heading", { name: "Add account", level: 1 }).waitFor();
      await page.getByRole("button", { name: "Next: Sign-in mode" }).click();
      await page.getByRole("heading", { name: "2. Sign-in mode" }).waitFor();
      await page.getByText("This build uses the example endpoint catalog (7 endpoints)").waitFor();
      await auditLayoutAndA11y(page, "add-1280", { expectedLocale: "en" });
      console.log("  OK: Add-account walk-through with example-catalog notice + a11y");

      // Global push settings & push notification language selector in the dialog behind the gear icon
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      const settingsDialog = page.getByRole("dialog", { name: "Settings", exact: true });
      await settingsDialog.getByRole("heading", { name: "Global notifications" }).waitFor();
      await settingsDialog.getByRole("combobox", { name: "Notification language" }).click();
      await page.getByRole("option", { name: LOCALE_NAMES.ja }).click();
      // The language is saved as soon as it changes.
      await page.getByText("Saved global notification settings").waitFor();
      // Each channel is edited, tested and saved on its own.
      const telegramRow = settingsDialog.getByRole("region", { name: "Telegram" });
      await telegramRow.getByRole("button", { name: "Edit" }).click();
      await telegramRow.getByLabel("Chat ID").fill("-1001234567890");
      await telegramRow.getByRole("button", { name: "Send test" }).click();
      await page.getByText("Telegram: failed (HTTP 400: Bad Request: chat not found)").waitFor();
      await telegramRow.getByRole("button", { name: "Save" }).click();
      await telegramRow.getByText("Chat ID -1001234567890").waitFor();
      await auditLayoutAndA11y(page, "settings-1280", { expectedLocale: "en" });
      await page.keyboard.press("Escape");
      await settingsDialog.waitFor({ state: "detached" });
      console.log("  OK: Settings dialog, push language, per-channel test and save + a11y");

      // No account yet: the overview is the first-run walk-through
      srv.controller.setConfig({ empty: true });
      await page.goto(`${srv.baseUrl}#/`);
      await page.getByRole("button", { name: "Refresh now" }).click();
      await page
        .getByRole("heading", { name: "Get started: add your first account" })
        .waitFor();
      console.log("  OK: First-run walk-through on empty overview");

      // Theme toggle persistence in localStorage
      await page.getByRole("button", { name: "Switch appearance theme" }).click();
      await page.getByRole("menuitemradio", { name: "Dark" }).click();
      const savedTheme = await page.evaluate(() => ({
        stored: localStorage.getItem("ms365_e5_renew_theme"),
        mode: document.documentElement.dataset.mode,
      }));
      if (savedTheme.stored !== "dark" || savedTheme.mode !== "dark") {
        throw new Error(`Theme toggle failed: ${JSON.stringify(savedTheme)}`);
      }
      console.log("  OK: Theme toggle & localStorage persistence");
    } finally {
      await context.close();
      await srv.close();
    }
  }
}

async function main() {
  const outDir = parseOutDir();
  await mkdir(outDir, { recursive: true });

  const browser = await chromium.launch();
  try {
    await runInteractiveChecks(browser);
    await runLocaleAudit(browser);

    const viewSpecs = [
      {
        file: "sheet-overview.png",
        title: "Overview (#/) — Light & Dark × 1280 / 768 / 375 px",
        hash: "#/",
        readyText: "Accounts",
        unauthorized: false,
      },
      {
        file: "sheet-detail-main.png",
        title: "Account Detail: main (#/accounts/main) — Light & Dark × 1280 / 768 / 375 px",
        hash: "#/accounts/main",
        readyText: "#21",
        unauthorized: false,
      },
      {
        file: "sheet-detail-backup.png",
        title: "Account Detail: backup paused (#/accounts/backup) — Light & Dark × 1280 / 768 / 375 px",
        hash: "#/accounts/backup",
        readyText: "AADSTS7000215",
        unauthorized: false,
      },
      {
        file: "sheet-add.png",
        title: "Add Account (#/add) — Light & Dark × 1280 / 768 / 375 px",
        hash: "#/add",
        readyText: "Next: Sign-in mode",
        unauthorized: false,
      },
      {
        file: "sheet-settings.png",
        title: "Settings dialog (gear) — Light & Dark × 1280 / 768 / 375 px",
        hash: "#/",
        clickButton: "Settings",
        readyText: "Global notifications",
        unauthorized: false,
      },
      {
        file: "sheet-login.png",
        title: "Token Login (401) — Light & Dark × 1280 / 768 / 375 px",
        hash: "#/",
        readyText: "Verify and sign in",
        unauthorized: true,
      },
    ];

    for (const spec of viewSpecs) {
      const srv = await startAppServer({
        initialConfig: { unauthorized: spec.unauthorized },
      });
      try {
        const panels = [];
        for (const mode of ["light", "dark"]) {
          for (const width of [1280, 768, 375]) {
            const label = `${spec.file}:${mode}:${width}`;
            const png = await captureView(browser, {
              baseUrl: srv.baseUrl,
              hash: spec.hash,
              clickButton: spec.clickButton,
              mode,
              width,
              readyText: spec.readyText,
              label,
            });
            panels.push({ mode, width, png });
          }
        }
        await composeContactSheet(browser, {
          title: spec.title,
          panels,
          outPath: path.join(outDir, spec.file),
        });
      } finally {
        await srv.close();
      }
    }

    console.log("All screenshots and verification checks passed.");
  } finally {
    await browser.close();
  }
}

await main();
