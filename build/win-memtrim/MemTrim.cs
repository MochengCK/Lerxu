// Lerxu Windows 工作集清理小工具（由主进程 core/ResourceGovernor.js 在应用退到后台时调用）。
//
// 用法：memtrim.exe <pid> [<pid> ...]
// 对每个 pid 调用 EmptyWorkingSet（psapi），把后台隐藏期间闲置的物理页还给系统；
// 之后页面被访问时由系统按需缺页恢复，不影响进程内存数据本身。
// 单独做成 6KB 的原生小工具，避免主进程为一次 API 调用引入原生模块依赖。
//
// 重新编译（Windows，.NET Framework 4 自带编译器）：
//   C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /optimize+ ^
//     /target:winexe /out:extra\win32\x64\memtrim.exe build\win-memtrim\MemTrim.cs

using System;
using System.Runtime.InteropServices;

static class MemTrim
{
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inheritHandle, int processId);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);

    [DllImport("psapi.dll")]
    private static extern bool EmptyWorkingSet(IntPtr hProcess);

    private const uint PROCESS_QUERY_INFORMATION = 0x0400;
    private const uint PROCESS_SET_QUOTA = 0x0100;

    private static int Main(string[] args)
    {
        int trimmed = 0;
        foreach (string raw in args)
        {
            int pid;
            if (!int.TryParse(raw, out pid) || pid <= 0)
            {
                continue;
            }
            IntPtr handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA, false, pid);
            if (handle == IntPtr.Zero)
            {
                continue;
            }
            try
            {
                if (EmptyWorkingSet(handle))
                {
                    trimmed++;
                }
            }
            finally
            {
                CloseHandle(handle);
            }
        }
        return trimmed > 0 ? 0 : 1;
    }
}