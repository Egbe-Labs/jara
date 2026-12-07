# Jara — three-minute hackathon demo

[Watch the narrated demo](https://jara-hackathon-demo.zero-one-tec-0574.chatgpt.site/?v=2).

[Open Jara](https://jara-agentic-trading.zero-one-tec-0574.chatgpt.site). **Agentic Trading for everyone.** Jara is an autonomous trading vault for stocks and options. The demo uses real Alpaca quotes and live TapeOut decisions. Its fills are simulated.

| Time | Show on screen | Say |
|---|---|---|
| 0:00–0:25 | Open the dashboard and show Alpaca under **Market watch**. | “Jara lets an agent look for trades while the owner decides what it may buy and how much risk it may take.” |
| 0:25–0:55 | Under **Allowed buys**, keep **Stocks** checked and clear **Long calls** and **Long puts**. Enable **Relative strength** and **Trend pullback**. Keep **Require live X Layer agreement**, then click **Apply mandate**. | “This mandate permits stock buys only. The agent can choose a stock, but it cannot expand its own permissions.” |
| 0:55–1:35 | Show the verified ANT decision below. If running the app live, click **Run one cycle** and show what it actually picks. Open **Circuit evidence**. | “The agent picked ANT in our original smoke test. We reproduced the approval with a controlled one-share order at Alpaca’s $125.36 ask. TapeOut returned `0x01` and the simulator filled it.” |
| 1:35–2:15 | Click **Test oversized option order**. Show the rejected decision, failed rules, circuit result and unchanged cash. | “This is a deliberate test order. The stock-only mandate blocks the NVDA call. The documented test also triggered size, freshness and other limits. TapeOut returned `0x00` and no fill occurred.” |
| 2:15–2:45 | Show the decision’s block, packed input, output, and circuit digest. | “Jara checks prices and limits, then evaluates those checks locally and against a deployed TapeOut circuit on X Layer. Both results must agree before the simulator can fill.” |
| 2:45–3:00 | Point out **Revoke agent**. Close on the public app URL. | “Jara delegates order selection under an owner-defined mandate. TapeOut gates the proposed trades, and the owner can pause or revoke authority.” |

## Verified decision evidence

In the original public smoke test, the deployed agent selected ANT under a stock-only mandate. The mainnet circuit returned `0x01`, and the simulator recorded a fill. A subsequent oversized NVDA option order returned `0x00`, failed the instrument rule, and left cash unchanged. The exact original quote and block were not retained.

The following controlled reproduction used the deployed engine, a separate simulation session, public Alpaca quotes and read-only X Layer calls on December 7, 2026. It gives the recording exact figures to cite without relying on the next stochastic selection.

| Evidence | Allowed stock order | Blocked options order |
|---|---|---|
| Proposal | Buy 1 ANT share | Buy 10,000 NVDA $137 calls expiring Dec 7, 2026 (`NVDA261207C00137000`) |
| Alpaca bid / ask | $125.31 / $125.36 per share | $4.21 / $4.32 per underlying share, $432 ask per contract |
| Quote timestamp | Dec 7, 03:53:54 WAT · delayed consolidated SIP | Dec 4, 22:14:13 WAT · indicative options, stale at the test |
| Deterministic policy | All checks passed | Instrument barred by stock-only mandate; freshness, order limit, position limit, cash reserve and options risk also failed |
| Live TapeOut input → output | `0x800f` → `0x01` | `0x8008` → `0x00` |
| X Layer mainnet block | 77,843,912 | 77,843,914 |
| Simulated result | Filled at $125.36; cash fell from $100,000.00 to $99,874.64 | Rejected; cash stayed $99,874.64 and no option position opened |

The mainnet calls evaluated Tape Pool Policy circuit #1 at processor `0xdc76f123838b5398A173D215a2c8338Ad189C9a8`. Jara fixes the circuit’s original term and debt fields at zero, then feeds it five grouped booleans from its trading risk checks. That fixed slice checks whether all five groups pass.

The published recording shows the stock-only mandate configured in the public app and labels the historical decisions as **Verified test evidence**. If presenting live, report whichever symbol the agent actually picks or why it held.
