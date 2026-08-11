import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import OpenAI from "openai";

const text = process.argv.slice(2).join(" ").trim();

if (!text) {
  console.error(
    'Missing sample text.\nUsage: npm run test:tts -- "Hello, this is a test."',
  );
  process.exit(1);
}

const apiKey = process.env.OPENAI_API_KEY?.trim();
if (!apiKey) {
  console.error("OPENAI_API_KEY is missing from .env.");
  process.exit(1);
}

const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini-tts";
const voice = process.env.OPENAI_VOICE?.trim() || "onyx";
const format = process.env.OPENAI_AUDIO_FORMAT?.trim() || "mp3";
const outputPath = resolve(
  process.env.TTS_TEST_OUTPUT?.trim() || `tts-test-output.${format}`,
);

const client = new OpenAI({
  apiKey,
  baseURL: process.env.OPENAI_BASE_URL?.trim() || undefined,
});

console.log(`Generating speech with ${model} and voice ${voice}...`);

try {
  const response = await client.audio.speech.create({
    model,
    voice,
    input: text,
    response_format: format,
    ...(model === "gpt-4o-mini-tts"
      ? {
          instructions:
            "Speak naturally in the language of the text, using a calm adult male voice.",
        }
      : {}),
  });

  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length === 0) {
    throw new Error("The API returned an empty audio file.");
  }

  await writeFile(outputPath, audio);
  console.log(`Saved ${audio.length.toLocaleString()} bytes to ${outputPath}`);
} catch (error) {
  console.error("Text-to-speech request failed.");

  if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error(error);
  }

  if (error && typeof error === "object") {
    for (const property of ["status", "code", "type", "request_id"]) {
      if (property in error && error[property] !== undefined) {
        console.error(`${property}: ${String(error[property])}`);
      }
    }
  }

  process.exitCode = 1;
}
