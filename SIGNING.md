# Code Signing & Notarization Setup for MacFreeSpace

This document explains how to configure and use code signing and notarization for MacFreeSpace distribution.

## Prerequisites

### 1. Apple Developer Program Membership
- Active Apple Developer Program membership ($99/year)
- Access to [Apple Developer Portal](https://developer.apple.com/account/)

### 2. Certificates in Keychain
Create and install these certificates in your macOS Keychain:

1. **Developer ID Application** — for signing the `.app`
2. **Developer ID Installer** — for signing the `.pkg` (if distributing via pkg)

To create:
1. Open **Keychain Access** → **Certificate Assistant** → **Request a Certificate from a Certificate Authority**
2. Enter your email, name, select "Saved to disk"
3. In [Apple Developer Portal](https://developer.apple.com/account/resources/certificates/list), create:
   - **Developer ID Application** certificate
   - **Developer ID Installer** certificate
4. Download and double-click to install in Keychain

### 3. App-Specific Password for Notarization
1. Go to [appleid.apple.com](https://appleid.apple.com) → **Sign-In and Security** → **App-Specific Passwords**
2. Generate new password labeled "MacFreeSpace Notarization"
3. Save this password — you'll need it for `APPLE_ID_PASSWORD`

### 4. Team ID
Find your Team ID in [Apple Developer Portal](https://developer.apple.com/account/#/membership/) → **Membership Details**

## Environment Variables

Set these in your shell (`.zshrc`, `.bash_profile`) or CI/CD:

```bash
# Your Apple ID email
export APPLE_ID="your-apple-id@example.com"

# App-specific password (NOT your Apple ID password!)
export APPLE_ID_PASSWORD="xxxx-xxxx-xxxx-xxxx"

# Your Team ID (e.g., ABCD123456)
export APPLE_TEAM_ID="ABCD123456"

# Optional: Keychain name (default: login.keychain)
export CSC_KEYCHAIN="login.keychain"

# Optional: Certificate identity (auto-detected if only one Developer ID cert)
export CSC_NAME="Developer ID Application: Your Name (TEAMID)"
```

## Local Build & Sign

### Quick test build (no notarization)
```bash
npm run dist:dir
# Output: release/mac-arm64/MacFreeSpace.app
#         release/mac-x64/MacFreeSpace.app
```

### Full signed + notarized build
```bash
# Ensure env vars are set
export APPLE_ID="..."
export APPLE_ID_PASSWORD="..."
export APPLE_TEAM_ID="..."

npm run dist
# Output: release/MacFreeSpace-0.10.9.dmg
#         release/MacFreeSpace-0.10.9-mac.zip
```

## How It Works

### 1. electron-builder Configuration (`package.json`)
```json
{
  "build": {
    "mac": {
      "hardenedRuntime": true,
      "entitlements": "build/entitlements.mac.plist",
      "entitlementsInherit": "build/entitlements.mac.inherit.plist",
      "notarize": true
    },
    "afterSign": "scripts/notarize.js"
  }
}
```

### 2. Entitlements Files
- **`build/entitlements.mac.plist`** — Main app entitlements (Hardened Runtime exceptions)
- **`build/entitlements.mac.inherit.plist`** — Child processes (helpers, renderers)

Key entitlements for MacFreeSpace:
- `com.apple.security.cs.allow-unsigned-executable-memory` — V8 JIT
- `com.apple.security.cs.allow-jit` — JIT compilation
- `com.apple.security.cs.disable-library-validation` — Load unsigned libs
- `com.apple.security.network.client` — Network access (DNS, API calls)
- `com.apple.security.files.user-selected.read-write` — User-selected files
- `com.apple.security.automation.apple-events` — Finder integration

### 3. Notarization Script (`scripts/notarize.js`)
Uses `@electron/notarize` with `notarytool` (modern, faster than legacy `altool`):
- Runs after signing via `afterSign` hook
- Submits app to Apple for notarization
- Staples notarization ticket to DMG/ZIP

## CI/CD (GitHub Actions Example)

```yaml
# .github/workflows/release.yml
name: Release

on:
  push:
    tags:
      - 'v*'

jobs:
  build:
    runs-on: macos-latest
    env:
      APPLE_ID: ${{ secrets.APPLE_ID }}
      APPLE_ID_PASSWORD: ${{ secrets.APPLE_ID_PASSWORD }}
      APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
      CSC_LINK: ${{ secrets.CSC_LINK }}          # Base64 encoded .p12 certificate
      CSC_KEY_PASSWORD: ${{ secrets.CSC_KEY_PASSWORD }}  # Certificate password
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          
      - name: Install dependencies
        run: npm ci
      
      - name: Import certificate
        if: env.CSC_LINK
        run: |
          echo $CSC_LINK | base64 -d > certificate.p12
          security create-keychain -p "" build.keychain
          security import certificate.p12 -k build.keychain -P $CSC_KEY_PASSWORD -T /usr/bin/codesign
          security set-key-partition-list -S apple-tool:,apple: -s -k "" build.keychain
          security list-keychains -d user -s build.keychain
          
      - name: Build and sign
        run: npm run dist
        
      - name: Upload artifacts
        uses: actions/upload-artifact@v4
        with:
          name: MacFreeSpace-${{ github.ref_name }}
          path: release/*
```

### GitHub Secrets Required:
| Secret | Description |
|--------|-------------|
| `APPLE_ID` | Apple ID email |
| `APPLE_ID_PASSWORD` | App-specific password |
| `APPLE_TEAM_ID` | Team ID from Developer Portal |
| `CSC_LINK` | Base64 encoded `.p12` certificate |
| `CSC_KEY_PASSWORD` | Certificate password |

## Exporting Certificate for CI

```bash
# Export Developer ID Application certificate as .p12
security export -k login.keychain -f pkcs12 -o certificate.p12 \
  -i "Developer ID Application: Your Name (TEAMID)"

# Convert to base64 for GitHub Secrets
base64 -i certificate.p12 -o certificate.b64
cat certificate.b64 | pbcopy  # Copy to clipboard
```

## Troubleshooting

### "No signing identity found"
- Ensure Developer ID certificates are in **login.keychain** (or set `CSC_KEYCHAIN`)
- Run: `security find-identity -v -p codesigning`

### Notarization fails: "The binary is not signed"
- Check `hardenedRuntime: true` in config
- Verify entitlements are correct for your app's needs

### Notarization timeout
- Large apps may take 5-15 minutes
- Check Apple's notarization service status

### Gatekeeper still blocks
- Ensure you're distributing the **notarized + stapled** DMG/ZIP
- Test: `spctl -a -v release/MacFreeSpace-*.dmg`

### "Electron Security Warning" in dev
- Normal for development (Vite uses `unsafe-eval` for HMR)
- Won't appear in production build

## Verification Commands

```bash
# Check code signature
codesign -dv --verbose=4 release/mac-arm64/MacFreeSpace.app

# Verify notarization
spctl -a -v release/MacFreeSpace-*.dmg

# Check stapling
xcrun stapler validate release/MacFreeSpace-*.dmg

# List entitlements
codesign -d --entitlements :- release/mac-arm64/MacFreeSpace.app
```

## Useful Links

- [electron-builder Code Signing](https://www.electron.build/code-signing)
- [electron-builder Notarization](https://www.electron.build/configuration/mac#notarize)
- [@electron/notarize](https://github.com/electron/notarize)
- [Apple Notarization Guide](https://developer.apple.com/documentation/xcode/notarizing_macos_software_before_distribution)
- [Hardened Runtime Entitlements](https://developer.apple.com/documentation/bundleresources/entitlements)