# Three-minute demo

Start with the dashboard’s **Local rehearsal**. Pay 20 VTEST to Northstar Supplies, attempt 30 VTEST, revoke the agent, then try 20 VTEST again. The real vault contract runs on a disposable local chain. The first attempt pays the supplier and lowers the remaining budget to 80 VTEST. The oversized and post-revocation attempts revert and leave balances unchanged. Displayed transaction hashes are local receipts. Use the sequence below for a recorded testnet entry after deployment.

| Time | Show | Evidence |
|---|---|---|
| 0:00–0:25 | Explain bounded payments for treasury operators and agent developers. | Dashboard and chain ID 1952. |
| 0:25–0:55 | Walk through funding, cap 25, budget 100, one approved recipient and signer delegation. | Testnet addresses and confirmed owner receipts. Prepare them in advance. |
| 0:55–1:30 | Run a 20 VTEST payment with no per-payment owner signature. | Agent receipt and confirmed balance and remaining budget. |
| 1:30–2:00 | Request 30 VTEST and show CAP_EXCEEDED and unchanged spend. | Application rejection, plus the automated contract check that bypasses preflight. |
| 2:00–2:35 | Compare TapePool circuit #1 at buckets 17 and 18. | Mainnet chain 196, processor, circuit ID, block, exact input, output and digest. The dashboard independently reproduces the threshold verdict from the documented rule. |
| 2:35–3:00 | Revoke, show subsequent agent rejection, and summarize monitoring subscriptions. | Owner receipt and post-revocation denial. |

TapePool’s credit policy is a worked example in the policy inspector. It does not authorize the payment. Use live testnet receipts or explicitly label any local rehearsal. The recording and actual receipt list are pending deployment.
