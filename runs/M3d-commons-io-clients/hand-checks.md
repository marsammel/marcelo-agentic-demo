# Hand checks (not gate evidence)

## H-1, run by the implementer of T3
- `npx vitest run` before the change: 24 failed (all in `chooseApi.test.ts`, `chooseApi is not a function`), 28 passed.
- After: 52 passed. `npm run lint`: no findings. `npm run build`: succeeded.

## H-2, run by the orchestrator
From empty databases (`docker compose down -v`, then `up --build -d --wait`):
```
04:35:23 http://legacy:7001: 3 sent | http://modern:8080: 3 sent
(modern stopped)
04:35:31 http://legacy:7001: 3 sent | http://modern:8080: The operation was aborted due to timeout
04:35:38 http://legacy:7001: 3 sent | http://modern:8080: fetch failed
(modern started)
04:36:02 http://legacy:7001: 3 sent | http://modern:8080: 3 sent
```

## H-3, run by the orchestrator
Simulator stopped, then `/api/positions/latest` on :7001 and :8080. Identical on both:
```
Bus 101 13.628408 -89.201255 2026-12-30T04:36:04.997Z
Truck 7 13.653274 -89.219195 2026-12-30T04:36:04.997Z
Van 23  13.698783 -89.204573 2026-12-30T04:36:04.997Z
```

## H-4, the human at the merge
Asked together with the merge: "Did both maps look right, and do you want me to merge?" The answer was "Approve".
It approves the merge and does not say what the maps showed.
