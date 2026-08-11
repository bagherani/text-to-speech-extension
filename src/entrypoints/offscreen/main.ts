import {
  type OffscreenMessage,
  type PlaybackStateMessage,
} from "../../messages";

const AUDIO_CACHE = "openai-speech-v1";

interface ActiveAudio {
  audio: HTMLAudioElement;
  objectUrl: string;
  requestId: string;
  tabId: number;
}

let activeAudio: ActiveAudio | undefined;
let operationId = 0;

chrome.runtime.onMessage.addListener((message: OffscreenMessage, sender) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.tab !== undefined ||
    (sender.url !== undefined &&
      !sender.url.startsWith(chrome.runtime.getURL("")))
  ) {
    return;
  }

  if (message.type === "offscreen:play") {
    void playAudio(message);
  } else if (message.type === "offscreen:stop") {
    stopAudio(message.requestId);
  }
});

async function playAudio(
  message: Extract<OffscreenMessage, { type: "offscreen:play" }>,
): Promise<void> {
  stopAudio();
  const currentOperation = ++operationId;

  try {
    const cache = await caches.open(AUDIO_CACHE);
    const response = await cache.match(message.cacheKey);
    if (!response) {
      throw new Error("The cached audio could not be found.");
    }

    const objectUrl = URL.createObjectURL(await response.blob());
    if (currentOperation !== operationId) {
      URL.revokeObjectURL(objectUrl);
      return;
    }

    const audio = new Audio(objectUrl);
    activeAudio = {
      audio,
      objectUrl,
      requestId: message.requestId,
      tabId: message.tabId,
    };

    audio.addEventListener(
      "ended",
      () => finishAudio(message.requestId, "idle"),
      { once: true },
    );
    audio.addEventListener(
      "error",
      () =>
        finishAudio(
          message.requestId,
          "error",
          "Chrome could not play the generated audio.",
        ),
      { once: true },
    );

    await audio.play();
    await sendState({
      type: "tts:state",
      requestId: message.requestId,
      tabId: message.tabId,
      state: "playing",
    });
  } catch (error) {
    finishAudio(
      message.requestId,
      "error",
      error instanceof Error ? error.message : "Unable to play speech.",
      message.tabId,
    );
  }
}

function stopAudio(requestId?: string): void {
  operationId += 1;

  if (!activeAudio || (requestId && activeAudio.requestId !== requestId)) {
    return;
  }

  const stopped = activeAudio;
  activeAudio = undefined;
  stopped.audio.pause();
  stopped.audio.currentTime = 0;
  URL.revokeObjectURL(stopped.objectUrl);
  void sendState({
    type: "tts:state",
    requestId: stopped.requestId,
    tabId: stopped.tabId,
    state: "idle",
  });
}

function finishAudio(
  requestId: string,
  state: "idle" | "error",
  error?: string,
  fallbackTabId?: number,
): void {
  const finished =
    activeAudio?.requestId === requestId ? activeAudio : undefined;
  if (finished) {
    activeAudio = undefined;
    finished.audio.pause();
    URL.revokeObjectURL(finished.objectUrl);
  }

  const tabId = finished?.tabId ?? fallbackTabId;
  if (tabId !== undefined) {
    void sendState({
      type: "tts:state",
      requestId,
      tabId,
      state,
      error,
    });
  }
}

async function sendState(message: PlaybackStateMessage): Promise<void> {
  await chrome.runtime.sendMessage(message);
}
