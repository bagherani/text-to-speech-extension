import "./style.css";
import {
  loadApiSettings,
  saveApiSettings,
} from "../../api-settings";
import {
  DEFAULT_TTS_SETTINGS,
  loadTtsSettings,
  saveTtsSettings,
  TTS_VOICES,
  type TtsVoice,
} from "../../tts-settings";

const form = getElement<HTMLFormElement>("settings-form");
const apiKeyInput = getElement<HTMLInputElement>("api-key");
const baseUrlInput = getElement<HTMLInputElement>("base-url");
const modelInput = getElement<HTMLInputElement>("model");
const textModelInput = getElement<HTMLInputElement>("text-model");
const voiceSelect = getElement<HTMLSelectElement>("voice");
const speedInput = getElement<HTMLInputElement>("speed");
const speedValue = getElement<HTMLOutputElement>("speed-value");
const instructionsInput = getElement<HTMLTextAreaElement>("instructions");
const resetSpeedButton = getElement<HTMLButtonElement>("reset-speed");
const saveStatus = getElement<HTMLParagraphElement>("save-status");

for (const voice of TTS_VOICES) {
  const option = document.createElement("option");
  option.value = voice;
  option.textContent = formatVoiceName(voice);
  voiceSelect.append(option);
}

speedInput.addEventListener("input", updateSpeedValue);
resetSpeedButton.addEventListener("click", () => {
  speedInput.value = String(DEFAULT_TTS_SETTINGS.speed);
  updateSpeedValue();
  speedInput.focus();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = form.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  );

  try {
    if (submitButton) {
      submitButton.disabled = true;
    }
    saveStatus.dataset.state = "";
    saveStatus.textContent = "Saving…";
    await Promise.all([
      saveApiSettings({
        apiKey: apiKeyInput.value,
        baseURL: baseUrlInput.value,
        model: modelInput.value,
        textModel: textModelInput.value,
      }),
      saveTtsSettings({
        voice: voiceSelect.value as TtsVoice,
        speed: Number(speedInput.value),
        instructions: instructionsInput.value,
      }),
    ]);
    saveStatus.dataset.state = "success";
    saveStatus.textContent = "Settings saved";
  } catch (error) {
    saveStatus.dataset.state = "error";
    saveStatus.textContent =
      error instanceof Error ? error.message : "Could not save settings.";
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
    }
  }
});

void initialize();

async function initialize(): Promise<void> {
  try {
    const [apiSettings, ttsSettings] = await Promise.all([
      loadApiSettings(),
      loadTtsSettings(),
    ]);
    apiKeyInput.value = apiSettings.apiKey;
    baseUrlInput.value = apiSettings.baseURL;
    modelInput.value = apiSettings.model;
    textModelInput.value = apiSettings.textModel;
    voiceSelect.value = ttsSettings.voice;
    speedInput.value = String(ttsSettings.speed);
    instructionsInput.value = ttsSettings.instructions;
    updateSpeedValue();
  } catch (error) {
    saveStatus.dataset.state = "error";
    saveStatus.textContent =
      error instanceof Error ? error.message : "Could not load settings.";
  }
}

function updateSpeedValue(): void {
  speedValue.value = `${Number(speedInput.value).toFixed(2)}×`;
}

function formatVoiceName(voice: string): string {
  return voice.charAt(0).toUpperCase() + voice.slice(1);
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing settings element: ${id}`);
  }
  return element as T;
}
