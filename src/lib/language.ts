import type { SupportedLanguage } from "@/types/atlas";

export interface LanguageOption {
  code: SupportedLanguage;
  label: string;
  nativeLabel: string;
  speechLocale: string;
  ttsPrefix: string;
  instruction: string;
}

export const LANGUAGE_CATALOG: LanguageOption[] = [
  {
    code: "ta_en",
    label: "Both (Tamil & English)",
    nativeLabel: "தமிழ் + English",
    speechLocale: "en-IN",
    ttsPrefix: "ta",
    instruction:
      "Provide EVERY answer in BOTH Tamil and English clearly separated into two sections:\n" +
      "**தமிழ் (Tamil):** Write a clear, natural explanation in Tamil script (தமிழ்).\n" +
      "**English:** Write the same clear, accurate explanation in English.\n" +
      "Keep both sections helpful, accurate, and easy to read.",
  },
  {
    code: "auto",
    label: "Auto (Match Question)",
    nativeLabel: "Auto",
    speechLocale: "en-IN",
    ttsPrefix: "en",
    instruction:
      "Support Tamil and English. If the user asks in Tamil (Tamil script or romanized Tamil), respond clearly and naturally in Tamil (தமிழ்). If the user asks in English, respond clearly and naturally in English.",
  },
  {
    code: "en",
    label: "English Only",
    nativeLabel: "English",
    speechLocale: "en-US",
    ttsPrefix: "en",
    instruction: "Respond strictly in clear, natural, articulate English.",
  },
  {
    code: "ta",
    label: "Tamil Only (தமிழ்)",
    nativeLabel: "தமிழ்",
    speechLocale: "ta-IN",
    ttsPrefix: "ta",
    instruction:
      "Respond strictly in clear, natural Tamil script (தமிழ்). Keep technical English terms in parentheses only when helpful.",
  },
];

const LANGUAGE_MAP = new Map<SupportedLanguage, LanguageOption>(
  LANGUAGE_CATALOG.map((opt) => [opt.code, opt])
);

const TAMIL_ROMANIZED_KEYWORDS = new Set([
  "enna", "epdi", "eppadi", "sollu", "sollunga", "vanakkam", "nandri", "nanri",
  "panra", "pannu", "pannunga", "irukku", "iruka", "irukinga", "illa", "illai",
  "inga", "anga", "seri", "sari", "machan", "macha", "thala", "nalla", "romba",
  "konjam", "vaanga", "ponga", "kudunga", "theriyuma", "theriyala", "venum",
  "vendaam", "paaru", "parunga", "naan", "neenga", "nee", "ungal", "enaku",
  "enakku", "unaku", "unakku", "aama", "aamaa", "ithula", "mattu", "varuthu",
  "ennaku", "yalla", "ella", "vanu", "da", "di", "tha", "thaan", "tamil",
  "kudu", "kudukanu", "keta", "aprom", "athula", "pothum", "mathiri",
]);

export function detectLanguage(text: string): SupportedLanguage {
  const lower = text.toLowerCase();
  if (
    (lower.includes("tamil") && lower.includes("english")) ||
    lower.includes("both languages")
  ) {
    return "ta_en";
  }

  if (/[\u0B80-\u0BFF]/.test(text)) {
    return "ta";
  }

  const words = lower
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let tamilHits = 0;
  for (const word of words) {
    if (TAMIL_ROMANIZED_KEYWORDS.has(word)) {
      tamilHits += 1;
    }
  }

  if (tamilHits >= 2 || (tamilHits >= 1 && words.length <= 5)) {
    return "ta";
  }

  return "en";
}

export function resolveEffectiveLanguage(
  preferred: SupportedLanguage,
  userText: string
): SupportedLanguage {
  if (preferred !== "auto") {
    return preferred;
  }
  return detectLanguage(userText);
}

export function getLanguageOption(lang: SupportedLanguage): LanguageOption {
  return LANGUAGE_MAP.get(lang) || LANGUAGE_CATALOG[0];
}

export function getSpeechRecognitionLocale(lang: SupportedLanguage): string {
  return getLanguageOption(lang).speechLocale;
}

export function getLanguageInstruction(lang: SupportedLanguage): string {
  return getLanguageOption(lang).instruction;
}
