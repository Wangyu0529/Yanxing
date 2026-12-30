import Foundation
import HealthKit

enum DiaryIssue: LocalizedError {
    case message(String)
    var errorDescription: String? {
        switch self { case .message(let text): return text }
    }
}

enum DayMath {
    struct Point {
        let date: Date
        let value: Double
    }

    static func duringSleep(_ points: [Point], spans: [DateInterval], from start: Date, to end: Date) -> [Double] {
        // Filter the samples once. Intersections between sleep stages must never duplicate a reading.
        let sorted = spans.sorted { $0.start < $1.start }
        var i = 0, values: [Double] = []
        for p in points.sorted(by: { $0.date < $1.date }) where p.date >= start && p.date < end {
            while i < sorted.count && sorted[i].end <= p.date { i += 1 }
            if i == sorted.count { break }
            if p.date >= sorted[i].start && p.value.isFinite && p.value > 0 { values.append(p.value) }
        }
        return values
    }

    static func mean(_ values: [Double]) -> Double? {
        guard !values.isEmpty else { return nil }
        return (values.reduce(0, +) * 10 / Double(values.count)).rounded() / 10
    }

    // (Elapsed seconds from the workout start, mean BPM). Empty intervals are not filled.
    static func curve(_ points: [Point], start: Date, end: Date) -> (width: Int, pairs: [[Int]]) {
        let duration = end.timeIntervalSince(start)
        guard duration > 0, duration.isFinite else { return (30, []) }
        let width = max(1, Int(ceil(duration / (240 * 30)))) * 30
        var buckets = [Int: [Double]]()
        for p in points where p.date >= start && p.date < end && p.value.isFinite && p.value > 0 {
            let second = Int(p.date.timeIntervalSince(start))
            buckets[(second / width) * width, default: []].append(p.value)
        }
        return (width, buckets.keys.sorted().compactMap { x -> [Int]? in
            guard let values = buckets[x] else { return nil }
            return [x, Int((values.reduce(0,+) / Double(values.count)).rounded())]
        })
    }

    static func anchor(_ key: String, calendar: Calendar) throws -> Date {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = calendar
        f.timeZone = calendar.timeZone
        f.dateFormat = "yyyy-MM-dd"
        guard let d = f.date(from: key), f.string(from: d) == key else {
            throw DiaryIssue.message("日期无效")
        }
        return d
    }

    static func nextRefresh(after now: Date, retry: Bool, calendar: Calendar = .current) -> Date {
        let morning = calendar.nextDate(after: now, matching: DateComponents(hour: 10, minute: 0),
                                        matchingPolicy: .nextTime) ?? now.addingTimeInterval(86400)
        return retry ? min(morning, now.addingTimeInterval(5400)) : morning
    }

    // Merge overlapping asleep samples from multiple devices; awake / in-bed are filtered upstream.
    static func asleepHours(_ rows: [DateInterval], from start: Date, to end: Date) -> Double? {
        var through = start
        var seconds: Double = 0
        for row in rows.sorted(by: { $0.start < $1.start }) {
            let lower = max(row.start, through)
            let upper = min(row.end, end)
            guard upper > lower else { continue }
            seconds += upper.timeIntervalSince(lower)
            through = upper
        }
        return seconds > 0 ? (seconds / 36).rounded() / 100 : nil
    }
}

@available(macOS 14, iOS 17, *)
final class HealthReader {
    private let store = HKHealthStore()
    private let weight = HKQuantityType(.bodyMass)
    private let steps = HKQuantityType(.stepCount)
    private let active = HKQuantityType(.activeEnergyBurned)
    private let restHR = HKQuantityType(.restingHeartRate)
    private let heart = HKQuantityType(.heartRate)
    private let distance = HKQuantityType(.distanceWalkingRunning)
    private let sleep = HKCategoryType(.sleepAnalysis)
    private let workouts = HKObjectType.workoutType()

