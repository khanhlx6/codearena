// src/lib/ai/providers.ts
//
// Nguồn sự thật DUY NHẤT cho các nhà cung cấp AI "miễn phí" của CodeArena.
//
// KHÔNG cần thẻ tín dụng, KHÔNG dùng TOGETHER_API_KEY:
//   - Groq        : https://console.groq.com/keys        ~1.000 req/ngày/model
//   - Gemini      : https://aistudio.google.com/apikey   free tier, 1M context
//   - Mistral     : https://console.mistral.ai/api-keys  "Experiment" free, ~1B token/tháng
//   - OpenRouter  : https://openrouter.ai/keys           model `:free`, 50 req/ngày
//   - Cloudflare  : https://dash.cloudflare.com/profile/api-tokens  10k neurons/ngày
//
// Tất cả đều dùng chung 1 giao thức OpenAI-compatible:
//   POST {baseUrl}/chat/completions  (SSE `data: {...}`, `data: [DONE]`)
// nên route chỉ có 1 nhánh xử lý.
//
// ĐÃ CÂN NHẮC VÀ LOẠI (tính đến 11/2026):
//   - GitHub Models: đã khai tử hoàn toàn ngày 30/7/2026 (docs.github.com/github-models).
//   - Cerebras     : không còn free tier thường trực (chỉ $5 trial 30 ngày, cần thẻ).
//   - Hugging Face : tài khoản free không có credit ($0.10/tháng ≈ vài request).
//
// Key đọc theo "pool + auto-rotation": <PREFIX>, <PREFIX>1, <PREFIX>2, ...
// — xem src/lib/ai/api-key-pool.ts.

export type AiProvider =
  | "groq"
  | "gemini"
  | "mistral"
  | "openrouter"
  | "cloudflare";

type ProviderConfig = {
  label: string;
  /** Base URL gốc; "{accountId}" được thay bằng CLOUDFLARE_ACCOUNT_ID. */
  baseUrl: string;
  /** Prefix env cho key pool. */
  envPrefix: string;
  keyPageUrl: string;
  /** Env bắt buộc thêm (vd Cloudflare cần account id trong URL). */
  requiredEnv?: string[];
  /** Ghi chú ngắn hiển thị cho người vận hành. */
  note?: string;
  /** Header bổ sung khi gọi provider (OpenRouter khuyến nghị Referer/Title). */
  extraHeaders?: Record<string, string>;
  /**
   * true = gửi "max_completion_tokens" thay vì "max_tokens"
   * (một số model reasoning mới chỉ nhận tên này).
   */
  usesMaxCompletionTokens?: boolean;
};

export const AI_PROVIDERS: Record<AiProvider, ProviderConfig> = {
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
  mistral: {
    label: "Mistral AI",
    baseUrl: "https://api.mistral.ai/v1",
    envPrefix: "MISTRAL_API_KEY",
    keyPageUrl: "https://console.mistral.ai/api-keys",
    note: "Chọn plan 'Experiment' khi đăng ký (free, cần xác minh số điện thoại).",
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    envPrefix: "OPENROUTER_API_KEY",
    keyPageUrl: "https://openrouter.ai/keys",
    note: "Chỉ dùng model có hậu tố :free (50 request/ngày cho tài khoản chưa nạp tiền).",
    extraHeaders: {
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://codearena.vercel.app",
      "X-Title": "CodeArena",
    },
  },
  cloudflare: {
    label: "Cloudflare Workers AI",
    baseUrl:
      "https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1",
    envPrefix: "CLOUDFLARE_API_KEY",
    keyPageUrl: "https://dash.cloudflare.com/profile/api-tokens",
    requiredEnv: ["CLOUDFLARE_ACCOUNT_ID"],
    note: "Cần thêm CLOUDFLARE_ACCOUNT_ID (Dashboard → Workers & Pages → Account ID). Token cần quyền 'Workers AI: Read'.",
  },
};

