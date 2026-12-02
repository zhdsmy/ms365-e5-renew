import { access, mkdir, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { LOCALES, LOCALE_STORAGE_KEY } from "../src/i18n/locales.ts";
import { startAppServer } from "./appServer.mjs";

const WEB_DIR = path.resolve(import.meta.dirname, "..");
const REPO_DIR = path.resolve(WEB_DIR, "..");
const DEFAULT_OUT_DIR = path.join(REPO_DIR, "docs", "screenshots");
const DEFAULT_LOCALES = ["en", "zh-CN"];
const THEME_STORAGE_KEY = "ms365_e5_renew_theme";

const BROWSER_LOCALES = {
  en: "en-US",
  "zh-CN": "zh-CN",
  "zh-TW": "zh-TW",
  ja: "ja-JP",
};

const LOCALE_LABELS = {
  en: {
    accountsHeading: "Accounts",
    settingsBtn: "Settings",
    globalNotifyHeading: "Global notifications",
    addNextBtn: "Next: Sign-in mode",
  },
  "zh-CN": {
    accountsHeading: "账号状态",
    settingsBtn: "设置",
    globalNotifyHeading: "全局推送",
    addNextBtn: "下一步：选择登录方式",
  },
  "zh-TW": {
    accountsHeading: "帳號狀態",
    settingsBtn: "設定",
    globalNotifyHeading: "全域通知",
    addNextBtn: "下一步：選擇登入方式",
  },
  ja: {
    accountsHeading: "アカウント状態",
    settingsBtn: "設定",
    globalNotifyHeading: "グローバル通知",
    addNextBtn: "次へ：認証方式を選択",
  },
};

function parseArgs(argv) {
  let outDir = DEFAULT_OUT_DIR;
  let locales = DEFAULT_LOCALES;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--locales") {
      const val = argv[i + 1];
      if (!val) {
        throw new Error("--locales requires a comma-separated list or 'all'");
      }
      i += 1;
      locales =
        val === "all"
          ? [...LOCALES]
          : val
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
    } else if (arg === "--out") {
      const val = argv[i + 1];
      if (!val) {
        throw new Error("--out requires a directory path");
      }
      i += 1;
      outDir = path.resolve(val);
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        `Usage: node scripts/readme-shots.mjs [--locales en,zh-CN|all] [--out dir]\n` +
          `Supported locales: ${LOCALES.join(", ")}`,
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (locales.length === 0) {
    throw new Error("At least one locale must be selected");
  }
  const unique = [...new Set(locales)];
  for (const loc of unique) {
    if (!LOCALES.includes(loc)) {
      throw new Error(
        `Unsupported locale "${loc}". Supported: ${LOCALES.join(", ")}`,
      );
    }
  }

  return { outDir, locales: unique };
}

async function ensureBuiltDist() {
  const indexHtml = path.join(WEB_DIR, "dist", "index.html");
  try {
    await access(indexHtml);
  } catch {
    throw new Error(
      `Missing ${indexHtml}. Run "npm run build" in web/ before capturing README screenshots.`,
    );
  }
}

async function cleanLocaleDir(dir) {
  await mkdir(dir, { recursive: true });
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith(".png")) {
      await unlink(path.join(dir, entry.name));
    }
  }
}

async function apiPut(baseUrl, apiPath, body) {
  const res = await fetch(`${baseUrl}${apiPath.replace(/^\//, "")}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Mock API PUT ${apiPath} failed with HTTP ${res.status}`);
  }
}

