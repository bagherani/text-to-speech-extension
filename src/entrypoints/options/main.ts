import "./style.css";
import {
  loadApiSettings,
  saveApiSettings,
} from "../../provider-settings";
import {
  DEFAULT_TTS_SETTINGS,
  loadTtsSettings,
  saveTtsSettings,
  TTS_VOICES,
  type TtsVoice,
} from "../../tts-settings";

const form = getElement<HTMLFormElement>("settings-form");
const providerInput = getElement<HTMLSelectElement>("provider");
const openaiFields = getElement<HTMLFieldSetElement>("openai-fields");
const ollamaFields = getElement<HTMLFieldSetElement>("ollama-fields");
const openaiApiKeyInput = getElement<HTMLInputElement>("openai-api-key");
const openaiBaseUrlInput = getElement<HTMLInputElement>("openai-base-url");
const openaiModelInput = getElement<HTMLInputElement>("openai-model");
const openaiTextModelInput = getElement<HTMLInputElement>("openai-text-model");
const ollamaBaseUrlInput = getElement<HTMLInputElement>("ollama-base-url");
const ollamaModelInput = getElement<HTMLInputElement>("ollama-model");
const ollamaTextModelInput = getElement<HTMLInputElement>("ollama-text-model");
const narratorControls = getElement<HTMLFieldSetElement>("narrator-controls");
const speedControls = getElement<HTMLFieldSetElement>("speed-controls");
const styleControls = getElement<HTMLFieldSetElement>("style-controls");
const voiceHint = getElement<HTMLParagraphElement>("voice-hint");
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
providerInput.addEventListener("change", updateProviderFields);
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
        provider:
          providerInput.value === "ollama" ? "ollama" : "openai-compatible",
        openai: {
          apiKey: openaiApiKeyInput.value,
          baseURL: openaiBaseUrlInput.value,
          model: openaiModelInput.value,
          textModel: openaiTextModelInput.value,
        },
        ollama: {
          baseURL: ollamaBaseUrlInput.value,
          model: ollamaModelInput.value,
          textModel: ollamaTextModelInput.value,
        },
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
    providerInput.value = apiSettings.provider;
    openaiApiKeyInput.value = apiSettings.openai.apiKey;
    openaiBaseUrlInput.value = apiSettings.openai.baseURL;
    openaiModelInput.value = apiSettings.openai.model;
    openaiTextModelInput.value = apiSettings.openai.textModel;
    ollamaBaseUrlInput.value = apiSettings.ollama.baseURL;
    ollamaModelInput.value = apiSettings.ollama.model;
    ollamaTextModelInput.value = apiSettings.ollama.textModel;
    voiceSelect.value = ttsSettings.voice;
    speedInput.value = String(ttsSettings.speed);
    instructionsInput.value = ttsSettings.instructions;
    updateProviderFields();
    updateSpeedValue();
  } catch (error) {
    saveStatus.dataset.state = "error";
    saveStatus.textContent =
      error instanceof Error ? error.message : "Could not load settings.";
  }
}

function updateProviderFields(): void {
  const useOllama = providerInput.value === "ollama";
  openaiFields.disabled = useOllama;
  ollamaFields.disabled = !useOllama;
  narratorControls.disabled = useOllama;
  speedControls.disabled = useOllama;
  styleControls.disabled = useOllama;
  voiceHint.textContent = useOllama
    ? "Ollama selects a male Dutch or American English voice based on the text. Voice, speed, and speaking-style controls are unavailable."
    : "Marin and Cedar are recommended by OpenAI for the best quality.";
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
