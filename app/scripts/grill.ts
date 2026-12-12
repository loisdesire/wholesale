import "dotenv/config";
import { readFileSync } from "node:fs";
import { isAIConfigured } from "../src/lib/ai/engine";
import { playConversations } from "../src/lib/ai/eval";

/**
 * Plays messy, human-style chats (a JSON file of {id, turns[]}) against the real model and prints
 * every reply for a person to read. Uses a throwaway business, removed afterwards.
 *   APP_URL= npm run ai:grill -- path/to/chats.json
 */
async function main() {
  if (!isAIConfigured()) {
    console.error("OPENAI_API_KEY is not set.");
    process.exit(2);
  }
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: npm run ai:grill -- chats.json");
    process.exit(2);
  }
  const chats = JSON.parse(readFileSync(file, "utf8")) as { id: string; turns: string[] }[];
  let last = "";
  await playConversations(chats, (id, who, text, note) => {
    if (id !== last) {
      console.log(`\n=== ${id} ===`);
      last = id;
    }
    console.log(who === "customer" ? `  C: ${text}` : `  AI: ${text.replace(/\n/g, "\n      ")}${note ? `\n      [${note}]` : ""}`);
  });
}

main().then(() => process.exit(0), (err) => {
  console.error(err);
  process.exit(1);
});
