import Foundation
@main struct DayMathTests {
    static func main() throws {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        let anchor = try DayMath.anchor("2026-12-17", calendar: cal)
        func offset(_ hours: Double) -> Date { anchor.addingTimeInterval(hours*3600) }
        func span(_ from: Double, _ to: Double) -> DateInterval { DateInterval(start: offset(from), end: offset(to)) }
        let intervals = [span(2,4),span(3,8),span(8,9.5),span(-8,-5.5)]
        precondition(DayMath.asleepHours(intervals, from: offset(-6), to: offset(12)) == 8)
        precondition(DayMath.asleepHours([], from: offset(-6), to: offset(12)) == nil)
        precondition(DayMath.asleepHours([span(-1,1),span(11,15)], from: offset(-6), to: offset(12)) == 3)
        precondition((try? DayMath.anchor("2026-02-31", calendar: cal)) == nil)
        let sleepSamples = [(-6.0,40.0),(1,60),(2,55),(3,53),(4,62),(9.5,72),(11,50),(12,83)]
            .map { DayMath.Point(date:offset($0.0),value:$0.1) }
        let asleep = DayMath.duringSleep(sleepSamples, spans:intervals, from:offset(-6), to:offset(12))
        precondition(asleep == [40,55,53,62])
        precondition(DayMath.mean([52.0,53.0]) == 52.5 && DayMath.mean([]) == nil)
        let points = [(0,110),(10,130),(30,145),(95,151),(120,180)].map {
            DayMath.Point(date:anchor.addingTimeInterval(Double($0.0)),value:Double($0.1))
        }
        let series = DayMath.curve(points,start:anchor,end:anchor.addingTimeInterval(120))
        precondition(series.width==30 && series.pairs==[[0,120],[30,145],[90,151]])
        let long = DayMath.curve(points,start:anchor,end:offset(3))
        precondition(long.width==60 && long.pairs.count==3)
        print("Sleep masks, sample gaps and exercise bins OK")
        let morning = DayMath.nextRefresh(after: offset(3), retry: false, calendar: cal)
        let next = DayMath.nextRefresh(after: offset(11), retry: false, calendar: cal)
        let retry = DayMath.nextRefresh(after: offset(12), retry: true, calendar: cal)
        precondition(morning == offset(10) && next == offset(34) && retry == offset(13.5))
        print("Daily refresh, retry, sleep union + timezone + clipping OK")
    }
}
