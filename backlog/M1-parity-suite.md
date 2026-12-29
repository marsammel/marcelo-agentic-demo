# M1 Parity suite

One black-box suite that judges every version of the app. What it checks and what it doesn't: [docs/parity.md](../docs/parity.md).
Proof that it can fail: [docs/parity-proof.md](../docs/parity-proof.md).

Changed from the plan: written in Node instead of JUnit, so it needs no installs and shares nothing with the Java apps.

It was built outside the `marcelo-java-delivery` skill, so there is no run folder, no measured cost and no independent review yet.
