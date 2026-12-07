# Agentic Vaults — PRD v0.2

**Status:** Proposed testnet MVP  
**Target:** X Layer testnet. TapeOut Accelerate submission is conditional on §8.  
**Implementation lead:** Codex

## 1. Product and users

Build programmable financial accounts with bounded delegation. An owner funds a vault and authorizes an agent to make transfers within explicit rules. The agent proposes actions and gives a short user-facing rationale. The vault contract independently enforces authority and limits.

The initial user is a treasury owner paying approved suppliers. Agent developers need a typed way to propose and execute those payments. Businesses and DAOs are follow-on users. The product differentiates through agent-oriented policy setup, explainable decisions, and reproducible evidence of policy enforcement.

## 2. MVP scope

One owner, one active delegated signer per vault, one network, one fixed test ERC-20, and transfers only. Support vault creation, funding, policy setup, delegation, autonomous execution of permitted transfers, rejected attempts, history, pause/resume, rotation/revocation, and owner withdrawal. Multiple vaults per owner are desirable. Local fixtures may support development and rehearsal. Core release evidence requires real testnet receipts.

Swaps are optional follow-on work with separate asset and slippage controls. Exclude arbitrary calldata, pooled funds, leverage, yield, bridges, product token issuance, and live customer funds. A fixture ERC-20 for testing is permitted.

## 3. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| F01 | Connect wallet, create vault, and enforce owner-only administration | Must |
| F02 | Deposit and withdraw the supported asset and show confirmed balances | Must |
| F03 | Configure and version per-transfer cap, rolling budget and recipient allowlist. Configure expiry with the delegation | Must |
| F04 | Register, rotate, renew and revoke the delegated signer | Must |
| F05 | Run a bounded agent task that reads current state and proposes a typed transfer | Must |
| F06 | Provide deterministic preflight rule codes and enforce every hard constraint in the vault | Must |
| F07 | Submit permitted transfers, reconcile receipts and handle failures | Must |
| F08 | Pause and resume delegated execution with explicit pending and confirmed UI states | Must |
| F09 | Show proposal, decision and transaction history with actual explorer links | Must |
| F10 | Demonstrate reproducible use of TapeOut on X Layer with evidence described in §8 | Must for contest submission |
| F11 | Add a bounded DEX adapter after core acceptance | Could |

## 4. Contract policy and accounting

- Use positive integer token base units. Fix the network and asset at deployment. Use a conventional test ERC-20 with exact transfer amounts and no rebasing, transfer fees or callbacks. The owner can withdraw during pause. Owner withdrawals and deposits do not affect delegated spending.
- Evaluate recipient allowlist, per-transfer cap, remaining budget, balance, pause state, active signer, current authorization version, action deadline and delegation expiry. Default deny. Deadlines and expiry are exclusive. Enforce all checks and update spending in the same transaction as the transfer. Failed transfers leave accounting and authorization consumption unchanged.
- Use a ring of 25 tagged UTC-hour buckets indexed by floor(block timestamp / 3600). At hour H, count buckets H−24 through H inclusive. Reset a slot only when assigning it a new hour tag. This includes every transfer from the preceding 24 hours and may retain some spend for up to one extra hour. Display this conservative behavior and compute projected rollover from the same bucket rules. Reads examine at most 25 slots and a successful transfer updates one bucket. Record worst-case gas from tests.
- Store buckets per vault independently of policy and signer. With current consumption S and current limit B, remaining budget is max(0, B−S). Raising or lowering B takes effect in chain order. Lowering it below S blocks further delegated transfers until enough spend ages out or the limit rises. Changes to the cap or recipient list apply in chain order. The window, asset and accounting unit are immutable in the MVP.
- Pause, resume, edit policy, register, renew, rotate or revoke increments a single authorization version. An earlier-version action stays invalid after resume or re-registration. Revocation and pause affect transactions ordered after the respective operation, including later transactions in the same block. A pending owner transaction provides no execution guarantee. Display pending and confirmed owner actions separately.

## 5. Agent authorization and custody

Use direct submission from the currently registered agent EOA. The signed chain transaction binds the chain ID, destination vault and typed transfer calldata. Calldata includes asset, recipient, amount, authorization version and action deadline. The account transaction nonce provides replay protection. Serialize nonce allocation per signer across vaults. Replacements for automatic retries must preserve the same action payload and nonce. Resolve an uncertain broadcast by checking the transaction hash and nonce before retrying. Any new attempt after a mined failure requires fresh evaluation and an explicit attempt record. No relayer or separately signed intent in the MVP. A future relayer would require its own domain-separated typed signature and replay design.

