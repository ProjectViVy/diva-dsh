#!/usr/bin/env node
/**
 * 已退役的脚本（2026-12-08）。
 *
 * 它原本做一件事：把 surfcore 的「只有面板」空壳注册进 profile。
 * surfcore 已整体退役，这个动作现在等于**把退役的东西重新接回来**，
 * 所以这里不再执行任何操作，只明确拒绝。
 *
 * 为什么不直接删文件：`package.json` 里还挂着 `setup:surfcore` 这个名字。
 * 删掉文件后，误跑那条命令会得到「Cannot find module」这种看不出原因的错误；
 * 留一个会说人话的拒绝，比一个文件不存在的报错更好排查。
 * 等 `package.json` 的脚本项一起清掉之后再删这个文件。
 */
console.error([
  'setup-surfcore 已退役：surfcore 不再安装进 profile。',
  '',
  '如果你确实需要把它接回来（仅用于考古或对比）：',
  '  git log --oneline -- scripts/setup-surfcore.mjs',
  '  git show <之前的提交>:scripts/setup-surfcore.mjs > /tmp/setup-surfcore.mjs',
  '然后手动执行，并自行承担 profile 被改动的后果。',
  '',
  '常规情况下你不需要做任何事：通道层已经由 plugins/dsh-surfchannel 承担。',
].join('\n'))
process.exit(1)
