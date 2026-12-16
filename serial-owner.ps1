param([Parameter(Mandatory=$true)][string]$Device,[int]$KillPid=0,[string]$ExpectedStartTicks='')
$ErrorActionPreference='Stop'
$source=@'
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
public static class TwSerialOwner {
  public sealed class OwnerInfo { public string name; public string started; public OwnerInfo(string n,string s){name=n??"";started=s??"";} }
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern uint QueryDosDevice(string name,StringBuilder target,int max);
  [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool DuplicateHandle(IntPtr source,IntPtr sourceHandle,IntPtr target,out IntPtr targetHandle,uint access,bool inherit,uint options);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int cls,IntPtr info,int size,out int needed);
  [DllImport("ntdll.dll")] static extern int NtQueryObject(IntPtr handle,int cls,IntPtr info,int size,out int needed);
  const int LengthMismatch=unchecked((int)0xC0000004);
  static int Snapshot(IntPtr p,int size,out int needed){return NtQuerySystemInformation(64,p,size,out needed);}
  static IntPtr GetSnapshot(out int count){
    int size=0;Snapshot(IntPtr.Zero,0,out size);size=Math.Max(1048576,size+1048576);IntPtr p=Marshal.AllocHGlobal(size);int needed=0,status=0;
    for(int i=0;i<8;i++){status=Snapshot(p,size,out needed);if(status==0){count=(int)Marshal.ReadIntPtr(p).ToInt64();return p;}if(status!=LengthMismatch)break;size=Math.Max(size*2,needed+1048576);p=Marshal.ReAllocHGlobal(p,(IntPtr)size);}
    Marshal.FreeHGlobal(p);throw new Exception("Cannot enumerate process handles; NT status="+status);
  }
  static ushort FileTypeIndex(){
    string probe=System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"win.ini");using(var file=System.IO.File.OpenRead(probe)){
      int count;IntPtr table=GetSnapshot(out count);int need=0;IntPtr b=Marshal.AllocHGlobal(1024);try{if(NtQueryObject(file.SafeFileHandle.DangerousGetHandle(),2,b,1024,out need)!=0)throw new Exception("Cannot read file handle type");long pid=Process.GetCurrentProcess().Id,handle=file.SafeFileHandle.DangerousGetHandle().ToInt64();IntPtr entries=IntPtr.Add(table,16);for(int i=0;i<count;i++){IntPtr e=IntPtr.Add(entries,checked(i*40));if(Marshal.ReadIntPtr(e,8).ToInt64()==pid&&Marshal.ReadIntPtr(e,16).ToInt64()==handle)return (ushort)Marshal.ReadInt16(e,30);}throw new Exception("Cannot locate file handle type");}finally{Marshal.FreeHGlobal(b);Marshal.FreeHGlobal(table);}
    }
  }
  static string ObjectName(IntPtr handle){int size=512,needed=0;for(int n=0;n<4;n++){IntPtr b=Marshal.AllocHGlobal(size);try{int status=NtQueryObject(handle,1,b,size,out needed);if(status==0){ushort len=(ushort)Marshal.ReadInt16(b);IntPtr p=Marshal.ReadIntPtr(b,8);return len>0&&p!=IntPtr.Zero?Marshal.PtrToStringUni(p,len/2):"";}if(status!=LengthMismatch)return "";size=Math.Max(size*2,needed+256);}finally{Marshal.FreeHGlobal(b);}}return "";}
  public static bool Kill(int pid,string expectedTicks){Process process;try{process=Process.GetProcessById(pid);}catch(ArgumentException){return true;}if(!String.IsNullOrEmpty(expectedTicks)&&process.StartTime.ToUniversalTime().Ticks.ToString()!=expectedTicks)throw new Exception("Process ID was reused; refusing to terminate a different process");process.Kill();if(!process.WaitForExit(5000))throw new Exception("Process did not exit after termination request");return true;}
  public static string Find(string device){
    string port=device.StartsWith("\\\\.\\")?device.Substring(4):device;StringBuilder mapped=new StringBuilder(4096);if(QueryDosDevice(port,mapped,mapped.Capacity)==0)throw new Exception("Cannot resolve serial device");string[] paths=mapped.ToString().Split('\0');
    int count;IntPtr table=GetSnapshot(out count);var owners=new ConcurrentDictionary<int,OwnerInfo>();
    try{
      ushort fileType=FileTypeIndex();IntPtr entries=IntPtr.Add(table,16);int self=Process.GetCurrentProcess().Id;var groups=new Dictionary<int,List<IntPtr>>();
      for(int i=0;i<count;i++){IntPtr e=IntPtr.Add(entries,checked(i*40));if((ushort)Marshal.ReadInt16(e,30)!=fileType)continue;long lp=Marshal.ReadIntPtr(e,8).ToInt64();if(lp<1000||lp==self||lp>int.MaxValue)continue;int pid=(int)lp;List<IntPtr> hs;if(!groups.TryGetValue(pid,out hs)){hs=new List<IntPtr>();groups.Add(pid,hs);}hs.Add(Marshal.ReadIntPtr(e,16));}
      var candidates=new List<int>();var processNames=new Dictionary<int,string>();foreach(int pid in groups.Keys){try{Process p=Process.GetProcessById(pid);processNames[pid]=p.ProcessName;}catch{processNames[pid]="";}candidates.Add(pid);}Func<int,int> rank=pid=>{string n=processNames.ContainsKey(pid)?processNames[pid].ToLowerInvariant():"";if(n=="terminalworkbench")return 0;if(n.Contains("putty")||n.Contains("teraterm")||n.Contains("securecrt")||n.Contains("mobaxterm")||n.Contains("xshell")||n.Contains("realterm"))return 1;return 2;};candidates.Sort((a,b)=>{int r=rank(a).CompareTo(rank(b));if(r!=0)return r;int n=groups[a].Count.CompareTo(groups[b].Count);return n!=0?n:b.CompareTo(a);});var timedOut=new ConcurrentDictionary<int,byte>();var inaccessible=new ConcurrentDictionary<int,byte>();
      Parallel.ForEach(candidates,new ParallelOptions{MaxDegreeOfParallelism=8},(pid,state)=>{
        if(owners.Count>0)return;IntPtr[] handles=groups[pid].ToArray();Thread worker=new Thread(()=>{IntPtr process=OpenProcess(0x0040|0x1000,false,pid);if(process==IntPtr.Zero){inaccessible[pid]=1;return;}try{foreach(IntPtr h in handles){IntPtr dup;if(!DuplicateHandle(process,h,GetCurrentProcess(),out dup,0,false,2))continue;try{string name=ObjectName(dup);if(String.IsNullOrEmpty(name))continue;foreach(string target in paths)if(!String.IsNullOrEmpty(target)&&String.Equals(name.TrimEnd('\0'),target.TrimEnd('\0'),StringComparison.OrdinalIgnoreCase)){string image=processNames.ContainsKey(pid)?processNames[pid]:"",started="";try{Process p=Process.GetProcessById(pid);try{if(String.IsNullOrEmpty(image))image=p.ProcessName;}catch{}try{started=p.StartTime.ToUniversalTime().Ticks.ToString();}catch{}}catch{}owners[pid]=new OwnerInfo(image,started);return;}}finally{CloseHandle(dup);}}}finally{CloseHandle(process);}});
        worker.IsBackground=true;worker.Start();int waitMs=rank(pid)==0?10000:(rank(pid)==1?3000:1200);if(!worker.Join(waitMs))timedOut[pid]=1;
      });
      StringBuilder result=new StringBuilder("{\"owners\":[");bool first=true;foreach(var item in owners){if(!first)result.Append(',');first=false;result.Append("{\"pid\":").Append(item.Key).Append(",\"name\":\"").Append(item.Value.name.Replace("\\","\\\\").Replace("\"","\\\"")).Append("\",\"started\":\"").Append(item.Value.started).Append("\"}");}return result.Append("],\"scanned\":").Append(candidates.Count).Append(",\"inaccessible\":").Append(inaccessible.Count).Append(",\"timedOut\":").Append(timedOut.Count).Append('}').ToString();
    }finally{Marshal.FreeHGlobal(table);}
  }
}
'@
Add-Type -TypeDefinition $source
if($KillPid -gt 0){[void][TwSerialOwner]::Kill($KillPid,$ExpectedStartTicks);exit 0}
[TwSerialOwner]::Find($Device)
