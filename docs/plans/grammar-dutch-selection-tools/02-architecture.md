# Architecture: Grammar proofread and Dutch translation

## Fit
- `src/entrypoints/content.ts` owns selection detection and the closed-shadow-root UI. The current selection speech button becomes a compact three-action toolbar, and the same shadow root hosts a persistent result popup.
- `src/messages.ts` defines typed rewrite and translation requests plus text-result responses.
- `src/entrypoints/background.ts` validates extension-originated requests, enforces the existing text-length limit, loads trusted API settings, and performs language requests away from page scripts.
- `src/openai-client.ts` gains a text-generation request alongside the existing speech request.
- `src/api-settings.ts` stores a separate text model while preserving the existing speech model.
- The options page exposes the text model. Existing storage and host permissions are sufficient; no new browser permission is required.

## Endpoints
- No extension-owned endpoint.
- `POST {API base URL}/chat/completions` — produce either a natural same-language rewrite or a Dutch translation.
- Existing `POST {API base URL}/audio/speech` remains unchanged.

## Data
- Extend the existing local `apiSettings` value with `textModel: string`.
- Validation supplies `gpt-4o-mini` when older stored settings do not contain `textModel`, so upgrades require no migration step.
- Results are held only in the originating tab’s popup and are not persisted or cached.
- The API key remains in extension-local storage with trusted-context-only access.

## Flow

### Grammar
1. The content script detects a non-empty page selection and captures normalized text.
2. Clicking Grammar preserves the captured text, opens the popup in a loading state, and sends `text:rewrite` with a request ID.
3. The background validates sender, request ID, text, and length, then loads API settings.
4. The OpenAI client sends the text-model request with a fixed instruction to preserve language and meaning while correcting and naturalizing the text.
5. The background returns only the generated text or a safe error.
6. The popup ignores stale responses from older request IDs and displays the selectable result.

### Dutch translation
1. Selection capture and popup loading work as in Grammar.
2. The content script sends `text:translate`.
3. The background uses a fixed instruction to translate into Dutch while preserving meaning and tone.
4. The result returns through the same response and popup path.

### Popup lifecycle
1. Changing or clearing the page selection may hide the selection toolbar but does not close an open popup.
2. Selecting text inside the popup does not trigger a page-selection toolbar.
3. Close, Escape, or navigation removes the popup; outside clicks do not.
4. Copy writes the displayed result to the clipboard and shows brief confirmation.

## External
- OpenAI or an OpenAI-compatible HTTPS service supporting `/audio/speech` and `/chat/completions`.
- No new environment variables. The API key, base URL, speech model, and text model are user-entered extension settings.
- Provider requests contain the selected text. README/settings copy will make this behavior clear.
