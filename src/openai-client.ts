import type { ApiSettings } from "./api-settings";
import type { TtsSettings } from "./tts-settings";

export async function createSpeech(
  text: string,
  ttsSettings: TtsSettings,
  apiSettings: ApiSettings,
): Promise<ArrayBuffer> {
  if (!apiSettings.apiKey) {
    throw new Error(
      "Add an API key in the extension settings before generating speech.",
    );
  }

  const response = await fetch(`${apiSettings.baseURL}/audio/speech`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiSettings.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: apiSettings.model,
      voice: ttsSettings.voice,
      input: text,
      response_format: "mp3",
      speed: ttsSettings.speed,
      ...(ttsSettings.instructions
        ? { instructions: ttsSettings.instructions }
        : undefined),
    }),
  });

  if (!response.ok) {
    throw new Error("The speech API request failed.");
  }

  return response.arrayBuffer();
}

export async function createChatCompletion(
  text: string,
  systemPrompt: string,
  apiSettings: ApiSettings,
): Promise<string> {
  if (!apiSettings.apiKey) {
    throw new Error(
      "Add an API key in the extension settings before processing text.",
    );
  }

  const response = await fetch(`${apiSettings.baseURL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiSettings.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: apiSettings.textModel,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text },
      ],
      temperature: 0.3,
    }),
  });

  if (!response.ok) {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
