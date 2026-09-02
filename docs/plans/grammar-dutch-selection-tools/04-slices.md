# Vertical Slices: Grammar proofread and Dutch translation

1. **Tracer bullet — selection toolbar and popup:** Replace the selected-text speech button with working Read, Grammar, and Dutch actions; Grammar and Dutch open a persistent, selectable popup with hardcoded representative output while existing speech remains functional.
2. **Real happy path — language processing:** Add typed background requests and the chat-completions client so Grammar returns a natural same-language rewrite and Dutch returns a Dutch translation, including loading, safe error, request-length, and stale-response handling.
3. **Configuration and polish:** Add the separately configurable text model, exact-result copying, Escape/X behavior, selection-inside-popup protection, responsive positioning, accessibility labels/focus states, README documentation, and full typecheck/build/browser regression verification.
