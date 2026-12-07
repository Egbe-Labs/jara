# Agentic Vaults

The current app is the [autonomous paper-trading vault](TRADING.md). Run `npm.cmd start` and open http://127.0.0.1:3002. The instructions below apply to the archived transfer prototype and use `npm.cmd run start:legacy` instead of `npm.cmd start`.

A testnet vault prototype with bounded delegation and a read-only mainnet TapeOut policy inspector. Vault authorization is enforced by the testnet contract.

## Run locally

Use Node.js 22+ and npm.

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd test
npm.cmd start
```

Open http://127.0.0.1:3000. The TapeOut panel works independently of a vault deployment when the public RPC is reachable. It verifies the published netlist digest, processor registration, circuit shape and result at a pinned mainnet block using read-only calls. Try seven-day debt buckets 17 and 18.

Run `npm.cmd run check:tapeout` for the same verification without the dashboard.

## Deploy on X Layer testnet

1. Copy `.env.example` to `.env`. Supply a funded, dedicated testnet owner key and independent high-entropy values for the agent encryption password and operator token. Get testnet OKB from the [OKX faucet](https://web3.okx.com/xlayer/faucet). Never use an account with real funds.
2. Run `npm.cmd run build`, then `npm.cmd run deploy`. The script validates chain ID 1952 and writes confirmed transaction hashes and addresses to `data/deployment.json`. If a deployment stops after creating the token, reconcile its printed receipt and `data/token-deployment.json` before retrying. Remove the owner key from `.env` before starting the dashboard.
3. Generate the dedicated agent key with `node --env-file=.env scripts/agent-key.mjs`. Fund the printed agent address with minimal testnet OKB. The encrypted key is stored locally. Protect `.env` and `data/` with OS access controls. To rotate, generate a fresh key in a separate operator directory, update the delegated signer from the owner wallet, and replace the local encrypted signer only after confirmation.
4. Run `npm.cmd start`. From the owner wallet on chain 1952, approve and deposit 200 VTEST, configure cap 25 and budget 100 with a test recipient, and delegate the agent for 24 hours. Wait for confirmations between dependent steps. Use the operator token to trigger a payment.

## Architecture and limits

The dashboard creates typed owner transactions for the browser wallet. The local server builds a single typed transfer from structured data, checks the vault, and signs only a testnet call to the configured vault. This is a deterministic agent prototype. The objective is descriptive. There is no model-based planning. The contract enforces expiry, pause and authorization version, allowlist, caps, token balance, and rolling spend. The journal is local to one server process. On an uncertain broadcast it retains the transaction hash and blocks new sends until chain reconciliation. A permanently dropped transaction requires operator reconciliation. The dashboard reports two successor blocks as its application confirmation threshold.

The process binds localhost. A public judge deployment requires a separate hosted configuration with public read-only access and no exposed signer or test operator token. Production custody, high availability, mainnet execution, and arbitrary tokens are out of scope. Contracts are unaudited.

See [demo.md](demo.md) and [submission.md](submission.md) for evidence and release requirements.
