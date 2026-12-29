# Get the Mac ready

The demo runs on the Mac. JDKs, Maven and databases run in containers, so the Mac only needs four things:
Rancher Desktop, Node 22, Git and Claude Code.

**1. Rancher Desktop.** Get it from <https://rancherdesktop.io>, or with `brew install --cask rancher`. If Docker Desktop is installed, use only one of them. In Preferences:
- Container Engine: **dockerd (moby)**
- Virtual Machine: **8 GB** memory, 4 CPUs. On Apple chips, emulation type **VZ**
- Kubernetes: leave it off until phase 5

**2. Node, Git, Claude Code, and this repo.** Clone it with Git rather than copying the folder, so line endings and file modes come out right.

**3. WebLogic. Do this first: it's the only step that depends on someone else's website.**
1. Create a free Oracle account and sign in at <https://container-registry.oracle.com>.
2. Open Middleware > weblogic, then read and accept the licence yourself.
3. Choose the **14.1.1.0 developer image with JDK 8**, for your chip: ARM64 for Apple, AMD64 for Intel.
4. `docker login container-registry.oracle.com` (Oracle may ask for an auth token from your profile there instead of your password), then `docker pull` the tag you chose.

If this isn't done within half a day, we use TomEE. The app stays the same.

**4. Check it.** `node scripts/doctor.mjs`

**Before the demo**
- Start everything once with Wi-Fi off. Only the map background should be missing, because it comes from OpenStreetMap.
- Record a short video of the full demo as a backup.
- Turn off notifications and automatic updates, and plug in the charger.

The .NET app isn't needed on the Mac. To show it as well, or to run `scripts/mutants.mjs`, install the .NET 10 SDK.
