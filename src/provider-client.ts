import { detect } from "tinyld/light";
import type { ApiSettings } from "./provider-settings";
import type { TtsSettings } from "./tts-settings";

export function getOllamaVoice(text: string): string {
  return detect(text, { only: ["en", "nl"] }) === "nl"
    ? "male-dutch"
    : "male-american-english";
}

export async function createSpeech(
  text: string,
  ttsSettings: TtsSettings,
  apiSettings: ApiSettings,
): Promise<{ audio: ArrayBuffer; contentType: string }> {
  const ollama = apiSettings.provider === "ollama";
  const { baseURL, model } = ollama ? apiSettings.ollama : apiSettings.openai;
  const apiKey = ollama ? "ollama" : apiSettings.openai.apiKey;
  if (!ollama && !apiKey) {
    throw new Error("Add an API key in the extension settings before generating speech.");
  }

  const request: RequestInit = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: text,
      ...(ollama
        ? { voice: getOllamaVoice(text), response_format: "wav" }
        : {
            voice: ttsSettings.voice,
            response_format: "mp3",
            speed: ttsSettings.speed,
            ...(ttsSettings.instructions
              ? { instructions: ttsSettings.instructions }
              : undefined),
          }),
    }),
  };
  const url = `${baseURL}${ollama ? "/v1" : ""}/audio/speech`;
  const response = ollama
    ? await fetchOllama(url, request, baseURL)
    : await fetch(url, request);

  if (!response.ok) {
    if (ollama) {
      throw await getOllamaRequestError(response, "speech");
    }
    throw new Error("The speech API request failed.");
  }

  return {
    audio: await response.arrayBuffer(),
    contentType: ollama ? "audio/wav" : "audio/mpeg",
  };
}

export async function createChatCompletion(
  text: string,
  systemPrompt: string,
  apiSettings: ApiSettings,
): Promise<string> {
  const ollama = apiSettings.provider === "ollama";
  const { baseURL, textModel } = ollama
    ? apiSettings.ollama
    : apiSettings.openai;
  const apiKey = ollama ? "ollama" : apiSettings.openai.apiKey;
  if (!ollama && !apiKey) {
    throw new Error(
      "Add an API key in the extension settings before processing text.",
    );
  }

  const request: RequestInit = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: textModel,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text },
      ],
      temperature: 0.3,
    }),
  };
  const url = `${baseURL}${ollama ? "/v1" : ""}/chat/completions`;
  const response = ollama
    ? await fetchOllama(url, request, baseURL)
    : await fetch(url, request);

  if (!response.ok) {
    if (ollama) {
      throw await getOllamaRequestError(response, "text");
    }
    throw new Error("The text API request failed.");
  }

  const payload: unknown = await response.json();
  const content = getAssistantContent(payload);
  if (!content) {
    throw new Error("The text API returned an invalid response.");
  }
  return content;
}

function getAssistantContent(value: unknown): string {
  if (!isRecord(value) || !Array.isArray(value.choices)) {
    return "";
  }

  const firstChoice: unknown = value.choices[0];
  if (!isRecord(firstChoice) || !isRecord(firstChoice.message)) {
    return "";
  }

  return typeof firstChoice.message.content === "string"
    ? firstChoice.message.content.trim()
    : "";
}

async function fetchOllama(
  url: string,
  request: RequestInit,
  baseURL: string,
): Promise<Response> {
  try {
    return await fetch(url, request);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `Could not connect to Ollama at ${baseURL}. Make sure it is running and allow this extension's origin with OLLAMA_ORIGINS, then restart Ollama.`,
      );
    }
    throw error;
  }
}

async function getOllamaRequestError(
  response: Response,
  operation: "speech" | "text",
): Promise<Error> {
  const detail = (await response.text()).trim();
  const message =
    response.status === 403
      ? `The browser extension origin is not allowed. Add chrome-extension://<extension-id> to OLLAMA_ORIGINS and restart Ollama.${detail ? ` Server detail: ${detail}` : ""}`
      : detail || "No error details were returned.";
  return new Error(
    `Ollama ${operation} request failed (${response.status}): ${message}`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
