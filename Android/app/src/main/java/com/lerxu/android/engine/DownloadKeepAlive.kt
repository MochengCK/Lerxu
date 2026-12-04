package com.lerxu.android.engine

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.PowerManager
import android.provider.Settings
import android.util.Log

/**
 * 灭屏继续下载的保活。
 *
 * 前台服务只解决"进程不被杀"，解决不了"灭屏后还跑得动"——这两件事分属两道闸：
 *
 * ① **CPU**：屏幕一关 `PARTIAL_WAKE_LOCK` 缺席时，系统会让 CPU 进 suspend，
 *    引擎那个子进程（[EngineManager] 用 `sh -c` 起的独立 ELF）跟着停摆，
 *    界面上看就是"亮屏在走、灭屏不动、亮屏又跑"。所以下载期间必须持有它。
 * ② **Wi-Fi**：即使 CPU 醒着，Wi-Fi 无线电也会在灭屏后进省电档，长连接被掐、
 *    速度掉到 0。`WIFI_MODE_FULL_HIGH_PERF` 是唯一"高吞吐"档，语义对得上下载
 *    （`LOW_LATENCY` 是给游戏 / 通话的，会持续拉满唤醒）。
 * ③ **Doze**：以上两把锁在 Doze 里**都会被系统挂起**（`WakeLock` 直接失效、
 *    网络被 defer），只有进了电池优化白名单的应用才豁免。这一条必须用户在系统
 *    设置里点头，所以 [isIgnoringBatteryOptimizations] / [requestIgnoreBatteryOptimizations]
 *    给设置页做一行入口。
 *
 * 只在**真的有活动任务**时才持有：空闲态锁着不放，一晚上能把电吃干。
 * 持有 / 释放的开关点在 [EngineService] 的任务轮询里（`applyActiveNotification` /
 * `applyIdleNotification`），不在 UI 里——界面退出后下载还在跑，只有服务知道全局状态。
 */
object DownloadKeepAlive {

    private const val TAG = "DownloadKeepAlive"
    private const val LOCK_TAG = "lerxu:download"

    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    @Volatile
    private var held = false

    /** 当前是否持有（只读，给日志 / 调试用；不要拿它当状态机）。 */
    fun isHeld(): Boolean = held

    /** 开始下载 / 已有活动任务时调用。重复调用无副作用。 */
    fun acquire(context: Context) {
        if (held) return
        val app = context.applicationContext

        runCatching {
            val pm = app.getSystemService(PowerManager::class.java)
            if (pm != null) {
                // setReferenceCounted(false)：这里只做一进一出，不需要计数语义
                //（计数模式下漏一次 release 就永远放不掉了）
                pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, LOCK_TAG).apply {
                    setReferenceCounted(false)
                    acquire()
                }.also { wakeLock = it }
            }
        }.onFailure { Log.w(TAG, "获取 CPU 锁失败（下载会在灭屏后暂停）", it) }

        runCatching {
            val wm = app.getSystemService(WifiManager::class.java)
            if (wm != null) {
                // HIGH_PERF 在 Android 14 起标了 deprecated，但没有替代档：
                // FULL 只是"保持连接"，HIGH_PERF 才是"保持吞吐"。下载要的是后者，
                // 所以这里继续用（行为在现行版本上仍然有效）。
                @Suppress("DEPRECATION")
                wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, LOCK_TAG).apply {
                    setReferenceCounted(false)
                    acquire()
                }.also { wifiLock = it }
            }
        }.onFailure { Log.w(TAG, "获取 Wi-Fi 锁失败（灭屏后可能掉速）", it) }

        held = true
        Log.i(TAG, "灭屏保活：已持有 CPU + Wi-Fi 锁")
    }

    /** 没有活动任务 / 服务停止时调用。重复调用无副作用。 */
    fun release() {
        if (!held && wakeLock == null && wifiLock == null) return
        runCatching { wakeLock?.takeIf { it.isHeld }?.release() }
            .onFailure { Log.w(TAG, "释放 CPU 锁失败", it) }
        wakeLock = null
        runCatching { wifiLock?.takeIf { it.isHeld }?.release() }
            .onFailure { Log.w(TAG, "释放 Wi-Fi 锁失败", it) }
        wifiLock = null
        held = false
        Log.i(TAG, "灭屏保活：已释放锁")
    }

    /** 是否已在电池优化白名单（= 系统不会在 Doze 里掐掉下载）。 */
    fun isIgnoringBatteryOptimizations(context: Context): Boolean {
        val pm = context.getSystemService(PowerManager::class.java) ?: return false
        return runCatching { pm.isIgnoringBatteryOptimizations(context.packageName) }
            .getOrDefault(false)
    }

    /**
     * 拉起系统的"允许后台运行"确认框。
     *
     * 先试**直达本应用**的对话框（一步到位）；部分 ROM / 系统策略不认这个 action，
     * 就退到**电池优化列表页**，让用户自己找到本应用改。两条都不保证一定能打开，
     * 打不开就算了——设置页那行至少把当前状态摆给用户看。
     */
    fun requestIgnoreBatteryOptimizations(context: Context) {
        val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
            .setData(Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (runCatching { context.startActivity(direct) }.isSuccess) return

        val list = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(list) }
            .onFailure { Log.w(TAG, "打不开电池优化设置页", it) }
    }
}
