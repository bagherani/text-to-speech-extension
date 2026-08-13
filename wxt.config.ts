import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  outDir: "dist",
  vite: () => ({
    build: {
      // Chrome does not reuse preloaded chrome-extension:// modules, so Vite's
      // <link rel="modulepreload"> hints fail and show up as console errors.
      modulePreload: false,
    },
  }),
  manifest: {
    name: "Local Text to Speech",
    description:
      "Play English and Dutch headings, paragraphs, and selected text with OpenAI speech.",
    permissions: ["storage", "offscreen"],
    host_permissions: ["<all_urls>"],
    action: {
      default_title: "Open text to speech settings",
    },
  },
});
