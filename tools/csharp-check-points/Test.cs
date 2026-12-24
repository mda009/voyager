// Runs the Points Ledger's label paths against the stand-in. Exit code 1 on any failure.
using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;

public static class Program
{
    static int failures = 0, checks = 0;
    static void Check(bool ok, string what) { checks++; Console.WriteLine((ok ? "ok   " : "FAIL ") + what); if (!ok) { failures++; Console.WriteLine("::error::Points Ledger check failed: " + what); } }
    static string folder;
    static List<JObject> Ledger()
    {
        var rows = new List<JObject>();
        foreach (string file in Directory.GetFiles(folder, "ledger-*.jsonl").OrderBy(f => f))
            foreach (string line in File.ReadAllLines(file)) if (line.Trim().Length > 0) rows.Add(JObject.Parse(line));
        return rows;
    }
    static List<JObject> Movements(string key = null) { return Ledger().Where(r => (string)r["kind"] == "movement" && (key == null || (string)r["key"] == key)).ToList(); }
    static readonly string[] Names = { "twitch", "youtube", "kick" };
    static void Begin(CPHInline e, int p, string id, long delta, string action)
    {
        e.CPH.Args["voyagerMovementPlatform"] = Names[p]; e.CPH.Args["voyagerMovementUserId"] = id; e.CPH.Args["voyagerMovementReason"] = "reward";
        e.CPH.Args["voyagerMovementAction"] = action; e.CPH.Args["voyagerMovementDelta"] = delta; e.CPH.Args["voyagerFlowId"] = "";
        e.BeginMovement();
    }
    static void Add(CPHInline e, int p, string id, decimal by) { e.CPH.Write(p, id, e.CPH.Points[p][id].Value + by); }
    static int Reads(CPHInline e) { return e.CPH.FullReads.Sum(); }

