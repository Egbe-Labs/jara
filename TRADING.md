# Autonomous trading vault

Run `npm.cmd install` and `npm.cmd start`, then open http://127.0.0.1:3002. The older transfer prototype is available with `npm.cmd run start:legacy`.

The vault starts with $100,000 of paper cash. Start the agent for autonomous replay, run one cycle to inspect its choice, or run the oversized option stress test to observe a deterministic rejection. The watchlist uses imaginary tickers and synthetic quotes. Long stock, long calls, long puts and closing sells are supported. Contracts use a 100-share multiplier and simplified cash settlement at replay expiry. Fees, dividends, assignment, spreads beyond the fixture, and live liquidity are outside this simulator. Session state is in memory.

The owner sets the objective, reserve, exposure limits, option premium budget, and drawdown threshold. The agent samples candidates using momentum, mean reversion, and breakout scores. Its built-in ensemble is stochastic. To use a model, set `TRADE_MODEL_URL` (HTTPS chat completions endpoint), `TRADE_MODEL_NAME` and `TRADE_MODEL_KEY` in the local environment. A configured model chooses among pre-sized structured candidates or holds. It receives the objective and synthetic candidate data. It has no broker or policy permissions.

Each proposal is checked against the latest paper snapshot. Integer-cent limits and long-only position controls generate ten booleans. A compiled [TAP-02](https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-02.md) NAND netlist combines them and must agree with the reference predicate for the simulated broker to fill. The audit log exposes the order, individual checks, packed circuit input, output and digest.

In **Require live X Layer agreement** mode, adjacent checks are paired into five booleans and passed to Tape Pool Policy #1's five flag inputs while its term and debt inputs remain fixed at zero. In that slice the deployed circuit computes a five-way AND. Its original application is credit policy. This adapter uses its boolean composition and does not treat the original credit limits as trading rules. The read adapter verifies the registered processor, netlist digest, metadata and output at a pinned mainnet block. A mismatch or unavailable RPC blocks the fill. No transaction or signature is used for the mainnet read.

The paper broker and policy authorization run in the local process. There is no custody, live-data feed, real broker route or on-chain execution claim. The local trading-specific netlist is unpublished. Live mode reuses the published third-party circuit for verification. Stock and option fills are represented as paper ledger changes.

Run `node --test test/trading.test.mjs` for the trading engine suite.