Keep the test-only signer in a dedicated server-side signing component with durable encrypted key storage and limited test gas. Expose a typed transfer operation restricted to the configured chain and vaults. The signing component validates payloads independently of the model. Keep agent and owner keys out of prompts, browser bundles, source and logs. If compromise is suspected, the owner pauses or revokes, registers a fresh signer, and reconciles pending transactions. A leaked key can still act within confirmed contract limits until an owner control takes effect in chain order.

## 6. Agent, history and dashboard

The owner starts an agent run with an objective and a structured payment request containing recipient, amount and a unique request ID. The default demo allows one submitted action per run within 60 seconds. The runtime reads policy and balance, proposes a typed action, validates it, preflights it and submits it if permitted. No per-action owner signature follows the run trigger. Free-text objectives guide the model. Contract state grants authority. Missing or uncertain state halts submission. The rationale is informational.

Assign each proposal a stable intent ID. Deduplicate the request by vault and request ID, and identify each transaction attempt by hash. Record the authorization version and block reference used during preflight. Use stable rule codes such as CAP_EXCEEDED, RECIPIENT_DENIED, STALE_VERSION and BUDGET_EXCEEDED. Record preflight denials in application history. Confirmed contract reverts have failure receipts and no durable revert events. Show a decoded rule code only when supported by evidence, otherwise show a generic revert.

Track proposed, preflight denied, ready, submitted, included, confirmed, reverted, replaced, dropped and reorged states as applicable. Keep replacement hashes attached to the same logical action. Index successful events and reconcile receipts by block hash and transaction hash. Use a configurable confirmation threshold with a provisional demo default of two successor blocks. Recheck canonicality and roll back orphaned inclusions and derived balances. Label the threshold as application confirmation, with protocol finality tracked separately if supported.

Provide a responsive dashboard with confirmed balance, remaining budget, active signer, authorization version and activity. Vault detail shows rules, objective, proposal rationale, rule codes and real explorer receipts. Make emergency pause prominent. Include explicit network labels, accessible text, and loading, empty and failure states. Clearly label seeded fixtures.

## 7. Architecture and release

Use a small stack comprising the vault contract, dashboard, bounded agent runtime, signing component and durable history store. Preflight is advisory. Use established libraries, restrict token behavior, protect against reentrancy and replay, and keep credentials out of logs. Document gas limits, the confirmation policy, operational recovery and unaudited status. Keep all fund movement on testnet.

Deliver code, tests, configuration example, README with reproducible setup and deployment commands, architecture and security notes, and a three-minute demo script. Include deployment addresses and receipts when observed. Record completed work, deviations and outstanding dependencies. Future work includes multiple agents, recurring payments, reviewed DeFi adapters and external audit. Potential revenue includes monitoring subscriptions, developer API plans and enterprise integrations. Production custody and investment features require jurisdiction-specific review.

## 8. X Layer and TapeOut verification — 7 December 2026

