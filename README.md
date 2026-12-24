# Aldeb Market Context MCP Server

A read-only remote MCP server for Claude Chat. Claude calls `get_gate_market_context` to fetch public Gate.io market data and Aldeb's skill rules, then generates Dynamic Spread suggestions in the chat. The server does not call Claude's API and needs no Anthropic API key.

## Deploy on Railway

1. Create a Railway service from this repository.
2. Use Node.js 20 or newer. Railway detects `npm start` from `package.json`.
3. Generate a public HTTPS domain for the service.
4. Add that domain to Claude as a custom connector, with `/mcp` at the end and **No sign-in**.

The health endpoint is `/health`. The MCP endpoint is `/mcp`.

## Connect Claude

1. In Claude, open **Customize → Connectors → Add → Add custom connector**.
2. Enter `https://<your-railway-domain>/mcp` and choose **No sign-in**.
3. Add the connector, then enable it for a chat using **+ → Connectors**.
4. From Aldeb's Dynamic Spread configuration, click the sparkle button and send the prefilled prompt in Claude Chat.

The connector returns current public market data, the supplied 10 configuration keys (11 scalar values because `smaPeriods` contains two numbers), valid ranges, and `src/skills/SKILL.md`. Claude produces the suggested JSON in chat. Values must be reviewed and entered manually in Aldeb.

## Local development

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
npm start
```

No credentials or `.env` values are required. The server only exposes public Gate.io market data and a read-only MCP tool. It does not connect to Aldeb's database or exchange accounts and cannot place or change orders.
