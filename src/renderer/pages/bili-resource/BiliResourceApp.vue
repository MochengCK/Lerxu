<template>
  <div class="title-bar" id="titleBar">
    <div class="title-text" id="windowTitle">{{ ui.actionTitle }}</div>
    <div class="title-actions">
      <button class="title-btn" id="minBtn" type="button" title="最小化" aria-label="最小化" @click="minimizeWindow()">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1 6h10"/></svg>
      </button>
      <button class="title-btn title-btn--close" id="closeBtn" type="button" title="关闭" aria-label="关闭" @click="closeWindow()">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg>
      </button>
    </div>
  </div>

  <main class="content">
    <div v-if="ui.status === 'loading'" class="state" id="loading">正在读取资源…</div>
    <div v-if="ui.status === 'error'" class="state error" id="error">{{ ui.errorMessage }}</div>

    <div v-if="ui.status === 'ready'" id="form">
      <div class="video-head">
        <div class="video-thumb" id="videoThumbWrap" :class="{ empty: !ui.cover || ui.coverFailed }">
          <img
            v-if="ui.cover && !ui.coverFailed"
            id="videoThumb"
            :src="ui.cover"
            alt=""
            referrerpolicy="no-referrer"
            @error="ui.coverFailed = true"
          >
        </div>
        <div class="video-info">
          <div class="video-title" id="videoTitle">{{ ui.videoTitle }}</div>
          <div class="video-meta">
            <span class="video-meta-text" id="videoMeta">{{ ui.videoMeta }}</span>
            <span class="video-size" id="videoSize">{{ ui.videoSize }}</span>
          </div>
        </div>
      </div>

      <div v-if="ui.showEpisodeBlock" class="episode-block" id="episodeBlock">
        <div class="episode-head">
          <div class="episode-head-title">
            <span class="setting-title" id="episodeHeadLabel">{{ ui.episodeHeadLabel }}</span>
            <span class="episode-hint" id="episodeHint">{{ ui.episodeHint }}</span>
          </div>
        </div>
        <div class="episode-table">
          <div class="episode-thead">
            <span class="episode-check">
              <input
                type="checkbox"
                id="episodeAll"
                class="lx-checkbox"
                aria-label="全选"
                title="全选"
                :checked="ui.episodeAllChecked"
                :indeterminate.prop="ui.episodeAllIndeterminate"
                @change="onEpisodeAllChange($event.target.checked)"
              >
            </span>
            <span class="episode-col-index" id="episodeIndexHead">{{ ui.episodeIndexHead }}</span>
            <span class="episode-col-title">标题</span>
            <span class="episode-col-duration">时长</span>
          </div>
          <div class="episode-list" id="episodeList">
            <label
              v-for="ep in ui.episodes"
              :key="ep.id"
              class="episode-item"
              :class="{ current: ui.currentEpisodeId && ep.id === ui.currentEpisodeId }"
            >
              <span class="episode-check">
                <input
                  type="checkbox"
                  class="lx-checkbox"
                  :checked="ui.selectedEpisodeIds.has(ep.id)"
                  @change="onEpisodeToggle(ep.id, $event.target.checked)"
                >
              </span>
              <span class="episode-col-index">{{ ep.titleText }}</span>
              <span class="episode-col-title" :title="ep.longTitleTitle || null">{{ ep.longTitleText }}</span>
              <span class="episode-col-duration">{{ ep.durationText }}</span>
            </label>
          </div>
        </div>
      </div>

      <div class="setting-row" id="qualityRow">
        <div class="setting-info">
          <div class="setting-title" id="qualityTitle">{{ ui.qualityTitle }}</div>
          <div class="setting-subtitle" id="qualityHint">画质越高，文件越大</div>
        </div>
        <LxSelect
          id="qualitySelect"
          :options="ui.selects.qualitySelect.items"
          :model-value="ui.selects.qualitySelect.index"
          :disabled="ui.selects.qualitySelect.disabled"
          :open="ui.openSelectId === 'qualitySelect'"
          @toggle="toggleSelectMenu('qualitySelect')"
          @select="onSelectPick('qualitySelect', $event)"
        />
      </div>

      <div class="setting-row" id="videoCodecRow">
        <div class="setting-info">
          <div class="setting-title" id="videoCodecTitle">{{ ui.videoCodecTitle }}</div>
          <div class="setting-subtitle" id="codecHint">{{ ui.codecHint }}</div>
        </div>
        <LxSelect
          id="videoCodecSelect"
          :options="ui.selects.videoCodecSelect.items"
          :model-value="ui.selects.videoCodecSelect.index"
          :disabled="ui.selects.videoCodecSelect.disabled"
          :open="ui.openSelectId === 'videoCodecSelect'"
          @toggle="toggleSelectMenu('videoCodecSelect')"
          @select="onSelectPick('videoCodecSelect', $event)"
        />
      </div>

      <div v-if="!ui.isLive" class="setting-row" id="audioQualityRow">
        <div class="setting-info">
          <div class="setting-title">音频质量</div>
          <div class="setting-subtitle" id="audioHint">{{ ui.audioHint }}</div>
        </div>
        <LxSelect
          id="audioSelect"
          :options="ui.selects.audioSelect.items"
          :model-value="ui.selects.audioSelect.index"
          :disabled="ui.selects.audioSelect.disabled"
          :open="ui.openSelectId === 'audioSelect'"
          @toggle="toggleSelectMenu('audioSelect')"
          @select="onSelectPick('audioSelect', $event)"
        />
      </div>

      <div v-if="!ui.isLive" class="setting-row" id="audioCodecRow">
        <div class="setting-info">
          <div class="setting-title">音频编码</div>
          <div class="setting-subtitle" id="audioCodecHint">{{ ui.audioCodecHint }}</div>
        </div>
        <LxSelect
          id="audioCodecSelect"
          :options="ui.selects.audioCodecSelect.items"
          :model-value="ui.selects.audioCodecSelect.index"
          :disabled="ui.selects.audioCodecSelect.disabled"
          :open="ui.openSelectId === 'audioCodecSelect'"
          @toggle="toggleSelectMenu('audioCodecSelect')"
          @select="onSelectPick('audioCodecSelect', $event)"
        />
      </div>

      <div v-if="!ui.isLive" class="setting-row" id="mergeFormatRow">
        <div class="setting-info">
          <div class="setting-title">合并格式</div>
          <div class="setting-subtitle" id="mergeFormatHint">{{ ui.mergeFormatHint }}</div>
        </div>
        <LxSelect
          id="mergeFormat"
          :options="ui.selects.mergeFormat.items"
          :model-value="ui.selects.mergeFormat.index"
          :disabled="ui.selects.mergeFormat.disabled"
          :open="ui.openSelectId === 'mergeFormat'"
          @toggle="toggleSelectMenu('mergeFormat')"
          @select="onSelectPick('mergeFormat', $event)"
        />
      </div>

      <div v-if="ui.showDanmakuRow" class="setting-row" id="danmakuRow">
        <div class="setting-info">
          <div class="setting-title">下载弹幕</div>
          <div class="setting-subtitle" id="danmakuHint">自动合并进视频并删除原始文件</div>
        </div>
        <input
          type="checkbox"
          id="danmakuDownload"
          class="lx-checkbox"
          aria-label="下载弹幕"
          :checked="ui.danmakuDownload"
          @change="onDanmakuChange($event.target.checked)"
        >
      </div>

      <p v-if="ui.formError" class="tip error-text" id="formError">{{ ui.formError }}</p>
    </div>
  </main>

  <footer class="footer">
    <button
      class="btn btn-primary"
      id="submitBtn"
      type="button"
      :disabled="ui.status !== 'ready' || ui.submitState !== 'idle'"
      @click="submit()"
    >{{ submitText }}</button>
  </footer>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'
import LxSelect from './LxSelect.vue'
import {
  ui,
  start,
  stop,
  toggleSelectMenu,
  onSelectPick,
  onEpisodeToggle,
  onEpisodeAllChange,
  onDanmakuChange,
  submit,
  minimizeWindow,
  closeWindow
} from './controller.js'

const submitText = computed(() => {
  if (ui.submitState === 'joined') {
    return ui.isLive ? '已加入录制任务' : '已加入下载任务'
  }
  if (ui.submitState === 'submitting') {
    return '正在加入…'
  }
  return ui.submitIdleText
})

onMounted(() => {
  start()
})

onBeforeUnmount(() => {
  stop()
})
</script>