export const AI_PROVIDER_IDS = Object.keys(AI_PROVIDERS) as AiProvider[];

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === "string" && value in AI_PROVIDERS;
}

/**
 * Danh sách model hiển thị trên UI. Mỗi model gắn với 1 provider miễn phí.
 *
 * `apiName` là id gửi lên provider. Nếu provider đổi tên model, không cần sửa
 * code: set env `<PROVIDER>_MODEL_<KEY>` (xem resolveModelApiName), ví dụ
 * `GROQ_MODEL_GPT_OSS_120B=openai/gpt-oss-120b`.
 *
 * Lưu ý: danh sách model free đổi khá thường xuyên (Groq bỏ Llama 3.3 70B và
 * Kimi K2 khỏi free tier; OpenRouter xoay vòng model `:free`). Vì vậy mọi lỗi
 * "model không tồn tại" đều được trả về UI kèm hướng dẫn đổi env.
 */
export type ModelEntry = {
  /** id ổn định, dùng để ghép env override và lưu DB */
  key: string;
  label: string;
  shortLabel: string;
  organization: string;
  provider: AiProvider;
  apiName: string;
  /** logo trong /public/models */
  logo: string;
  /** true nếu model chỉ có khi đã cấu hình key của provider đó */
  optional?: boolean;
};

export const MODELS: ModelEntry[] = [
  // ── Groq ──────────────────────────────────────────────────────────────────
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
    key: "gpt-oss-safeguard-20b",
    label: "GPT-OSS Safeguard 20B",
    shortLabel: "GPT-OSS Safeguard",
    organization: "OpenAI",
    provider: "groq",
    apiName: "openai/gpt-oss-safeguard-20b",
    logo: "qwen.png",
  },
  // ── Gemini ────────────────────────────────────────────────────────────────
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
  // ── Mistral (Experiment plan) ─────────────────────────────────────────────
  // Lưu ý: nếu key chưa kích hoạt gói free, MỌI model đều trả
  // 402 billing_no_api_budget_configured. Kiểm tra: /api/ai-health?provider=mistral
  {
    key: "mistral-large",
    label: "Mistral Large",
    shortLabel: "Mistral Large",
    organization: "Mistral AI",
    provider: "mistral",
    apiName: "mistral-large-latest",
    logo: "mixtral.png",
    optional: true,
  },
  {
    key: "codestral",
    label: "Codestral",
    shortLabel: "Codestral",
    organization: "Mistral AI",
    provider: "mistral",
    apiName: "codestral-latest",
    logo: "mixtral.png",
    optional: true,
  },
  // ── OpenRouter (:free) ────────────────────────────────────────────────────
  // Danh sách model :free xoay vòng rất thường xuyên (Llama 4 Maverick và
  // Llama 3.3 70B đã bị bỏ khỏi free tier 11/2026). Kiểm tra danh sách hiện
  // tại: https://openrouter.ai/models?max_price=0
  // Nếu model 404, set env OPENROUTER_MODEL_<KEY> sang model free khác.
  {
    key: "nemotron-3-ultra",
    label: "Nemotron 3 Ultra (free)",
    shortLabel: "Nemotron 3 Ultra",
    organization: "NVIDIA",
    provider: "openrouter",
    apiName: "nvidia/nemotron-3-ultra-550b-a55b:free",
    logo: "nemotron.png",
    optional: true,
  },
  {
    key: "gemma-4-31b",
    label: "Gemma 4 31B (free)",
    shortLabel: "Gemma 4 31B",
    organization: "Google",
    provider: "openrouter",
    apiName: "google/gemma-4-31b-it:free",
    logo: "gemma.png",
    optional: true,
  },
  {
    key: "particle-1",
    label: "Particle-1 (free, coding)",
    shortLabel: "Particle-1",
    organization: "Particle AI",
    provider: "openrouter",
    apiName: "particle-ai/particle-1:free",
    logo: "qwen.png",
    optional: true,
  },
  {
    key: "nemotron-3.5-lightning",
    label: "Nemotron 3.5 Lightning (free)",
    shortLabel: "Nemotron 3.5 Lightning",
    organization: "NVIDIA",
    provider: "openrouter",
    apiName: "nvidia/nemotron-3.5-lightning:free",
    logo: "nemotron.png",
    optional: true,
  },
  {
    key: "ernie-5.5-flash",
    label: "ERNIE 5.5 Flash (free)",
    shortLabel: "ERNIE 5.5 Flash",
    organization: "Baidu",
    provider: "openrouter",
    apiName: "baidu/ernie-5.5-flash-preview:free",
    logo: "qwen.png",
    optional: true,
  },
  {
    key: "flint-v1",
    label: "Flint v1.0 (free, coding)",
    shortLabel: "Flint v1.0",
    organization: "Recursive",
    provider: "openrouter",
    apiName: "recursive/flint-v1.0:free",
    logo: "qwen.png",
    optional: true,
  },
  // ── Cloudflare Workers AI ─────────────────────────────────────────────────
  {
    key: "cf-gpt-oss-120b",
    label: "GPT-OSS 120B (Cloudflare)",
    shortLabel: "GPT-OSS 120B (CF)",
    organization: "OpenAI",
    provider: "cloudflare",
    apiName: "@cf/openai/gpt-oss-120b",
    logo: "qwen.png",
    optional: true,
  },
  {
    key: "cf-llama-3.3-70b",
    label: "Llama 3.3 70B (Cloudflare)",
    shortLabel: "Llama 3.3 70B (CF)",
    organization: "Meta",
    provider: "cloudflare",
    apiName: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    logo: "llama.png",
    optional: true,
  },
];

