#!/usr/bin/env node
/**
 * 快捷菜单二级弹窗的悬停意图预判单测（纯 Node，无第三方依赖）。
 * 覆盖：斜向滑向二级弹窗应保留当前弹窗；上下选主菜单项、停住或远离则不应误判。
 *
 * 用法：node test/menuintent/run.mjs
 */
/* global console */
import assert from 'node:assert/strict'
import {
  isPointerMovingTowardRect,
  prunePointerSamples,
  MENU_HOVER_IDLE_MS,
  MENU_HOVER_LOOKAHEAD_MS,
  MENU_HOVER_SAMPLE_WINDOW_MS
} from '../../src/renderer/utils/menuHoverIntent.js'

const SUBMENU = { left: 160, right: 340, top: 46, bottom: 330 }
let passed = 0

function test (name, fn) {
  try {
    fn()
    passed++
    console.log(`ok - ${name}`)
  } catch (err) {
    console.error(`not ok - ${name}`)
    throw err
  }
}

const at = (x, y, t) => ({ x, y, t })
const toward = (samples, now, rect = SUBMENU) => isPointerMovingTowardRect(samples, rect, now)

test('斜向下滑向二级弹窗下半部时判定为前往弹窗', () => {
  const samples = [at(100, 70, 0), at(125, 85, 30), at(140, 100, 50)]
  assert.equal(toward(samples, 60), true)
})

test('水平滑向二级弹窗时判定为前往弹窗', () => {
  const samples = [at(100, 100, 0), at(120, 100, 25), at(140, 100, 50)]
  assert.equal(toward(samples, 60), true)
})

test('在主菜单里竖直向下选下一个选项时不算前往弹窗', () => {
  const samples = [at(100, 70, 0), at(100, 90, 25), at(100, 115, 50)]
  assert.equal(toward(samples, 60), false)
})

test('向左或离开二级弹窗移动时不算前往弹窗', () => {
  const samples = [at(150, 100, 0), at(135, 102, 25), at(120, 105, 50)]
  assert.equal(toward(samples, 60), false)
})

test('斜向下但预测落点在二级弹窗下方时不误判', () => {
  const samples = [at(100, 85, 0), at(120, 195, 25), at(140, 305, 50)]
  assert.equal(toward(samples, 60), false)
})

test('指针停住超过空闲阈值后失去方向性', () => {
  const samples = [at(100, 70, 0), at(125, 85, 30), at(140, 100, 50)]
  assert.equal(toward(samples, 60), true)
  assert.equal(toward(samples, 50 + MENU_HOVER_IDLE_MS + 1), false)
})

test('1px 级抖动或单个采样点不算移动意图', () => {
  assert.equal(toward([at(100, 100, 0)], 10), false)
  assert.equal(toward([at(100, 100, 0), at(100.5, 100, 30)], 40), false)
})

test('移动太慢、超过预测时间窗口时不算正在滑向', () => {
  const samples = [at(100, 100, 0), at(103, 100, 100)]
  assert.equal((SUBMENU.left - 103) / ((103 - 100) / 100) > MENU_HOVER_LOOKAHEAD_MS, true)
  assert.equal(toward(samples, 101), false)
  // 更快的移动（1px/ms）能在预测窗口内到达
  const faster = [at(100, 100, 0), at(110, 100, 10)]
  assert.equal((SUBMENU.left - 110) / ((110 - 100) / 10) <= MENU_HOVER_LOOKAHEAD_MS, true)
  assert.equal(toward(faster, 20), true)
})

test('慢速但持续朝二级弹窗移动（约 80px/s）仍在预测窗口内', () => {
  const samples = [at(100, 88, 0), at(104, 89, 50), at(108, 90, 100)]
  assert.equal(toward(samples, 110), true)
})

test('弹窗上下边缘保留少量容差', () => {
  // 朝二级弹窗左边缘移动，预测落点略高于 top（在容差内）
  const samples = [at(100, 40, 0), at(140, 40, 50)]
  assert.equal(toward(samples, 60), true)
  // 明显高于 top 时不误判
  assert.equal(toward([at(100, 0, 0), at(140, 0, 50)], 60), false)
})

test('已处于二级弹窗区域内时保持为前往状态', () => {
  const samples = [at(165, 100, 0), at(175, 101, 25)]
  assert.equal(toward(samples, 30), true)
})

test('滑过二级弹窗左边缘但纵向落在其下方时不误判', () => {
  const samples = [at(330, 380, 0), at(342, 382, 25), at(352, 384, 50)]
  assert.equal(toward(samples, 60), false)
})

test('prunePointerSamples 丢弃窗口外的旧采样', () => {
  const samples = [at(0, 0, 0), at(10, 10, 50), at(20, 20, 100), at(30, 30, 180)]
  const result = prunePointerSamples(samples, 180, MENU_HOVER_SAMPLE_WINDOW_MS)
  assert.equal(result, samples)
  assert.deepEqual(samples.map(s => s.t), [100, 180])
})

console.log(`\n${passed} checks passed`)
