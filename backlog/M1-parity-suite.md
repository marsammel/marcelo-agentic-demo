# M1 Parity suite

Turn the HTTP contract of the GPS app into one black-box suite that will judge the legacy and modern Java apps.

- JUnit 5 on Java 21 in `parity/`, its own Maven project. The only input is a base URL.
- Covers every route and trap in `docs/architecture.md`. Confirm each against the running .NET app first; correct the doc where it's wrong.
- Creates its own synthetic data, tolerates existing data and cleans up. No sleeping to wait for things.
- Decide and document what "same" means for timestamps, ordering and error text.
- Proof that it can fail: break a few behaviours in a throwaway copy of the .NET app and show that the suite notices each one.

Needs from the human: set `phase` to 2 and the `parity vs reference` command in `gates.json`.
