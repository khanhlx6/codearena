import LlamaLogo from "@/public/models/llama.png";
import QwenLogo from "@/public/models/qwen.png";
import GemmaLogo from "@/public/models/gemma.png";
import { MODELS, type AiProvider, type ModelEntry } from "@/lib/ai/providers";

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

export const models: Model[] = MODELS.map((model) => ({
  ...model,
  logo: LOGOS[model.logo] ?? QwenLogo,
}));

export { type AiProvider };
