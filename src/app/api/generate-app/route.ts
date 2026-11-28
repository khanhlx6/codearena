import dedent from "dedent";
import {
  AI_PROVIDERS,
  chatCompletionsUrl,
  getModel,
  isAiProvider,
  isProviderConfigured,
  resolveModelApiName,
  type AiProvider,
} from "@/lib/ai/providers";
import {
  getStickyKeyIndex,
  isRotatableFailure,
  loadApiKeyPool,
  setStickyKeyIndex,
} from "@/lib/ai/api-key-pool";

// Chạy trên Node (không phải Edge) để dùng được key pool env + fetch streaming
// thoải mái; các provider đều là HTTP thuần nên không cần Edge.
export const runtime = "nodejs";

const SYSTEM_PROMPT = dedent`
  You are an expert frontend React engineer who is also a great UI/UX designer. Follow the instructions carefully, I will tip you $1 million if you do a good job:

  - Think carefully step by step.
  - Create a React component for whatever the user asked you to create and make sure it can run by itself by using a default export
  - Make sure the React app is interactive and functional by creating state when needed and having no required props
  - If you use any imports from React like useState or useEffect, make sure to import them directly
  - Use TypeScript as the language for the React component
  - Use Tailwind classes for styling. DO NOT USE ARBITRARY VALUES (e.g. \`h-[600px]\`). Make sure to use a consistent color palette.
  - NEVER import any CSS files like ./App.css
  - Use Tailwind margin and padding classes to style the components and ensure the components are spaced out nicely
  - Please ONLY return the full React code starting with the imports, nothing else. It's very important for my job that you only return the React code with imports. DO NOT START WITH \`\`\`typescript or \`\`\`javascript or \`\`\`tsx or \`\`\`.
  - Do not import any libraries or dependencies other than React
  - NO OTHER LIBRARIES (e.g. zod, hookform) ARE INSTALLED OR ABLE TO BE IMPORTED.
`;

type GenerateBody = {
  prompt?: unknown;
  model?: unknown;
  provider?: unknown;
};

function jsonError(message: string, status = 500) {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  return text.slice(0, 800) || res.statusText;
}

/**
 * Gửi 1 request streaming tới provider, xoay vòng qua các key trong pool khi
 * gặp lỗi hết hạn mức / key hỏng. Trả về Response SSE (text/event-stream).
 */
async function streamFromProvider({
  provider,
  modelName,
  modelKey,
  prompt,
}: {
  provider: AiProvider;
  modelName: string;
  modelKey: string;
  prompt: string;
}): Promise<Response> {
  const config = AI_PROVIDERS[provider];
  const pool = loadApiKeyPool(config.envPrefix);

  if (pool.length === 0) {
    return jsonError(
      `Chưa cấu hình ${config.envPrefix}. Lấy key MIỄN PHÍ tại ${config.keyPageUrl} rồi thêm vào Vercel → Settings → Environment Variables (có thể thêm nhiều key: ${config.envPrefix}1, ${config.envPrefix}2, ...), sau đó Redeploy.${config.note ? `\n\nLưu ý: ${config.note}` : ""}`,
      503,
    );
  }

  const missingProviderEnv = (config.requiredEnv ?? []).filter(
    (key) => !process.env[key]?.trim(),
  );
  if (missingProviderEnv.length > 0) {
    return jsonError(
      `Thiếu ${missingProviderEnv.join(", ")} cho ${config.label}. ${config.note ?? ""}`.trim(),
      503,
    );
  }

  const startIndex = getStickyKeyIndex(config.envPrefix) % pool.length;
  let lastError = "";

  for (let attempt = 0; attempt < pool.length; attempt++) {
    const index = (startIndex + attempt) % pool.length;
    const { key, label } = pool[index];

    let upstream: Response;
    try {
      upstream = await fetch(chatCompletionsUrl(provider), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          ...(config.extraHeaders ?? {}),
        },
        body: JSON.stringify({
          model: modelName,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: `${prompt}\n\nPlease ONLY return code, NO backticks or language names.`,
            },
          ],
          temperature: 0.2,
          stream: true,
          // Một số model mới (reasoning) chỉ nhận max_completion_tokens.
          ...(config.usesMaxCompletionTokens
            ? { max_completion_tokens: 6000 }
            : { max_tokens: 6000 }),
        }),
        // Không cache, luôn gọi provider tươi.
        cache: "no-store",
      });
    } catch (error) {
      lastError = `${config.label} (${label}) không phản hồi: ${
        error instanceof Error ? error.message : "unknown error"
      }`;
      continue;
    }

    if (!upstream.ok) {
      const detail = await readError(upstream);
      lastError = `${config.label} (${label}) lỗi ${upstream.status}: ${detail}`;

      // Gợi ý hành động cụ thể theo mã lỗi, nêu rõ tên env cần sửa.
      const hint = errorHint(upstream.status, detail, config.envPrefix, label);
      if (hint) {
        lastError = `${config.label}: ${hint} Chi tiết: ${detail}`;
      }

      // Lỗi 400 kiểu "model không tồn tại" thì đổi key cũng vô ích → báo luôn.
      if (
        (upstream.status === 400 || upstream.status === 404) &&
        /model|not found|does not exist|no such/i.test(detail)
      ) {
        lastError =
          `${config.label}: model "${modelName}" không còn khả dụng. ` +
          `Đặt env ${config.envPrefix.replace(/_API_KEY$/, "")}_MODEL_${modelKey
            .toUpperCase()
            .replace(/-/g, "_")} ` +
          `thành tên model mới (xem danh sách model của ${config.label}) rồi Redeploy. ` +
          `Chi tiết: ${detail}`;
        break;
      }
      if (!isRotatableFailure(upstream.status, detail)) break;
      continue;
    }

    setStickyKeyIndex(config.envPrefix, index);

    if (!upstream.body) {
      lastError = `${config.label} không trả về stream.`;
      continue;
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no",
        "x-ai-provider": provider,
        "x-ai-model": modelName,
      },
    });
  }

  return jsonError(
    lastError || "Tất cả API key trong pool đều đã hết hạn mức. Thử lại sau hoặc thêm key dự phòng.",
    502,
  );
}

