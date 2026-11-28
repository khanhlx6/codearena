import { configuredProviders } from "@/lib/ai/providers";
import ArenaClient from "./arena-client";
import { pickAvailableModels } from "./models";

/**
 * Server component: đọc env (các key AI là server-only, KHÔNG có ở browser)
 * để quyết định model nào hiển thị, rồi truyền xuống <ArenaClient /> — tránh
 * việc client thấy `process.env.GROQ_API_KEY === undefined` rồi báo sai là
 * "chưa cấu hình key".
 */
export default function Home() {
  const configured = configuredProviders();

  return (
    <ArenaClient
      models={pickAvailableModels(configured)}
      hasAnyProvider={configured.length > 0}
      configuredProviders={configured}
    />
  );
}
