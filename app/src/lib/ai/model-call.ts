import OpenAI from "openai";

/**
 * One request to the model. Normally a Chat Completions call with no thinking. When
 * OPENAI_REASONING_EFFORT is set ("low", "medium"…) the model thinks before answering, which
 * OpenAI only allows together with tools on its Responses API, so the request and answer are
 * translated here and the rest of the engine sees no difference.
 */
export function createModelCall(client: OpenAI) {
  const effort = process.env.OPENAI_REASONING_EFFORT;
  if (!effort || effort === "none") {
    return (request: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming) => client.chat.completions.create({ ...request, reasoning_effort: "none" });
  }

  // What the model produced on each of its turns (its thinking included), handed back on the next.
  const produced = new WeakMap<object, OpenAI.Responses.ResponseInputItem[]>();
  const part = (p: OpenAI.Chat.ChatCompletionContentPart): OpenAI.Responses.ResponseInputContent =>
    p.type === "image_url" ? { type: "input_image", image_url: p.image_url.url, detail: "auto" } : { type: "input_text", text: p.type === "text" ? p.text : "" };

  return async (request: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming) => {
    const input: OpenAI.Responses.ResponseInputItem[] = [];
    for (const m of request.messages) {
      if (m.role === "tool") input.push({ type: "function_call_output", call_id: m.tool_call_id, output: m.content as string });
      else if (m.role === "assistant") input.push(...(produced.get(m) ?? [{ role: "assistant" as const, content: (m.content as string) ?? "" }]));
      else input.push({ role: m.role as "system" | "user", content: typeof m.content === "string" ? m.content : (m.content as OpenAI.Chat.ChatCompletionContentPart[]).map(part) });
    }
    const response = await client.responses.create({
      model: request.model,
      input,
      tools: (request.tools ?? []).flatMap((t) =>
        t.type === "function" ? [{ type: "function" as const, name: t.function.name, description: t.function.description, parameters: t.function.parameters ?? null, strict: false }] : [],
      ),
      reasoning: { effort: effort as OpenAI.ReasoningEffort },
      store: false,
      include: ["reasoning.encrypted_content"],
    });

    const calls = response.output.filter((o): o is OpenAI.Responses.ResponseFunctionToolCall => o.type === "function_call");
    const message = {
      role: "assistant" as const,
      content: response.output_text || null,
      refusal: null,
      ...(calls.length > 0 ? { tool_calls: calls.map((c) => ({ id: c.call_id, type: "function" as const, function: { name: c.name, arguments: c.arguments } })) } : {}),
    } as OpenAI.Chat.ChatCompletionMessage;
    produced.set(message, response.output as OpenAI.Responses.ResponseInputItem[]);
    return { choices: [{ message }] };
  };
}
