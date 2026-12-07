#!/usr/bin/env node
/**
 * 已退役（2026-12-08）。
 *
 * 它原本只做一件事：转发到 `setup-surfcore.mjs`。
 * 那个脚本现在会拒绝执行，但转发本身会让报错看起来像「adapter 安装失败」，
 * 而真正的原因是「surfcore 整体退役」。所以这里直接说清楚。
 *
 * adapter 的能力已经并入 `plugins/dsh-surfchannel/src/egress/`，
 * 由 surfchannel 自己的 setup 负责（`node scripts/setup-surfchannel.mjs`）。
 */
console.error([
  'setup:surfcore-adapter 已退役：adapter 的能力已并入 surfchannel。',
  '',
  '现在用这一条：',
  '  node scripts/setup-surfchannel.mjs',
  '',
  '它会把 plugins/dsh-surfchannel 装进 profile（含出站 Source 与面板）。',
].join('\n'))
process.exit(1)
