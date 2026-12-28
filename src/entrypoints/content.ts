import {
  type MessageResponse,
  type PlaybackState,
  type PlaybackStateMessage,
} from "../messages";

const READABLE_SELECTOR = "p, h1, h2, h3, h4, h5, h6";
const BUTTON_SIZE = 22;
const VIEWPORT_GAP = 6;

type TextAction = "rewrite" | "translate" | "english" | "persian";
type PopupState =
  | { status: "loading"; action: TextAction }
  | { status: "result"; action: TextAction; text: string }
  | { status: "error"; action: TextAction; error: string };

interface SpeechControl {
  button: HTMLButtonElement;
  kind: "block" | "selection" | "result";
  text: string;
  requestId?: string;
  state: PlaybackState;
}

interface SelectionToolbar {
  element: HTMLDivElement;
  grammarButton: HTMLButtonElement;
  dutchButton: HTMLButtonElement;
  englishButton: HTMLButtonElement;
  persianButton: HTMLButtonElement;
}

interface ResultPopup {
  element: HTMLDivElement;
  title: HTMLHeadingElement;
  body: HTMLDivElement;
  copyButton: HTMLButtonElement;
  copyStatus: HTMLSpanElement;
  closeButton: HTMLButtonElement;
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
    const resultSpeechControl = createControl("result");
    const selectionToolbar = createSelectionToolbar();
    const resultPopup = createResultPopup();
    shadow.append(
      blockControl.button,
      selectionToolbar.element,
      resultPopup.element,
    );
    document.documentElement.append(host);

    let hoveredElement: HTMLElement | undefined;
    let selectionRange: Range | undefined;
    let resultAnchorRect: DOMRect | undefined;
    let activeControl: SpeechControl | undefined;
    let latestTextRequestId: string | undefined;
    let currentResultText: string | undefined;
    let selectionStartedInExtension = false;
    let errorTimer: number | undefined;
    let blockHideTimer: number | undefined;
    let copyResetTimer: number | undefined;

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

