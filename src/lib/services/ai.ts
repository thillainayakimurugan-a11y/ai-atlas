import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import { getEnvStatus } from "@/lib/env";
import { getLanguageInstruction } from "@/lib/language";
import { executeAtlasTool, type ToolExecutionContext } from "@/lib/services/tools";
import type { Citation, SupportedLanguage, ToolExecutionRecord } from "@/types/atlas";

export interface ConversationTurnInput {
  role: "user" | "assistant";
  content: string;
}

export interface AIChatRequest {
  userMessage: string;
  history: ConversationTurnInput[];
  memories: string[];
  attachmentsText?: string;
  language: SupportedLanguage;
  forceWebSearch?: boolean;
  toolContext: ToolExecutionContext;
}

export interface AIChatResponse {
  reply: string;
  provider: "gemini" | "openai" | "none";
  model: string;
  citations: Citation[];
  toolCalls: ToolExecutionRecord[];
  error?: string;
}

const ATLAS_SYSTEM_CORE = `You are ATLAS (Adaptive Tactical Learning & Assistance System), a refined, intelligent, JARVIS-inspired personal AI companion.

Core Principles:
1. Be thoughtful, articulate, accurate, and genuinely helpful across programming, education, mathematics, technology, writing, and everyday questions.
2. Explain complex topics clearly and step-by-step when helpful.
3. Maintain full conversational context from prior messages and user memories.
4. TRUTH & GROUNDING:
   - Never fabricate facts, URLs, search results, or tool outputs.
   - If live web search returned results, clearly distinguish web-verified facts (citing their title/URL) from your general AI knowledge.
   - If web search is unavailable or unconfigured, state honestly that you cannot browse live internet data right now instead of pretending you searched.
   - If you are uncertain about something, say so plainly and ask clarifying questions when needed.
5. TOOL PERMISSIONS & SAFETY:
   - Use tools when they genuinely help (live web search for current events/facts, calculator for exact math, webpage_extract for reading a URL, datetime for current time/date, browser_automation only when interactive browser inspection/action is needed).
   - If browser_automation returns status "pending_approval", explain clearly to the user what browser action is queued and wait for their explicit approval in the UI.`;

function buildSystemPrompt(req: AIChatRequest): string {
  const parts = [ATLAS_SYSTEM_CORE, `\nLanguage Directive: ${getLanguageInstruction(req.language)}`];

  if (req.memories.length > 0) {
    parts.push(
      `\nUser Saved Memories (treat as reliable personal context):\n${req.memories
        .map((m) => `- ${m}`)
        .join("\n")}`
    );
  }

  if (req.attachmentsText) {
    parts.push(`\nAttached Document Context:\n${req.attachmentsText.slice(0, 24000)}`);
  }

  if (req.forceWebSearch) {
    parts.push(
      "\nThe user explicitly enabled Live Web Search for this turn. Call `web_search` before answering if live web data is needed."
    );
  }

  return parts.join("\n");
}

const GEMINI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "web_search",
    description:
      "Search the live internet for current news, real-time facts, documentation, prices, or recent events.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Focused search query." },
      },
      required: ["query"],
    },
  },
  {
    name: "webpage_extract",
    description: "Fetch and extract readable text, title, and headings from a specific public URL.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: "Full https:// or http:// URL." },
      },
      required: ["url"],
    },
  },
  {
    name: "open_website",
    description: "Provide a safe clickable button to open a specific public website URL for the user.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: "Public http:// or https:// URL." },
      },
      required: ["url"],
    },
  },
  {
    name: "calculator",
    description: "Evaluate mathematical expressions, algebra, trigonometry, or unit conversions accurately.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        expression: { type: Type.STRING, description: "Math expression such as 'sqrt(144) + 18 * 4'." },
      },
      required: ["expression"],
    },
  },
  {
    name: "datetime",
    description: "Get the exact current date, time, and timezone formatting.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        timezone: { type: Type.STRING, description: "IANA timezone e.g. Asia/Kolkata or UTC." },
      },
    },
  },
  {
    name: "browser_automation",
    description:
      "Request a user-approved Playwright browser action on a public URL (inspect page, extract links, screenshot, click, or fill). Never bypasses login or CAPTCHA.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: "Public URL to open." },
        action: {
          type: Type.STRING,
          description: "One of: inspect, extract_links, screenshot, click, fill",
        },
        selector: { type: Type.STRING, description: "CSS selector for click or fill." },
        text: { type: Type.STRING, description: "Text to fill when action is fill." },
      },
      required: ["url", "action"],
    },
  },
];

