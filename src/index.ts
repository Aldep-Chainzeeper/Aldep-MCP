import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { gateMarketSnapshot } from "./market.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

const requestsByIp = new Map<string, { count: number; resetAt: number }>();
const rateLimit = 12;
const rateWindowMs = 60_000;

app.use("/mcp", (req, res, next) => {
  const now = Date.now();
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  let entry = requestsByIp.get(clientIp);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + rateWindowMs };
    requestsByIp.set(clientIp, entry);
  }
  entry.count += 1;

  if (requestsByIp.size > 5_000) {
    for (const [ip, value] of requestsByIp) {
      if (value.resetAt <= now) requestsByIp.delete(ip);
    }
  }

  if (entry.count > rateLimit) {
    res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
    res.status(429).json({ error: "MCP request limit exceeded; try again shortly." });
    return;
  }
  next();
});

const configurationSchema: any = {
  pulse_rate: z.enum(["fast", "normal", "relaxed"]),
  timeFrame: z.enum(["5m", "15m", "30m", "1h", "4h", "1d"]),
  smaPeriods: z.tuple([z.number().int().min(1).max(200), z.number().int().min(1).max(200)]),
  baseSpread: z.number().min(0.01).max(10),
  orderLevels: z.number().int().min(1).max(10),
  inventoryBias: z.number().min(0).max(1),
  inventoryUsage: z.number().min(1).max(100),
  orderDecay: z.number().min(0).max(1),
  sensitivity: z.number().min(0.1).max(5),
  lossThreshold: z.number().min(0).max(100),
};

app.all("/mcp", async (req, res) => {
  const server = new McpServer({ name: "aldeb-market-context", version: "1.0.0" });
  server.registerTool<any, any>(
    "get_gate_market_context",
    {
      title: "Get Gate.io market context for Aldeb settings",
      description:
        "Fetches public Gate.io spot ticker, recent 5-minute candles, and order book, plus Aldeb's skill rules so Claude can recommend all 11 Dynamic Spread values. This tool only reads public market data; it never accesses accounts or places trades.",
      inputSchema: {
        pair: z.string().regex(/^[A-Z0-9]{2,20}_[A-Z0-9]{2,20}$/, "Use a Gate.io pair such as BTC_USDT"),
        currentConfiguration: z.object(configurationSchema),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ pair, currentConfiguration }: any) => {
      try {
        const [market, skillInstructions] = await Promise.all([
          gateMarketSnapshot(pair),
          readFile(join(process.cwd(), "src", "skills", "SKILL.md"), "utf8"),
        ]);
        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({
              purpose:
                "Use the included skill as governing instructions. Return all 11 Dynamic Spread values as a JSON object in Claude Chat for user review. Do not claim the values were applied.",
              currentConfiguration,
              allowedRanges: {
                pulse_rate: ["fast", "normal", "relaxed"],
                timeFrame: ["5m", "15m", "30m", "1h", "4h", "1d"],
                smaPeriods: [1, 200], baseSpread: [0.01, 10], orderLevels: [1, 10],
                inventoryBias: [0, 1], inventoryUsage: [1, 100], orderDecay: [0, 1],
                sensitivity: [0.1, 5], lossThreshold: [0, 100],
              },
              market,
              skillInstructions,
            }),
          }],
        };
      } catch (error) {
        return {
          isError: true as const,
          content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Market context request failed" }],
        };
      }
    },
  );

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.get("/health", (_req, res) => res.json({ status: "ok", service: "aldeb-market-context-mcp" }));

app.listen(Number(process.env.PORT || 8080), "0.0.0.0", () => {
  console.log(`Aldeb MCP server listening on port ${process.env.PORT || 8080}`);
});
