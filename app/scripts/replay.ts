/**
 * Plays saved customer chats against the real AI, using a COPY of a real catalogue and its photos,
 * so two models or two sets of instructions can be read side by side.
 *
 *   docker compose exec -T db psql -U wholesale -d postgres -c "CREATE DATABASE wholesale_replay TEMPLATE wholesale;"
 *   DATABASE_URL=...wholesale_replay DIRECT_URL=...wholesale_replay OPENAI_MODEL=... npx tsx scripts/replay.ts scripts/chats/x.json
 *
 * Refuses any database whose name doesn't end in "_replay".
 */
import dotenv from "dotenv";
import { readFileSync } from "node:fs";
import OpenAI from "openai";

dotenv.config();

async function main() {
  const name = new URL(process.env.DATABASE_URL ?? "postgresql://x/none").pathname.slice(1);
  if (!name.endsWith("_replay")) throw new Error(`Refusing to replay into "${name}": the database name must end in "_replay".`);

  // Count tokens across every model call, to work out what a reply costs.
  const used = { input: 0, output: 0, calls: 0 };
  const proto = OpenAI.Chat.Completions.prototype as unknown as { create: (...a: unknown[]) => Promise<{ usage?: { prompt_tokens: number; completion_tokens: number } }> };
  const create = proto.create;
  proto.create = async function (this: unknown, ...args: unknown[]) {
    const res = await create.apply(this, args);
    used.calls++;
    used.input += res.usage?.prompt_tokens ?? 0;
    used.output += res.usage?.completion_tokens ?? 0;
    return res;
  };

  // The thinking mode (OPENAI_REASONING_EFFORT) goes through the newer call: count that too.
  const newer = OpenAI.Responses.prototype as unknown as { create: (...a: unknown[]) => Promise<{ usage?: { input_tokens: number; output_tokens: number } }> };
  const respond = newer.create;
  newer.create = async function (this: unknown, ...args: unknown[]) {
    const res = await respond.apply(this, args);
    used.calls++;
    used.input += res.usage?.input_tokens ?? 0;
    used.output += res.usage?.output_tokens ?? 0;
    return res;
  };

  const { prisma } = await import("../src/lib/prisma");
  const { transaction } = await import("../src/lib/db");
  const { runAIAssist } = await import("../src/lib/ai/engine");
  const { findOrCreateCustomerByPhoneTx } = await import("../src/lib/customers");

  const org = await prisma.organization.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const member = await prisma.membership.findFirstOrThrow({ where: { organizationId: org.id }, orderBy: { role: "asc" } });
  const chats = JSON.parse(readFileSync(process.argv[2], "utf8")) as { id: string; turns: string[] }[];

  let replies = 0;
  for (const [i, chat] of chats.entries()) {
    console.log(`\n=== ${chat.id} (${process.env.OPENAI_MODEL}) ===`);
    const { customerId, conversationId } = await transaction(org.id, async (tx) => {
      const customer = await findOrCreateCustomerByPhoneTx(tx, org.id, `tg_replay${Date.now()}${i}`, "Replay Customer");
      const conversation = await tx.conversation.create({ data: { organizationId: org.id, customerId: customer.id, channel: "TELEGRAM", status: "NEW" } });
      return { customerId: customer.id, conversationId: conversation.id };
    });
    for (const body of chat.turns) {
      console.log(`\nCUSTOMER: ${body}`);
      await transaction(org.id, (tx) => tx.message.create({ data: { conversationId, direction: "INBOUND", sender: "CUSTOMER", body } }));
      const turn = await runAIAssist({ organizationId: org.id, conversationId, customerId, createdById: member.userId });
      replies++;
      const photos = (turn.matchedProductImages ?? []).map((p) => p.caption.split(" — ")[0]);
      const note = photos.length ? `[Photo sent: ${photos.join("; ")}]\n` : "";
      await transaction(org.id, (tx) => tx.message.create({ data: { conversationId, direction: "OUTBOUND", sender: "AI", body: note + turn.replyText } }));
      console.log(`BOT: ${note}${turn.replyText}`);
      console.log(`(tools ${JSON.stringify(turn.toolCalls)})`);
      if (turn.draftOrder) console.log(`(order ${turn.draftOrder.reference})`);
      if (turn.needsStaff) console.log("(flagged for staff)");
    }
  }
  console.log(`\nUSAGE replies=${replies} calls=${used.calls} input=${used.input} output=${used.output}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