    private let fitness = HKQuantityType(.vo2Max)
    private let variability = HKQuantityType(.heartRateVariabilitySDNN)
    private let recovery = HKQuantityType(.heartRateRecoveryOneMinute)
    private let walking = HKQuantityType(.walkingHeartRateAverage)
    private let respiration = HKQuantityType(.respiratoryRate)
    private var extras: Set<HKObjectType> { [fitness, variability, recovery, walking, respiration] }

    struct Session: Codable {
        let kind: String
        let start: String
        let minutes: Double
        let km: Double?
        let meanHR: Double?
        let peakHR: Double?
        let elapsed: Int
        let binSeconds: Int
        let curve: [[Int]]
    }
    struct SampleDay: Codable {
        let metrics: [String: Double]
        let sessions: [Session]
    }
    struct Activity: Codable {
        let type: String
        let captured: String
        let today: String
        let days: [String: SampleDay]
        let failed: [String]
        let requestCardio: Bool
    }
    private func authorize(interactive: Bool) async throws -> Bool {
        guard HKHealthStore.isHealthDataAvailable() else { throw DiaryIssue.message("此设备不支持健康数据") }
        let types: Set<HKObjectType> = [weight, steps, active, restHR, sleep, workouts, distance, heart]
        if interactive {
            try await store.requestAuthorization(toShare: [], read: types.union(extras))
        } else {
            let status = try await store.statusForAuthorizationRequest(toShare: [], read: types)
            guard status == .unnecessary else { throw DiaryIssue.message("请先授权读取 Apple 健康") }
        }
        // A pending new permission must not interrupt previously authorized background reads.
        // HealthKit conceals individual denials. Missing values remain unknown.
        let state = try? await store.statusForAuthorizationRequest(toShare: [], read: extras)
        return state == .unnecessary
    }

    func read(_ key: String) async throws -> [String: Any] {
        let includeNew = try await authorize(interactive: true)
        let day = try await sampleDay(key, includeNew: includeNew)
        let data = try JSONEncoder().encode(day)
        return try JSONSerialization.jsonObject(with: data) as? [String: Any] ?? [:]
    }

    // Query each calendar day again to include workouts synced after the original morning reading.
    func recent(interactive: Bool) async throws -> Activity {
        let includeNew = try await authorize(interactive: interactive)
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .current
        let anchor = cal.startOfDay(for: Date())
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = cal
        f.timeZone = cal.timeZone
        f.dateFormat = "yyyy-MM-dd"
        var days: [String: SampleDay] = [:]
        var failed: [String] = []
        for offset in [1, 0] + Array(2...14) {
            try Task.checkCancellation()
            guard let day = cal.date(byAdding: .day, value: -offset, to: anchor) else { continue }
            let key = f.string(from: day)
            do { days[key] = try await sampleDay(key, includeNew: includeNew) }
            catch { failed.append(key) }
        }
        guard days.values.contains(where: { !$0.metrics.isEmpty || !$0.sessions.isEmpty }) else {
            throw DiaryIssue.message("未读到数据，请检查健康授权和手表同步")
        }
        return Activity(type: "yanxing-activity-1", captured: ISO8601DateFormatter().string(from: Date()),
                        today: f.string(from: anchor), days: days, failed: failed, requestCardio: !includeNew)
    }

