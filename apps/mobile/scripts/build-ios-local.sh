#!/bin/bash
# Build the iPhone app on a Mac and upload it to App Store Connect (TestFlight), without Codemagic.
# Use when Codemagic's free queue is slow. First used for 1.0.2 (18) on 2026-12-02.
#
# Needs: Xcode (27+), Node 22 on PATH, and an App Store Connect TEAM API key with the Admin role saved as
# ~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8 (Xcode creates the distribution certificate and the
# App Store profile itself; no device and no CocoaPods needed).
#
#   KEY_ID=LAJ9P2PH6S ISSUER_ID=cdbb2a6f-3e20-40e5-a7de-ee249f364f8c BUILD=19 \
#     bash apps/mobile/scripts/build-ios-local.sh
#
# BUILD must be higher than every build already uploaded (Codemagic numbers its builds 1, 2, 3...; after a
# local upload, the next Codemagic build only uploads if its number is higher). Run from the repo root of a
# clean copy outside iCloud (for example `git worktree add /private/tmp/ck-ios origin/main`), after `npm ci`.
set -euo pipefail
: "${KEY_ID:?set KEY_ID}" "${ISSUER_ID:?set ISSUER_ID}" "${BUILD:?set BUILD}"
TEAM=AXHBG6UX98
BUNDLE=com.chardikalafitness.app
KEY="$HOME/.appstoreconnect/private_keys/AuthKey_${KEY_ID}.p8"
OUT=${OUT:-/private/tmp/ck-ios-out}
test -f "$KEY" || { echo "API key not found: $KEY"; exit 1; }

# The Capacitor CLI asks for CocoaPods even in Swift Package Manager mode, where it is never used.
if ! command -v pod >/dev/null 2>&1; then
  SHIM=$(mktemp -d)
  printf '#!/bin/sh\n[ "$1" = "--version" ] && echo 1.16.2\nexit 0\n' >"$SHIM/pod"
  chmod +x "$SHIM/pod"
  export PATH="$PATH:$SHIM"
fi

# 1. Fresh iOS project with Swift packages (all our plugins, including capacitor-ck-health, ship Package.swift).
(cd apps/mobile && rm -rf ios && (npx cap add ios --packagemanager SPM || true) && npx cap sync ios &&
  npx capacitor-assets generate --ios --iconBackgroundColor '#ffffff' --splashBackgroundColor '#ffffff')
test -d apps/mobile/ios/App/CapApp-SPM || { echo "iOS project was not created"; exit 1; }

# 2. Same iPhone settings as the Codemagic build (its Podfile steps need a placeholder file here).
touch apps/mobile/ios/App/Podfile
bash apps/mobile/scripts/patch-ios.sh
rm -f apps/mobile/ios/App/Podfile
sed -i '' 's/platforms: \[.iOS(.v14)\]/platforms: [.iOS(.v15)]/' apps/mobile/ios/App/CapApp-SPM/Package.swift
(cd apps/mobile/ios/App && agvtool new-version -all "$BUILD" >/dev/null)

# 3. Archive unsigned (Xcode's automatic signing would want a registered test device), then sign the app
#    locally with its entitlements so the export below keeps push, Apple Health and associated domains.
rm -rf "$OUT" && mkdir -p "$OUT"
xcodebuild archive -project apps/mobile/ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination "generic/platform=iOS" -archivePath "$OUT/App.xcarchive" -derivedDataPath "$OUT/dd" \
  DEVELOPMENT_TEAM=$TEAM CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO >"$OUT/archive.log" 2>&1 ||
  { grep -E "error:" "$OUT/archive.log" | tail -20; exit 1; }
APP="$OUT/App.xcarchive/Products/Applications/App.app"
ENT="$OUT/full.entitlements"
cp apps/mobile/ios/App/App/App.entitlements "$ENT"
/usr/libexec/PlistBuddy -c "Add :application-identifier string $TEAM.$BUNDLE" "$ENT"
/usr/libexec/PlistBuddy -c "Add :com.apple.developer.team-identifier string $TEAM" "$ENT"
/usr/libexec/PlistBuddy -c "Add :get-task-allow bool false" "$ENT"
for f in "$APP"/Frameworks/*.framework; do codesign -f -s - "$f"; done
codesign -f -s - --entitlements "$ENT" "$APP"

# 4. App Store signing in the cloud (Xcode + the API key) and upload.
cat >"$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>teamID</key><string>$TEAM</string>
<key>signingStyle</key><string>automatic</string>
<key>uploadSymbols</key><true/>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$OUT/App.xcarchive" -exportOptionsPlist "$OUT/ExportOptions.plist" \
  -exportPath "$OUT/export" -allowProvisioningUpdates -authenticationKeyPath "$KEY" \
  -authenticationKeyID "$KEY_ID" -authenticationKeyIssuerID "$ISSUER_ID" >"$OUT/export.log" 2>&1 ||
  { grep -iE "error" "$OUT/export.log" | tail -20; exit 1; }
grep -q "Upload succeeded" "$OUT/export.log" && echo "Uploaded build $BUILD. Apple processes it in about 5-15 minutes."
