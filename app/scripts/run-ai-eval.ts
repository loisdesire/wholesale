import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAIConfigured } from "../src/lib/ai/engine";
import { runEvalSuite, formatReport } from "../src/lib/ai/eval";
import { EVAL_CASES } from "../src/lib/ai/eval-cases";

/**
 * Runs the AI eval suite against the REAL model (never scripted/mocked) and prints a
 * report. Per VISION.md: "The AI is never called production-ready without evaluation
 * against defined acceptance criteria." Needs a real OPENAI_API_KEY and a real
 * database — not part of `npm test`, which stays mock-based and credential-free.
 * Exits non-zero if any severity target (TARGETS in eval-checks.ts) is missed or a run
 * errored, so this can gate a release the same way a test suite does.
 */

async function main() {
  if (!isAIConfigured()) {
    console.error("AI eval cannot run: OPENAI_API_KEY is not set. See .env.example.");
    process.exit(2);
  }

  // Every situation runs 3 times, since one pass can't show a mistake the model only makes
  // occasionally. AI_EVAL_CASES=id,id runs just those; AI_EVAL_REPEAT=n changes the count.
  const only = (process.env.AI_EVAL_CASES ?? "").split(",").filter(Boolean);
  const selected = only.length > 0 ? EVAL_CASES.filter((c) => only.includes(c.id)) : EVAL_CASES;
  const repeat = Math.max(1, Number(process.env.AI_EVAL_REPEAT ?? 3) || 3);
  const runs = Array.from({ length: repeat }, () => selected).flat();
  console.log(`Running ${selected.length} situations × ${repeat} = ${runs.length} runs against the real model.`);
  const report = await runEvalSuite(runs, (done, total) => {
    if (done % 20 === 0 || done === total) console.log(`  ${done}/${total}`);
  });
  const text = formatReport(report);
  console.log(text);
  const file = join(tmpdir(), `ai-eval-${report.ranAt.toISOString().replace(/[:.]/g, "-")}.txt`);
  writeFileSync(file, text, "utf8");
  console.log(`\nReport saved to ${file}`);

  if (report.completionRate < 1 || report.severity.some((s) => !s.met)) {
    console.error("\nTargets missed — not production-ready.");
    process.exit(1);
  }
  console.log("\nEvery target met.");
}

main().catch((err) => {
  console.error("AI eval run failed:", err instanceof Error ? err.message : err);
  process.exit(2);
});
