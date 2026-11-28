// src/lib/ai/providers.ts
//
// Nguồn sự thật DUY NHẤT cho các nhà cung cấp AI "miễn phí" của CodeArena.
//
// KHÔNG cần thẻ tín dụng, không dùng TOGETHER_API_KEY:
//   - Groq   : https://console.groq.com  (free tier: ~1.000 request/ngày/model)
//   - Gemini : https://aistudio.google.com/apikey (free tier, 1M context)
//
// Cả hai đều có endpoint OpenAI-compatible (`POST {baseUrl}/chat/completions`,
// stream SSE chuẩn `data: {...}\n\n`, `data: [DONE]`), nên route chỉ cần 1
// nhánh xử lý duy nhất.
//
// Key được đọc theo "pool + auto-rotation": GROQ_API_KEY, GROQ_API_KEY1,
// GROQ_API_KEY2, ... và GEMINI_API_KEY, GEMINI_API_KEY1, ... — xem
// src/lib/ai/api-key-pool.ts.

export type AiProvider = "groq" | "gemini";

export const AI_PROVIDERS: Record<
  AiProvider,
  { label: string; baseUrl: string; envPrefix: string; keyPageUrl: string }
> = {
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    envPrefix: "GROQ_API_KEY",
    keyPageUrl: "https://console.groq.com/keys",
  },
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    envPrefix: "GEMINI_API_KEY",
    keyPageUrl: "https://aistudio.google.com/apikey",
  },
};

export const AI_PROVIDER_IDS = Object.keys(AI_PROVIDERS) as AiProvider[];

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === "string" && value in AI_PROVIDERS;
}

/**
 * Danh sách model hiển thị trên UI. Mỗi model gắn với 1 provider miễn phí.
 *
 * `apiName` là id gửi lên provider. Nếu provider đổi tên model, KHÔNG cần sửa
 * code: đặt env `GROQ_MODEL_<KEY>` / `GEMINI_MODEL_<KEY>` (xem
 * resolveModelApiName) — ví dụ `GROQ_MODEL_GPT_OSS_120B=openai/gpt-oss-120b`.
 *
 * Lưu ý: model free tier của Groq đổi khá thường xuyên (Llama 3.3 70B và
 * Kimi K2 đã bị bỏ khỏi free tier). Vì vậy bảng này chỉ giữ các model đang
 * free, và mọi lỗi "model không tồn tại" đều được trả về UI kèm hướng dẫn.
 */
export type ModelEntry = {
  /** id ổn định, dùng để ghép với env override và lưu DB */
  key: string;
  label: string;
  shortLabel: string;
  organization: string;
  provider: AiProvider;
  apiName: string;
  /** logo trong /public/models */
  logo: string;
};

export const MODELS: ModelEntry[] = [
  {
    key: "gpt-oss-120b",
    label: "GPT-OSS 120B",
    shortLabel: "GPT-OSS 120B",
    organization: "OpenAI",
    provider: "groq",
    apiName: "openai/gpt-oss-120b",
    logo: "qwen.png",
  },
  {
    key: "gpt-oss-20b",
    label: "GPT-OSS 20B",
    shortLabel: "GPT-OSS 20B",
    organization: "OpenAI",
    provider: "groq",
    apiName: "openai/gpt-oss-20b",
    logo: "qwen.png",
  },
  {
    key: "qwen3-32b",
    label: "Qwen3 32B",
    shortLabel: "Qwen3 32B",
    organization: "Qwen",
    provider: "groq",
    apiName: "qwen/qwen3-32b",
    logo: "qwen.png",
  },
  {
    key: "llama-4-scout",
    label: "Llama 4 Scout 17B",
    shortLabel: "Llama 4 Scout",
    organization: "Meta",
    provider: "groq",
    apiName: "meta-llama/llama-4-scout-17b-16e-instruct",
    logo: "llama.png",
  },
  {
    key: "gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    shortLabel: "Gemini 3.5 Flash",
    organization: "Google",
    provider: "gemini",
    apiName: "gemini-3.5-flash",
    logo: "gemma.png",
  },
  {
    key: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    shortLabel: "Gemini 3.5 Flash-Lite",
    organization: "Google",
    provider: "gemini",
    apiName: "gemini-3.5-flash-lite",
    logo: "gemma.png",
  },
];

export function getModel(key: string): ModelEntry | undefined {
  return MODELS.find((model) => model.key === key);
}

/**
 * Cho phép override tên model thật bằng env mà không phải sửa code:
 *   GROQ_MODEL_GPT_OSS_120B, GEMINI_MODEL_GEMINI_3_5_FLASH, ...
 * (key viết hoa, gạch ngang → gạch dưới)
 */
export function resolveModelApiName(model: ModelEntry): string {
  const envKey = `${AI_PROVIDERS[model.provider].envPrefix.replace(
    /_API_KEY$/,
    "",
  )}_MODEL_${model.key.toUpperCase().replace(/-/g, "_")}`;
  const override = process.env[envKey]?.trim();
  return override || model.apiName;
}

/** URL đầy đủ của endpoint chat completions cho 1 provider. */
export function chatCompletionsUrl(provider: AiProvider): string {
  return `${AI_PROVIDERS[provider].baseUrl}/chat/completions`;
}
