#!/bin/bash
# Run by the cloud build after `cap add ios`. Sets the iPhone-only settings Apple asks about.
set -e
PLIST="apps/mobile/ios/App/App/Info.plist"
PB=/usr/libexec/PlistBuddy
set_str() { "$PB" -c "Set :$1 $2" "$PLIST" 2>/dev/null || "$PB" -c "Add :$1 string $2" "$PLIST"; }
set_bool() { "$PB" -c "Set :$1 $2" "$PLIST" 2>/dev/null || "$PB" -c "Add :$1 bool $2" "$PLIST"; }

# iPhone home-screen labels cut off after about 11 characters, so the icon says "Chardikala".
set_str CFBundleDisplayName "Chardikala"
set_str NSPhotoLibraryUsageDescription "Choose photos for your progress photos and community posts. They stay private unless you share them."
set_str NSCameraUsageDescription "Take a photo for your progress photos or a community post."
set_bool ITSAppUsesNonExemptEncryption false

# iPhone, portrait only (keeps layouts predictable and avoids iPad review requirements).
"$PB" -c "Delete :UISupportedInterfaceOrientations" "$PLIST" 2>/dev/null || true
"$PB" -c "Add :UISupportedInterfaceOrientations array" "$PLIST"
"$PB" -c "Add :UISupportedInterfaceOrientations:0 string UIInterfaceOrientationPortrait" "$PLIST"
"$PB" -c "Delete :UISupportedInterfaceOrientations~ipad" "$PLIST" 2>/dev/null || true

# Marketing version shown in the App Store. Build numbers are set by the cloud build.
VERSION=$(node -p "require('./apps/mobile/package.json').version")
set_str CFBundleShortVersionString "$VERSION"

# iPhone only (no iPad build): TARGETED_DEVICE_FAMILY 1 = iPhone.
PBX="apps/mobile/ios/App/App.xcodeproj/project.pbxproj"
sed -i '' 's/TARGETED_DEVICE_FAMILY = "1,2";/TARGETED_DEVICE_FAMILY = 1;/g' "$PBX"
# Native push (1.0.1): the push entitlement, and pass Apple's device token to the Capacitor plugin.
ENT="apps/mobile/ios/App/App/App.entitlements"
cat > "$ENT" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>aps-environment</key>
	<string>production</string>
</dict>
</plist>
PLIST
grep -q "CODE_SIGN_ENTITLEMENTS" "$PBX" ||
  sed -i '' 's#INFOPLIST_FILE = App/Info.plist;#INFOPLIST_FILE = App/Info.plist; CODE_SIGN_ENTITLEMENTS = App/App.entitlements;#g' "$PBX"
python3 - <<'PY'
p = "apps/mobile/ios/App/App/AppDelegate.swift"
s = open(p).read()
if "didRegisterForRemoteNotificationsWithDeviceToken" not in s:
    add = """
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

}
"""
    i = s.rstrip().rfind("}")
    s = s[:i] + add.lstrip("\n")
    open(p, "w").write(s)
    print("AppDelegate patched for push")
PY

# Xcode 27 builds for iOS 15 or later only, but Capacitor 7 projects and pods still say 14.0.
PODFILE="apps/mobile/ios/App/Podfile"
sed -i '' "s/platform :ios, '14.0'/platform :ios, '15.0'/" "$PODFILE"
grep -q "CK_MIN_IOS" "$PODFILE" || sed -i '' "s/  assertDeploymentTarget(installer)/  assertDeploymentTarget(installer)\\
  # CK_MIN_IOS: every pod builds for iOS 15+\\
  installer.pods_project.targets.each { |t| t.build_configurations.each { |c| c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.0' } }/" "$PODFILE"
sed -i '' 's/IPHONEOS_DEPLOYMENT_TARGET = 14.0;/IPHONEOS_DEPLOYMENT_TARGET = 15.0;/g' "$PBX"
if command -v pod >/dev/null 2>&1; then (cd apps/mobile/ios/App && pod install); fi

echo "iPhone settings patched (version $VERSION)"
