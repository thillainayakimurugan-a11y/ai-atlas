import crypto from "crypto";
import * as cheerio from "cheerio";
import { evaluate } from "mathjs";
import type { ToolExecutionRecord, ToolPermissions } from "@/types/atlas";
import { performLiveWebSearch } from "@/lib/services/search";
import {
  describePlannedBrowserAction,
  runPlaywrightBrowserAction,
  validatePublicHttpUrl,
  type BrowserActionType,
} from "@/lib/services/browser";
import { SearchHistory } from "@/models/SearchHistory";
import { ToolAuditLog } from "@/models/ToolAuditLog";

export interface ToolExecutionContext {
  userId?: string;
  conversationId?: string;
  permissions: ToolPermissions;
  approvedByUser?: boolean;
}

export async function extractWebpageContent(rawUrl: string): Promise<{
  success: boolean;
  url: string;
  title?: string;
  description?: string;
  headings?: string[];
  content?: string;
  error?: string;
}> {
  const urlCheck = validatePublicHttpUrl(rawUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    return { success: false, url: rawUrl, error: urlCheck.error || "Invalid URL." };
  }

  try {
    const response = await fetch(urlCheck.url.toString(), {
      headers: {
        "User-Agent": "ATLAS-AI-Reader/1.0",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!response.ok) {
      return {
        success: false,
        url: urlCheck.url.toString(),
        error: `Failed to fetch webpage (HTTP ${response.status}).`,
      };
    }

    const contentType = response.headers.get("content-type") || "";
    const rawBody = await response.text();
    const boundedBody = rawBody.slice(0, 350_000);

    if (contentType.includes("text/plain") || contentType.includes("application/json")) {
      return {
        success: true,
        url: urlCheck.url.toString(),
        title: urlCheck.url.hostname,
        content: boundedBody.slice(0, 6000),
      };
    }

    const $ = cheerio.load(boundedBody);
    $("script, style, noscript, svg, iframe").remove();

    const title = $("title").first().text().trim() || urlCheck.url.hostname;
    const description =
      $('meta[name="description"]').attr("content")?.trim() ||
      $('meta[property="og:description"]').attr("content")?.trim() ||
      "";
    const headings = $("h1, h2")
      .slice(0, 12)
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean);

    const text = $("main, article, body")
      .first()
      .text()
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 6000);

    return {
      success: true,
      url: urlCheck.url.toString(),
      title,
      description,
      headings,
      content: text,
    };
  } catch (error: unknown) {
    return {
      success: false,
      url: urlCheck.url.toString(),
      error: error instanceof Error ? error.message : "Failed to extract webpage.",
    };
  }
}

export function evaluateCalculator(expression: string): {
  success: boolean;
  expression: string;
  result?: string;
  error?: string;
} {
  const clean = expression.trim();
  if (!clean || clean.length > 300) {
    return { success: false, expression, error: "Invalid mathematical expression." };
  }
  try {
    const computed = evaluate(clean);
    return {
      success: true,
      expression: clean,
      result: typeof computed === "object" ? JSON.stringify(computed) : String(computed),
    };
  } catch (error: unknown) {
    return {
      success: false,
      expression: clean,
      error: error instanceof Error ? error.message : "Could not evaluate expression.",
    };
  }
}

export function getDateTimeUtility(timezone?: string): {
  iso: string;
  utc: string;
  timezone: string;
  formatted: string;
  unixSeconds: number;
} {
  const now = new Date();
  const tz = timezone?.trim() || "Asia/Kolkata";
  let formatted = now.toUTCString();
  let resolvedTz = tz;

  try {
    formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      dateStyle: "full",
      timeStyle: "long",
    }).format(now);
  } catch {
    resolvedTz = "UTC";
    formatted = now.toUTCString();
  }

  return {
    iso: now.toISOString(),
    utc: now.toUTCString(),
    timezone: resolvedTz,
    formatted,
    unixSeconds: Math.floor(now.getTime() / 1000),
  };
}

export function summarizeTextLocally(text: string, maxSentences = 5): {
  wordCount: number;
  charCount: number;
  keyPoints: string[];
} {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);

  return {
    wordCount: words.length,
    charCount: cleaned.length,
    keyPoints: sentences.slice(0, maxSentences),
  };
}

