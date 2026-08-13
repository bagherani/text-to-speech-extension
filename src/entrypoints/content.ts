import {
  type MessageResponse,
  type PlaybackState,
  type PlaybackStateMessage,
} from "../messages";

const READABLE_SELECTOR = "p, h1, h2, h3, h4, h5, h6";
const BUTTON_SIZE = 22;
const VIEWPORT_GAP = 6;

interface SpeechControl {
  button: HTMLButtonElement;
  kind: "block" | "selection";
  text: string;
  requestId?: string;
  state: PlaybackState;
}

export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_idle",
  main() {
    const host = document.createElement("div");
    host.dataset.localTtsExtension = "";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.append(createStyles());

    const blockControl = createControl("block");
    const selectionControl = createControl("selection");
    shadow.append(blockControl.button, selectionControl.button);
    document.documentElement.append(host);

    let hoveredElement: HTMLElement | undefined;
    let selectionRange: Range | undefined;
    let activeControl: SpeechControl | undefined;
    let errorTimer: number | undefined;
    let blockHideTimer: number | undefined;

    blockControl.button.addEventListener("pointerenter", () => {
      window.clearTimeout(blockHideTimer);
    });
    blockControl.button.addEventListener("pointerleave", () => {
      scheduleBlockControlHide();
    });

    document.addEventListener(
      "pointerover",
      (event) => {
        const target = event.target;
        if (!(target instanceof Element) || target === host) {
          return;
        }

        const readable = target.closest<HTMLElement>(READABLE_SELECTOR);
        if (!readable || !hasReadableText(readable)) {
          return;
        }

        window.clearTimeout(blockHideTimer);
        hoveredElement = readable;
        blockControl.text = readable.innerText.trim();
        showBlockControl();
      },
      true,
    );

    document.addEventListener(
      "pointerout",
      (event) => {
        if (!hoveredElement || blockControl.state !== "idle") {
          return;
        }

        const nextTarget = event.relatedTarget;
        if (
          nextTarget instanceof Node &&
          (hoveredElement.contains(nextTarget) || host.contains(nextTarget))
        ) {
          return;
        }

        scheduleBlockControlHide();
      },
      true,
    );

    function scheduleBlockControlHide(): void {
      window.clearTimeout(blockHideTimer);
      blockHideTimer = window.setTimeout(() => {
        if (blockControl.state === "idle") {
          if (!blockControl.button.matches(":hover")) {
            hideBlockControl();
          }
        }
      }, 300);
    }

    document.addEventListener("selectionchange", () => {
      window.requestAnimationFrame(updateSelectionControl);
    });
    document.addEventListener("pointerup", () => {
      window.requestAnimationFrame(updateSelectionControl);
    });
    document.addEventListener("keyup", () => {
      window.requestAnimationFrame(updateSelectionControl);
    });

    window.addEventListener(
      "scroll",
      () => {
        if (hoveredElement) {
          positionBlockControl();
        }
        if (selectionRange) {
          positionSelectionControl();
        }
      },
      true,
    );
    window.addEventListener("resize", () => {
      positionBlockControl();
      positionSelectionControl();
    });

    chrome.runtime.onMessage.addListener(
      (message: PlaybackStateMessage) => {
        if (
          message.type !== "tts:state" ||
          message.requestId !== activeControl?.requestId
        ) {
          return;
        }

        setControlState(activeControl, message.state, message.error);
        if (message.state === "idle" || message.state === "error") {
          activeControl.requestId = undefined;
          activeControl = undefined;
          updateSelectionControl();
        }
      },
    );

    function createControl(kind: SpeechControl["kind"]): SpeechControl {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `tts-button tts-button--${kind}`;
      button.hidden = true;
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });

      const control: SpeechControl = {
        button,
        kind,
        text: "",
        state: "idle",
      };
      setControlState(control, "idle");
      button.addEventListener("click", () => void toggleControl(control));
      return control;
    }

    async function toggleControl(control: SpeechControl): Promise<void> {
      if (
        activeControl === control &&
        control.requestId &&
        (control.state === "loading" || control.state === "playing")
      ) {
        const requestId = control.requestId;
        setControlState(control, "idle");
        control.requestId = undefined;
        activeControl = undefined;
        await chrome.runtime.sendMessage({
          type: "tts:stop",
          requestId,
        });
        return;
      }

      const text = control.text.replace(/\s+/g, " ").trim();
      if (!text) {
        return;
      }

      if (activeControl && activeControl !== control) {
        setControlState(activeControl, "idle");
        activeControl.requestId = undefined;
      }

      const requestId = crypto.randomUUID();
      control.requestId = requestId;
      activeControl = control;
      setControlState(control, "loading");

      try {
        const response = (await chrome.runtime.sendMessage({
          type: "tts:play",
          requestId,
          text,
        })) as MessageResponse;

        if (!response.ok && activeControl?.requestId === requestId) {
          setControlState(control, "error", response.error);
          control.requestId = undefined;
          activeControl = undefined;
        }
      } catch (error) {
        if (activeControl?.requestId === requestId) {
          setControlState(
            control,
            "error",
            error instanceof Error ? error.message : "Unable to play text.",
          );
          control.requestId = undefined;
          activeControl = undefined;
        }
      }
    }

    function setControlState(
      control: SpeechControl,
      state: PlaybackState,
      error?: string,
    ): void {
      control.state = state;
      control.button.dataset.state = state;
      control.button.textContent =
        state === "playing"
          ? "■"
          : state === "loading"
            ? "●"
            : state === "error"
              ? "!"
              : "▶";

      const label =
        state === "playing"
          ? "Stop reading"
          : state === "loading"
            ? "Generating speech"
            : state === "error"
              ? error || "Speech failed"
              : "Read aloud";
      control.button.setAttribute("aria-label", label);
      control.button.title = label;

      if (state === "error") {
        window.clearTimeout(errorTimer);
        errorTimer = window.setTimeout(() => {
          setControlState(control, "idle");
          if (control.kind === "selection") {
            updateSelectionControl();
          }
        }, 4_000);
      }
    }

    function showBlockControl(): void {
      blockControl.button.hidden = false;
      positionBlockControl();
    }

    function hideBlockControl(): void {
      if (blockControl.state === "idle") {
        blockControl.button.hidden = true;
        hoveredElement = undefined;
      }
    }

    function positionBlockControl(): void {
      if (!hoveredElement || blockControl.button.hidden) {
        return;
      }

      const rect = hoveredElement.getBoundingClientRect();
      if (
        rect.bottom < 0 ||
        rect.top > window.innerHeight ||
        rect.width === 0 ||
        rect.height === 0
      ) {
        hideBlockControl();
        return;
      }

      const preferredLeft = rect.left - BUTTON_SIZE - VIEWPORT_GAP;
      const left =
        preferredLeft >= VIEWPORT_GAP
          ? preferredLeft
          : Math.min(
              window.innerWidth - BUTTON_SIZE - VIEWPORT_GAP,
              rect.left + VIEWPORT_GAP,
            );
      const top = Math.max(
        VIEWPORT_GAP,
        Math.min(
          window.innerHeight - BUTTON_SIZE - VIEWPORT_GAP,
          rect.top + Math.min(4, Math.max(0, (rect.height - BUTTON_SIZE) / 2)),
        ),
      );

      moveButton(blockControl.button, left, top);
    }

    function updateSelectionControl(): void {
      if (
        activeControl === selectionControl &&
        (selectionControl.state === "loading" ||
          selectionControl.state === "playing")
      ) {
        return;
      }

      const selection = document.getSelection();
      const text = selection?.toString().replace(/\s+/g, " ").trim() ?? "";
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed || !text) {
        selectionRange = undefined;
        selectionControl.button.hidden = true;
        return;
      }

      const range = selection.getRangeAt(0).cloneRange();
      if (host.contains(range.commonAncestorContainer)) {
        return;
      }

      selectionRange = range;
      selectionControl.text = text;
      selectionControl.button.hidden = false;
      positionSelectionControl();
    }

    function positionSelectionControl(): void {
      if (!selectionRange || selectionControl.button.hidden) {
        return;
      }

      const rect = selectionRange.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        selectionControl.button.hidden = true;
        return;
      }

      const left = Math.max(
        VIEWPORT_GAP,
        Math.min(
          window.innerWidth - BUTTON_SIZE - VIEWPORT_GAP,
          rect.left + rect.width / 2 - BUTTON_SIZE / 2,
        ),
      );
      const top = Math.max(
        VIEWPORT_GAP,
        Math.min(
          window.innerHeight - BUTTON_SIZE - VIEWPORT_GAP,
          rect.top - BUTTON_SIZE - VIEWPORT_GAP,
        ),
      );
      moveButton(selectionControl.button, left, top);
    }
  },
});

