blocker 0 · major 0 · minor 4

I found no security reason to stop the merge. This was the security lens only. I started no containers and contacted no cluster, so H-1 to H-3 are not covered here.

## Minor

**M-1. `no_credentials_in_the_manifest` misses two common ways to write a password.**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\src\test\java\com\example\gps\KubernetesManifestTest.java`. The `assignment` pattern only matches `password=` or `user=`. `strings()` collects map values and drops their keys.
- **What I ran:** I copied the two patterns into Node; I did not run the JUnit test.
  - `# password: hunter2` in a comment is missed.
  - An annotation `password: hunter2` is missed.
  - `--from-literal=password=hunter2` is caught.
- **Impact:** the current manifest has no credential, so AC-3 holds today. The gap is only in catching a later mistake.
- **Fix:** accept `[=:]` in the comment pattern, and check keys as well as values.

**M-2. The documented Secret command puts the password on the command line.**
- **Where:** `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\k8s\gps.yaml`, step 3 of the header comment.
- **Impact:** an operator who follows it with real values leaves the password in shell history, and briefly in the process list.
- **Fix:** suggest `--from-file=password=<file>`, with no trailing newline in the file, or `--from-env-file`.

**M-3. The connection to the database can silently be unencrypted.**
- **Where:** the URL in `C:\Users\dev\Documents\GitHub\marcelo-java-modernization\modern\src\main\resources\application.yml` sets no `sslmode`. From what I know of the PostgreSQL driver, its default is to try TLS, accept plaintext, and not verify the server. I did not test this.
- **Impact:** the URL is not new. What is new is a deployment whose database is outside the manifest, possibly across a real network. The manifest neither sets TLS nor mentions it.
- **Fix:** add a line to the header comment or to the risks in `change.md`.

**M-4. The API has no login, and any pod that can reach the Service can read, change and delete devices.**
- **Where:** the Service in `gps.yaml`. There is no NetworkPolicy, and neither the manifest nor "Out of scope" in `change.md` says so.
- **Impact:** the missing login is existing behaviour, and ClusterIP keeps the Service off the internet by default. Compose publishes only on `127.0.0.1`, so a shared cluster exposes it to more callers.
- **Fix:** state it next to "Ingress, TLS" in "Out of scope". A NetworkPolicy would be a separate change.

None of these is a legacy/modern behaviour difference, so `docs/differences.md` needs no new line.

## What held up

- **Manifest fields:** `kubectl label --local` decoded both documents, and every field I compared by eye survived. This is not schema validation, so H-2 is still needed.
- **Secret:** a client-side dry run of the documented command produces `gps-db` in namespace `gps` with keys `host`, `user` and `password`, which match the three references. None is optional, so a missing key stops the container instead of falling back to `gps`/`gps`.
- **Pod restrictions:**
  - It runs as numeric user and group 10001 with `runAsNonRoot`.
  - The root filesystem is read-only, all capabilities are dropped and privilege escalation is off.
  - Seccomp is `RuntimeDefault` and no service account token is mounted.
  - There are no host namespaces and no `hostPath` volumes.
- **Image:** `COPY k8s k8s` is only in the `sources` stage. The final stage copies only the jar, so the manifest does not ship in the image.
- **Dependencies:** `pom.xml` is unchanged, so there is no new library. The test parses with `SafeConstructor`.
- **Scan coverage:** `scripts/security.mjs` includes `misconfig` and `secret` and does not skip `modern/k8s`. It fails only on HIGH or CRITICAL. The change adds no ignore file. I did not run the scan; `state.json` records one passing gates run at 18:04 UTC.
- **Error messages:** `/health` returns a fixed body. Unexpected errors are logged and answered with a generic 500. This change touches neither.
- **Secrets and personal data:** I found no real credentials, IMEIs or personal data in the product diff.
- **Earlier reviews:** there are no `review-*.md` files for this run, so there were no earlier fixes to check.
