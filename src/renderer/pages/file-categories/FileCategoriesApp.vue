<template>
  <!-- 自定义标题栏 -->
  <div class="title-bar">
    <span class="title-text" id="titleText">{{ t('file-categories-settings-title', '文件分类设置') }}</span>
    <div class="title-actions">
      <button class="title-btn" id="minimizeBtn" type="button" :aria-label="t('minimize', '最小化')" @click="minimizeWindow()">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1 6h10"/></svg>
      </button>
      <button class="title-btn title-btn--close" id="closeBtn" type="button" :aria-label="t('close', '关闭')" @click="onCloseClick()">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg>
      </button>
    </div>
  </div>

  <!-- 主布局 -->
  <div class="main-layout">
    <!-- 列表区域 - 单独滚动 -->
    <div class="list-container">
      <div class="category-list" id="categoryList">
        <div v-if="categoryKeys.length === 0" class="empty-tip">{{ t('file-categories-empty-tip', '暂无分类规则') }}</div>
        <div v-for="key in categoryKeys" :key="key" class="category-item" :data-key="key">
          <div class="category-header">
            <input
              type="text"
              class="name-input"
              data-field="name"
              :data-key="key"
              :value="ui.categories[key].nameText"
              :placeholder="t('file-categories-folder-name', '文件夹名称')"
              :aria-label="t('file-categories-folder-name', '文件夹名称')"
              @input="onNameInput(key, $event.target.value)"
            >
            <input
              type="text"
              class="extensions-input"
              data-field="extensions"
              :data-key="key"
              :value="ui.categories[key].extensionsText"
              :placeholder="t('file-categories-extensions', '扩展名（如：jpg,png,gif）')"
              :aria-label="t('file-categories-extensions', '扩展名（如：jpg,png,gif）')"
              @input="onExtensionsInput(key, $event.target.value)"
            >
            <button
              class="danger"
              type="button"
              :data-key="key"
              :disabled="key === 'others'"
              :title="key === 'others' ? t('file-categories-cannot-remove-others', '无法删除默认分类') : null"
              @click="deleteCategory(key)"
            >{{ t('file-categories-remove', '删除') }}</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 底部按钮区 - 固定不滚动 -->
    <div class="button-group">
      <button class="add-category-btn" id="addCategoryBtn" type="button" @click="addNewCategory()">
        <span id="addCategoryText">+ {{ t('file-categories-add', '添加分类') }}</span>
      </button>
      <div class="button-row">
        <button class="button-secondary" id="resetBtn" type="button" @click="resetToDefault()">{{ t('reset', '恢复默认') }}</button>
        <button id="saveBtn" type="button" @click="onSave()">{{ t('save', '保存') }}</button>
      </div>
    </div>
  </div>

  <!-- 确认对话框 -->
  <div class="confirm-dialog" id="confirmDialog" :class="{ show: ui.confirm.open }">
    <div class="confirm-dialog-content">
      <div class="confirm-dialog-title" id="confirmTitle">{{ ui.confirm.title }}</div>
      <div class="confirm-dialog-message" id="confirmMessage">{{ ui.confirm.message }}</div>
      <div class="confirm-dialog-buttons">
        <button class="button-secondary" id="confirmCancel" type="button" @click="hideConfirm()">{{ t('cancel', '取消') }}</button>
        <button id="confirmOk" type="button" @click="confirmOk()">{{ t('confirm', '确定') }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'
import {
  ui,
  t,
  start,
  stop,
  onNameInput,
  onExtensionsInput,
  deleteCategory,
  hideConfirm,
  confirmOk,
  addNewCategory,
  resetToDefault,
  minimizeWindow,
  onSave,
  onCloseClick
} from './controller.js'

const categoryKeys = computed(() => Object.keys(ui.categories))

onMounted(() => {
  start()
})

onBeforeUnmount(() => {
  stop()
})
</script>
