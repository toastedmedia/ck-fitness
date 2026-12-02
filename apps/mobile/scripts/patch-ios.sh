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
set_str NSCameraUsageDescription "Take photos of your meals, food barcodes, progress or a community post."
set_bool ITSAppUsesNonExemptEncryption false
# Apple Health (1.0.2): read steps and weight only. Apple shows this text in its Health permission sheet.
set_str NSHealthShareUsageDescription "Chardikala reads your steps and weight from Apple Health to fill in your daily steps and weigh-ins automatically. Health data is never used for advertising."
# Apple requires this text too (upload error 90683), even though the app only reads.
set_str NSHealthUpdateUsageDescription "Chardikala only reads steps and weight today. If a later update offers to save your Chardikala workouts to Apple Health, it will ask you first."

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
# Native push (1.0.1), Apple Health (1.0.2), universal links + saved passwords (1.0.2 build 18+): the entitlements, and pass Apple's device token to the Capacitor plugin.
ENT="apps/mobile/ios/App/App/App.entitlements"
cat > "$ENT" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>aps-environment</key>
	<string>production</string>
	<key>com.apple.developer.healthkit</key>
	<true/>
	<key>com.apple.developer.healthkit.access</key>
	<array/>
	<key>com.apple.developer.associated-domains</key>
	<array>
		<string>applinks:app.chardikalafitness.com</string>
		<string>webcredentials:app.chardikalafitness.com</string>
	</array>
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

# Xcode 27 (iOS 27 SDK): UIKit stops apps at launch unless they use the scene life cycle
# ("UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption"), and Capacitor 7's template does not.
# Add a scene manifest that loads the same Main storyboard, and a SceneDelegate (kept in AppDelegate.swift
# so the Xcode project needs no new file) that passes opened links on to Capacitor.
if ! "$PB" -c "Print :UIApplicationSceneManifest" "$PLIST" >/dev/null 2>&1; then
  "$PB" -c "Add :UIApplicationSceneManifest dict" "$PLIST"
  "$PB" -c "Add :UIApplicationSceneManifest:UIApplicationSupportsMultipleScenes bool false" "$PLIST"
  "$PB" -c "Add :UIApplicationSceneManifest:UISceneConfigurations dict" "$PLIST"
  "$PB" -c "Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication array" "$PLIST"
  "$PB" -c "Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0 dict" "$PLIST"
  "$PB" -c "Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0:UISceneConfigurationName string Default Configuration" "$PLIST"
  "$PB" -c "Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0:UISceneDelegateClassName string \$(PRODUCT_MODULE_NAME).SceneDelegate" "$PLIST"
  "$PB" -c "Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0:UISceneStoryboardFile string Main" "$PLIST"
fi
python3 - <<'PY'
p = "apps/mobile/ios/App/App/AppDelegate.swift"
s = open(p).read()
if "class SceneDelegate" not in s:
    s = s.rstrip() + """

/// Scene life cycle (required from the iOS 27 SDK). The window and the Capacitor view controller come
/// from Main.storyboard; links that open the app are handed to Capacitor like the AppDelegate does.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        for context in connectionOptions.urlContexts {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
        }
        if let activity = connectionOptions.userActivities.first {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}
"""
    open(p, "w").write(s)
    print("SceneDelegate added")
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
