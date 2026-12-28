# Local Text to Speech Chrome Extension

Reads English and Dutch headings, paragraphs, and selected text with OpenAI
speech. Selected text can also be proofread naturally in its original language
or translated into Dutch, English, or Persian. Generated MP3 files are cached
locally by the extension.

## Run locally

1. Install and build:

   ```sh
   npm install
   npm run build
   ```

2. Open `chrome://extensions`, enable **Developer mode**, and choose
   **Load unpacked**.
3. Select `dist/chrome-mv3`.
4. Open the extension settings and enter your API key, HTTPS API base URL,
   speech model, and text model.

Rebuild and reload the extension after changing source files. For development
with automatic rebuilds, run `npm run dev`.

## Configure the extension

Before using the extension, click its Chrome toolbar icon and set:

- your OpenAI or OpenAI-compatible API key;
- the HTTPS API base URL, speech model, and text model;
- the narrator, reading speed, and optional speaking instructions.

Speech preferences are synced through Chrome and apply when the next reading
starts. Generated audio is cached separately for each combination of settings.

## Use selected-text tools

Highlight text on a webpage to show five actions:

- **▶ Read** — read the selection aloud;
- **Aa Grammar** — correct grammar, spelling, punctuation, and awkward wording
  while preserving the original language, meaning, and tone;
- **NL Dutch** — translate the selection from any source language into natural
  Dutch.
- **En** — translate the selection from any source language into natural
  English.
- **Fa** — translate the selection from any source language into natural
  Persian.

Grammar and translation results remain open until you close them with **X** or
**Escape**. The result can be selected manually or copied with **Copy**. Dutch
Translation results also include a play button for listening with the configured
voice and speed.

The API key is stored in Chrome's extension-local storage, restricted to
trusted extension pages, and is not synced or embedded in build output. Like
all credentials used by client-side software, it remains accessible to someone
who controls your Chrome profile. For centrally managed or distributed
extensions, use a backend proxy instead of a provider API key.

Selected text is sent to the configured API service when you use Read, Grammar,
Dutch, En, or Fa. Grammar, Dutch, English, and Persian results are kept only in
the current page popup and are not cached by the extension.

## Test OpenAI speech separately

Run the standalone test with any sample text:

```sh
npm run test:tts -- "Hallo, dit is een test."
```

Copy `.env.example` to `.env` and set a separate development key before running
the command. It saves the response as `tts-test-output.mp3` in the project
root. Request errors are printed in the terminal. Set `TTS_TEST_OUTPUT` in
`.env` to choose a different output path.
