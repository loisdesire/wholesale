import { NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { authenticateMcpRequest } from "@/lib/agents/mcp-auth";
import { listPendingActionCards } from "@/lib/agents/action-cards";
import { runProactiveOwnerBrief } from "@/lib/agents/owner-brief";

const MCP_TOOLS = [
  {
    name: "get_open_orders",
    description: "List recent open wholesale orders (draft, confirmed, partly shipped) with buyer and balance.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Max orders to return (default 15)" },
      },
    },
  },
  {
    name: "check_stock",
    description: "Search active catalogue products by name or SKU to check available stock, MOQ, and unit price.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Optional product name or SKU filter" },
      },
    },
  },
  {
    name: "get_pending_action_cards",
    description: "List pending AI action cards waiting for owner approval (transfer receipts, payment reminders, low stock).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "run_desk_brief",
    description: "Run a proactive desk check across unpaid orders, stale drafts, low stock, and waiting chats.",
    inputSchema: { type: "object", properties: {} },
  },
];

export async function POST(req: Request) {
  const org = await authenticateMcpRequest(req);
  if (!org) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized: invalid or missing Bearer MCP key." } },
      { status: 401 },
    );
  }

  let body: { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }

  const id = body.id ?? null;
  const method = body.method ?? "";
  const params = body.params ?? {};

  if (method === "initialize") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: `${org.name} Wholesale MCP`, version: "1.0.0" },
      },
    });
  }

  if (method === "tools/list") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS },
    });
  }

  if (method === "tools/call") {
    const toolName = String(params.name ?? "");
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    const db = tenantDb(org.id);

    if (toolName === "get_open_orders") {
      const limit = Math.min(30, Math.max(1, Number(args.limit ?? 15)));
      const orders = await db.order.findMany({
        where: { organizationId: org.id, status: { in: ["DRAFT", "CONFIRMED", "PARTIALLY_FULFILLED"] } },
        include: { customer: { select: { name: true, phone: true } }, payments: { select: { amountCents: true } } },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      const result = orders.map((o) => {
        const paid = o.payments.reduce((s, p) => s + p.amountCents, 0);
        return {
          reference: o.reference,
          status: o.status,
          buyer: o.customer.name ?? o.customer.phone,
          total: formatMoney(o.totalCents),
          balanceDue: formatMoney(Math.max(0, o.totalCents - paid)),
          createdAt: o.createdAt.toISOString(),
        };
      });
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] },
      });
    }

    if (toolName === "check_stock") {
      const q = typeof args.query === "string" ? args.query.trim() : "";
      const products = await db.product.findMany({
        where: {
          organizationId: org.id,
          active: true,
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { sku: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          stockMovements: { select: { physicalDelta: true, reservedDelta: true, damagedDelta: true } },
        },
        take: 25,
      });
      const result = products.map((p) => ({
        sku: p.sku,
        name: p.name,
        price: formatMoney(p.priceCents),
        moq: p.moq,
        availableStock: p.stockMovements.reduce(
          (s, m) => s + m.physicalDelta - m.reservedDelta - m.damagedDelta,
          0,
        ),
      }));
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] },
      });
    }

    if (toolName === "get_pending_action_cards") {
      const cards = await listPendingActionCards(org.id, { limit: 20 });
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(cards, null, 2) }] },
      });
    }

    if (toolName === "run_desk_brief") {
      const brief = await runProactiveOwnerBrief(org.id);
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(brief, null, 2) }] },
      });
    }

    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unknown tool: ${toolName}` },
    });
  }

  return NextResponse.json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}
