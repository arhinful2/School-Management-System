# Sirbus Campus OS — Windows Desktop Offline Edition (.exe)

## Key Capabilities
- **100% Offline up to 30 Days**: Runs an embedded local SQLite database inside `%APPDATA%\SirbusCampusOS\SirbusCampusData` protected with Windows DPAPI (`safeStorage`) sealed master encryption key.
- **Real Windows Installer (`SirbusCampusOS-Setup-1.0.0.exe`)**: NSIS installer creating a **Desktop shortcut** and **Start Menu shortcut** that launch directly to the school Login screen.
- **Ed25519 Offline License Verification**: Validates `.lic.json` certificates offline with 14-day grace, monotonic clock rollback protection, and clean Read-Only fallback (CSV/PDF/JSON export always permitted).
- **Automatic Delta Cloud Sync**: Pushes/pulls changes via `/api/sync/push` and `/api/sync/pull` whenever internet returns.

## Build Windows `.exe` Installer
1. From the root repository, build the web UI first:
   ```bash
   npm run build
   ```
2. Install desktop dependencies and build the NSIS `.exe` installer:
   ```bash
   cd desktop
   npm install
   npm run dist:win
   ```
3. Output installer is generated at `desktop/release/SirbusCampusOS-Setup-1.0.0.exe`.