export function getModel(key: string): ModelEntry | undefined {
  return MODELS.find((model) => model.key === key);
}

/**
 * Cho phép override tên model thật bằng env mà không phải sửa code:
 *   GROQ_MODEL_GPT_OSS_120B, GEMINI_MODEL_GEMINI_3_5_FLASH,
 *   MISTRAL_MODEL_CODESTRAL, OPENROUTER_MODEL_LLAMA_4_MAVERICK, ...
 */
export function resolveModelApiName(model: ModelEntry): string {
  const override = process.env[modelOverrideEnvName(model)]?.trim();
  return override || model.apiName;
}

/** Tên env var có thể override model, vd: `GROQ_MODEL_GPT_OSS_120B`. */
export function modelOverrideEnvName(model: ModelEntry): string {
  return `${envPrefixStem(model.provider)}_MODEL_${model.key
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")}`;
}

function envPrefixStem(provider: AiProvider): string {
  return AI_PROVIDERS[provider].envPrefix.replace(/_API_KEY$/, "");
}

/**
 * Provider đã được cấu hình key hay chưa (pool không rỗng + đủ env phụ).
 * Dùng để lọc model hiển thị ra UI: chỉ hiện model của provider đã có key,
 * tránh việc người dùng bấm "Code Battle" rồi nhận lỗi.
 */
export function isProviderConfigured(provider: AiProvider): boolean {
  const config = AI_PROVIDERS[provider];
  for (const required of config.requiredEnv ?? []) {
    if (!process.env[required]?.trim()) return false;
  }
  const base = process.env[config.envPrefix];
  if (typeof base === "string" && base.trim()) return true;
  for (let i = 1; i <= 5; i++) {
    const value = process.env[`${config.envPrefix}${i}`];
    if (typeof value === "string" && value.trim()) return true;
  }
  return false;
}

/** Danh sách provider đang dùng được (có ít nhất 1 key). */
export function configuredProviders(): AiProvider[] {
  return AI_PROVIDER_IDS.filter(isProviderConfigured);
}

/** URL đầy đủ của endpoint chat completions cho 1 provider. */
export function chatCompletionsUrl(provider: AiProvider): string {
  const baseUrl = AI_PROVIDERS[provider].baseUrl.replace(
    "{accountId}",
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "",
  );
  return `${baseUrl}/chat/completions`;
}
