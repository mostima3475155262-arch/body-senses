# 开发与验证

使用 Node.js 22.18 或更高版本。测试在仓库根目录运行，不需要真实账号或运行中的宿主。

```sh
node --test "tests/*.test.mjs"
```

packages/dsh 和 packages/coopanion 是可以分发的独立包。四条计时、提醒和小票逻辑分别位于 four-clocks 与 src/four-clocks。修改共同逻辑时请同时核对两份实现。宿主相关的模块由宿主提供。不要把宿主本体或 node_modules 提交进来。

Coopanion 已带 dist 文件。若编辑面板，需要先准备 esbuild，再从 packages/coopanion 中执行下方命令，将最后一个参数换成 esbuild 包目录。

```sh
node scripts/build-webui.mjs --esbuild-path /path/to/esbuild
```

在初始化新档案前完成构建。已启用档案的程序摘要包含脚本、样式与文档。不要在运行中的安装目录直接开发。

## 发布前验收

- 在独立测试目录运行全部测试，确认不会读写生产档案。
- 两个宿主分别用空白 ID 验证初次启动、绑定或授权、分餐、提醒、面板勾选和重启。
- 确认未启用同步时不向岛上发起请求。只有自愿开启的测试账号才做真实联调，切勿提交其凭据。
- 不上传本机配置、备份、日志、账号、聊天、截图中的个人信息或整个开发工作区。只打包对应的 packages 子目录。
- 公开前由项目所有者决定许可条款。当前源码未附开源许可证，不能据此声称采用 MIT 或其他许可证。
