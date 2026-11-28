import LlamaLogo from "@/public/models/llama.png";
import QwenLogo from "@/public/models/qwen.png";
import GemmaLogo from "@/public/models/gemma.png";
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
 * Model đưa ra UI: bỏ model "optional" của provider chưa có key, để người dùng
 * không bấm Code Battle rồi nhận lỗi. Nếu chưa cấu hình provider nào thì vẫn
 * trả về danh sách gốc (trang sẽ hiện hướng dẫn thay vì im lặng).
 */
export const models: Model[] = (() => {
  const available = allModels.filter(
    (model) => !model.optional || isProviderConfigured(model.provider),
  );
  return available.length > 0 ? available : allModels;
})();

export const hasAnyProvider = AI_PROVIDER_IDS.some(isProviderConfigured);

export { AI_PROVIDERS, isProviderConfigured, AI_PROVIDER_IDS };

export { type AiProvider };
