import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  outDir: "dist",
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
