import Foundation
import Capacitor
import HealthKit

/// Chardikala Fitness bridge to Apple Health (read only).
/// - dailySteps: Apple's own per-day totals (HKStatisticsCollectionQuery, cumulative sum), the same
///   de-duplicated numbers the Health app shows when an iPhone and an Apple Watch both count steps.
/// - latestWeight: the most recent body weight sample, in kilograms.
@objc(CKHealthPlugin)
public class CKHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CKHealthPlugin"
    public let jsName = "CKHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dailySteps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "latestWeight", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()

    private var readTypes: Set<HKObjectType> {
        var types = Set<HKObjectType>()
        if let steps = HKQuantityType.quantityType(forIdentifier: .stepCount) { types.insert(steps) }
        if let mass = HKQuantityType.quantityType(forIdentifier: .bodyMass) { types.insert(mass) }
        return types
    }

    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    /// Shows Apple's Health permission sheet (only the first time; iOS remembers the answer).
    /// Apple never tells apps whether reading was allowed, so this only reports that the sheet finished.
    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("Health data is not available on this device", "UNAVAILABLE")
            return
        }
        store.requestAuthorization(toShare: nil, read: readTypes) { success, error in
            if let error = error {
                call.reject(error.localizedDescription, "AUTH_FAILED")
                return
            }
            call.resolve(["completed": success])
        }
    }

    /// Daily step totals for the last `days` days (today included), oldest first.
    @objc func dailySteps(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let type = HKQuantityType.quantityType(forIdentifier: .stepCount) else {
            call.resolve(["days": []])
            return
        }
        let days = max(1, min(call.getInt("days") ?? 7, 31))
        let calendar = Calendar.current
        let now = Date()
        let todayStart = calendar.startOfDay(for: now)
        guard let start = calendar.date(byAdding: .day, value: -(days - 1), to: todayStart) else {
            call.resolve(["days": []])
            return
        }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: now, options: .strictStartDate)
        let query = HKStatisticsCollectionQuery(
            quantityType: type,
            quantitySamplePredicate: predicate,
            options: .cumulativeSum,
            anchorDate: todayStart,
            intervalComponents: DateComponents(day: 1)
        )
        query.initialResultsHandler = { _, results, error in
            if let error = error {
                // No permission or no data both look like an empty answer to the app.
                call.resolve(["days": [], "note": error.localizedDescription])
                return
            }
            var out: [[String: Any]] = []
            results?.enumerateStatistics(from: start, to: now) { stats, _ in
                let steps = stats.sumQuantity()?.doubleValue(for: HKUnit.count()) ?? 0
                out.append([
                    "date": CKHealthPlugin.dayFormatter.string(from: stats.startDate),
                    "steps": Int(steps.rounded())
                ])
            }
            call.resolve(["days": out])
        }
        store.execute(query)
    }

    /// The most recent body weight in kilograms, or nothing.
    @objc func latestWeight(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let type = HKQuantityType.quantityType(forIdentifier: .bodyMass) else {
            call.resolve([:])
            return
        }
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        let query = HKSampleQuery(sampleType: type, predicate: nil, limit: 1, sortDescriptors: [sort]) { _, samples, _ in
            guard let sample = samples?.first as? HKQuantitySample else {
                call.resolve([:])
                return
            }
            let kg = sample.quantity.doubleValue(for: HKUnit.gramUnit(with: .kilo))
            call.resolve([
                "kg": kg,
                "date": CKHealthPlugin.dayFormatter.string(from: sample.endDate)
            ])
        }
        store.execute(query)
    }
}
