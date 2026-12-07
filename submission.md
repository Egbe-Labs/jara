# TapeOut Accelerate submission draft

**Project:** Agentic Vaults  
**Category:** App  
**Status:** Draft. Public access, testnet deployment evidence, video, and submission confirmation are pending.

Agentic Vaults gives treasury operators a way to delegate test-token payments to agents under owner-controlled limits. The vault checks each payment against an allowlist, cap, rolling budget, and delegation period. An owner can pause or revoke the signer. The initial users are treasury operators and agent developers. Reach them through X Layer builder channels and a reproducible testnet demo. A future monitoring subscription would fund recurring policy management, activity review, and alerts.

The app's policy inspector reads Tape Pool Policy circuit #1 from X Layer mainnet and independently compares its threshold verdict with the published rule. It exposes the block, input, output, and netlist hash so reviewers can reproduce a read. TapePool authored the circuit. The testnet vault enforces its own transfer policy, and the example does not change the vault decision. The organizer’s published rules allow reuse of existing circuits and do not expressly resolve this mixed-network configuration. The current TapeOut example demonstrates reproducibility. Meaningful use within the payment workflow remains an open contest requirement.

| Field | Evidence |
|---|---|
| App access link | Pending public hosting |
| Network and vault | X Layer testnet (1952), deployment manifest pending |
| TapeOut processor, ID | Mainnet (196), `0xdc76f123838b5398A173D215a2c8338Ad189C9a8`, ID 1 |
| Reproducible reads | The app's integration smoke test at block 77,834,241 returned `0x01` for `eval(1,0xc40f)` and `0x00` for `eval(1,0xc80f)`. Netlist digest `0xbe898b7aa5665c61f151a6121da1456431d3d9b2de3dc6e325e767af29248b38`. |
| Demo video and receipts | Pending |

Submit through the designated form linked in the [official event rules](https://web3.okx.com/xlayer/build-x-series) once actual evidence is available. The posted provisional deadline is December 8, 2026 at 00:59 WAT. Verify the deadline and participant eligibility on the organizer’s page.