    private func sampleDay(_ key: String, includeNew: Bool) async throws -> SampleDay {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .current
        let start = try DayMath.anchor(key, calendar: cal)
        guard let end = cal.date(byAdding: .day, value: 1, to: start),
              let lastEvening = cal.date(byAdding: .hour, value: -6, to: start),
              let noon = cal.date(byAdding: .hour, value: 12, to: start) else {
            throw DiaryIssue.message("无法确定日期范围")
        }
        let day = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let pulse = HKUnit.count().unitDivided(by: .minute())
        var result: [String: Double] = [:]
        let weights = try await samples(weight, day)
        if let first = weights.first as? HKQuantitySample {
            result["weight"] = (first.quantity.doubleValue(for: .gramUnit(with: .kilo)) * 100).rounded() / 100
        }
        if let last = try await samples(restHR, day).last as? HKQuantitySample {
            result["restHR"] = last.quantity.doubleValue(for: pulse).rounded()
        }
        result["steps"] = try await total(steps, day, .count())?.rounded()
        result["active"] = try await total(active, day, .kilocalorie())?.rounded()
        let overnight = HKQuery.predicateForSamples(withStart: lastEvening, end: noon)
        let asleep: Set<Int> = [HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                                HKCategoryValueSleepAnalysis.asleepDeep.rawValue,
                                HKCategoryValueSleepAnalysis.asleepREM.rawValue,
                                HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue]
        let spans = try await samples(sleep, overnight).compactMap { sample -> DateInterval? in
            guard let row = sample as? HKCategorySample, asleep.contains(row.value) else { return nil }
            return DateInterval(start: row.startDate, end: row.endDate)
        }
        result["sleep"] = DayMath.asleepHours(spans, from: lastEvening, to: noon)
        let extra = await cardioMetrics(day: day, asleep: spans, evening: lastEvening, noon: noon, includeNew: includeNew)
        result.merge(extra) { _, new in new }
        var runSeconds = 0.0, meters = 0.0, lifting = 0.0, pulseTime = 0.0, pulseSum = 0.0
        var seen = Set<UUID>()
        var sessions: [Session] = []
        let clock = DateFormatter()
        clock.locale = Locale(identifier: "en_US_POSIX")
        clock.timeZone = cal.timeZone
        clock.dateFormat = "HH:mm"
        for case let w as HKWorkout in try await samples(workouts, day) {
            guard seen.insert(w.uuid).inserted else { continue }
            let kind: String
            switch w.workoutActivityType {
            case .running: kind = "跑步"
            case .walking: kind = "步行"
            case .cycling: kind = "骑行"
            case .swimming: kind = "游泳"
            case .traditionalStrengthTraining, .functionalStrengthTraining: kind = "力量"
            case .highIntensityIntervalTraining: kind = "间歇训练"
            case .hiking: kind = "徒步"
            case .elliptical: kind = "椭圆机"
            case .rowing: kind = "划船"
            case .badminton: kind = "羽毛球"
            case .basketball: kind = "篮球"
            case .yoga: kind = "瑜伽"
            case .coreTraining: kind = "核心"
            default: kind = "其他运动"
            }
            let pulseStats = w.statistics(for: heart)
            let unit = HKUnit.count().unitDivided(by: .minute())
            let distanceSample = w.statistics(for: distance)?.sumQuantity() ?? w.totalDistance
            let km = distanceSample.map { ($0.doubleValue(for: .meter()) / 10).rounded() / 100 }
            let series = await trace(w)
            sessions.append(Session(kind: kind, start: clock.string(from: w.startDate),
                                    minutes: (w.duration / 6).rounded() / 10, km: km,
                                    meanHR: pulseStats?.averageQuantity()?.doubleValue(for: unit).rounded(),
                                    peakHR: pulseStats?.maximumQuantity()?.doubleValue(for: unit).rounded(),
                                    elapsed: Int(ceil(w.endDate.timeIntervalSince(w.startDate))),
                                    binSeconds: series.width, curve: series.pairs))
            switch w.workoutActivityType {
            case .running:
                runSeconds += w.duration
                if let dist = w.statistics(for: distance)?.sumQuantity() ?? w.totalDistance {
                    meters += dist.doubleValue(for: .meter())
                }
                if let hr = w.statistics(for: heart)?.averageQuantity() {
                    pulseSum += hr.doubleValue(for: pulse) * w.duration
                    pulseTime += w.duration
                }
            case .traditionalStrengthTraining, .functionalStrengthTraining:
                lifting += w.duration
            default: break
            }
        }
        if runSeconds > 0 { result["minutes"] = (runSeconds / 6).rounded() / 10 }
        if meters > 0 { result["distance"] = (meters / 10).rounded() / 100 }
        if pulseTime > 0 { result["runHR"] = (pulseSum / pulseTime).rounded() }
        if lifting > 0 { result["strength"] = (lifting / 60).rounded() }
        return SampleDay(metrics: result, sessions: sessions)
    }

