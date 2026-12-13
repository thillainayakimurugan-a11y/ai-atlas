import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth";
import { tryConnectToDatabase } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { performLiveWebSearch } from "@/lib/services/search";
import { SearchHistory } from "@/models/SearchHistory";

const searchBodySchema = z.object({
  query: z.string().trim().min(1).max(300),
  conversationId: z.string().optional(),
});

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json({ history: [] });
  }

  const history = await SearchHistory.find({ userId: user.id })
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  return NextResponse.json({
    history: history.map((item) => ({
      id: item._id.toString(),
      query: item.query,
      provider: item.provider,
      results: item.results,
      createdAt: item.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rate = checkRateLimit(`search:${user.id}`, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Search rate limit reached. Try again in ${rate.resetInSeconds}s.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = searchBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid search query." }, { status: 400 });
  }

  const searchRes = await performLiveWebSearch(parsed.data.query, 6);

  if (
    searchRes.configured &&
    searchRes.results.length > 0 &&
    (await tryConnectToDatabase())
  ) {
    await SearchHistory.create({
      userId: user.id,
      conversationId: parsed.data.conversationId,
      query: parsed.data.query,
      provider: searchRes.provider,
      results: searchRes.results.map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.snippet,
      })),
    });
  }

  return NextResponse.json(searchRes);
}

export async function DELETE() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (await tryConnectToDatabase()) {
    await SearchHistory.deleteMany({ userId: user.id });
  }
  return NextResponse.json({ ok: true });
}
