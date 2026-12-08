# Jara

**Agentic Trading for everyone**

Jara is an autonomous trading vault for stocks and options. The owner sets the mandate, the agent proposes trades using Alpaca quotes, and deterministic risk checks gate the order through TapeOut on X Layer. The public demo uses real quotes and live circuit decisions with simulated fills.

[Open Jara](https://jara-agentic-trading.zero-one-tec-0574.chatgpt.site) · [Watch the three-minute demo](https://jara-hackathon-demo.zero-one-tec-0574.chatgpt.site/?v=2) · [Demo script and evidence](demo.md)

## TapeOut integration

The owner chooses allowed instruments, strategies, and limits for spread, order size, exposure, cash reserve, and options premium. Jara evaluates ten local checks and folds them into five flags. It then calls Tape Pool Policy circuit #1 on X Layer mainnet at processor `0xdc76f123838b5398A173D215a2c8338Ad189C9a8`. With live verification enabled, the simulator fills only if local checks pass and the circuit agrees. An unavailable or disagreeing circuit blocks the fill.

The demo shows a stock-only mandate, an approved ANT buy (`0x01`), and a blocked NVDA call (`0x00`). The decision view shows the rules, packed circuit input, result, and block. See the [verified decisions](demo.md) for exact inputs and blocks.

## Run locally

Use Node.js 22 or later. Run `npm start`, then open [http://127.0.0.1:3002](http://127.0.0.1:3002). The local app starts with illustrative replay quotes and needs no credentials. Use **Run one cycle** to propose an order, or select **Require live X Layer agreement** in the mandate to verify it against TapeOut.

Run `npm test` for the trading engine and market-data adapter tests.