    private func points(_ type: HKQuantityType, unit: HKUnit, predicate: NSPredicate) async -> [DayMath.Point] {
        // Optional metrics should not invalidate the base diary if a scope is missing.
        guard !Task.isCancelled, let rows = try? await samples(type, predicate) else { return [] }
        return rows.compactMap { row in
            guard let s = row as? HKQuantitySample, s.quantity.is(compatibleWith: unit) else { return nil }
            let n = s.quantity.doubleValue(for: unit)
            return n.isFinite ? DayMath.Point(date: s.startDate, value: n) : nil
        }
    }

    private func cardioMetrics(day: NSPredicate, asleep: [DateInterval], evening: Date,
                               noon: Date, includeNew: Bool) async -> [String: Double] {
        let bpm = HKUnit.count().unitDivided(by: .minute())
        var data: [String: Double] = [:]
        if includeNew {
            let oxygen = HKUnit.literUnit(with: .milli).unitDivided(by: .gramUnit(with: .kilo)).unitDivided(by: .minute())
            let ms = HKUnit.secondUnit(with: .milli)
            let hrv = await points(variability, unit: ms, predicate: day).map(\.value).filter { $0 > 0 }
            if let mean = DayMath.mean(hrv) {
                data["hrv"] = mean
                data["hrvCount"] = Double(hrv.count)
            }
            for (key, type, unit) in [("vo2Max", fitness, oxygen), ("walkHR", walking, bpm), ("hrr1", recovery, bpm)] {
                if let sample = await points(type, unit: unit, predicate: day).last {
                    data[key] = (sample.value * 10).rounded() / 10
                }
            }
        }
        guard let first = asleep.map(\.start).min(), let last = asleep.map(\.end).max(),
              max(first, evening) < min(last, noon) else { return data }
        let window = HKQuery.predicateForSamples(withStart: max(first, evening), end: min(last, noon),
                                                 options: .strictStartDate)
        let hr = await points(heart, unit: bpm, predicate: window)
        let sleeping = DayMath.duringSleep(hr, spans: asleep, from: evening, to: noon)
        if let lo = sleeping.min(), let hi = sleeping.max() {
            data["sleepHRMin"] = lo.rounded()
            data["sleepHRMax"] = hi.rounded()
            data["sleepHRCount"] = Double(sleeping.count)
        }
        if includeNew {
            let breaths = await points(respiration, unit: bpm, predicate: window)
            let rates = DayMath.duringSleep(breaths, spans: asleep, from: evening, to: noon)
            if let mean = DayMath.mean(rates) {
                data["sleepResp"] = mean
                data["sleepRespCount"] = Double(rates.count)
            }
        }
        return data
    }

    private func trace(_ w: HKWorkout) async -> (width: Int, pairs: [[Int]]) {
        let unit = HKUnit.count().unitDivided(by: .minute())
        let related = HKQuery.predicateForObjects(from: w)
        var rows = await points(heart, unit: unit, predicate: related)
        if rows.isEmpty {
            // Some imported workouts have no linked samples. Limit fallback to the exact elapsed time.
            let window = HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: .strictStartDate)
            rows = await points(heart, unit: unit, predicate: window)
        }
        return DayMath.curve(rows, start: w.startDate, end: w.endDate)
    }

    private func samples(_ type: HKSampleType, _ predicate: NSPredicate) async throws -> [HKSample] {
        try await withCheckedThrowingContinuation { continuation in
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
            let q = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit,
                                  sortDescriptors: [sort]) { _, rows, error in
                if let error = error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: rows ?? []) }
            }
            store.execute(q)
        }
    }
    private func total(_ type: HKQuantityType, _ predicate: NSPredicate, _ unit: HKUnit) async throws -> Double? {
        try await withCheckedThrowingContinuation { c in
            let q = HKStatisticsQuery(quantityType: type, quantitySamplePredicate: predicate,
                                      options: .cumulativeSum) { _, stats, error in
                if let error = error, (error as NSError).code != HKError.Code.errorNoData.rawValue {
                    c.resume(throwing: error)
                } else { c.resume(returning: stats?.sumQuantity()?.doubleValue(for: unit)) }
            }
            store.execute(q)
        }
    }
}
