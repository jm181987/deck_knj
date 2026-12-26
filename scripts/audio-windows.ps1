# Deck KNJ - audio de Windows por WASAPI (v0.13.0), sin modulos externos.
# Uso:
#   audio-windows.ps1 status
#   audio-windows.ps1 vol-set 40
#   audio-windows.ps1 mute-toggle | mic-mute-toggle
#   audio-windows.ps1 app-vol-set <pid> 40
#   audio-windows.ps1 app-mute-toggle <pid>
# Siempre imprime UNA linea JSON en stdout. En error: {"ok":false,...}
# y codigo de salida 1.
param(
  [Parameter(Position = 0)][string]$Command = 'status',
  [Parameter(Position = 1)][int]$Arg1 = 0,
  [Parameter(Position = 2)][int]$Arg2 = 0
)
$ErrorActionPreference = 'Stop'

$code = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace DeckKnj {
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    int GetDevice(string id, out IMMDevice device);
    int RegisterEndpointNotificationCallback(IntPtr client);
    int UnregisterEndpointNotificationCallback(IntPtr client);
  }

  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int clsCtx, IntPtr activationParams,
      [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    int OpenPropertyStore(int access, out IntPtr properties);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetState(out int state);
  }

  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr notify);
    int UnregisterControlChangeNotify(IntPtr notify);
    int GetChannelCount(out int count);
    int SetChannelVolumeLevel(int channel, float levelDb, ref Guid eventContext);
    int SetChannelVolumeLevelScalar(int channel, float level, ref Guid eventContext);
    int GetChannelVolumeLevel(int channel, out float levelDb);
    int GetChannelVolumeLevelScalar(int channel, out float level);
    int SetMasterVolumeLevel(float levelDb, ref Guid eventContext);
    int SetMasterVolumeLevelScalar(float level, ref Guid eventContext);
    int GetMasterVolumeLevel(out float levelDb);
    int GetMasterVolumeLevelScalar(out float level);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid eventContext);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    int GetVolumeRange(out float minDb, out float maxDb, out float incrementDb);
  }

  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    int GetAudioSessionControl(ref Guid sessionGuid, int flags, out IntPtr control);
    int GetSimpleAudioVolume(ref Guid sessionGuid, int flags, out IntPtr volume);
    int GetSessionEnumerator(out IAudioSessionEnumerator enumerator);
  }

  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    int GetCount(out int count);
    int GetSession(int index, out IAudioSessionControl control);
  }

  [ComImport, Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl {
    int GetState(out int state);
    int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, ref Guid eventContext);
    int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
    int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid eventContext);
    int GetGroupingParam(out Guid grouping);
    int SetGroupingParam(ref Guid grouping, ref Guid eventContext);
    int RegisterAudioSessionNotification(IntPtr notify);
    int UnregisterAudioSessionNotification(IntPtr notify);
  }

  [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    // Hereda IAudioSessionControl (mismo orden de vtable).
    int GetState(out int state);
    int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, ref Guid eventContext);
    int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
    int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid eventContext);
    int GetGroupingParam(out Guid grouping);
    int SetGroupingParam(ref Guid grouping, ref Guid eventContext);
    int RegisterAudioSessionNotification(IntPtr notify);
    int UnregisterAudioSessionNotification(IntPtr notify);
    int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetProcessId(out uint pid);
    int IsSystemSoundsSession();
    int SetDuckingPreference([MarshalAs(UnmanagedType.Bool)] bool optOut);
  }

  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    int SetMasterVolume(float level, ref Guid eventContext);
    int GetMasterVolume(out float level);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid eventContext);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
  class MMDeviceEnumeratorComObject { }

  public static class Audio {
    const int ERender = 0, ECapture = 1;
    const int EConsole = 0, EMultimedia = 1;
    const int ClsCtxAll = 23; // INPROC_SERVER | INPROC_HANDLER | LOCAL_SERVER | REMOTE_SERVER

    static void Check(int hr, string what) {
      if (hr < 0) throw new Exception(what + " fallo (HRESULT 0x" +
        hr.ToString("X8") + ")");
    }

    static IMMDevice DefaultDevice(int flow, int role) {
      var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
      IMMDevice device;
      Check(enumerator.GetDefaultAudioEndpoint(flow, role, out device),
        "GetDefaultAudioEndpoint");
      return device;
    }

    static T Activate<T>(IMMDevice device) {
      var iid = typeof(T).GUID;
      object iface;
      Check(device.Activate(ref iid, ClsCtxAll, IntPtr.Zero, out iface),
        "Activate " + typeof(T).Name);
      return (T)iface;
    }

    static IAudioEndpointVolume EndpointVolume(int flow, int role) {
      return Activate<IAudioEndpointVolume>(DefaultDevice(flow, role));
    }

    static string Esc(string s) {
      if (s == null) return "";
      var sb = new StringBuilder();
      foreach (char c in s) {
        if (c == '"') sb.Append("\\\"");
        else if (c == '\\') sb.Append("\\\\");
        else if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
        else sb.Append(c);
      }
      return sb.ToString();
    }

    static string Bool(bool b) { return b ? "true" : "false"; }
    static int Pct(float scalar) {
      int p = (int)Math.Round(scalar * 100.0);
      return Math.Max(0, Math.Min(100, p));
    }

    class AppInfo {
      public uint Pid; public string Name; public int Volume; public bool Muted;
    }

    static List<AppInfo> Apps() {
      var manager = Activate<IAudioSessionManager2>(DefaultDevice(ERender, EMultimedia));
      IAudioSessionEnumerator sessions;
      Check(manager.GetSessionEnumerator(out sessions), "GetSessionEnumerator");
      int count;
      Check(sessions.GetCount(out count), "GetCount");
      var byPid = new Dictionary<uint, AppInfo>();
      for (int i = 0; i < count; i++) {
        IAudioSessionControl control;
        if (sessions.GetSession(i, out control) < 0 || control == null) continue;
        var control2 = control as IAudioSessionControl2;
        var volume = control as ISimpleAudioVolume;
        if (control2 == null || volume == null) continue;
        uint pid;
        if (control2.GetProcessId(out pid) < 0) continue;
        if (byPid.ContainsKey(pid)) continue;
        float level; bool muted;
        if (volume.GetMasterVolume(out level) < 0) continue;
        if (volume.GetMute(out muted) < 0) muted = false;
        string name;
        if (pid == 0) name = "Sonidos del sistema";
        else {
          try { name = Process.GetProcessById((int)pid).ProcessName; }
          catch { name = "PID " + pid; }
        }
        byPid[pid] = new AppInfo { Pid = pid, Name = name,
          Volume = Pct(level), Muted = muted };
      }
      var list = new List<AppInfo>(byPid.Values);
      list.Sort((a, b) => string.Compare(a.Name, b.Name, true));
      return list;
    }

    // Aplica una accion a TODAS las sesiones del pid. Devuelve cuantas toco.
    static int ForEachSessionOfPid(uint targetPid, Func<ISimpleAudioVolume, int> act) {
      var manager = Activate<IAudioSessionManager2>(DefaultDevice(ERender, EMultimedia));
      IAudioSessionEnumerator sessions;
      Check(manager.GetSessionEnumerator(out sessions), "GetSessionEnumerator");
      int count;
      Check(sessions.GetCount(out count), "GetCount");
      int touched = 0;
      for (int i = 0; i < count; i++) {
        IAudioSessionControl control;
        if (sessions.GetSession(i, out control) < 0 || control == null) continue;
        var control2 = control as IAudioSessionControl2;
        var volume = control as ISimpleAudioVolume;
        if (control2 == null || volume == null) continue;
        uint pid;
        if (control2.GetProcessId(out pid) < 0 || pid != targetPid) continue;
        Check(act(volume), "Sesion de audio");
        touched++;
      }
      return touched;
    }

    public static string Status() {
      var output = EndpointVolume(ERender, EMultimedia);
      float level; bool muted;
      Check(output.GetMasterVolumeLevelScalar(out level), "GetMasterVolumeLevelScalar");
      Check(output.GetMute(out muted), "GetMute");
      bool? micMuted = null;
      try {
        var mic = EndpointVolume(ECapture, EConsole);
        bool m;
        if (mic.GetMute(out m) >= 0) micMuted = m;
      } catch { micMuted = null; }
      var sb = new StringBuilder();
      sb.Append("{\"ok\":true,\"volume\":").Append(Pct(level));
      sb.Append(",\"muted\":").Append(Bool(muted));
      sb.Append(",\"micMuted\":").Append(micMuted.HasValue ? Bool(micMuted.Value) : "null");
      sb.Append(",\"apps\":[");
      var apps = Apps();
      for (int i = 0; i < apps.Count; i++) {
        if (i > 0) sb.Append(",");
        sb.Append("{\"pid\":").Append(apps[i].Pid);
        sb.Append(",\"name\":\"").Append(Esc(apps[i].Name)).Append("\"");
        sb.Append(",\"volume\":").Append(apps[i].Volume);
        sb.Append(",\"muted\":").Append(Bool(apps[i].Muted)).Append("}");
      }
      sb.Append("]}");
      return sb.ToString();
    }

    public static void VolSet(int pct) {
      var ctx = Guid.Empty;
      Check(EndpointVolume(ERender, EMultimedia)
        .SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, pct)) / 100f, ref ctx),
        "SetMasterVolumeLevelScalar");
    }

    public static void MuteToggle() {
      var endpoint = EndpointVolume(ERender, EMultimedia);
      bool muted;
      Check(endpoint.GetMute(out muted), "GetMute");
      var ctx = Guid.Empty;
      Check(endpoint.SetMute(!muted, ref ctx), "SetMute");
    }

    public static void MicMuteToggle() {
      var endpoint = EndpointVolume(ECapture, EConsole);
      bool muted;
      Check(endpoint.GetMute(out muted), "GetMute microfono");
      var ctx = Guid.Empty;
      Check(endpoint.SetMute(!muted, ref ctx), "SetMute microfono");
    }

    public static int AppVolSet(uint pid, int pct) {
      float level = Math.Max(0, Math.Min(100, pct)) / 100f;
      return ForEachSessionOfPid(pid, volume => {
        var ctx = Guid.Empty;
        return volume.SetMasterVolume(level, ref ctx);
      });
    }

    public static int AppMuteToggle(uint pid) {
      bool? target = null;
      return ForEachSessionOfPid(pid, volume => {
        bool muted;
        int hr = volume.GetMute(out muted);
        if (hr < 0) return hr;
        if (!target.HasValue) target = !muted;
        var ctx = Guid.Empty;
        return volume.SetMute(target.Value, ref ctx);
      });
    }
  }
}
'@