| Item | Evidence and remaining check |
|---|---|
| X Layer network | OKX documents testnet chain ID 1952, OKB gas, RPC endpoints `https://testrpc.xlayer.tech/terigon` and `https://xlayertestrpc.okx.com/terigon`, and the testnet explorer. OKX publishes a faucet and deployment documentation. Before release, corroborate the configured RPC with live `eth_chainId`, acquire gas, deploy and verify contracts, and open actual receipt links. Faucet access and deployment are untested. [Network and deployment docs](https://web3.okx.com/onchainos/dev-docs/xlayer/developer/build-on-xlayer/network-information) · [Faucet](https://web3.okx.com/xlayer/faucet) |
| Test asset and finality | No token address is selected. Select and verify the exact test ERC-20 address, decimals and behavior, or deploy a fixture token. Validate confirmation behavior on the chosen RPC. Two successor blocks is a product default pending that check. |
| TapeOut capability | TapeOut lists circuit evaluation (TAP-02) and proof-verified reads (TAP-21) as drafts. Published specifications alone leave the deployment, interfaces and compatibility with this vault unverified. Identify the exact network, supported tool/version, deployed address and ABI, access requirements and fees. Reproduce a read or evaluation against real X Layer data. [TapeOut specifications](https://github.com/TapeOutProtocol/TAPs) |
| Contest | OKX lists a provisional deadline of **7 December 2026 at 23:59 UTC (8 December at 00:59 WAT)** and requires use of TapeOut on X Layer. An existing processor may be used. The published rules do not explicitly establish that the proposed testnet setup qualifies. Confirm the final deadline, form availability, participant eligibility and acceptance of the precise testnet/read-only integration before claiming eligibility. [Official event rules](https://web3.okx.com/xlayer/build-x-series) |

For F10, the minimum proposed integration is a real read of a TapeOut circuit, contract or onchain artifact on X Layer that lets users reproduce an independent policy check. Display the network, address, circuit ID or artifact identifier, policy version, digest and evaluation result. Demonstrate a permitted case and a denied case, and document which checks the vault enforces independently. A local fixture may illustrate the feature while live access is pending.

OKX links to a submission form. The form itself could not be accessed during this review, so its current acceptance status remains open.

Consider proof-enforced execution only after verifying a deployed onchain verifier and its trust model. Any adopted proof must bind the exact transfer, vault, chain, authorization version and deadline, with replay protection and mandatory verification in the execution path. An artifact-only integration supports independent inspection. Core vault operation remains available without TapeOut, with integration unavailable shown explicitly. Contest submission requires live integration evidence, organizer acceptance of the chosen network and integration, and timely submission materials. Any paid or mainnet action requires separate owner authorization.

### Live read-only results — 7 December 2026

| Check | Result |
|---|---|
| Primary testnet RPC | `https://testrpc.xlayer.tech/terigon` returned chain ID `0x7a0` (1952). Its `latest`, `safe` and `finalized` block tags returned distinct blocks `0x2de9c6b`, `0x2de9b98` and `0x2de9688`, respectively. The latest block timestamp was 01:11:44 WAT. This confirms tag support at the sampled endpoint. Keep two successor blocks labeled as application confirmation. |
| Secondary testnet RPC and faucet | Requests to the documented OKX fallback timed out in this run. The OKX faucet page was reachable, but gas acquisition, token selection and deployment remain open. The explorer could not be checked from the web tool. |
| TapeOut on mainnet | `https://rpc.xlayer.tech` returned chain ID `0xc4` (196) and head `0x4a3a427` during the initial sample. The documented factory `0x1f09DAeFA827f02CBb40967cc91b259763760761` returned 130 bytes of runtime code and `isSealed() = false`. Subsequent reads returned `cpuCount() = 495` and `cpuAt(0) = 0x839bdd6fa7a66416a609a735e11de5411b98574e`. The calls used `latest` individually. This verifies that the factory can be queried and a processor resolved. A policy-specific circuit, evaluation and verifier compatibility remain open. [Factory deployment](https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-10.md#deployments) · [Read selectors](https://github.com/TapeOutProtocol/TapeKit/blob/main/kernel/src/selectors.js) |
| TapeOut on testnet | The same factory address returned empty bytecode and an empty call result on chain 1952. The checked TapeOut deployment documentation supplies no alternate chain-1952 factory address. This leaves separate testnet deployments unverified. |
| Contest decision | **Testnet-only eligibility is unconfirmed.** The organizer requires real TapeOut use on X Layer and permits existing processors, but its rules do not expressly accept chain 1952. The proposed testnet-only integration has no verified TapeOut deployment. A testnet vault with a meaningful read of existing TapeOut data on chain 196 is the stronger candidate under the published wording and requires no mainnet write. It still requires a policy-relevant integration, evidence and confirmation of eligibility for the mixed-network entry. The official deadline remains provisional and form availability remains unverified. [Event requirements and FAQ](https://web3.okx.com/xlayer/build-x-series) |

For contest development, prefer the mixed-network candidate above. Show the chain IDs for vault execution and TapeOut reads separately. Keep TapeOut reads advisory and leave the vault as the sole enforcement boundary. No wallet or transaction was used in these checks.

### Verified policy circuit and organizer inquiry — 7 December 2026

**Circuit:** Tape Pool Policy #1, processor `0xdc76f123838b5398A173D215a2c8338Ad189C9a8`, X Layer mainnet (196). The documented TapeOut factory returned true for `isCPU(processor)`. The processor returned the name Tape Pool Policy and an owner for token #1 at block `0x4a3a4bd`. At block `0x4a3a4e5`, `circuitInfo(1)` returned 12 inputs, one output, zero state bits and 44 gates. `netlist(1)` returned 308 bytes. Read-only `eval(1, inputs)` returned the following decoded output bytes, consistent with the publisher's source. [Publisher source and input encoding](https://github.com/TapePool/TapePool-Dapp/blob/main/src/libraries/PolicyV1.sol) · [TapeOut read interface](https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-02.md)

| Input | Meaning | Output |
|---|---|---|
| `0xc40f` | Seven-day term, debt bucket 17, all five checks true | `0x01` (allow) |
| `0xc80f` | Seven-day term, debt bucket 18, all five checks true | `0x00` (deny) |

This is a third-party **credit policy**, relevant as a working example of threshold and eligibility checks. Its term-dependent debt thresholds do not implement the vault's transfer cap, recipient allowlist or rolling budget. Use the circuit as a read-only policy verification example in the dashboard. F10 remains open until an app integrates a policy check with demonstrated product value. Keep the vault's transfer rules enforced on testnet and show the mainnet result with its processor, circuit ID, block and exact input. Attribute the underlying circuit to TapePool.

**Organizer status:** Unconfirmed. OKX directs event inquiries to the [OKX Agent X Builder Hub invite](https://t.me/%2B-7ouB60aYig2MmM1). The public invite provides no messaging access, and this session had no authenticated Telegram channel available. No inquiry was sent. The [published event rules](https://web3.okx.com/xlayer/build-x-series) permit using existing TapeOut circuits and do not expressly address this mixed-network setup.

> For TapeOut Accelerate, does an app qualify if its vault and all fund-moving transactions run on X Layer testnet (1952), while its dashboard uses read-only calls to evaluate an existing TapeOut policy circuit on X Layer mainnet (196)? We would provide the app link, processor address, circuit ID and reproducible examples. Is advisory evaluation sufficient, or must the circuit directly affect the transaction decision?

### Contest submission checklist under the published rules

Use the [official event rules and submission form](https://web3.okx.com/xlayer/build-x-series) as the authority for submission. This checklist supersedes any earlier suggestion to make an organizer reply a mandatory release gate. The event page explicitly permits existing TapeOut circuits. It does not explicitly address a testnet vault paired with read-only mainnet evaluation. Record that distinction in submission materials and leave eligibility unconfirmed.

- Enter as an app. Provide a working access link and explain which TapeOut feature the app uses. Include the mainnet processor address and circuit ID, testnet vault address, and reproducible evaluation inputs and outputs.
- Demonstrate a functional vault and meaningful TapeOut use in the product. The verified TapePool credit circuit is an example of policy evaluation. A standalone demonstration of somebody else's credit rule does not establish product value for this transfer vault. Keep F10 open until the app demonstrates a policy-relevant use and explain its actual role in the user workflow.
- Describe the product, target users, how to reach them, proposed revenue model, and why users would pay and continue using it. If the entry builds on an existing project, identify substantial development completed during the event.
- Check participant eligibility and rights to included code and assets. Attribute TapePool and describe the two network roles accurately. Provide a demo video of up to three minutes as recommended, covering the problem, working features, target users, business model, and TapeOut integration.
- Use the designated form by the posted provisional deadline, **8 December 2026 at 00:59 WAT** (7 December at 23:59 UTC). Check the official page for changes. Record submission only after observing its confirmation. No entry has been submitted.

## 9. Acceptance and demo

- Create and fund the vault on testnet. An approved recipient receives 20 tokens under a 25-token cap and 100-token budget, with receipt and balances reconciled. A 30-token request fails at the contract with preflight bypassed.
- Reject invalid amounts, unsupported assets, disallowed recipients, wrong signers, expired actions and delegations, stale versions and replay. Test expiry equality, signer rotation, revocation and re-registration.
- From hour H, a payment at HH:00 remains counted at H+24 and drops at H+25. A payment in H−25 is excluded. Four 25-token payments exhaust 100 tokens. Concurrent transfers with aggregate value above the remaining budget cannot overspend. Failed transfers consume no budget.
- Lower the budget beneath prior spend, then raise it and verify remaining budget. Verify cap and allowlist edits against queued intents. Confirm deposit, withdrawal, rotation, pause and resume preserve spend. An owner can withdraw while paused. Unauthorized callers cannot administer the vault.
- Test transaction ordering before and after pause/revoke, nonce serialization, identical bounded retry, replacement reconciliation and reorg rollback. Verify an agent run with the demo input submits at most one action, times out at 60 seconds, and needs no per-action owner signature.
- Verify distinct denied, submitted, reverted and confirmed history with truthful rule codes and valid explorer links. Build, lint and automated tests pass from the documented setup. Contest acceptance additionally requires the live TapeOut evidence and checks in §8.

Demo timing: 0:00–0:55 explain bounded authority, then create, fund and delegate. 0:55–1:30 run the approved payment and show the receipt and budget. 1:30–2:05 show a rejected attempt and unchanged funds. 2:05–2:30 show verified TapeOut evidence if available and state what it guarantees. 2:30–3:00 show confirmed revocation, owner controls and the proposed business model.
