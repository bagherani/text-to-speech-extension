export type ApiProvider = "openai-compatible" | "ollama";

export interface OpenAISettings {
  apiKey: string;
  baseURL: string;
  model: string;
  textModel: string;
}

export interface OllamaSettings {
  baseURL: string;
  model: string;
  textModel: string;
}

export interface ApiSettings {
  provider: ApiProvider;
  openai: OpenAISettings;
  ollama: OllamaSettings;
}

export const DEFAULT_OPENAI_SETTINGS: OpenAISettings = {
  apiKey: "",
  baseURL: "https://api.openai.com/v1",
  model: "gpt-4o-mini-tts",
  textModel: "gpt-4o-mini",
};

export const DEFAULT_OLLAMA_SETTINGS: OllamaSettings = {
  baseURL: "http://localhost:11434",
  model: "lfm3-omni:2b",
  textModel: "gemma4:e4b-mlx",
};

export const DEFAULT_API_SETTINGS: ApiSettings = {
  provider: "openai-compatible",
  openai: { ...DEFAULT_OPENAI_SETTINGS },
  ollama: { ...DEFAULT_OLLAMA_SETTINGS },
};

const STORAGE_KEY = "apiSettings";

export async function restrictApiSettingsAccess(): Promise<void> {
  await chrome.storage.local.setAccessLevel({
    accessLevel: "TRUSTED_CONTEXTS",
  });
}

export async function loadApiSettings(): Promise<ApiSettings> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return validateApiSettings(stored[STORAGE_KEY]);
}

export async function saveApiSettings(settings: ApiSettings): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEY]: validateApiSettings(settings),
  });
}

export function validateApiSettings(value: unknown): ApiSettings {
  if (!isRecord(value)) {
    return { ...DEFAULT_API_SETTINGS };
  }

  const openaiValue = isRecord(value.openai) ? value.openai : value;
  const ollamaValue = isRecord(value.ollama) ? value.ollama : {};

  return {
    provider:
      value.provider === "ollama" || value.provider === "openai-compatible"
        ? value.provider
        : DEFAULT_API_SETTINGS.provider,
    openai: validateOpenAISettings(openaiValue),
    ollama: validateOllamaSettings(ollamaValue),
  };
}

function validateOpenAISettings(value: Record<string, unknown>): OpenAISettings {
  return {
    apiKey: typeof value.apiKey === "string" ? value.apiKey.trim() : "",
    baseURL: validateOpenAIBaseURL(value.baseURL),
    model: validateModel(value.model, DEFAULT_OPENAI_SETTINGS.model),
    textModel: validateModel(value.textModel, DEFAULT_OPENAI_SETTINGS.textModel),
  };
}

function validateOllamaSettings(value: Record<string, unknown>): OllamaSettings {
  return {
    baseURL: validateOllamaBaseURL(value.baseURL),
    model: validateModel(value.model, DEFAULT_OLLAMA_SETTINGS.model),
    textModel: validateModel(value.textModel, DEFAULT_OLLAMA_SETTINGS.textModel),
  };
}

function validateModel(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function validateOpenAIBaseURL(value: unknown): string {
  const candidate =
    typeof value === "string" && value.trim()
      ? value.trim()
      : DEFAULT_OPENAI_SETTINGS.baseURL;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("The API base URL is invalid.");
  }

  if (url.protocol !== "https:") {
    throw new Error("The API base URL must use HTTPS.");
  }

  return url.toString().replace(/\/$/, "");
}

function validateOllamaBaseURL(value: unknown): string {
  const candidate =
    typeof value === "string" && value.trim()
      ? value.trim()
      : DEFAULT_OLLAMA_SETTINGS.baseURL;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("The Ollama base URL is invalid.");
  }

  const isLoopback =
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1" ||
    url.hostname === "[::1]" ||
    url.hostname === "::1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
    throw new Error(
      "The Ollama base URL must use HTTPS, or HTTP on localhost.",
    );
  }

  return url.toString().replace(/\/$/, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
