# Program Design: Grammar proofread and Dutch translation

## Files
- `src/messages.ts` — add typed rewrite/translate requests and text-bearing responses.
- `src/api-settings.ts` — add, default, validate, load, and save the text model.
- `src/openai-client.ts` — call the configured chat-completions endpoint and validate its response shape.
- `src/entrypoints/background.ts` — validate and dispatch language requests, apply prompts, enforce length limits, and sanitize errors.
- `src/entrypoints/content.ts` — render and position the three-button selection toolbar and persistent result popup; manage async, copy, close, and accessibility states.
- `src/entrypoints/options/index.html` — add the text-model field beside the speech-model field.
- `src/entrypoints/options/main.ts` — load and save the text-model input.
- `README.md` — document proofreading, Dutch translation, text-model configuration, and selected-text data flow.

## Types & signatures

```ts
export type TextAction = "rewrite" | "translate";

export type ContentMessage =
  | ExistingTtsMessages
  | {
      type: "text:rewrite" | "text:translate";
      requestId: string;
      text: string;
    };

export interface MessageResponse {
  ok: boolean;
  text?: string;
  error?: string;
}
```

```ts
export interface ApiSettings {
  apiKey: string;
  baseURL: string;
  model: string;
  textModel: string;
}

export const DEFAULT_API_SETTINGS: ApiSettings;
```

```ts
export async function createChatCompletion(
  text: string,
  systemPrompt: string,
  apiSettings: ApiSettings,
): Promise<string>;
```

```ts
const TEXT_ACTION_PROMPTS: Record<TextAction, string>;

async function processText(
  message: Extract<
    ContentMessage,
    { type: "text:rewrite" | "text:translate" }
  >,
): Promise<MessageResponse>;

function isTextActionMessage(
  message: unknown,
): message is Extract<
  ContentMessage,
  { type: "text:rewrite" | "text:translate" }
>;
```

```ts
interface SelectionToolbar {
  element: HTMLDivElement;
  speechButton: HTMLButtonElement;
  grammarButton: HTMLButtonElement;
  dutchButton: HTMLButtonElement;
}

interface ResultPopup {
  element: HTMLDivElement;
  title: HTMLHeadingElement;
  body: HTMLDivElement;
  copyButton: HTMLButtonElement;
  closeButton: HTMLButtonElement;
}

type PopupState =
  | { status: "loading"; action: TextAction }
  | { status: "result"; action: TextAction; text: string }
  | { status: "error"; action: TextAction; error: string };

function createSelectionToolbar(
  speechControl: SpeechControl,
): SelectionToolbar;

function createResultPopup(): ResultPopup;

async function runTextAction(action: TextAction): Promise<void>;

function renderPopup(state: PopupState): void;

function positionSelectionToolbar(): void;

function positionResultPopup(): void;

function closeResultPopup(): void;

async function copyResult(): Promise<void>;
```

## Call stack

### Grammar
1. Grammar button `click`
2. `runTextAction("rewrite")`
3. `renderPopup({ status: "loading", action })`
4. `chrome.runtime.sendMessage({ type: "text:rewrite", requestId, text })`
5. background `isTextActionMessage`
6. background `processText`
7. `loadApiSettings`
8. `createChatCompletion(text, TEXT_ACTION_PROMPTS.rewrite, settings)`
9. response returns to `runTextAction`
10. request ID check rejects stale response
11. `renderPopup({ status: "result", action, text })`

### Dutch translation
- Same stack as Grammar with `text:translate`, `translate`, and the Dutch prompt.

### Copy and close
- Copy button → `copyResult` → `navigator.clipboard.writeText` → temporary “Copied” label.
- Close button or Escape → `closeResultPopup`; outside clicks have no close behavior.

### Existing speech
- Paragraph speech remains unchanged.
- Selection speech click continues through `toggleControl`, `tts:play`, background speech generation, and offscreen playback.

## Test plan
- **Typecheck accepts all message variants and settings fields** — `npm run typecheck`.
- **Production build includes all entrypoints** — `npm run build`.
- **Legacy settings receive the text-model default** — temporarily omit `textModel`, reload options, and verify `gpt-4o-mini` appears without changing speech settings.
- **Selection displays exactly three actions** — select page text and verify Read, Grammar, and Dutch are keyboard-focusable and labelled.
- **Grammar result is natural and same-language** — use the supplied English example plus Dutch and another language; verify meaning and language are preserved.
- **Translation result is Dutch** — submit English and a non-English sample and verify Dutch-only output.
- **Popup survives selection loss** — open a result, click/select within it, and verify it remains visible and no duplicate toolbar appears.
- **Copy returns exact generated text** — use Copy and compare clipboard contents with the visible result.
- **Close behavior is explicit** — outside click keeps the popup open; X and Escape close it.
- **Stale request cannot overwrite newer result** — trigger Grammar then Dutch quickly and verify only the latest request renders.
- **Errors are usable and non-sensitive** — missing API key and provider failure show safe messages without response bodies or credentials.
- **Existing TTS is unchanged** — play and stop both paragraph and selected-text speech after exercising both new actions.
- **Length limit applies** — a selection over 8,000 normalized characters is rejected before a provider request.

## Least confident decisions
1. `/chat/completions` is broadly compatible with the current configurable provider pattern, but a provider that only implements OpenAI’s newer Responses API will not support these actions.
2. No result caching is planned because selected writing may be sensitive and model output is inexpensive relative to speech; repeated actions therefore make repeated requests.
3. Clipboard writing should work from the user-initiated Copy click without a new permission, but restrictive browser/page contexts may reject it; the text remains manually selectable.
4. The current 8,000-character TTS limit is reused for language actions for consistency rather than model-token precision.
