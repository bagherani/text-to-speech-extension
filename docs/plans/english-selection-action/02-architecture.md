# Architecture: English selection action

## Fit
- The existing content-script selection toolbar gains an English action and reuses the current result popup, copy behavior, positioning, and translated-result speech control.
- The existing typed message union gains an English translation request.
- The background message dispatcher reuses the current text-processing path and adds an English-specific prompt.
- The existing chat-completions client and configurable text model remain unchanged.

## Endpoints
- No extension-owned endpoint.
- Existing `POST {API base URL}/chat/completions` produces the natural English translation.

## Data
- No new persisted data.
- The selected text and generated result remain in memory in the current tab.
- The API key and text model continue to use existing extension-local settings.

## Flow
1. The content script captures the selected text and displays the En action.
2. Clicking En opens the existing result popup in a loading state and sends an English translation message with a request ID.
3. The background validates the message, normalizes the text, enforces the existing length limit, and loads API settings.
4. The OpenAI client sends the selected text with a fixed instruction to translate it into natural English while preserving meaning, tone, and formality.
5. The background returns the generated text or a safe error.
6. The content script ignores stale responses and renders the result in the existing popup.

## External
- Existing OpenAI or OpenAI-compatible HTTPS service supporting `/chat/completions`.
- No new environment variables or browser permissions.
