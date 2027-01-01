<template>
  <!-- 无边框窗口：顶部这条自己画，且与底部控制栏同一条生命周期 -->
  <div id="titlebar">
    <div id="titleDrag"></div>
    <span id="playerTitle">{{ ui.title }}</span>
    <div id="titleActions">
      <button class="tb-btn" id="tbMinBtn" type="button" title="最小化" aria-label="最小化" v-html="ICONS.winMin"></button>
      <button class="tb-btn" id="tbMaxBtn" type="button" :title="ui.windowMaximized ? '还原' : '最大化'" :aria-label="ui.windowMaximized ? '还原' : '最大化'" v-html="ui.windowMaxIcon"></button>
      <button class="tb-btn tb-btn--close" id="tbCloseBtn" type="button" title="关闭" aria-label="关闭" v-html="ICONS.winClose"></button>
    </div>
  </div>

  <div id="stage">
    <video id="media" playsinline></video>
    <!-- 引擎出帧模式的上屏画布：与 <video> 叠在同一位置，尺寸按视频比例自适应 -->
    <canvas id="framesCanvas" :class="{ 'is-hidden': !ui.framesVisible }"></canvas>
    <!-- 弹幕层（B 站式滚动 / 顶部 / 底部弹幕）：覆盖在画面上、不拦截鼠标 -->
    <canvas id="danmakuCanvas" :class="{ 'is-active': ui.danmakuActive }" aria-hidden="true"></canvas>
    <!-- 字幕层：自绘 cue，位于画面和弹幕之上，不拦截鼠标 -->
    <div id="subtitleLayer" :class="{ 'is-visible': ui.subtitleLines.length > 0 }" aria-live="off">
      <div v-for="(line, index) in ui.subtitleLines" :key="index" class="subtitle-line">{{ line }}</div>
    </div>

    <div id="audioPane">
      <div id="coverWrap">
        <img v-if="ui.cover" id="cover" :src="ui.cover" alt="" @error="ui.cover = ''">
        <div v-else id="coverFallback" v-html="ICONS.music"></div>
      </div>
      <div id="audioMeta">
        <div id="audioTitle">{{ ui.audioTitle }}</div>
        <div id="audioArtist">{{ ui.audioArtist }}</div>
        <div id="audioAlbum">{{ ui.audioAlbum }}</div>
      </div>
    </div>

    <div id="loading" :class="{ 'is-hidden': ui.loadingHidden }">{{ ui.loadingText }}</div>
    <div id="notice" :class="ui.noticeClass">{{ ui.noticeText }}</div>
    <div id="toast" :class="{ 'is-visible': ui.toastVisible, 'is-icon': ui.toastIsIcon }">
      <span v-if="ui.toastIsIcon" v-html="ui.toastIcon"></span>
      <template v-else>{{ ui.toastText }}</template>
    </div>

    <div id="controls">
      <div id="progressRow">
        <div id="barHit">
          <div id="barTip" :class="{ 'is-visible': ui.barTipVisible, 'has-thumb': ui.barTipHasThumb }" :style="{ left: ui.barTipLeft }">
            <div id="barTipThumb" :style="{ width: ui.barTipThumbWidth, height: ui.barTipThumbHeight }">
              <canvas id="barTipCanvas"></canvas>
            </div>
            <span id="barTipText">{{ ui.barTipText }}</span>
          </div>
          <div id="barTrack">
            <canvas id="barCanvas"></canvas>
          </div>
        </div>
      </div>

      <div id="btnRow">
        <button class="btn" id="playBtn" title="播放/暂停" v-html="ui.playIcon"></button>
        <span id="timeText">{{ ui.timeText }}</span>

        <span class="spacer"></span>

        <button class="btn" id="speedBtn" title="播放速度" v-html="ui.speedBtnHtml"></button>
        <button class="btn" id="subtitleBtn" title="字幕" v-show="!ui.isAudio" v-html="ui.subtitleIcon"></button>

        <div id="audioWrap" class="hover-pop-wrap">
          <button class="btn" id="muteBtn" title="音量 / 静音" :class="{ 'is-off': ui.volumeOff }" v-html="ui.muteIcon"></button>
          <div id="audioPop" class="hover-pop audio-pop">
            <div class="pop-card">
              <span id="volumeLabel">{{ ui.volumePct }}%</span>
              <div id="volumeHit">
                <div id="volumeTrack">
                  <div id="volumeFill" :style="{ height: ui.volumePct + '%' }"></div>
                  <div id="volumeThumb" :style="{ bottom: ui.volumePct + '%' }"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div id="settingsWrap" class="hover-pop-wrap">
          <button class="btn" id="settingsBtn" title="播放设置" v-html="ICONS.settings"></button>
          <div id="settingsPop" class="hover-pop settings-pop">
            <div class="pop-card">
              <div id="settingsRows">
                <div
                  v-for="(row, index) in ui.settingsRows"
                  :key="index"
                  class="settings-row"
                  :class="{ 'is-disabled': row.disabled }"
                  role="switch"
                  :aria-checked="row.checked ? 'true' : 'false'"
                  @click.stop="onSettingsRowClick(row)"
                >
                  <span class="settings-text">
                    <span class="settings-label">{{ row.label }}</span>
                    <span class="settings-desc">{{ row.desc }}</span>
                  </span>
                  <span class="switch"><span class="switch-dot"></span></span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <button class="btn" id="fullBtn" title="全屏" v-html="ui.fullIcon"></button>
      </div>

      <div class="menu" id="speedMenu" :class="{ 'is-open': ui.speedMenuOpen }">
        <div
          v-for="s in SPEEDS"
          :key="s"
          class="menu-item"
          :class="{ 'is-active': Math.abs(ui.speed - s) < 0.001 }"
          @click.stop="selectSpeed(s)"
        >
          <span>{{ speedLabel(s) }}</span><span class="tick" v-html="ICONS.tick"></span>
        </div>
      </div>

      <div class="menu" id="subtitleMenu" :class="{ 'is-open': ui.subtitleMenuOpen }">
        <div class="sub-header">
          <button
            type="button"
            class="sub-toggle-btn"
            :class="{ 'is-on': subtitleActive }"
            :title="subtitleActive ? '关闭字幕' : '开启字幕'"
            :aria-label="subtitleActive ? '关闭字幕' : '开启字幕'"
            :aria-pressed="subtitleActive ? 'true' : 'false'"
            :disabled="!subtitleCanToggle"
            @click.stop="toggleSubtitleEnabled()"
          >
            <span class="sub-toggle-label">字幕</span>
            <span class="sub-switch" :class="{ 'is-on': subtitleActive }" aria-hidden="true">
              <span class="sub-switch-dot"></span>
            </span>
          </button>
          <button
            type="button"
            class="sub-local-btn"
            data-tooltip="加载本地字幕"
            aria-label="加载本地字幕"
            v-html="ICONS.localSub"
            @click.stop="onLocalSubtitleClick()"
          ></button>
        </div>

        <div class="sub-list">
          <div
            v-for="(track, index) in localSubtitleTracks"
            :key="track.id"
            class="menu-item menu-item--sub"
            :class="{ 'is-active': ui.activeSubtitleId === track.id }"
            @click.stop="activateSubtitleTrack(track)"
          >
            <div class="sub-item-top">
              <span class="sub-item-name" :title="track.name || ('本地字幕 ' + (index + 1))">{{ track.name || '本地字幕 ' + (index + 1) }}</span>
              <span class="tick" v-html="ICONS.tick"></span>
            </div>
            <div class="sub-item-meta">
              <span class="sub-item-meta-text">本地字幕</span>
            </div>
          </div>

          <div
            v-for="result in ui.onlineSubtitles.results"
            :key="result.id"
            class="menu-item menu-item--sub"
            :class="{
              'is-active': ui.activeSubtitleId === ('online:' + result.id),
              'is-loading': ui.onlineSubtitles.loadingId === result.id
            }"
            @click.stop="pickOnlineSubtitle(result)"
          >
            <div class="sub-item-top">
              <span class="sub-item-name" :title="result.title || ''">{{ result.title || '在线字幕' }}</span>
              <span class="tick" v-html="ICONS.tick"></span>
            </div>
            <div class="sub-item-meta">
              <template v-if="ui.onlineSubtitles.loadingId === result.id">正在加载字幕…</template>
              <template v-else>
                <span class="sub-item-meta-text">{{ onlineMeta(result) }}</span>
                <span v-if="result.badge" class="sub-badge">{{ result.badge }}</span>
              </template>
            </div>
          </div>

          <template v-if="!subtitleHasItems">
            <div
              v-if="ui.onlineSubtitles.status === 'searching' || ui.onlineSubtitles.status === 'idle'"
              class="sub-empty"
            >
              <span class="sub-empty-spinner" aria-hidden="true"></span>
              <span>正在查找字幕…</span>
            </div>
            <div
              v-else
              class="sub-empty"
              :class="{ 'sub-empty--action': ui.onlineSubtitles.status === 'error' }"
              :role="ui.onlineSubtitles.status === 'error' ? 'button' : null"
              :tabindex="ui.onlineSubtitles.status === 'error' ? 0 : null"
              @click.stop="onSubtitleEmptyClick()"
            >
              <span class="sub-empty-icon" aria-hidden="true" v-html="ICONS.subtitleEmpty"></span>
              <span>{{ ui.onlineSubtitles.status === 'error' ? ((ui.onlineSubtitles.message || '字幕搜索失败') + '，点击重试') : '未找到字幕' }}</span>
            </div>
          </template>
          <div v-else-if="ui.onlineSubtitles.status === 'searching'" class="sub-search-status">正在查找更多字幕…</div>
          <div
            v-else-if="ui.onlineSubtitles.status === 'error'"
            class="sub-search-status sub-search-status--action"
            @click.stop="startOnlineSubtitleSearch(true)"
          >在线字幕搜索失败，点击重试</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import {
  ui,
  ICONS,
  SPEEDS,
  speedLabel,
  start,
  selectSpeed,
  toggleSubtitleEnabled,
  pickOnlineSubtitle,
  activateSubtitleTrack,
  startOnlineSubtitleSearch,
  onLocalSubtitleClick,
  onSubtitleEmptyClick,
  onSettingsRowClick
} from './controller.js'

const localSubtitleTracks = computed(() => ui.subtitleTracks.filter((t) => t.source === 'local'))
const subtitleActive = computed(() => !!ui.activeSubtitleId && ui.subtitleTracks.some((t) => t.id === ui.activeSubtitleId))
const subtitleCanToggle = computed(() => subtitleActive.value || ui.subtitleTracks.length > 0 || ui.onlineSubtitles.results.length > 0)
const subtitleHasItems = computed(() => localSubtitleTracks.value.length > 0 || ui.onlineSubtitles.results.length > 0)

function onlineMeta (result) {
  return [result.langLabel, result.providerLabel, result.format].filter(Boolean).join(' · ')
}

onMounted(() => {
  start()
})
</script>
