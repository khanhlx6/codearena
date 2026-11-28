import LlamaLogo from "@/public/models/llama.png";
import QwenLogo from "@/public/models/qwen.png";
import GemmaLogo from "@/public/models/gemma.png";
import NemotronLogo from "@/public/models/nemotron.png";
import MixtralLogo from "@/public/models/mixtral.png";
import {
  AI_PROVIDER_IDS,
  AI_PROVIDERS,
  MODELS,
  isProviderConfigured,
  type AiProvider,
  type ModelEntry,
} from "@/lib/ai/providers";

const LOGOS: Record<string, typeof LlamaLogo> = {
  "llama.png": LlamaLogo,
  "qwen.png": QwenLogo,
  "gemma.png": GemmaLogo,
  "nemotron.png": NemotronLogo,
  "mixtral.png": MixtralLogo,
};

/**
 * Model hiển thị trên UI — nguồn dữ liệu là `MODELS` trong
 * src/lib/ai/providers.ts (nơi cũng cấu hình provider/baseUrl miễn phí).
 *
 * `apiName` giờ là **key ổn định** của model (vd "gpt-oss-120b"), route
 * /api/generate-app tự map key → provider + tên model thật, nên đổi tên model
 * phía provider không cần sửa UI.
 */
export type Model = Omit<ModelEntry, "logo"> & {
  logo: typeof LlamaLogo;
  provider: AiProvider;
};

const allModels: Model[] = MODELS.map((model) => ({
  ...model,
  logo: LOGOS[model.logo] ?? QwenLogo,
}));

/**
 * TẤT CẢ model (kể cả provider chưa cấu hình key).
 *
 * Lưu ý quan trọng: đây là module được dùng trong client component, nên
 * `process.env.GROQ_API_KEY` (server-only) sẽ là `undefined` ở browser. Vì vậy
 * việc lọc theo key đã cấu hình PHẢI làm ở server (page.tsx là server
 * component) rồi truyền danh sách xuống client — xem `pickAvailableModels`.
 */
export const allModelsList: Model[] = allModels;

/**
 * Lọc model theo danh sách provider đã cấu hình key. Hàm thuần (không đọc
 * env) nên gọi được ở server component.
 */
export function pickAvailableModels(configured: AiProvider[]): Model[] {
  const available = allModels.filter(
    (model) => !model.optional || configured.includes(model.provider),
  );
  return available.length > 0 ? available : allModels;
}

export const hasAnyProvider = AI_PROVIDER_IDS.some(isProviderConfigured);

export { AI_PROVIDERS, isProviderConfigured, AI_PROVIDER_IDS };

export { type AiProvider };