function hasReadableText(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return (
    style.display !== "none" &&
    style.visibility !== "hidden" &&
    element.innerText.trim().length > 0
  );
}

function moveButton(button: HTMLButtonElement, left: number, top: number): void {
  button.style.left = `${Math.round(left)}px`;
  button.style.top = `${Math.round(top)}px`;
}

function createStyles(): HTMLStyleElement {
  const style = document.createElement("style");
  style.textContent = `
    .tts-button {
      all: initial;
      align-items: center;
      background: #111827;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 999px;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
      box-sizing: border-box;
      color: #ffffff;
      cursor: pointer;
      display: flex;
      font: 700 11px/1 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      height: ${BUTTON_SIZE}px;
      justify-content: center;
      margin: 0;
      opacity: 0.45;
      padding: 0 0 1px;
      position: fixed;
      transition: background 120ms ease, opacity 120ms ease, transform 120ms ease;
      width: ${BUTTON_SIZE}px;
      z-index: 2147483647;
    }

    .tts-button[hidden] {
      display: none;
    }

    .tts-button:hover {
      background: #2563eb;
      opacity: 1;
      transform: scale(1.08);
    }

    .tts-button:focus-visible {
      outline: 3px solid #93c5fd;
      outline-offset: 2px;
    }

    .tts-button[data-state="loading"] {
      animation: local-tts-pulse 900ms ease-in-out infinite alternate;
      cursor: wait;
    }

    .tts-button[data-state="error"] {
      background: #b91c1c;
    }

    @keyframes local-tts-pulse {
      from { opacity: 0.48; }
      to { opacity: 1; }
    }

    @media (prefers-reduced-motion: reduce) {
      .tts-button {
        transition: none;
      }

      .tts-button[data-state="loading"] {
        animation: none;
        opacity: 0.65;
      }
    }
  `;
  return style;
}
