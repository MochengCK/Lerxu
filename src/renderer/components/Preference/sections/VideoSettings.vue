<template>
<!-- 「视频」卡片：媒体引擎（ZuvRust）的可设置项。合并相关项下一次合并生效，
     解码偏好对**新开的**播放/合并进程生效（引擎是独立进程，不用重启应用）。

     ⚠️ 解码线程数 / 解码方式跟着 `MEDIA_PLAYER_ENABLED` 一起隐藏（前端暂时
     停用播放功能）：这两项是**播放**侧的偏好，界面留着只会让人以为播放器可用。
     行内的绑定、落盘白名单、迁移逻辑一行未动，把开关改回 true 就整体回来。
     ⚠️ 这两个键只影响**播放**：EnginePlayer 通过 API 的 `decodeMode` /
     `threads` 传给引擎；合并不解码，也不再读它们。
     隐藏只影响"能不能改"，已落盘的值照旧生效，没有值时走引擎自己的默认
     （线程数 = 机器并行度、解码自适应）。 -->
<div
  v-if="activeCategory === 'video'"
  class="preference-card"
  data-category="video"
>
  <h3 class="card-title">
    {{ t('preferences.video-engine') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-video"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.merge-format') }}</span>
        <div class="pref-row-desc">{{ t('preferences.merge-format-desc') }}</div>
      </div>
      <mo-extend-select
        :model-value="videoSettings.mergeFormat"
        :options="MERGE_FORMAT_OPTIONS"
        @change="(v) => saveVideoSetting('mergeFormat', v)"
      />
    </el-col>
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-video"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.merge-fragment') }}</span>
        <div class="pref-row-desc">{{ t('preferences.merge-fragment-desc') }}</div>
      </div>
      <mo-extend-select
        :model-value="videoSettings.mergeFragmentMs"
        :options="MERGE_FRAGMENT_OPTIONS"
        @change="(v) => saveVideoSetting('mergeFragmentMs', v)"
      />
    </el-col>
    <el-col
      v-if="MEDIA_PLAYER_ENABLED"
      class="form-item-sub form-item-sub--inline form-item-sub--inline-video"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.decode-threads') }}</span>
        <div class="pref-row-desc">{{ t('preferences.decode-threads-desc') }}</div>
      </div>
      <mo-extend-select
        :model-value="videoSettings.decodeThreads"
        :options="DECODE_THREADS_OPTIONS"
        @change="(v) => saveVideoSetting('decodeThreads', v)"
      />
    </el-col>
    <el-col
      v-if="MEDIA_PLAYER_ENABLED"
      class="form-item-sub form-item-sub--inline form-item-sub--inline-video"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.decode-mode') }}</span>
        <div class="pref-row-desc">{{ t('preferences.decode-mode-desc') }}</div>
      </div>
      <mo-segmented-slider
        :value="videoSettings.decodeMode"
        :options="DECODE_MODE_OPTIONS"
        size="mini"
        @change="(v) => saveVideoSetting('decodeMode', v)"
      />
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 视频引擎设置：合并容器/分片与解码偏好。
// 这些键不走大表单，直接 preferenceStore.save 落盘；分类由父组件注入。
import { decodeModeOf } from '@shared/zuvrust'
import { MEDIA_PLAYER_ENABLED } from '@shared/constants'
import { usePreferenceStore } from '@/store/preference'
import { storeToRefs } from 'pinia'
import i18n from '@/plugins/i18n'

const { t } = i18n.global
const preferenceStore = usePreferenceStore()
const { config: preferenceConfig } = storeToRefs(preferenceStore)
const { activeCategory } = inject('preferenceBasic')

// --- 「视频」分类：媒体引擎的可设置项 ---
// 这一组**不走**上面的大表单（`form` / `submitForm`）：它们是引擎侧的选项，
// 直接 `preferenceStore.save({ kebab: value })` 落盘（白名单见 `@shared/configKeys`），
// 渲染进程里读的是 camelCase 镜像（见 store 里 `changeKeysToCamelCase` 那段注释）。
const MERGE_FORMAT_OPTIONS = [
  { value: 'mp4', label: 'MP4（.mp4 / .m4a）' },
  { value: 'mkv', label: 'Matroska（.mkv / .mka）' },
  { value: 'flv', label: 'FLV（.flv，H.264 + AAC / MP3）' },
  { value: 'webm', label: 'WebM（.webm，仅 VP9 / AV1 + Opus）' },
  { value: 'ts', label: 'MPEG-TS（.ts）' }
]
const MERGE_FRAGMENT_OPTIONS = [
  { value: 0, label: t('preferences.merge-fragment-default') },
  { value: 2000, label: '2 s' },
  { value: 4000, label: '4 s' },
  { value: 10000, label: '10 s' }
]
const DECODE_THREADS_OPTIONS = [
  { value: 0, label: t('preferences.decode-threads-auto') },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 4, label: '4' },
  { value: 6, label: '6' },
  { value: 8, label: '8' }
]
const DECODE_MODE_OPTIONS = [
  { value: 'auto', label: t('preferences.decode-mode-auto') },
  { value: 'hardware', label: t('preferences.decode-mode-hardware') },
  { value: 'software', label: t('preferences.decode-mode-software') }
]
const videoSettings = ref({
  mergeFormat: 'mp4',
  mergeFragmentMs: 0,
  decodeThreads: 0,
  decodeMode: 'auto'
})
function initVideoSettings () {
  const c = preferenceConfig.value || {}
  videoSettings.value = {
    mergeFormat: c.mergeFormat || 'mp4',
    mergeFragmentMs: Number(c.mergeFragmentMs || 0),
    decodeThreads: Number(c.decodeThreads || 0),
    // 归一化也在这里：旧配置里的布尔 preferSoftwareDecode（"强制软解"）会迁移成 software
    decodeMode: decodeModeOf(c)
  }
}
initVideoSettings()
watch(() => preferenceConfig.value, () => initVideoSettings())
/** camelCase（表单）→ kebab-case（落盘白名单）。 */
const VIDEO_SETTING_KEYS = {
  mergeFormat: 'merge-format',
  mergeFragmentMs: 'merge-fragment-ms',
  decodeThreads: 'decode-threads',
  decodeMode: 'decode-mode'
}
function saveVideoSetting (camelKey, value) {
  videoSettings.value[camelKey] = value
  const kebab = VIDEO_SETTING_KEYS[camelKey]
  if (!kebab) return
  // 引擎是独立进程：这些设置对**下一次**合并/播放生效，不需要重启应用
  preferenceStore.save({ [kebab]: value })
}
</script>
