<template>
  <mo-hover-tip
    effect="dark"
    :content="t('task.reveal-in-folder')"
    placement="top"
    :open-delay="500"
  >
    <i @click.stop="onFolderClick">
      <mo-icon name="folder" width="12" height="12" />
    </i>
  </mo-hover-tip>
</template>

<script setup>
// 组件名用于全局/局部注册与 KeepAlive 缓存，保持稳定
defineOptions({ name: 'mo-show-in-folder' })

import { useI18n } from 'vue-i18n'
import { showItemInFolder } from '@/utils/native'

const props = defineProps({
  path: {
    type: String
  }
})

const { t } = useI18n()

const onFolderClick = () => {
  if (!props.path) {
    return
  }
  showItemInFolder(props.path, {
    errorMsg: t('task.file-not-exist')
  })
}
</script>
