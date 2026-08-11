export const TTS_VOICES = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "fable",
  "nova",
  "onyx",
  "sage",
  "shimmer",
  "verse",
  "marin",
  "cedar",
] as const;

export type TtsVoice = (typeof TTS_VOICES)[number];

export interface TtsSettings {
  voice: TtsVoice;
  speed: number;
  instructions: string;
}

export const MIN_TTS_SPEED = 0.25;
export const MAX_TTS_SPEED = 4;
export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  voice: "onyx",
  speed: 1,
  instructions:
    "Speak naturally in the language of the text, using a calm adult voice.",
};

const STORAGE_KEY = "ttsSettings";

export async function loadTtsSettings(): Promise<TtsSettings> {
  const stored = await chrome.storage.sync.get(STORAGE_KEY);
  return validateTtsSettings(stored[STORAGE_KEY]);
}

export async function saveTtsSettings(settings: TtsSettings): Promise<void> {
  await chrome.storage.sync.set({
    [STORAGE_KEY]: validateTtsSettings(settings),
  });
}

export function validateTtsSettings(value: unknown): TtsSettings {
  if (!isRecord(value)) {
    return { ...DEFAULT_TTS_SETTINGS };
  }

  const voice = TTS_VOICES.includes(value.voice as TtsVoice)
    ? (value.voice as TtsVoice)
    : DEFAULT_TTS_SETTINGS.voice;
  const rawSpeed =
    typeof value.speed === "number" && Number.isFinite(value.speed)
      ? value.speed
      : DEFAULT_TTS_SETTINGS.speed;
  const speed = Math.min(MAX_TTS_SPEED, Math.max(MIN_TTS_SPEED, rawSpeed));
  const instructions =
    typeof value.instructions === "string"
      ? value.instructions.trim()
      : DEFAULT_TTS_SETTINGS.instructions;

  return { voice, speed, instructions };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
