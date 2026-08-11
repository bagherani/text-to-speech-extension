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