    public static int Main()
    {
        string root = Path.Combine(Path.GetTempPath(), "voyager-points-check-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        Environment.SetEnvironmentVariable("XDG_DATA_HOME", root); Environment.SetEnvironmentVariable("LOCALAPPDATA", root);
        folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MDA009", "VoyagerPoints");
        if (!folder.StartsWith(root, StringComparison.Ordinal)) { Console.WriteLine("skipped: the ledger folder cannot be redirected on this system (" + folder + ")"); return 0; }

        var e = new CPHInline();
        for (int i = 1; i <= 300; i++) e.CPH.Write(0, "t" + i, 100 + i);
        for (int i = 1; i <= 20; i++) { e.CPH.Write(1, "y" + i, 10 + i); e.CPH.Write(2, "k" + i, 20 + i); }
        e.CPH.Args["pointsOperation"] = "scan"; e.CPH.Args["requestId"] = "r1";
        bool scanned = e.Execute(); e.CPH.Args.Clear();
        Check(scanned && e.CPH.Broadcasts.Count == 1 && (bool?)JObject.Parse(e.CPH.Broadcasts[0])["ok"] != false, "first scan runs: " + String.Join(" | ", e.CPH.Warnings));
        Check(Movements().Count == 0, "a scan records no movements");
        Thread.Sleep(30);

        // 1. The existing path: one label settled at once (one full read each).
        int reads = Reads(e);
        Begin(e, 0, "t1", 5, "StreamUP / TwitchFirstWord"); Add(e, 0, "t1", 5); e.EndMovement();
        var one = Movements("twitch:t1");
        Check(one.Count == 1 && (decimal)one[0]["delta"] == 5 && (string)one[0]["evidence"] == "verified currency hook" && (string)one[0]["reason"] == "reward" && (string)one[0]["actionLabel"] == "StreamUP / TwitchFirstWord", "EndMovement records a labelled movement");
        Check(Reads(e) - reads == 1, "EndMovement reads the member list once per label (" + (Reads(e) - reads) + ")");

        // 2. The batch path: 150 watchtime points, labels deferred, one flush.
        reads = Reads(e); int before = Movements().Count;
        for (int i = 2; i <= 151; i++) { Begin(e, 0, "t" + i, 1, "Watchtime / 1 point per 10 minutes"); Add(e, 0, "t" + i, 1); e.DeferMovement(); }
        Check(Reads(e) - reads == 0 && Movements().Count == before, "deferring reads nothing and records nothing yet");
        Check(Convert.ToString(e.CPH.Args["voyagerMovementCapture"]) == "", "the capture argument is cleared after deferring");
        e.FlushMovements();
        var batch = Movements().Skip(before).ToList();
        Check(batch.Count == 150, "flush records all 150 movements (" + batch.Count + ")");
        Check(Reads(e) - reads == 1, "flush reads the member list once for the whole batch (" + (Reads(e) - reads) + ")");
        Check(batch.All(m => (decimal)m["delta"] == 1 && (string)m["evidence"] == "verified currency hook" && (string)m["reason"] == "reward" && (string)m["actionLabel"] == "Watchtime / 1 point per 10 minutes"), "each batch movement is +1, verified and labelled watchtime");
        Check(batch.Select(m => (string)m["key"]).Distinct().Count() == 150 && batch.Select(m => (string)m["eventId"]).Distinct().Count() == 150, "one movement per member, each with its own event id");
        var m7 = batch.First(m => (string)m["key"] == "twitch:t7");
        Check((decimal)m7["beforePoints"] == 107 && (decimal)m7["afterPoints"] == 108, "before and after balances are the member's own");
        long written = e.CPH.Points[0]["t7"].LastWrite.Ticks;
        Check(((string)m7["eventId"]).Contains("|" + written + "|"), "the event id carries the stored write time, as EndMovement's does");

        // 3. Same result as the one-at-a-time path, field for field (apart from ids and times).
        string[] same = { "kind", "delta", "evidence", "reason", "accountType", "note", "platform" };
        Begin(e, 0, "t200", 1, "Watchtime / 1 point per 10 minutes"); Add(e, 0, "t200", 1); e.EndMovement();
        var single = Movements("twitch:t200")[0];
        Check(same.All(k => JToken.DeepEquals(single[k], m7[k])) && single.Properties().Select(x => x.Name).OrderBy(x => x).SequenceEqual(m7.Properties().Select(x => x.Name).OrderBy(x => x)), "a flushed movement has the same fields and values as an EndMovement one");

        // 4. The native variable event for a write that the batch already recorded is not counted twice.
        before = Movements().Count;
        e.CPH.Args.Clear();
        e.CPH.Args["global.userId"] = "t7"; e.CPH.Args["global.userType"] = "twitch"; e.CPH.Args["global.name"] = "points"; e.CPH.Args["global.persisted"] = "True";
        e.CPH.Args["global.userLogin"] = "usert7"; e.CPH.Args["global.userName"] = "usert7"; e.CPH.Args["global.lastWrite"] = e.CPH.Points[0]["t7"].LastWrite;
        e.CPH.Args["global.oldValue"] = 107m; e.CPH.Args["global.newValue"] = 108m;
        e.Execute(); e.CPH.Args.Clear();
        Check(Movements().Count == before, "the native event for the same write adds no second movement");
        Check(Ledger().Any(r => (string)r["kind"] == "capture_confirmation" && (string)r["key"] == "twitch:t7"), "it is logged as a confirmation of the hook's record");

        // 5. A deferred label whose write never happened records nothing.
        before = Movements().Count; int warned = e.CPH.Warnings.Count;
        Begin(e, 0, "t250", 1, "Watchtime / 1 point per 10 minutes"); e.DeferMovement(); e.FlushMovements();
        Check(Movements().Count == before && e.CPH.Warnings.Count == warned + 1, "a label without its write is dropped with a warning");

        // 6. A write of a different size than the label expected is not labelled.
        Begin(e, 0, "t251", 1, "Watchtime / 1 point per 10 minutes"); Add(e, 0, "t251", 3); e.DeferMovement(); e.FlushMovements();
        Check(Movements("twitch:t251").Count == 0, "a write that does not match the expected amount is not recorded by the label");

        // 7. Several platforms in one flush: one read per platform involved.
        reads = Reads(e); before = Movements().Count;
        Begin(e, 1, "y3", 1, "Watchtime / 1 point per 10 minutes"); Add(e, 1, "y3", 1); e.DeferMovement();
        Begin(e, 2, "k4", 1, "Watchtime / 1 point per 10 minutes"); Add(e, 2, "k4", 1); e.DeferMovement();
        Begin(e, 2, "k5", 1, "Watchtime / 1 point per 10 minutes"); Add(e, 2, "k5", 1); e.DeferMovement();
        e.FlushMovements();
        Check(Movements().Count == before + 3 && Movements("youtube:y3").Count == 1 && Movements("kick:k5").Count == 1, "YouTube and Kick labels settle in the same flush");
        Check(Reads(e) - reads == 2, "one read per platform in the batch (" + (Reads(e) - reads) + ")");

        // 8. Flushing with nothing deferred does nothing; a second flush does not repeat the batch.
        reads = Reads(e); before = Movements().Count; e.FlushMovements(); e.FlushMovements();
        Check(Reads(e) == reads && Movements().Count == before, "an empty flush reads and records nothing");

        // 9. The same member twice in a row (two batches) gives two movements.
        Begin(e, 0, "t9", 1, "Watchtime / 1 point per 10 minutes"); Add(e, 0, "t9", 1); e.DeferMovement(); e.FlushMovements();
        Check(Movements("twitch:t9").Count == 2, "a member's next watchtime point is a new movement");

        Check(e.CPH.Errors.Count == 0, "no ledger errors: " + String.Join(" | ", e.CPH.Errors));
        Console.WriteLine(checks + " checks, " + failures + " failed");
        try { Directory.Delete(root, true); } catch { }
        return failures == 0 ? 0 : 1;
    }
}
