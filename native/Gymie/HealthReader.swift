import Foundation
import HealthKit

final class HealthReader {
    private let store = HKHealthStore()
    private let steps = HKQuantityType(.stepCount)
    private let energy = HKQuantityType(.activeEnergyBurned)
    private let heart = HKQuantityType(.restingHeartRate)
    private let sleep = HKCategoryType(.sleepAnalysis)

    func authorise() async throws {
        try await store.requestAuthorization(toShare: [], read: [steps, energy, heart, sleep])
    }

    private func sum(_ type: HKQuantityType, _ unit: HKUnit, from: Date, to: Date) async -> Double? {
        let interval = HKQuery.predicateForSamples(withStart: from, end: to, options: .strictStartDate)
        return await withCheckedContinuation { completion in
            let query = HKStatisticsQuery(quantityType: type, quantitySamplePredicate: interval,
                                          options: .cumulativeSum) { _, stats, _ in
                completion.resume(returning: stats?.sumQuantity()?.doubleValue(for: unit))
            }
            store.execute(query)
        }
    }

    private func samples(_ type: HKSampleType, from: Date, to: Date, limit: Int) async -> [HKSample] {
        let interval = HKQuery.predicateForSamples(withStart: from, end: to)
        return await withCheckedContinuation { completion in
            let order = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
            let query = HKSampleQuery(sampleType: type, predicate: interval, limit: limit,
                                      sortDescriptors: [order]) { _, results, _ in
                completion.resume(returning: results ?? [])
            }
            store.execute(query)
        }
    }

    // Merge overlapping sources and sleep stages. Never include awake or in-bed time.
    static func asleepHours(_ items: [HKSample], from: Date, to: Date) -> Double? {
        let asleep = Set([HKCategoryValueSleepAnalysis.asleepCore, .asleepREM, .asleepDeep, .asleepUnspecified].map(\.rawValue))
        let intervals = items.compactMap { $0 as? HKCategorySample }
            .filter { asleep.contains($0.value) }.sorted { $0.startDate < $1.startDate }
        var cursor = from
        var seconds: TimeInterval = 0
        for item in intervals {
            let end = min(to, item.endDate)
            seconds += max(0, end.timeIntervalSince(max(cursor, item.startDate)))
            cursor = max(cursor, end)
        }
        return seconds > 0 ? seconds / 3600 : nil
    }

    func read(now: Date = Date()) async -> [String: Any] {
        let calendar = Calendar(identifier: .gregorian)
        let start = calendar.startOfDay(for: now)
        let day = calendar.dateComponents([.year, .month, .day], from: start)
        var result: [String: Any] = ["date": String(format: "%04d-%02d-%02d", day.year!, day.month!, day.day!)]
        // HealthKit returns no samples for unavailable, limited or declined read access.
        if let count = await sum(steps, .count(), from: start, to: now) { result["steps"] = Int(count.rounded()) }
        if let kcal = await sum(energy, .kilocalorie(), from: start, to: now) { result["activeCaloriesKcal"] = kcal.rounded() }
        let values = await samples(heart, from: start, to: now, limit: 1)
        if let value = values.first as? HKQuantitySample {
            result["restingHeartRateBpm"] = value.quantity.doubleValue(for: .count().unitDivided(by: .minute())).rounded()
        }
        if let noon = calendar.date(bySettingHour: 12, minute: 0, second: 0, of: start),
           let previousNoon = calendar.date(byAdding: .day, value: -1, to: noon) {
            let end = min(now, noon)
            let items = await samples(sleep, from: previousNoon, to: end, limit: HKObjectQueryNoLimit)
            if let hours = Self.asleepHours(items, from: previousNoon, to: end) { result["sleepHours"] = hours }
        }
        return result
    }
}
