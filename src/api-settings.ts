export interface ApiSettings {
  apiKey: string;
  baseURL: string;
  model: string;
  textModel: string;
}

export const DEFAULT_API_SETTINGS: ApiSettings = {
  apiKey: "",
  baseURL: "https://api.openai.com/v1",
  model: "gpt-4o-mini-tts",
  textModel: "gpt-4o-mini",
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

  const apiKey = typeof value.apiKey === "string" ? value.apiKey.trim() : "";
  const baseURL = validateBaseURL(value.baseURL);
  const model =
    typeof value.model === "string" && value.model.trim()
      ? value.model.trim()
      : DEFAULT_API_SETTINGS.model;
  const textModel =
    typeof value.textModel === "string" && value.textModel.trim()
      ? value.textModel.trim()
      : DEFAULT_API_SETTINGS.textModel;

  return { apiKey, baseURL, model, textModel };
}

function validateBaseURL(value: unknown): string {
  const candidate =
    typeof value === "string" && value.trim()
      ? value.trim()
      : DEFAULT_API_SETTINGS.baseURL;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