function buildViews(locale) {
  const labels = LOCALE_LABELS[locale];
  return [
    {
      name: "overview",
      hash: "#/",
      mode: "light",
      viewport: { width: 1280, height: 760 },
      scale: 2,
      async waitReady(page) {
        await page
          .getByRole("heading", { name: labels.accountsHeading })
          .waitFor({ timeout: 10_000 });
      },
    },
    {
      name: "overview-dark",
      hash: "#/",
      mode: "dark",
      viewport: { width: 1280, height: 760 },
      scale: 2,
      async waitReady(page) {
        await page
          .getByRole("heading", { name: labels.accountsHeading })
          .waitFor({ timeout: 10_000 });
      },
    },
    {
      name: "account",
      hash: "#/accounts/main",
      mode: "light",
      viewport: { width: 1280, height: 880 },
      scale: 2,
      async waitReady(page) {
        await page
          .getByText("#21", { exact: true })
          .and(page.locator(":visible"))
          .first()
          .waitFor({ timeout: 10_000 });
      },
    },
    {
      name: "add-account",
      hash: "#/add",
      mode: "light",
      viewport: { width: 1280, height: 760 },
      scale: 2,
      async waitReady(page) {
        await page
          .getByRole("button", { name: labels.addNextBtn })
          .waitFor({ timeout: 10_000 });
      },
    },
    {
      name: "settings",
      hash: "#/",
      mode: "light",
      viewport: { width: 1080, height: 960 },
      scale: 2,
      async prepare(baseUrl) {
        // Align notification push language with the screenshot locale.
        await apiPut(baseUrl, "/api/notify", { locale });
      },
      async waitReady(page) {
        await page
          .getByRole("heading", { name: labels.accountsHeading })
          .waitFor({ timeout: 10_000 });
        await page
          .getByRole("button", { name: labels.settingsBtn, exact: true })
          .click();
        await page
          .getByRole("heading", { name: labels.globalNotifyHeading })
          .waitFor({ timeout: 10_000 });
        // Move pointer off the trigger so no tooltip lingers behind/over the modal.
        await page.mouse.move(0, 0);
      },
    },
    {
      name: "overview-mobile",
      hash: "#/",
      mode: "light",
      viewport: { width: 390, height: 900 },
      scale: 2,
      async waitReady(page) {
        await page
          .getByRole("heading", { name: labels.accountsHeading })
          .waitFor({ timeout: 10_000 });
      },
    },
  ];
}

async function captureOne(browser, srv, locale, view, outPath) {
  srv.controller.reset();
  if (view.prepare) {
    await view.prepare(srv.baseUrl);
  }

  const context = await browser.newContext({
    viewport: view.viewport,
    deviceScaleFactor: view.scale,
    colorScheme: view.mode,
    reducedMotion: "reduce",
    locale: BROWSER_LOCALES[locale] ?? "en-US",
    timezoneId: "Asia/Shanghai",
  });
  await context.addInitScript(
    ([localeKey, localeVal, themeKey, themeVal]) => {
      localStorage.setItem(localeKey, localeVal);
      localStorage.setItem(themeKey, themeVal);
    },
    [LOCALE_STORAGE_KEY, locale, THEME_STORAGE_KEY, view.mode],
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
    await page.goto(`${srv.baseUrl}${view.hash}`, { waitUntil: "networkidle" });
    await view.waitReady(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);

    const check = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      mode: document.documentElement.dataset.mode,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));

    const label = `${locale}/${view.name}`;
    if (check.lang !== locale) {
      throw new Error(
        `[${label}] Expected <html lang="${locale}">, got "${check.lang}"`,
      );
    }
    if (check.mode !== view.mode) {
      throw new Error(
        `[${label}] Expected data-mode="${view.mode}", got "${check.mode}"`,
      );
    }
    if (check.scrollWidth > check.innerWidth + 1) {
      throw new Error(
        `[${label}] Horizontal overflow: scrollWidth=${check.scrollWidth} > innerWidth=${check.innerWidth}`,
      );
    }
    if (pageErrors.length > 0) {
      throw new Error(`[${label}] Page errors: ${pageErrors.join("; ")}`);
    }
    if (externalRequests.length > 0) {
      throw new Error(
        `[${label}] External requests: ${externalRequests.join(", ")}`,
      );
    }

    await page.screenshot({
      path: outPath,
      fullPage: false,
      animations: "disabled",
    });

    const info = await stat(outPath);
    return info.size;
  } finally {
    await context.close();
  }
}

async function main() {
  const { outDir, locales } = parseArgs(process.argv.slice(2));
  await ensureBuiltDist();

  const srv = await startAppServer();
  const browser = await chromium.launch();
  let totalBytes = 0;

  try {
    for (const locale of locales) {
      const localeDir = path.join(outDir, locale);
      await cleanLocaleDir(localeDir);
      const views = buildViews(locale);

      for (const view of views) {
        const outPath = path.join(localeDir, `${view.name}.png`);
        const bytes = await captureOne(browser, srv, locale, view, outPath);
        totalBytes += bytes;
        console.log(
          `Saved ${path.relative(REPO_DIR, outPath)} (${view.viewport.width}x${view.viewport.height}@${view.scale}x, ${(bytes / 1024).toFixed(1)} KB)`,
        );
      }
    }
    console.log(
      `Captured ${locales.length} locale(s), total ${(totalBytes / 1024).toFixed(1)} KB.`,
    );
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
