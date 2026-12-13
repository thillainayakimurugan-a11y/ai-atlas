import { URL } from "url";
import net from "net";
import { getEnvStatus } from "@/lib/env";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "metadata.google.internal",
]);

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return (
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80")
    );
  }
  return false;
}

export function validatePublicHttpUrl(rawUrl: string): { valid: boolean; url?: URL; error?: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "Only http:// and https:// URLs are permitted." };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      isPrivateIp(hostname)
    ) {
      return {
        valid: false,
        error: "Access to local, private, or internal network addresses is blocked for security.",
      };
    }
    return { valid: true, url: parsed };
  } catch {
    return { valid: false, error: "Invalid URL format." };
  }
}

export type BrowserActionType = "inspect" | "extract_links" | "screenshot" | "click" | "fill";

export interface BrowserAutomationArgs {
  url: string;
  action: BrowserActionType;
  selector?: string;
  text?: string;
}

export interface BrowserAutomationResult {
  success: boolean;
  url: string;
  pageTitle?: string;
  textPreview?: string;
  links?: Array<{ text: string; href: string }>;
  screenshotDataUrl?: string;
  blockedReason?: string;
  error?: string;
}

const SENSITIVE_SELECTOR_PATTERN = /(password|passwd|passcode|pin|otp|cvv|card|secret|token|ssn)/i;

export function describePlannedBrowserAction(args: BrowserAutomationArgs): string {
  switch (args.action) {
    case "inspect":
      return `Open ${args.url} in a sandboxed headless browser and read the visible page title and text.`;
    case "extract_links":
      return `Open ${args.url} in a headless browser and extract visible hyperlinks.`;
    case "screenshot":
      return `Open ${args.url} in a headless browser and capture a viewport screenshot.`;
    case "click":
      return `Open ${args.url} and click element "${args.selector || "(missing selector)"}".`;
    case "fill":
      return `Open ${args.url} and enter text into element "${args.selector || "(missing selector)"}".`;
    default:
      return `Perform browser action on ${args.url}.`;
  }
}

async function launchPlaywrightBrowser() {
  const { chromium } = await import("playwright");
  const env = getEnvStatus();
  const launchOptions = {
    headless: env.playwrightHeadless,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  };

  try {
    return await chromium.launch(launchOptions);
  } catch {
    // Fallback to installed Edge or Chrome on Windows if Playwright's bundled Chromium isn't installed
    for (const channel of ["msedge", "chrome"] as const) {
      try {
        return await chromium.launch({ ...launchOptions, channel });
      } catch {
        // Try next channel
      }
    }
    throw new Error(
      "No compatible browser binary found for Playwright. Run `npx playwright install chromium` or install Microsoft Edge / Google Chrome."
    );
  }
}

export async function runPlaywrightBrowserAction(
  args: BrowserAutomationArgs
): Promise<BrowserAutomationResult> {
  const check = validatePublicHttpUrl(args.url);
  if (!check.valid || !check.url) {
    return {
      success: false,
      url: args.url,
      error: check.error || "Invalid URL.",
    };
  }

  if (
    (args.action === "click" || args.action === "fill") &&
    args.selector &&
    SENSITIVE_SELECTOR_PATTERN.test(args.selector)
  ) {
    return {
      success: false,
      url: check.url.toString(),
      blockedReason:
        "ATLAS AI does not interact with password, payment, OTP, or secret credential fields.",
    };
  }

  let browser: Awaited<ReturnType<typeof launchPlaywrightBrowser>> | null = null;
  try {
    browser = await launchPlaywrightBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent: "ATLAS-AI-Assistant/1.0 (+user-approved-automation)",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    await page.goto(check.url.toString(), { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForTimeout(800);

    // Detect anti-bot / CAPTCHA / login gates and stop cleanly without bypassing
    const pageContent = await page.content();
    const lowerContent = pageContent.toLowerCase();
    if (
      lowerContent.includes("g-recaptcha") ||
      lowerContent.includes("hcaptcha") ||
      lowerContent.includes("cf-turnstile") ||
      lowerContent.includes("verify you are human")
    ) {
      return {
        success: false,
        url: page.url(),
        pageTitle: await page.title(),
        blockedReason:
          "The target page presented a CAPTCHA or human verification gate. ATLAS AI stops cleanly and never bypasses anti-bot checks.",
      };
    }

    if (args.action === "click" && args.selector) {
      await page.locator(args.selector).first().click({ timeout: 5000 });
      await page.waitForTimeout(500);
    } else if (args.action === "fill" && args.selector) {
      const inputType = await page
        .locator(args.selector)
        .first()
        .getAttribute("type")
        .catch(() => null);
      if (inputType?.toLowerCase() === "password") {
        return {
          success: false,
          url: page.url(),
          blockedReason:
            "Blocked interaction with password input field for user credential security.",
        };
      }
      await page.locator(args.selector).first().fill(args.text ?? "", { timeout: 5000 });
    }

    const title = await page.title();
    const bodyText = await page.evaluate(() => {
      return document.body?.innerText?.replace(/\s+/g, " ").trim().slice(0, 3500) || "";
    });

    let links: Array<{ text: string; href: string }> | undefined;
    if (args.action === "extract_links") {
      links = await page.evaluate(() => {
        return Array.from(document.querySelectorAll("a[href]"))
          .slice(0, 25)
          .map((el) => ({
            text: (el.textContent || "").trim().slice(0, 120) || el.getAttribute("href") || "",
            href: (el as HTMLAnchorElement).href,
          }))
          .filter((item) => item.href.startsWith("http"));
      });
    }

    let screenshotDataUrl: string | undefined;
    if (args.action === "screenshot") {
      const buffer = await page.screenshot({ type: "jpeg", quality: 75 });
      screenshotDataUrl = `data:image/jpeg;base64,${buffer.toString("base64")}`;
    }

    await context.close();

    return {
      success: true,
      url: page.url(),
      pageTitle: title,
      textPreview: bodyText,
      links,
      screenshotDataUrl,
    };
  } catch (error: unknown) {
    return {
      success: false,
      url: check.url.toString(),
      error: error instanceof Error ? error.message : "Playwright browser action failed.",
    };
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }
}
