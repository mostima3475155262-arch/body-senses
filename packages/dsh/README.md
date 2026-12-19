# DeepSeek Harness 桌面版安装

适用于支持本地 Cordis 插件、会话绑定、已认证的 connection.fetch 和客户端页面注入的 DSH。需要宿主提供 @deepseek-ai/dsh-llm。宿主的不同发行版可能有不同目录。这个包不能当普通网页打开。

1. 记下要绑定的主会话 ID 和它的根代理 ID，保存工作并退出 DSH。备份当前桌面配置。若已经装有 dsh-body-live 或它的独立 binding 插件，请勿叠加安装。
2. 将整个插件目录解压到固定位置，确保 package.json、index.js、setup.mjs、clock、four-clocks 在同一层。通过宿主支持的本地包方式以 dsh-body-live 注册。使用本地依赖的桌面配置通常在用户主目录的 .dsh/profiles/desktop 下。将示例中的路径换成自己实际放置插件的绝对路径，合并到现有 dependencies，按宿主方式刷新依赖。

```json
{
  "dependencies": {
    "dsh-body-live": "file:./local-plugins/dsh-body-live"
  }
}
```

3. 在宿主实际加载的包目录中运行下方命令。先确认本机日期和时区正确。档案 ID 用 2 到 64 个字符，以小写字母开头，可用小写字母、数字、下划线和短横线。

```sh
node setup.mjs mori --accept-local-clock
```

4. 在启用的 Cordis 桌面配置中加入插件声明。下面是 cordis.patch.yml 片段。替换代理 ID，保留其他插件和原有缩进。绑定功能已经合入主插件，无需再注册 binding.mjs。

```yaml
- insert:
    - id: body-senses
      name: dsh-body-live
      required: false
      config:
        ownerId: mori
        allowedAgentIds:
          - "REPLACE_WITH_ROOT_AGENT_ID"
        backgroundNotices:
          enabled: false
```

5. 打开 DSH 和目标对话，进入侧栏「身体 → 会话绑定」，输入已打开的会话 ID 并绑定。让伙伴查看身体状态。若只能读，请核对 allowedAgentIds 与实际根代理 ID。不要把未授权的代理加入列表。绑定其他会话不会为其创建新的独立身体。
6. 需要主动提醒时，把 backgroundNotices.enabled 改为 true 并重启。需要宿主提供 sessionController 与 agentPresets，缺少能力时面板会提示。
7. 可选的鱼缸岛自动同步适配官方默认服务的首个本地鱼档，要求当前绑定会话匹配。先在小镇插件登录，再在身体面板填写相同岛上名字，勾选启用和自动同步并保存。未满足绑定要求时保持关闭。不要在面板里填写接入码。

档案目录为用户主目录下的 .body-senses/dsh/mori。卸载时退出宿主，移除本插件声明及本地包依赖，保留档案备份。
