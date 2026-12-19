# Coopanion 安装

需要支持 Cortico World API 6、本地扩展、WebUI 面板以及工具调用者授权接口的 Coopanion。宿主必须提供 toolCallAuthVersion 1 和 authorizeToolCall 才允许伙伴调用身体工具。缺少身份校验时调用会被拒绝。

1. 保存工作并退出 Coopanion。先备份宿主配置。若已经有名为 cortico-world-body 的扩展，请勿直接覆盖。
2. 通过宿主的本地扩展入口安装本包。采用本地扩展目录的桌面布局，可把插件文件夹放在 Coopanion/data/extensions/cortico-world-body，确保 package.json、setup.mjs、src、clock 和 dist 在这一层。已包含编译好的面板。
3. 检查本机时间，在上述最终安装目录运行命令。mori 是示例档案 ID，使用 2 到 64 个字符，以小写字母开头，仅含小写字母、数字、下划线和短横线。

```sh
node setup.mjs mori --accept-local-clock
```

4. 在宿主扩展管理里给目标伙伴启用身体世界。下面是当前伙伴配置的示例片段。使用 config.json 的桌面布局可在 data/home/companion 下找到它。只合并 worlds.body，保留原来的其他配置。ownerId 必须与初始化时相同。

```json
{
  "worlds": {
    "body": {
      "enabled": true,
      "ownerId": "mori",
      "wake": { "enabled": false, "pollIntervalMs": 15000 }
    }
  }
}
```

5. 启动宿主，打开「身体」，确认四条计时可读。新档案应为空。需要主动唤醒时再将 wake.enabled 改为 true。宿主需支持事件投递确认。
6. 可选的鱼缸岛自动同步只读取当前进程中的专用环境变量。名称为 BODY_TOWN_CODE_ 加上档案 ID 的大写形式，例如 BODY_TOWN_CODE_MORI。通过你自己的私密启动配置提供它。应用启动后，在关联场所填写本人岛上名字和 fish_id，再勾选启用与自动同步。不要把接入码填入任何公开配置或面板。插件不包含代玩或登录桥，也不会自行购买。
7. 不启用自动同步时，可以手动导入刚收到的本人吃喝回执。手动文本无法验证来源，请勿粘贴旧记录或私人聊天。行程线索只用于回忆，不能改变计时。

档案目录为用户主目录下的 .body-senses/coopanion/mori。不同伙伴使用不同档案和账号。卸载时关闭身体世界并退出宿主，再移除插件目录，保留档案备份。
