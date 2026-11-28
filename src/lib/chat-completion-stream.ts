// src/lib/chat-completion-stream.ts
//
// Parser SSE tối giản cho endpoint OpenAI-compatible (Groq/Gemini). Thay cho
// `ChatCompletionStream` của SDK together-ai, nhưng giữ đúng API mà page.tsx
// đang dùng: .on("content" | "totalUsage" | "error" | "end").

type Usage = { completion_tokens?: number; prompt_tokens?: number };

type Handlers = {
  content: (delta: string) => void;
  totalUsage: (usage: Usage) => void;
  error: (message: string) => void;
  end: () => void;
};

export class ChatCompletionStream {
  private handlers: Partial<Handlers> = {};
  private ended = false;

  static fromReadableStream(stream: ReadableStream<Uint8Array>) {
    const instance = new ChatCompletionStream();
    void instance.consume(stream);
    return instance;
  }

  on<K extends keyof Handlers>(event: K, handler: Handlers[K]) {
    this.handlers[event] = handler;
    return this;
  }

  private emit<K extends keyof Handlers>(event: K, ...args: Parameters<Handlers[K]>) {
    const handler = this.handlers[event];
    if (handler) (handler as (...a: unknown[]) => void)(...args);
    return this;
  }

  private finish() {
    if (this.ended) return;
    this.ended = true;
    this.emit("end");
  }

  private async consume(stream: ReadableStream<Uint8Array>) {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let lastUsage: Usage | undefined;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // SSE tách bản ghi bằng dòng trống
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const rawEvent = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          this.handleEvent(rawEvent, (usage) => (lastUsage = usage));
          boundary = buffer.indexOf("\n\n");
        }
      }

      // flush phần còn lại (một số provider không kết thúc bằng \n\n)
      if (buffer.trim()) {
        this.handleEvent(buffer, (usage) => (lastUsage = usage));
      }

      if (lastUsage) this.emit("totalUsage", lastUsage);
      this.finish();
    } catch (error) {
      this.emit(
        "error",
        error instanceof Error ? error.message : "Stream error",
      );
      this.finish();
    } finally {
      reader.releaseLock();
    }
  }

  private handleEvent(rawEvent: string, setUsage: (usage: Usage) => void) {
    for (const line of rawEvent.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;

      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;

      let parsed: {
        choices?: { delta?: { content?: string | null } }[];
        usage?: Usage;
        error?: { message?: string } | string;
      };
      try {
        parsed = JSON.parse(data);
      } catch {
        continue; // bỏ qua keep-alive / chunk lỗi định dạng
      }

      if (parsed.error) {
        const message =
          typeof parsed.error === "string"
            ? parsed.error
            : parsed.error.message || "Provider error";
        this.emit("error", message);
        continue;
      }

      const delta = parsed.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta.length > 0) {
        this.emit("content", delta);
      }

      if (parsed.usage) setUsage(parsed.usage);
    }
  }
}
