import { getEnvStatus } from "@/lib/env";

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  score?: number;
}

export interface WebSearchResponse {
  configured: boolean;
  provider: "tavily" | "serper" | "none";
  query: string;
  answerSummary?: string;
  results: WebSearchResultItem[];
  error?: string;
}

export async function performLiveWebSearch(
  query: string,
  maxResults = 5
): Promise<WebSearchResponse> {
  const env = getEnvStatus();
  const cleanQuery = query.trim();

  if (!cleanQuery) {
    return {
      configured: env.tavilyConfigured || env.serperConfigured,
      provider: env.tavilyConfigured ? "tavily" : env.serperConfigured ? "serper" : "none",
      query: cleanQuery,
      results: [],
      error: "Search query cannot be empty.",
    };
  }

  if (env.tavilyConfigured) {
    try {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          api_key: process.env.TAVILY_API_KEY!.trim(),
          query: cleanQuery,
          search_depth: "basic",
          include_answer: true,
          max_results: Math.min(Math.max(maxResults, 1), 8),
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (!response.ok) {
        const text = await response.text();
        return {
          configured: true,
          provider: "tavily",
          query: cleanQuery,
          results: [],
          error: `Tavily search failed (${response.status}): ${text.slice(0, 200)}`,
        };
      }

      const data = (await response.json()) as {
        answer?: string;
        results?: Array<{ title?: string; url?: string; content?: string; score?: number }>;
      };

      const results: WebSearchResultItem[] = (data.results || [])
        .filter((r) => r.url && r.title)
        .map((r) => ({
          title: r.title!.trim(),
          url: r.url!.trim(),
          snippet: (r.content || "").trim().slice(0, 500),
          score: r.score,
        }));

      return {
        configured: true,
        provider: "tavily",
        query: cleanQuery,
        answerSummary: data.answer,
        results,
      };
    } catch (error: unknown) {
      return {
        configured: true,
        provider: "tavily",
        query: cleanQuery,
        results: [],
        error: error instanceof Error ? error.message : "Tavily search request failed.",
      };
    }
  }

  if (env.serperConfigured) {
    try {
      const response = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": process.env.SERPER_API_KEY!.trim(),
        },
        body: JSON.stringify({
          q: cleanQuery,
          num: Math.min(Math.max(maxResults, 1), 8),
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (!response.ok) {
        const text = await response.text();
        return {
          configured: true,
          provider: "serper",
          query: cleanQuery,
          results: [],
          error: `Serper search failed (${response.status}): ${text.slice(0, 200)}`,
        };
      }

      const data = (await response.json()) as {
        answerBox?: { answer?: string; snippet?: string };
        organic?: Array<{ title?: string; link?: string; snippet?: string }>;
      };

      const results: WebSearchResultItem[] = (data.organic || [])
        .filter((r) => r.link && r.title)
        .map((r) => ({
          title: r.title!.trim(),
          url: r.link!.trim(),
          snippet: (r.snippet || "").trim().slice(0, 500),
        }));

      return {
        configured: true,
        provider: "serper",
        query: cleanQuery,
        answerSummary: data.answerBox?.answer || data.answerBox?.snippet,
        results,
      };
    } catch (error: unknown) {
      return {
        configured: true,
        provider: "serper",
        query: cleanQuery,
        results: [],
        error: error instanceof Error ? error.message : "Serper search request failed.",
      };
    }
  }

  return {
    configured: false,
    provider: "none",
    query: cleanQuery,
    results: [],
    error:
      "Live web search is not configured. Add TAVILY_API_KEY or SERPER_API_KEY to .env.local to enable real internet search.",
  };
}