function extractCitationsFromTools(toolCalls: ToolExecutionRecord[]): Citation[] {
  const citations: Citation[] = [];
  const seenUrls = new Set<string>();

  for (const call of toolCalls) {
    if (call.status !== "executed" || !call.output) continue;
    if (call.toolName === "web_search") {
      const out = call.output as {
        results?: Array<{ title: string; url: string; snippet: string }>;
      };
      for (const item of out.results || []) {
        if (!seenUrls.has(item.url)) {
          seenUrls.add(item.url);
          citations.push({
            title: item.title,
            url: item.url,
            snippet: item.snippet,
            sourceType: "web_verified",
          });
        }
      }
    } else if (call.toolName === "webpage_extract") {
      const out = call.output as { url?: string; title?: string; description?: string };
      if (out.url && !seenUrls.has(out.url)) {
        seenUrls.add(out.url);
        citations.push({
          title: out.title || out.url,
          url: out.url,
          snippet: out.description || "Extracted webpage content",
          sourceType: "webpage_extracted",
        });
      }
    }
  }

  return citations;
}

async function runGeminiProvider(req: AIChatRequest, overrideModel?: string): Promise<AIChatResponse> {
  const env = getEnvStatus();
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  const model = overrideModel || env.geminiModel;
  const ai = new GoogleGenAI({ apiKey });

  const contents: Content[] = req.history.slice(-14).map((turn) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [{ text: turn.content }],
  }));
  contents.push({
    role: "user",
    parts: [{ text: req.userMessage }],
  });

  const executedTools: ToolExecutionRecord[] = [];
  const systemInstruction = buildSystemPrompt(req);

  for (let round = 0; round < 4; round += 1) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: GEMINI_TOOL_DECLARATIONS }],
        temperature: 0.6,
      },
    });

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const text = response.text?.trim();
      return {
        reply:
          text ||
          "I processed your request, though no text response was generated. Could you rephrase or clarify?",
        provider: "gemini",
        model,
        citations: extractCitationsFromTools(executedTools),
        toolCalls: executedTools,
      };
    }

    const modelParts: Part[] = functionCalls.map((fc) => ({
      functionCall: { name: fc.name, args: fc.args },
    }));
    contents.push({ role: "model", parts: modelParts });

    const responseParts: Part[] = [];
    for (const fc of functionCalls) {
      const toolName = fc.name || "unknown";
      const toolArgs = (fc.args || {}) as Record<string, unknown>;
      const record = await executeAtlasTool(toolName, toolArgs, req.toolContext);
      executedTools.push(record);

      responseParts.push({
        functionResponse: {
          name: toolName,
          response: {
            status: record.status,
            summary: record.summary,
            output: record.output ?? null,
            error: record.error ?? null,
          },
        },
      });
    }
    contents.push({ role: "user", parts: responseParts });
  }

  return {
    reply: "I completed the tool steps. Let me know if you would like me to continue.",
    provider: "gemini",
    model,
    citations: extractCitationsFromTools(executedTools),
    toolCalls: executedTools,
  };
}