    document.addEventListener(
      "pointerdown",
      (event) => {
        selectionStartedInExtension = event.composedPath().includes(host);
      },
      true,
    );
    document.addEventListener("selectionchange", () => {
      window.requestAnimationFrame(updateSelectionControl);
    });
    document.addEventListener("pointerup", () => {
      window.requestAnimationFrame(updateSelectionControl);
    });
    document.addEventListener("keyup", () => {
      window.requestAnimationFrame(updateSelectionControl);
    });
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && !resultPopup.element.hidden) {
          event.preventDefault();
          event.stopPropagation();
          closeResultPopup();
        }
      },
      true,
    );

    window.addEventListener(
      "scroll",
      () => {
        if (hoveredElement) {
          positionBlockControl();
        }
        if (selectionRange) {
          positionSelectionControl();
          positionResultPopup();
        }
      },
      true,
    );
    window.addEventListener("resize", () => {
      positionBlockControl();
      positionSelectionControl();
      positionResultPopup();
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

    function createSelectionToolbar(): SelectionToolbar {
      const element = document.createElement("div");
      element.className = "selection-toolbar";
      element.hidden = true;
      element.setAttribute("role", "toolbar");
      element.setAttribute("aria-label", "Selected text actions");

      selectionControl.button.hidden = false;
      const grammarButton = createTextActionButton(
        "Aa",
        "Improve grammar and wording",
        "rewrite",
      );
      const dutchButton = createTextActionButton(
        "NL",
        "Translate to Dutch",
        "translate",
      );
      const englishButton = createTextActionButton(
        "En",
        "Translate to English",
        "english",
      );
      const persianButton = createTextActionButton(
        "Fa",
        "Translate to Persian",
        "persian",
      );
      element.append(
        selectionControl.button,
        grammarButton,
        dutchButton,
        englishButton,
        persianButton,
      );
      return {
        element,
        grammarButton,
        dutchButton,
        englishButton,
        persianButton,
      };
    }

    function createTextActionButton(
      text: string,
      label: string,
      action: TextAction,
    ): HTMLButtonElement {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tts-button text-action-button";
      button.textContent = text;
      button.setAttribute("aria-label", label);
      button.title = label;
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      button.addEventListener("click", () => void runTextAction(action));
      return button;
    }

    function createResultPopup(): ResultPopup {
      const element = document.createElement("div");
      element.className = "result-popup";
      element.hidden = true;
      element.setAttribute("role", "dialog");
      element.setAttribute("aria-labelledby", "local-tts-result-title");
      element.setAttribute("aria-modal", "false");
      element.addEventListener("pointerdown", (event) => {
        event.stopPropagation();
      });

      const header = document.createElement("div");
      header.className = "result-popup__header";
      const title = document.createElement("h2");
      title.id = "local-tts-result-title";
      const closeButton = document.createElement("button");
      closeButton.type = "button";
      closeButton.className = "result-popup__close";
      closeButton.textContent = "×";
      closeButton.setAttribute("aria-label", "Close result");
      closeButton.title = "Close";
      closeButton.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      closeButton.addEventListener("click", closeResultPopup);
      header.append(title, closeButton);

      const body = document.createElement("div");
      body.className = "result-popup__body";
      body.setAttribute("role", "status");
      body.setAttribute("aria-live", "polite");

      const footer = document.createElement("div");
      footer.className = "result-popup__footer";
      const copyStatus = document.createElement("span");
      copyStatus.className = "result-popup__copy-status";
      copyStatus.setAttribute("role", "status");
      copyStatus.setAttribute("aria-live", "polite");
      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "result-popup__copy";
      copyButton.textContent = "Copy";
      copyButton.hidden = true;
      copyButton.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      copyButton.addEventListener("click", () => void copyResult());
      resultSpeechControl.button.classList.add("result-popup__play");
      footer.append(copyStatus, resultSpeechControl.button, copyButton);

      element.append(header, body, footer);
      return {
        element,
        title,
        body,
        copyButton,
        copyStatus,
        closeButton,
      };
    }

    async function runTextAction(action: TextAction): Promise<void> {
      const text = selectionControl.text.replace(/\s+/g, " ").trim();
      if (!text) {
        return;
      }

      const requestId = crypto.randomUUID();
      latestTextRequestId = requestId;
      renderPopup({ status: "loading", action });

      try {
        const response = (await chrome.runtime.sendMessage({
          type:
            action === "rewrite"
              ? "text:rewrite"
              : action === "translate"
                ? "text:translate"
                : action === "english"
                  ? "text:english"
                  : "text:persian",
          requestId,
          text,
        })) as MessageResponse;

        if (latestTextRequestId !== requestId) {
          return;
        }
        if (!response.ok || !response.text) {
          renderPopup({
            status: "error",
            action,
            error: response.error || "Unable to process the selected text.",
          });
          return;
        }
        renderPopup({ status: "result", action, text: response.text });
      } catch (error) {
        if (latestTextRequestId !== requestId) {
          return;
        }
        renderPopup({
          status: "error",
          action,
          error:
            error instanceof Error
              ? error.message
              : "Unable to process the selected text.",
        });
      }
    }

    function renderPopup(state: PopupState): void {
      if (selectionRange) {
        const rect = selectionRange.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          resultAnchorRect = rect;
        }
      }
      resultPopup.title.textContent =
        state.action === "rewrite"
          ? "Corrected"
          : state.action === "translate"
            ? "Dutch"
            : state.action === "english"
              ? "English"
              : "Persian";
      resultPopup.body.textContent =
        state.status === "loading"
          ? state.action === "rewrite"
            ? "Improving the selected text…"
            : state.action === "translate"
              ? "Translating the selected text into Dutch…"
              : state.action === "english"
                ? "Translating the selected text into English…"
                : "Translating the selected text into Persian…"
          : state.status === "result"
            ? state.text
            : state.error;
      resultPopup.element.dataset.state = state.status;
      resultPopup.element.setAttribute(
        "aria-busy",
        String(state.status === "loading"),
      );
      currentResultText = state.status === "result" ? state.text : undefined;
      const canPlayTranslation =
        state.status === "result" && state.action !== "rewrite";
      if (!canPlayTranslation) {
        void stopControl(resultSpeechControl);
      }
      resultSpeechControl.text = canPlayTranslation ? state.text : "";
      resultSpeechControl.button.hidden = !canPlayTranslation;
      resultPopup.copyButton.hidden = state.status !== "result";
      resultPopup.copyButton.textContent = "Copy";
      resultPopup.copyStatus.textContent = "";
      resultPopup.element.hidden = false;
      selectionToolbar.grammarButton.setAttribute(
        "aria-pressed",
        String(state.action === "rewrite"),
      );
      selectionToolbar.dutchButton.setAttribute(
        "aria-pressed",
        String(state.action === "translate"),
      );
      selectionToolbar.englishButton.setAttribute(
        "aria-pressed",
        String(state.action === "english"),
      );
      selectionToolbar.persianButton.setAttribute(
        "aria-pressed",
        String(state.action === "persian"),
      );
      positionResultPopup();
    }

    async function copyResult(): Promise<void> {
      if (!currentResultText) {
        return;
      }

      window.clearTimeout(copyResetTimer);
      try {
        await navigator.clipboard.writeText(currentResultText);
        resultPopup.copyButton.textContent = "Copied";
        resultPopup.copyStatus.textContent = "Result copied to clipboard.";
      } catch {
        resultPopup.copyButton.textContent = "Copy failed";
        resultPopup.copyStatus.textContent =
          "Select the result text and copy it manually.";
      }
      copyResetTimer = window.setTimeout(() => {
        resultPopup.copyButton.textContent = "Copy";
        resultPopup.copyStatus.textContent = "";
      }, 2_000);
    }

    function closeResultPopup(): void {
      latestTextRequestId = undefined;
      currentResultText = undefined;
      window.clearTimeout(copyResetTimer);
      void stopControl(resultSpeechControl);
      resultPopup.element.hidden = true;
      delete resultPopup.element.dataset.state;
      resultPopup.element.removeAttribute("aria-busy");
      selectionToolbar.grammarButton.removeAttribute("aria-pressed");
      selectionToolbar.dutchButton.removeAttribute("aria-pressed");
      selectionToolbar.englishButton.removeAttribute("aria-pressed");
      selectionToolbar.persianButton.removeAttribute("aria-pressed");
    }

    async function toggleControl(control: SpeechControl): Promise<void> {
      if (
        activeControl === control &&
        control.requestId &&
        (control.state === "loading" || control.state === "playing")
      ) {
        await stopControl(control);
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

    async function stopControl(control: SpeechControl): Promise<void> {
      if (activeControl !== control || !control.requestId) {
        return;
      }

      const requestId = control.requestId;
      setControlState(control, "idle");
      control.requestId = undefined;
      activeControl = undefined;
      await chrome.runtime.sendMessage({
        type: "tts:stop",
        requestId,
      });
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
          ? control.kind === "result"
            ? "Stop translation"
            : "Stop reading"
          : state === "loading"
            ? control.kind === "result"
              ? "Generating translation speech"
              : "Generating speech"
            : state === "error"
              ? error || "Speech failed"
              : control.kind === "result"
                ? "Play translation"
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

      moveElement(blockControl.button, left, top);
    }

    function updateSelectionControl(): void {
      if (
        activeControl === selectionControl &&
        (selectionControl.state === "loading" ||
          selectionControl.state === "playing")
      ) {
        return;
      }

      if (selectionStartedInExtension) {
        selectionToolbar.element.hidden = true;
        return;
      }

      const selection = document.getSelection();
      const text = selection?.toString().replace(/\s+/g, " ").trim() ?? "";
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed || !text) {
        selectionRange = undefined;
        selectionToolbar.element.hidden = true;
        return;
      }

      const range = selection.getRangeAt(0).cloneRange();
      if (
        range.commonAncestorContainer.getRootNode() === shadow ||
        host.contains(range.commonAncestorContainer)
      ) {
        selectionToolbar.element.hidden = true;
        return;
      }

      selectionRange = range;
      selectionControl.text = text;
      selectionToolbar.element.hidden = false;
      positionSelectionControl();
    }

    function positionSelectionControl(): void {
      if (!selectionRange || selectionToolbar.element.hidden) {
        return;
      }

      const rect = selectionRange.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        selectionToolbar.element.hidden = true;
        return;
      }

      const toolbarRect = selectionToolbar.element.getBoundingClientRect();
      const left = Math.max(
        VIEWPORT_GAP,
        Math.min(
          window.innerWidth - toolbarRect.width - VIEWPORT_GAP,
          rect.left + rect.width / 2 - toolbarRect.width / 2,
        ),
      );
      const top = Math.max(
        VIEWPORT_GAP,
        Math.min(
          window.innerHeight - toolbarRect.height - VIEWPORT_GAP,
          rect.top - toolbarRect.height - VIEWPORT_GAP,
        ),
      );
      moveElement(selectionToolbar.element, left, top);
    }

    function positionResultPopup(): void {
      if (resultPopup.element.hidden) {
        return;
      }

      const currentRect = selectionRange?.getBoundingClientRect();
      const selectionRect =
        currentRect && (currentRect.width > 0 || currentRect.height > 0)
          ? currentRect
          : resultAnchorRect;
      if (!selectionRect) {
        return;
      }
      const popupRect = resultPopup.element.getBoundingClientRect();
      const left = Math.max(
        VIEWPORT_GAP,
        Math.min(
          window.innerWidth - popupRect.width - VIEWPORT_GAP,
          selectionRect.left + selectionRect.width / 2 - popupRect.width / 2,
        ),
      );
      const preferredTop = selectionRect.bottom + VIEWPORT_GAP * 2;
      const top =
        preferredTop + popupRect.height <= window.innerHeight - VIEWPORT_GAP
          ? preferredTop
          : Math.max(
              VIEWPORT_GAP,
              selectionRect.top - popupRect.height - BUTTON_SIZE - VIEWPORT_GAP,
            );
      moveElement(resultPopup.element, left, top);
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

function moveElement(element: HTMLElement, left: number, top: number): void {
  element.style.left = `${Math.round(left)}px`;
  element.style.top = `${Math.round(top)}px`;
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

    .selection-toolbar {
      align-items: center;
      background: #111827;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 999px;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
      box-sizing: border-box;
      display: flex;
      gap: 3px;
      padding: 3px;
      position: fixed;
      z-index: 2147483647;
    }

    .selection-toolbar[hidden] {
      display: none;
    }

    .selection-toolbar .tts-button {
      border: 0;
      box-shadow: none;
      opacity: 0.82;
      position: static;
    }

    .tts-button[hidden] {
      display: none;
    }

    .tts-button:hover,
    .tts-button[aria-pressed="true"] {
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

    .result-popup {
      all: initial;
      background: #ffffff;
      border: 1px solid #dbe3ef;
      border-radius: 14px;
      box-shadow: 0 18px 45px rgba(15, 23, 42, 0.2);
      box-sizing: border-box;
      color: #0f172a;
      display: block;
      font: 14px/1.55 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      max-height: min(320px, calc(100vh - 24px));
      overflow: auto;
      padding: 14px 16px 16px;
      position: fixed;
      user-select: text;
      width: min(380px, calc(100vw - 12px));
      z-index: 2147483647;
    }

    .result-popup[hidden] {
      display: none;
    }

    .result-popup__header {
      align-items: center;
      display: flex;
      gap: 12px;
      justify-content: space-between;
    }

    .result-popup__header h2 {
      all: initial;
      color: #0f172a;
      font: 700 14px/1.3 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    .result-popup__close {
      all: initial;
      border-radius: 6px;
      color: #64748b;
      cursor: pointer;
      font: 22px/1 system-ui, sans-serif;
      padding: 0 4px 2px;
    }

    .result-popup__close:hover {
      background: #e2e8f0;
      color: #0f172a;
    }

    .result-popup__close:focus-visible {
      outline: 3px solid #93c5fd;
      outline-offset: 2px;
    }

    .result-popup__body {
      margin-top: 12px;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .result-popup__footer {
      align-items: center;
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      margin-top: 14px;
    }

    .result-popup__copy-status {
      color: #64748b;
      flex: 1;
      font-size: 11px;
    }

    .result-popup__play {
      flex: 0 0 auto;
      opacity: 1;
      position: static;
    }

    .result-popup__copy {
      all: initial;
      background: #2563eb;
      border-radius: 8px;
      color: #ffffff;
      cursor: pointer;
      font: 700 12px/1 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      padding: 8px 12px;
    }

    .result-popup__copy[hidden] {
      display: none;
    }

    .result-popup__copy:hover {
      background: #1d4ed8;
    }

    .result-popup__copy:focus-visible {
      outline: 3px solid #93c5fd;
      outline-offset: 2px;
    }

    .result-popup[data-state="loading"] .result-popup__body {
      color: #64748b;
    }

    .result-popup[data-state="error"] .result-popup__body {
      color: #b91c1c;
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
