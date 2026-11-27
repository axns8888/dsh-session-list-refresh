# Changelog

## 0.1.0-rc.1

- Extract the session list receiver into an independently built DSH community plugin.
- Reconcile external additions, changed summaries and confirmed removals through existing DSH list events.
- Serialize reads, preserve the previous catalog on failure, retry failed publications, and cancel on unload.
- Add Chinese/English plugin metadata, locked tooling, Windows/Ubuntu CI and a documented release/update path.
- Compatibility: DSH 0.2.2-rc.5 host APIs inspected; automated tests and isolated persistence reproduction passed. Actual Desktop activation and window behavior remain unverified. This is a prerelease.
