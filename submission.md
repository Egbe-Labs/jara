# Jara — TapeOut Accelerate submission draft

**Tagline:** Agentic Trading for everyone

**Category:** App

**Public app:** [Open Jara](https://jara-agentic-trading.zero-one-tec-0574.chatgpt.site)

**Status:** Public build deployed, circuit decisions verified, and demo video published. Submission confirmation pending.

## Form-ready answers

**One-line summary**

Jara is an autonomous trading vault for stocks and options, with owner-defined mandates enforced at the execution gate through TapeOut on X Layer.

**Project summary**

Jara lets an owner delegate trade selection while controlling what the agent can buy and how much risk it can take. The agent uses Alpaca market data to propose orders. Jara checks each proposal against the mandate and requires a matching TapeOut verdict before execution when live verification is enabled. The owner can pause or revoke the agent. The demo uses real quotes and circuit evaluations with simulated fills.

**Target users and distribution**

Jara is designed for investors and trading teams that want to delegate trade selection under enforceable limits. We plan to reach them through trading developer communities, X Layer builder channels, and the public Jara app.

**Proposed business model**

A subscription would provide persistent mandates, decision audit history, and alerts when risk limits block trades. Users would pay for ongoing oversight of their delegated trading activity.

**What we built during the event**

We built the mandate editor, Alpaca quote and options integration, autonomous order selection, and TapeOut approval and rejection flow. The demo shows TapeOut allowing an ANT buy and blocking an NVDA call under a stock-only mandate.

**Submission handoff**

Use the [official submission form](https://forms.gle/EoDNbxQ65dev1wFd9). Select **App** if the form offers that category. Use the public app, video, and optional circuit details below. Complete any entrant or team information requested by the form and save its confirmation after submission.

## Product and users

Jara is an autonomous trading vault for stocks and options. The owner sets the mandate by choosing allowed instruments and strategy signals, then defining limits on spread, order size, exposure, cash reserve and options premium. The agent uses Alpaca market data to select and propose orders. TapeOut enforces the mandate at the execution gate, and the owner can pause or revoke the agent.

The initial users are investors and trading teams who want to delegate order decisions while retaining enforceable limits. Reach them through investing and trading developer communities, X Layer builder channels, and the public app. A proposed subscription would add persistent mandates, decision audit history, and alerts when market conditions trigger a risk rule.

## TapeOut integration

Every order produces ten deterministic rule signals, including authorization, instrument, freshness, spread, notional, exposure and reserve checks. Jara evaluates a local NAND netlist and groups the signals into five boolean inputs for an existing mainnet circuit. It uses a fixed slice of TapePool’s circuit where the output is the AND of those inputs. With live verification, Jara permits execution only when the local gate approves and the read-only TapeOut evaluation agrees. An unavailable or disagreeing circuit blocks the order. TapePool is credited for the published circuit.

| Evidence | Details |
|---|---|
| Public source version | `6f03ad42429f6a2df8a981e75604e09728432e23` |
| X Layer network | Mainnet, chain ID 196 |
| Processor and circuit | `0xdc76f123838b5398A173D215a2c8338Ad189C9a8`, circuit #1 |
| Verified TapeOut netlist digest | `sha256:4be6b75382064e8ac8e50be257cd2d4cda84386c9a25a53a98b75590b77dfa6e` |
| Stock-only mandate allowed ANT | Controlled reproduction bought 1 ANT at Alpaca’s $125.36 ask. Block 77,843,912, input `0x800f`, output `0x01`. Simulated cash fell to $99,874.64. |
| Stock-only mandate blocked NVDA call | Controlled oversized order failed the instrument rule and additional checks. Block 77,843,914, input `0x8008`, output `0x00`. Cash and positions did not change. |
| Demo video | [Watch the three-minute Jara demo](https://jara-hackathon-demo.zero-one-tec-0574.chatgpt.site/?v=2) · [Download MP4](https://jara-hackathon-demo.zero-one-tec-0574.chatgpt.site/jara-hackathon-demo.mp4?v=2) · [Script and evidence](demo.md) |

The demo uses real Alpaca quotes and live read-only TapeOut decisions. Its fills are simulated. The original deployed-agent smoke test also recorded an ANT fill and rejected an NVDA option under the stock-only mandate. The table cites a separate controlled reproduction that captured exact quote and block details.

## Submission checklist

- Provide the public app link, target users, distribution plan, and proposed revenue model.
- Describe the trading-specific features completed for this entry and credit the reused TapePool circuit.
- Include the published demo link. It shows the stock-only mandate, approved and blocked orders, and circuit evidence.
- Verify participant eligibility and submit through the designated form on the [official event page](https://web3.okx.com/xlayer/build-x-series). The page lists a provisional deadline of **December 8, 2026 at 00:59 WAT**. No entry has been submitted.