/**
 * Dịch mã lỗi HTTP của provider thành hướng dẫn cụ thể, luôn nêu tên env.
 * Đây là phần giúp người dùng biết CHÍNH XÁC env nào cần xử lý.
 */
function errorHint(
  status: number,
  detail: string,
  envPrefix: string,
  keyLabel: string,
): string | null {
  const recharge = `Kiểm tra hạn mức/tài khoản của ${keyLabel} hoặc thêm key dự phòng ${envPrefix}1, ${envPrefix}2…`;

  if (status === 401) {
    return `Key ${keyLabel} không hợp lệ hoặc đã bị thu hồi. Tạo key mới rồi cập nhật env ${keyLabel} trên Vercel và Redeploy.`;
  }
  if (status === 402 || /billing_no_api_budget_configured|subscription/i.test(detail)) {
    return `Tài khoản của ${keyLabel} chưa kích hoạt gói free/khoản tín dụng nào. Vào trang quản lý của provider bật gói miễn phí (Mistral: chọn plan "Experiment"), hoặc ${recharge.toLowerCase()}`;
  }
  if (status === 403 && /free tier is not available|billing/i.test(detail)) {
    return `Google chặn free tier với project của ${keyLabel} — cần bật billing trong Google AI Studio, hoặc tạo key ở project mới rồi cập nhật ${keyLabel}.`;
  }
  if (status === 403) {
    return `${keyLabel} không có quyền dùng model này (gói tài khoản không bao gồm). Đổi model bằng env *_MODEL_* hoặc nâng gói.`;
  }
  if (status === 429) {
    return `${keyLabel} đã hết hạn mức miễn phí (429). ${recharge}.`;
  }
  return null;
}

export async function POST(request: Request) {
  let body: GenerateBody;
  try {
    body = (await request.json()) as GenerateBody;
  } catch {
    return jsonError("Body phải là JSON hợp lệ.", 400);
  }

  const { prompt } = body;
  if (typeof prompt !== "string" || !prompt.trim()) {
    return jsonError("Thiếu `prompt`.", 400);
  }

  // Ưu tiên `model` (key ổn định của UI) — fallback về provider + apiName cũ.
  const entry = typeof body.model === "string" ? getModel(body.model) : undefined;

  let provider: AiProvider;
  let modelName: string;

  if (entry) {
    provider = entry.provider;
    modelName = resolveModelApiName(entry);
  } else if (isAiProvider(body.provider) && typeof body.model === "string") {
    provider = body.provider;
    modelName = body.model;
  } else {
    return jsonError(
      "Model không hợp lệ. Gửi `model` là key model trong danh sách (vd \"gpt-oss-120b\").",
      400,
    );
  }

  // Model thuộc provider chưa có key (hoặc thiếu env phụ như account id) → báo
  // rõ ràng thay vì để người dùng nhận lỗi khó hiểu.
  const config = AI_PROVIDERS[provider];
  const missingEnv = (config.requiredEnv ?? []).filter(
    (key) => !process.env[key]?.trim(),
  );
  if (!isProviderConfigured(provider) || missingEnv.length > 0) {
    return jsonError(
      `${config.label} chưa được cấu hình. Thêm ${config.envPrefix} (lấy MIỄN PHÍ tại ${config.keyPageUrl}) vào Vercel → Settings → Environment Variables${config.requiredEnv?.length ? ` cùng ${config.requiredEnv.join(", ")}` : ""}, rồi Redeploy.${config.note ? ` ${config.note}` : ""}`,
      503,
    );
  }

  try {
    return await streamFromProvider({
      provider,
      modelName,
      modelKey: entry?.key ?? modelName,
      prompt: prompt.trim(),
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Unknown error",
      500,
    );
  }
}
