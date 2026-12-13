# ATLAS AI — JARVIS-Inspired Personal AI Assistant

ATLAS AI is a full-stack, JARVIS-inspired personal AI assistant built with **Next.js App Router**, **React 19**, **TypeScript**, **Tailwind CSS**, **Three.js / React Three Fiber**, **MongoDB Atlas (Mongoose)**, **Google Gemini (`@google/genai`)**, optional **OpenAI Realtime Voice**, **Tavily / Serper Live Web Search**, and **permission-controlled Playwright browser automation**.

---

## Key Features

- **Futuristic 3D Holographic Core (`AtlasOrbCanvas`)**: Animated Three.js/R3F orb with distinct states (`idle`, `listening`, `thinking`, `speaking`, `searching`, `executing_tool`) and real-time microphone audio pulse.
- **JARVIS Voice Assistant**:
  - Hands-free speech-to-text & text-to-speech via browser Web Speech API + Web Audio API microphone metering.
  - Natural interruption (barge-in), Mute, and Stop Speaking controls.
  - Supports **English**, **Tamil (`தமிழ்`)**, **Hindi (`हिन्दी`)**, and **Tanglish** with automatic language detection.
  - Male/female voice selection, speech speed (`0.6x–1.8x`), volume control, and microphone permission checks.
  - Optional **OpenAI Realtime API** WebRTC voice mode (via ephemeral server-minted tokens).
- **Provider-Independent AI Engine**:
  - Primary **Google Gemini** (`@google/genai`) with function calling & multi-turn context.
  - Secondary **OpenAI** fallback/provider (`AI_DEFAULT_PROVIDER=auto|gemini|openai`).
  - Strict grounding rules: distinguishes `[Web-Verified]` sources from general AI knowledge and never fabricates search results.
- **Live Web Search & Citations**:
  - Real internet search via **Tavily Search API** or **Serper API**.
  - Clickable source cards, URL citations, and persistent Search History in the sidebar.
- **Modular Permission-Controlled Tool System**:
  - Live Web Search (`web_search`)
  - Webpage Content Extraction (`webpage_extract` via Cheerio with SSRF protection)
  - Safe Website Launcher (`open_website`)
  - Document & PDF Reading (`/api/upload` supporting `.pdf` via `pdf-parse`, `.txt`, `.md`, `.csv`, `.json`, and code files)
  - Safe Calculator (`mathjs`) & Date/Time Utilities
  - Text Summarizer & Code Analyzer
  - User-Approved Browser Automation (`playwright`) with explicit confirmation prompts, audit logging, and strict blocks on passwords, CAPTCHAs, and private/internal IPs.
- **MongoDB Atlas Persistence & Security**:
  - `bcryptjs` password hashing, HTTP-only HMAC-SHA256 JWT cookies (`jose`), Zod validation, and per-route sliding-window rate limiting.
  - User-scoped Conversations, Messages, Search History, Saved Personal Memories, Preferences, and Tool Audit Logs.

---

## Technology Stack

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Framer Motion, Three.js, `@react-three/fiber`, `@react-three/drei`, Lucide React, `react-markdown`, `remark-gfm`
- **Backend**: Next.js Route Handlers, Node.js, Mongoose (MongoDB Atlas), Zod, `bcryptjs`, `jose`, `cheerio`, `mathjs`, `pdf-parse`, `playwright`
- **AI & Search**: `@google/genai`, OpenAI Chat/Realtime API, Tavily Search API / Serper API

---

## Environment Variables (`.env.example`)

Copy `.env.example` to `.env.local` and configure your keys:

| Variable | Required? | Purpose | Where to Obtain |
| --- | --- | --- | --- |
| `MONGODB_URI` | Required | MongoDB Atlas connection string | [MongoDB Atlas](https://www.mongodb.com/atlas) |
| `JWT_SECRET` | Required | Secret key for signing session cookies | Generate locally (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
| `GEMINI_API_KEY` | Recommended | Primary AI text & tool-calling provider | [Google AI Studio](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | Optional | Gemini model ID (default: `gemini-3.5-flash-lite`) | Google AI Studio |
| `OPENAI_API_KEY` | Optional | Enables OpenAI text fallback & OpenAI Realtime Voice | [OpenAI Platform](https://platform.openai.com/api-keys) |
| `OPENAI_TEXT_MODEL` | Optional | OpenAI chat model (default: `gpt-4o-mini`) | OpenAI Platform |
| `OPENAI_REALTIME_MODEL` | Optional | OpenAI Realtime model (default: `gpt-4o-realtime-preview`) | OpenAI Platform |
| `AI_DEFAULT_PROVIDER` | Optional | `auto`, `gemini`, or `openai` | — |
| `TAVILY_API_KEY` | Optional (for live search) | Real-time web search & citations | [Tavily](https://app.tavily.com/) |
| `SERPER_API_KEY` | Optional | Alternative Google search API | [Serper.dev](https://serper.dev/) |
| `PLAYWRIGHT_HEADLESS` | Optional | `true` (default) or `false` | — |

---

## Installation & Running Locally

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Install Playwright Chromium browser if Edge/Chrome is not installed
npx playwright install chromium

# 3. Create environment file
cp .env.example .env.local
# Edit .env.local with your MONGODB_URI, JWT_SECRET, GEMINI_API_KEY, etc.

# 4. Run development server
npm run dev

# 5. Typecheck & Production Build
npm run typecheck
npm run build
npm run start
```

Open [http://localhost:3000](http://localhost:3000) in Google Chrome or Microsoft Edge for full Web Speech & WebGL support.

---

## API Endpoints Overview

- `GET /api/health` — System diagnostics (MongoDB, AI provider, web search readiness; never exposes secrets)
- `POST /api/auth/register` — Register a new user account
- `POST /api/auth/login` — Authenticate and issue HTTP-only session cookie
- `POST /api/auth/logout` — Clear session cookie
- `GET /api/auth/me` — Fetch active authenticated user & preferences
- `GET / PATCH /api/settings` — Read or update language, voice, theme, search, memory, and tool permissions
- `GET / POST / DELETE /api/conversations` — List/search chats, create chat, or clear all user chats
- `GET / PATCH / DELETE /api/conversations/[id]` — Load messages, rename, or delete a conversation
- `POST /api/chat` — Send message with optional attachments, memories, and tool execution
- `GET / POST / DELETE /api/search` — Live web search & persistent user search history
- `POST /api/upload` — Extract text from PDF, Markdown, CSV, JSON, and source code files
- `POST /api/tools/execute` — Execute tools & user-approved Playwright browser automation
- `GET / POST / DELETE /api/memories` — Manage personal saved memories
- `POST /api/voice/realtime-token` — Mint ephemeral OpenAI Realtime session secret on the server