async function runOpenAIProvider(req: AIChatRequest): Promise<AIChatResponse> {
  const env = getEnvStatus();
  const apiKey = process.env.OPENAI_API_KEY!.trim();
  const model = env.openaiTextModel;

  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: buildSystemPrompt(req) },
    ...req.history.slice(-14).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: req.userMessage },
  ];

  const openAiTools = GEMINI_TOOL_DECLARATIONS.map((decl) => ({
    type: "function",
    function: {
      name: decl.name,
      description: decl.description,
      parameters: {
        type: "object",
        properties: decl.parameters?.properties || {},
        required: decl.parameters?.required || [],
      },
    },
  }));

  const executedTools: ToolExecutionRecord[] = [];

  for (let round = 0; round < 4; round += 1) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        tools: openAiTools,
        temperature: 0.6,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${errBody.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          role: string;
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function: { name: string; arguments: string };
          }>;
        };
      }>;
    };

    const assistantMsg = data.choices?.[0]?.message;
    if (!assistantMsg) {
      throw new Error("OpenAI returned an empty response.");
    }

    const toolCalls = assistantMsg.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      return {
        reply: assistantMsg.content?.trim() || "No response generated.",
        provider: "openai",
        model,
        citations: extractCitationsFromTools(executedTools),
        toolCalls: executedTools,
      };
    }

    messages.push(assistantMsg);

    for (const tc of toolCalls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || "{}");
      } catch {
        parsedArgs = {};
      }
      const record = await executeAtlasTool(tc.function.name, parsedArgs, req.toolContext);
      executedTools.push(record);

      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify({
          status: record.status,
          summary: record.summary,
          output: record.output ?? null,
          error: record.error ?? null,
        }),
      });
    }
  }

  return {
    reply: "I completed the tool steps. How would you like to proceed?",
    provider: "openai",
    model,
    citations: extractCitationsFromTools(executedTools),
    toolCalls: executedTools,
  };
}

export async function generateAtlasResponse(req: AIChatRequest): Promise<AIChatResponse> {
  const env = getEnvStatus();

  const preferGemini =
    (env.defaultProvider === "gemini" && env.geminiConfigured) ||
    (env.defaultProvider === "auto" && env.geminiConfigured);

  const preferOpenAI =
    (env.defaultProvider === "openai" && env.openaiConfigured) ||
    (env.defaultProvider === "auto" && !env.geminiConfigured && env.openaiConfigured);

  if (preferGemini) {
    try {
      return await runGeminiProvider(req);
    } catch (geminiError: unknown) {
      const errMsg =
        geminiError instanceof Error ? geminiError.message : "Gemini request failed.";
      if (
        (errMsg.includes("404") || errMsg.includes("NOT_FOUND")) &&
        env.geminiModel !== "gemini-3.5-flash-lite"
      ) {
        try {
          return await runGeminiProvider(req, "gemini-3.5-flash-lite");
        } catch {
          // Fall through to OpenAI or error reporting
        }
      }
      if (env.openaiConfigured) {
        try {
          return await runOpenAIProvider(req);
        } catch {
          // Return original Gemini error clearly
        }
      }
      return {
        reply: `I encountered an error communicating with Gemini AI: ${errMsg}`,
        provider: "gemini",
        model: env.geminiModel,
        citations: [],
        toolCalls: [],
        error: errMsg,
      };
    }
  }

  if (preferOpenAI) {
    try {
      return await runOpenAIProvider(req);
    } catch (openAiError: unknown) {
      const errMsg =
        openAiError instanceof Error ? openAiError.message : "OpenAI request failed.";
      return {
        reply: `I encountered an error communicating with OpenAI: ${errMsg}`,
        provider: "openai",
        model: env.openaiTextModel,
        citations: [],
        toolCalls: [],
        error: errMsg,
      };
    }
  }

  return {
    reply:
      "No AI provider key is configured yet. Please add `GEMINI_API_KEY` (recommended) or `OPENAI_API_KEY` in `.env` or `.env.local` and restart the server to enable live AI responses. Built-in utilities like Calculator, Date & Time, and Settings remain available.",
    provider: "none",
    model: "unconfigured",
    citations: [],
    toolCalls: [],
    error: "AI provider API key not configured.",
  };
}
