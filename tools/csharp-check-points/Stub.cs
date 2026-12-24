// A minimal stand-in for Streamer.bot's CPH object, enough to compile and run the Points Ledger. Never shipped.
using System;
using System.Collections.Generic;
namespace Streamer.bot.Plugin.Interface.Model
{
    public class UserVariableValue<T> { public string UserId, UserLogin, UserName; public T Value; public DateTime LastWrite; }
}
namespace Streamer.bot.Plugin.Interface.Enums { public enum Platform { Twitch, YouTube, Kick } }
public class FakeUser { public string UserId = "", UserLogin = "", UserName = ""; }
public class FakeGroupUser { public string Id = "", Login = "", Username = "", Type = ""; }
public class FakeCph
{
    public class Var { public decimal Value; public DateTime LastWrite; public string Login; }
    public Dictionary<string, Var>[] Points = { new Dictionary<string, Var>(), new Dictionary<string, Var>(), new Dictionary<string, Var>() };
    public Dictionary<string, object> Args = new Dictionary<string, object>();
    public List<string> Broadcasts = new List<string>(), Warnings = new List<string>(), Errors = new List<string>();
    public int[] FullReads = { 0, 0, 0 };
    public void Write(int p, string id, decimal value) { Var v; if (!Points[p].TryGetValue(id, out v)) Points[p][id] = v = new Var { Login = "user" + id }; v.Value = value; v.LastWrite = DateTime.UtcNow; }
    List<Streamer.bot.Plugin.Interface.Model.UserVariableValue<T>> All<T>(int p)
    {
        FullReads[p]++; var list = new List<Streamer.bot.Plugin.Interface.Model.UserVariableValue<T>>();
        foreach (var kv in Points[p]) list.Add(new Streamer.bot.Plugin.Interface.Model.UserVariableValue<T> { UserId = kv.Key, UserLogin = kv.Value.Login, UserName = kv.Value.Login, Value = (T)(object)kv.Value.Value, LastWrite = kv.Value.LastWrite });
        return list;
    }
    T One<T>(int p, string id) { Var v; return Points[p].TryGetValue(id, out v) ? (T)(object)v.Value : default(T); }
    public List<Streamer.bot.Plugin.Interface.Model.UserVariableValue<T>> GetTwitchUsersVar<T>(string name, bool persisted) { return All<T>(0); }
    public List<Streamer.bot.Plugin.Interface.Model.UserVariableValue<T>> GetYouTubeUsersVar<T>(string name, bool persisted) { return All<T>(1); }
    public List<Streamer.bot.Plugin.Interface.Model.UserVariableValue<T>> GetKickUsersVar<T>(string name, bool persisted) { return All<T>(2); }
    public T GetTwitchUserVarById<T>(string id, string name, bool persisted) { return One<T>(0, id); }
    public T GetYouTubeUserVarById<T>(string id, string name, bool persisted) { return One<T>(1, id); }
    public T GetKickUserVarById<T>(string id, string name, bool persisted) { return One<T>(2, id); }
    public T GetTwitchUserVar<T>(string login, string name, bool persisted) { return default(T); }
    void Inc(int p, List<string> ids, decimal by) { foreach (string id in ids) { Var v; Points[p].TryGetValue(id, out v); Write(p, id, (v == null ? 0 : v.Value) + by); } }
    public void IncrementTwitchUsersVarById(List<string> ids, string name, decimal by, bool persisted) { Inc(0, ids, by); }
    public void IncrementYouTubeUsersVarById(List<string> ids, string name, decimal by, bool persisted) { Inc(1, ids, by); }
    public void IncrementKickUsersVarById(List<string> ids, string name, decimal by, bool persisted) { Inc(2, ids, by); }
    public T GetGlobalVar<T>(string name, bool persisted = true) { return default(T); }
    public bool TryGetArg<T>(string name, out T value) { object v; if (Args.TryGetValue(name, out v) && v is T) { value = (T)v; return true; } value = default(T); return false; }
    public void SetArgument(string name, object value) { Args[name] = value; }
    public void LogError(string m) { Errors.Add(m); }
    public void LogWarn(string m) { Warnings.Add(m); }
    public void LogInfo(string m) { }
    public bool GroupExists(string g) { return false; }
    public List<FakeGroupUser> UsersInGroup(string g) { return new List<FakeGroupUser>(); }
    public bool UserIdInGroup(string id, Streamer.bot.Plugin.Interface.Enums.Platform p, string g) { return false; }
    public bool AddUserIdToGroup(string id, Streamer.bot.Plugin.Interface.Enums.Platform p, string g) { return true; }
    public bool RemoveUserIdFromGroup(string id, Streamer.bot.Plugin.Interface.Enums.Platform p, string g) { return true; }
    public void WebsocketBroadcastJson(string json) { Broadcasts.Add(json); }
    public string TwitchClientId = "", TwitchOAuthToken = "";
    public FakeUser TwitchGetBroadcaster() { return new FakeUser(); }
    public FakeUser TwitchGetUserInfoByLogin(string login) { return new FakeUser(); }
}
public class CphBase { public FakeCph CPH = new FakeCph(); }