try {
  Add-Type -TypeDefinition $code -Language CSharp
  switch ($Command) {
    'status' { [DeckKnj.Audio]::Status() }
    'vol-set' { [DeckKnj.Audio]::VolSet($Arg1); [DeckKnj.Audio]::Status() }
    'mute-toggle' { [DeckKnj.Audio]::MuteToggle(); [DeckKnj.Audio]::Status() }
    'mic-mute-toggle' { [DeckKnj.Audio]::MicMuteToggle(); [DeckKnj.Audio]::Status() }
    'app-vol-set' {
      $n = [DeckKnj.Audio]::AppVolSet([uint32]$Arg1, $Arg2)
      if ($n -eq 0) { throw "No hay sesion de audio para el PID $Arg1" }
      [DeckKnj.Audio]::Status()
    }
    'app-mute-toggle' {
      $n = [DeckKnj.Audio]::AppMuteToggle([uint32]$Arg1)
      if ($n -eq 0) { throw "No hay sesion de audio para el PID $Arg1" }
      [DeckKnj.Audio]::Status()
    }
    default { throw "Comando de audio no permitido: $Command" }
  }
} catch {
  $msg = $_.Exception.Message -replace '"', "'" -replace "`r|`n", ' '
  "{`"ok`":false,`"error`":`"$msg`"}"
  exit 1
}