export function analyzeCodeSnippet(code: string, languageHint?: string): {
  lineCount: number;
  languageHint: string;
  findings: string[];
} {
  const lines = code.split(/\r?\n/);
  const findings: string[] = [];

  if (/\beval\s*\(/.test(code) || /new Function\s*\(/.test(code)) {
    findings.push("Potential security risk: dynamic code execution via eval() or new Function().");
  }
  if (/dangerouslySetInnerHTML|innerHTML\s*=/.test(code)) {
    findings.push("Potential XSS risk: direct HTML injection detected.");
  }
  if (/console\.log\s*\(/.test(code)) {
    findings.push("Debug statement found: console.log() calls present.");
  }
  if (/TODO|FIXME|HACK/.test(code)) {
    findings.push("Unresolved TODO/FIXME markers present in code.");
  }
  if (/(apiKey|secret|password|token)\s*[:=]\s*["'][^"']+["']/i.test(code)) {
    findings.push("Security warning: hardcoded credential or secret literal detected.");
  }
  if (findings.length === 0) {
    findings.push("No obvious static anti-patterns detected in quick scan.");
  }

  return {
    lineCount: lines.length,
    languageHint: languageHint || "auto",
    findings,
  };
}

async function logToolAudit(
  ctx: ToolExecutionContext,
  record: ToolExecutionRecord
): Promise<void> {
  if (!ctx.userId) return;
  try {
    await ToolAuditLog.create({
      userId: ctx.userId,
      conversationId: ctx.conversationId,
      toolName: record.toolName,
      action: record.title,
      args: record.args,
      status: record.status,
      resultSummary: record.summary || record.error,
    });
  } catch {
    // Non-fatal audit logging failure
  }
}

export async function executeAtlasTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionRecord> {
  const id = crypto.randomUUID();

  switch (toolName) {
    case "web_search": {
      if (!ctx.permissions.web_search) {
        return {
          id,
          toolName,
          title: "Live Web Search",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Web search tool is disabled in your settings.",
        };
      }
      const query = String(args.query || "").trim();
      const searchRes = await performLiveWebSearch(query, 5);
      if (ctx.userId && searchRes.configured && searchRes.results.length > 0) {
        await SearchHistory.create({
          userId: ctx.userId,
          conversationId: ctx.conversationId,
          query,
          provider: searchRes.provider,
          results: searchRes.results.map((r) => ({
            title: r.title,
            url: r.url,
            snippet: r.snippet,
          })),
        }).catch(() => undefined);
      }

      const record: ToolExecutionRecord = {
        id,
        toolName,
        title: `Web Search: "${query}"`,
        status: searchRes.error ? "failed" : "executed",
        requiresApproval: false,
        args: { query },
        output: searchRes,
        summary: searchRes.error
          ? searchRes.error
          : `Found ${searchRes.results.length} live results via ${searchRes.provider}.`,
        error: searchRes.error,
      };
      await logToolAudit(ctx, record);
      return record;
    }

    case "webpage_extract": {
      if (!ctx.permissions.webpage_extract) {
        return {
          id,
          toolName,
          title: "Extract Webpage",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Webpage extraction is disabled in your settings.",
        };
      }
      const url = String(args.url || "").trim();
      const extracted = await extractWebpageContent(url);
      const record: ToolExecutionRecord = {
        id,
        toolName,
        title: `Extract Webpage: ${url}`,
        status: extracted.success ? "executed" : "failed",
        requiresApproval: false,
        args: { url },
        output: extracted,
        summary: extracted.success
          ? `Extracted "${extracted.title}" (${extracted.content?.length || 0} chars)`
          : extracted.error,
        error: extracted.error,
      };
      await logToolAudit(ctx, record);
      return record;
    }

    case "open_website": {
      if (!ctx.permissions.open_website) {
        return {
          id,
          toolName,
          title: "Open Website",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Opening websites is disabled in your settings.",
        };
      }
      const url = String(args.url || "").trim();
      const valid = validatePublicHttpUrl(url);
      if (!valid.valid || !valid.url) {
        return {
          id,
          toolName,
          title: "Open Website",
          status: "failed",
          requiresApproval: false,
          args: { url },
          error: valid.error,
        };
      }

      const record: ToolExecutionRecord = {
        id,
        toolName,
        title: `Open Website: ${valid.url.hostname}`,
        status: "executed",
        requiresApproval: false,
        args: { url: valid.url.toString() },
        output: { openUrl: valid.url.toString(), hostname: valid.url.hostname },
        summary: `Prepared clickable link to open ${valid.url.toString()}`,
      };
      await logToolAudit(ctx, record);
      return record;
    }

    case "calculator": {
      if (!ctx.permissions.calculator) {
        return {
          id,
          toolName,
          title: "Calculator",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Calculator tool is disabled in your settings.",
        };
      }
      const expr = String(args.expression || "");
      const calc = evaluateCalculator(expr);
      const record: ToolExecutionRecord = {
        id,
        toolName,
        title: `Calculate: ${expr}`,
        status: calc.success ? "executed" : "failed",
        requiresApproval: false,
        args: { expression: expr },
        output: calc,
        summary: calc.success ? `${expr} = ${calc.result}` : calc.error,
        error: calc.error,
      };
      await logToolAudit(ctx, record);
      return record;
    }

    case "datetime": {
      if (!ctx.permissions.datetime) {
        return {
          id,
          toolName,
          title: "Date & Time",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Date & time utility is disabled in your settings.",
        };
      }
      const dt = getDateTimeUtility(typeof args.timezone === "string" ? args.timezone : undefined);
      const record: ToolExecutionRecord = {
        id,
        toolName,
        title: `Date & Time (${dt.timezone})`,
        status: "executed",
        requiresApproval: false,
        args,
        output: dt,
        summary: dt.formatted,
      };
      await logToolAudit(ctx, record);
      return record;
    }

    case "text_summarize": {
      if (!ctx.permissions.text_summarize) {
        return {
          id,
          toolName,
          title: "Text Summarizer",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Text summarization is disabled in your settings.",
        };
      }
      const text = String(args.text || "");
      const summary = summarizeTextLocally(text);
      const record: ToolExecutionRecord = {
        id,
        toolName,
        title: "Text Analysis & Key Points",
        status: "executed",
        requiresApproval: false,
        args: { charCount: text.length },
        output: summary,
        summary: `Analyzed ${summary.wordCount} words (${summary.keyPoints.length} key sentences extracted).`,
      };
      await logToolAudit(ctx, record);
      return record;
    }

    case "code_analysis": {
      if (!ctx.permissions.code_analysis) {
        return {
          id,
          toolName,
          title: "Code Analyzer",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Code analysis is disabled in your settings.",
        };
      }
      const code = String(args.code || "");
      const lang = typeof args.language === "string" ? args.language : undefined;
      const analysis = analyzeCodeSnippet(code, lang);
      const record: ToolExecutionRecord = {
        id,
        toolName,
        title: `Code Analysis (${analysis.lineCount} lines)`,
        status: "executed",
        requiresApproval: false,
        args: { lineCount: analysis.lineCount, language: analysis.languageHint },
        output: analysis,
        summary: analysis.findings.join(" "),
      };
      await logToolAudit(ctx, record);
      return record;
    }

    case "browser_automation": {
      const mode = ctx.permissions.browser_automation;
      if (mode === "disabled") {
        return {
          id,
          toolName,
          title: "Browser Automation",
          status: "rejected",
          requiresApproval: false,
          args,
          error: "Browser automation is disabled in your settings.",
        };
      }

      const browserArgs = {
        url: String(args.url || ""),
        action: (String(args.action || "inspect") as BrowserActionType),
        selector: typeof args.selector === "string" ? args.selector : undefined,
        text: typeof args.text === "string" ? args.text : undefined,
      };
      const plannedAction = describePlannedBrowserAction(browserArgs);
      const isInteractive = browserArgs.action === "click" || browserArgs.action === "fill";
      const needsApproval = mode === "always_ask" || isInteractive;

      if (needsApproval && !ctx.approvedByUser) {
        const pendingRecord: ToolExecutionRecord = {
          id,
          toolName,
          title: `Browser Automation (${browserArgs.action})`,
          status: "pending_approval",
          requiresApproval: true,
          args: browserArgs,
          output: { plannedAction },
          summary: plannedAction,
        };
        await logToolAudit(ctx, pendingRecord);
        return pendingRecord;
      }

      const result = await runPlaywrightBrowserAction(browserArgs);
      const executedRecord: ToolExecutionRecord = {
        id,
        toolName,
        title: `Browser Automation (${browserArgs.action})`,
        status: result.success ? "executed" : "failed",
        requiresApproval: needsApproval,
        args: browserArgs,
        output: result,
        summary: result.success
          ? `Completed ${browserArgs.action} on "${result.pageTitle || result.url}".`
          : result.blockedReason || result.error,
        error: result.blockedReason || result.error,
      };
      await logToolAudit(ctx, executedRecord);
      return executedRecord;
    }

    default:
      return {
        id,
        toolName,
        title: toolName,
        status: "failed",
        requiresApproval: false,
        args,
        error: `Unknown tool: ${toolName}`,
      };
  }
}
