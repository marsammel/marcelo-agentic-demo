# Get the Mac ready

The demo runs on the Mac. JDKs, Maven and databases run in containers, so the Mac only needs three things:
Rancher Desktop, Node 22 and Git.

**1. Rancher Desktop.** Get it from <https://rancherdesktop.io>, or with `brew install --cask rancher`. If Docker Desktop is installed, use only one of them. In Preferences:
- Container Engine: **dockerd (moby)**
- Virtual Machine: **8 GB** memory, 4 CPUs. On Apple chips, emulation type **VZ**
- Kubernetes: leave it off until phase 5

**2. Node, Git and this repo.** Clone it with Git rather than copying the folder, so line endings and file modes come out right.

**3. Run it once while you have good internet.** The first build downloads everything it needs.
```sh
node scripts/doctor.mjs
docker compose up --build -d
node scripts/parity.mjs --url http://localhost:7001
```
Then open <http://localhost:5173>.

**4. WebLogic, optional.** The demo works without it.
1. Create a free Oracle account and sign in at <https://container-registry.oracle.com>.
2. Open Middleware > weblogic, then read and accept the licence yourself.
3. Choose the **14.1.1.0 developer image with JDK 8**, for your chip: ARM64 for Apple, AMD64 for Intel.
4. `docker login container-registry.oracle.com` (Oracle may ask for an auth token from your profile there instead of your password), then `docker pull` the tag you chose.

The WAR hasn't been tried on WebLogic yet. Setting up the server is a separate step once the image is here.

**5. VS Code.** Open the repo and accept the recommended extensions. Everything has a task: **Terminal > Run Task…**
`Cmd+Shift+B` (`Ctrl+Shift+B` on Windows) starts the demo.

The JDKs are only for the editor; the apps run without them. Without JDK 8, VS Code marks a false error in `JsonBody.java`, on a class that Java 11 removed.
On a Mac: `brew install --cask zulu@8 zulu@21` (Temurin has no Java 8 build for Apple chips). Check the paths with `/usr/libexec/java_home -V`
and add them to your **user** settings, because they differ on each computer:
```json
"java.configuration.runtimes": [
  { "name": "JavaSE-1.8", "path": "/Library/Java/JavaVirtualMachines/zulu-8.jdk/Contents/Home" },
  { "name": "JavaSE-21", "path": "/Library/Java/JavaVirtualMachines/zulu-21.jdk/Contents/Home" }
]
```

## Showing the agent without Claude on the Mac
The harness, its tests and the run folders need only Node. For the live part, record a full run on the Windows PC:
the plan checkpoint, a gate failing, the reviewer finding something, the guard blocking a push, the final approval.
If Claude Code arrives on the Mac in time, use the recording as the backup.

## Before the demo
- Start everything once with Wi-Fi off. Only the map background should be missing, because it comes from OpenStreetMap.
- Record a short video of the full demo as a backup.
- Turn off notifications and automatic updates, and plug in the charger.

The .NET app isn't needed on the Mac. To show it as well, or to run `scripts/mutants.mjs`, install the .NET 10 SDK.
