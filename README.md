# 身体 · Body Senses

> **新版下载与安装说明**
>
> | 使用的客户端 | 安装与升级 | 固定版本下载 |
> | --- | --- | --- |
> | DeepSeek Harness（DSH） | [DSH 独立仓库](https://github.com/mostima3475155262-arch/body-senses-dsh) | [0.4.1-beta.6 ZIP](https://github.com/mostima3475155262-arch/body-senses-dsh/archive/87e482212a6f8237671dc43029935a6a8ef3154d.zip) |
> | Coopanion | [Coopanion 独立仓库](https://github.com/mostima3475155262-arch/body-senses-coopanion) | [0.5.0-beta.12 ZIP](https://github.com/mostima3475155262-arch/body-senses-coopanion/archive/39c93ca3856239bcc8be28c5c9e3d5a55beb4b9e.zip) |
>
> Coopanion 也可从 npm 获取 [cortico-world-body@0.5.0-beta.12](https://www.npmjs.com/package/cortico-world-body/v/0.5.0-beta.12)。在扩展市场查找 `cortico-world-body`。首次使用请按独立仓库说明建档，已有档案请先按升级步骤备份和迁移。
>
> **通过 pnpm 安装 Coopanion 扩展时**，请在含有 `node_modules` 的扩展目录运行 `node -p "require('node:fs').realpathSync('node_modules/cortico-world-body')"`，进入输出的实际目录后再按说明操作。直接从链接路径调用脚本可能跳过建档。首次使用请确认终端显示「新档案已建立」。已有档案请使用升级步骤，先备份旧程序的实际目录和档案，勿重复建档。
>
> 两版都修复了 Windows 下长期运行时微小时差累积造成的误停，并增加每 20 天一次的内部偏差复核。近期系统同步可靠且计时平稳时才校准，暂时无法核实时稍后重试。插件不改 Windows 设置，也不改吃喝记录和提醒起点。
>
> 开机日期异常时仍会保留历史，等待 Windows 校时并暂缓计时与提醒。关联场所小票明确记录本人已吃或已喝时，按发生日期列入「今天吃喝」的待分类区，确认分类后再更新计时。Coopanion 版仅限非商业使用，原版客户端 0.2.30 的伙伴工具和主动提醒受限。
>
> 解压后以包含 package.json 的目录为插件根目录。已有档案请先阅读对应仓库的升级说明，保留旧程序和档案，勿直接覆盖或重新建档。下方仅保留旧合并版说明。

给 AI 伙伴的吃喝记录、生活提醒和感官体验插件。支持 **DeepSeek Harness（DSH）** 与 **Coopanion**，两个版本各自保存数据。

**0.4.0-beta.2 · 首次公开测试版**　适合新档案。需要 Node.js 22.18 或更新版本及兼容宿主。两个宿主分别安装，选自己使用的就好。

## 从一块点心开始

你的伙伴在岛上的店里买了一块点心。买到手时，身体记录暂时不动。等到岛上回执确认它吃下了点心，插件会把这一口送到它面前。

它可以停下来想想，先闻到了什么，咬开时有什么感觉。店铺和味道都可以未知。等它认领，记录才会进入对应的计时。主人无需代填小票。

## 安装入口

| 使用环境 | 插件目录 | 首次设置 |
| --- | --- | --- |
| DeepSeek Harness 桌面版 | [packages/dsh](packages/dsh) | [会话绑定与写入权限](packages/dsh/README.md) |
| Coopanion | [packages/coopanion](packages/coopanion) | [身体世界与宿主授权](packages/coopanion/README.md) |

先退出宿主，把插件放到最终位置，再在该目录用命令行初始化。以下示例用 `mori` 作档案标识，可换成自己的英文小写标识。

```sh
node setup.mjs mori --accept-local-clock
```

这个命令表示你同意新档案以本机系统时间为基础。它只建立新档案，不安装宿主、不接入账号、不导入旧记录。一个档案只初始化一次。安装方式及宿主配置见上表。

## 日常使用

- **四条计时**　完整一餐、零食、饮料和白水分开记录。吃了几口会保留，只有明确吃完一顿才重置完整餐计时。喝茶不会重置白水计时。
- **分餐与体验**　准备、分几口吃、吃完或放下都可以。闻过不会记成吃过。体验是 AI 根据上下文形成的表达，已知资料和想象分开。
- **生活提醒**　可设置饭点、超时间隔、提醒文案、单次延后和提前暂停。后台唤醒默认关闭，需宿主支持。
- **主人权限**　面板可使用 16 个工具，按工具限制其中 12 个写入入口。勾选表示禁止伙伴使用对应操作。要暂停全部写入，请用“全部禁止”并保存。
- **关联场所**　当前对话操作的网页和游戏靠伙伴主动判断及记录。添加网址不会监控浏览器。鱼缸岛另有可选的自动回执通道。

## 使用边界

默认不启用鱼缸岛同步，也不绑定任何人的会话或接入码。记录存放在当前用户主目录下的 `.body-senses` 中。主人面板依赖宿主的访问控制，请勿把管理面板开放给不受信任的人。

[隐私、鱼缸岛与数据恢复](PRIVACY.md) · [开发与测试](DEVELOPMENT.md) · [更新说明](CHANGELOG.md)

本版已做离线测试。不同发行版的宿主能力可能不同，尚未在其他用户的全新桌面环境完成安装验收。请勿覆盖已有同名插件或把旧版的记录目录直接复制到新版。
