import {
  type ContentMessage,
  type MessageResponse,
  type OffscreenMessage,
  type PlaybackStateMessage,
} from "../messages";
import {
  loadApiSettings,
  restrictApiSettingsAccess,
  type ApiSettings,
} from "../api-settings";
import { createSpeech } from "../openai-client";
import { loadTtsSettings, type TtsSettings } from "../tts-settings";

const AUDIO_CACHE = "openai-speech-v1";
const MAX_TEXT_LENGTH = 8_000;
const pendingAudio = new Map<string, Promise<string>>();
const cancelledRequests = new Set<string>();
let latestRequestId: string | undefined;

export default defineBackground(() => {
  void restrictApiSettingsAccess();

  chrome.action.onClicked.addListener(() => {
    void chrome.runtime.openOptionsPage();
  });

  chrome.runtime.onMessage.addListener(
    (
      message: unknown,
      sender,
      sendResponse: (response: MessageResponse) => void,
    ) => {
      if (sender.id !== chrome.runtime.id) {
        return false;
      }

      if (isPlaybackStateMessage(message) && isOffscreenSender(sender)) {
        if (
          message.requestId === latestRequestId &&
          (message.state === "idle" || message.state === "error")
        ) {
          latestRequestId = undefined;
        }
        cancelledRequests.delete(message.requestId);
        void forwardPlaybackState(message);
        return false;
      }

      if (isPlayMessage(message)) {
        const tabId = sender.tab?.id;
        if (tabId === undefined) {
          sendResponse({ ok: false, error: "No active tab was found." });
          return false;
        }

        void playText(message, tabId).then(sendResponse);
        return true;
      }

      if (isStopMessage(message) && sender.tab?.id !== undefined) {
        cancelledRequests.add(message.requestId);
        if (latestRequestId === message.requestId) {
          latestRequestId = undefined;
        }
        void sendToOffscreen({
          type: "offscreen:stop",
          requestId: message.requestId,
        });
        sendResponse({ ok: true });
      }

      return false;
    },
  );
});

async function playText(
  message: Extract<ContentMessage, { type: "tts:play" }>,
  tabId: number,
): Promise<MessageResponse> {
  const text = normalizeText(message.text);

  if (!text) {
    return { ok: false, error: "There is no text to play." };
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return {
      ok: false,
      error: `Text is too long. Select at most ${MAX_TEXT_LENGTH.toLocaleString()} characters.`,
    };
  }

  if (latestRequestId && latestRequestId !== message.requestId) {
    cancelledRequests.add(latestRequestId);
  }
  latestRequestId = message.requestId;
  cancelledRequests.delete(message.requestId);

  try {
    await ensureOffscreenDocument();
    await sendToOffscreen({ type: "offscreen:stop" });
    await forwardPlaybackState({
      type: "tts:state",
      requestId: message.requestId,
      tabId,
      state: "loading",
    });

    const [ttsSettings, apiSettings] = await Promise.all([
      loadTtsSettings(),
      loadApiSettings(),
    ]);
    const cacheKey = await getOrCreateAudio(text, ttsSettings, apiSettings);
    if (cancelledRequests.delete(message.requestId)) {
      await forwardPlaybackState({
        type: "tts:state",
        requestId: message.requestId,
        tabId,
        state: "idle",
      });
      return { ok: true };
    }

    if (latestRequestId !== message.requestId) {
      return { ok: true };
    }

    await sendToOffscreen({
      type: "offscreen:play",
      requestId: message.requestId,
      tabId,
      cacheKey,
    });
    return { ok: true };
  } catch (error) {
    if (latestRequestId === message.requestId) {
      latestRequestId = undefined;
    }
    const errorMessage = getErrorMessage(error);
    await forwardPlaybackState({
      type: "tts:state",
      requestId: message.requestId,
      tabId,
      state: "error",
      error: errorMessage,
    });
    return { ok: false, error: errorMessage };
  }
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

async function getOrCreateAudio(
  text: string,
  ttsSettings: TtsSettings,
  apiSettings: ApiSettings,
): Promise<string> {
  const digest = await sha256(
    JSON.stringify({
      text,
      model: apiSettings.model,
      baseURL: apiSettings.baseURL,
      ...ttsSettings,
    }),
  );
  // Cache Storage only accepts HTTP(S) request URLs, not chrome-extension://.
  // This synthetic URL is used solely as a local cache key and is never fetched.
  const cacheKey = `https://local-tts-cache.invalid/${digest}.mp3`;
  const cache = await caches.open(AUDIO_CACHE);

  if (await cache.match(cacheKey)) {
    return cacheKey;
  }

  const existingRequest = pendingAudio.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const request = createAndCacheAudio(
    cache,
    cacheKey,
    text,
    ttsSettings,
    apiSettings,
  );
  pendingAudio.set(cacheKey, request);

  try {
    return await request;
  } finally {
    pendingAudio.delete(cacheKey);
  }
}

async function createAndCacheAudio(
  cache: Cache,
  cacheKey: string,
  text: string,
  ttsSettings: TtsSettings,
  apiSettings: ApiSettings,
): Promise<string> {
  const audio = await createSpeech(text, ttsSettings, apiSettings);
  await cache.put(
    cacheKey,
    new Response(audio, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audio.byteLength),
      },
    }),
  );
  return cacheKey;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function ensureOffscreenDocument(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) {
    return;
  }

  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
    justification: "Play generated speech while the source tab remains open.",
  });
}

async function sendToOffscreen(message: OffscreenMessage): Promise<void> {
  await chrome.runtime.sendMessage(message);
}

async function forwardPlaybackState(
  message: PlaybackStateMessage,
): Promise<void> {
  try {
    await chrome.tabs.sendMessage(message.tabId, message);
  } catch {
    // The originating tab may have navigated or closed.
  }
}

function getErrorMessage(error: unknown): string {
  if (
    error instanceof Error &&
    (error.message.startsWith("Add an API key") ||
      error.message.startsWith("The API base URL"))
  ) {
    return error.message;
  }
  return "Unable to generate or play speech.";
}

function isPlayMessage(
  message: unknown,
): message is Extract<ContentMessage, { type: "tts:play" }> {
  return (
    isRecord(message) &&
    message.type === "tts:play" &&
    isRequestId(message.requestId) &&
    typeof message.text === "string"
  );
}

function isStopMessage(
  message: unknown,
): message is Extract<ContentMessage, { type: "tts:stop" }> {
  return (
    isRecord(message) &&
    message.type === "tts:stop" &&
    isRequestId(message.requestId)
  );
}

function isPlaybackStateMessage(
  message: unknown,
): message is PlaybackStateMessage {
  return (
    isRecord(message) &&
    message.type === "tts:state" &&
    isRequestId(message.requestId) &&
    typeof message.tabId === "number" &&
    ["loading", "playing", "idle", "error"].includes(String(message.state)) &&
    (message.error === undefined || typeof message.error === "string")
  );
}

function isOffscreenSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.tab === undefined && sender.url === chrome.runtime.getURL("offscreen.html");
}

function isRequestId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
