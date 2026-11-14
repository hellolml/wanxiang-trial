# Image Blaster 本地安装

安装时间：2026-10-05。

- 仓库：`tools/codex-image-blaster`，上游 https://github.com/exqqstar/codex-image-blaster
- 锁定提交：`065117e85b91fd1f59ffca212587c100e53ac5f9`
- 独立运行时：`tools/image-blaster-runtime`，Bun 1.4.2，通过 npm 注册表安装。
- 原有游戏的依赖和运行配置未修改。
- 密钥文件：`tools/codex-image-blaster/.env`，权限 600，已由仓库忽略。

## 使用

在 `/Users/mingliaoli/code/wanxiang-trial` 下执行：

```sh
./tools/image-blaster.sh dev     # 预览服务，仅监听 127.0.0.1:5188
./tools/image-blaster.sh status  # 仅报告密钥是否填写，不输出密钥
./tools/image-blaster.sh check   # 类型检查、使用临时假密钥的本地测试、构建
./tools/image-blaster.sh codex   # 从工具仓库启动 Codex，读取该仓库的技能和指令
```

预览地址：http://127.0.0.1:5188/ 。启动服务的终端中按 Ctrl+C 停止。

已初始化本地空项目 `worlds/wanxiang-b-standard`，用于 B 风格素材。该项目尚无生成的世界或模型；空状态不是生成失败。

## 尚需填写

在 `.env` 中本地填写：

```dotenv
WORLD_LABS_API_KEY=
FAL_KEY=
```

World Labs 用于静态环境生成；FAL 用于图片编辑、独立模型及音效。不要在聊天或版本库中公开密钥。当前两个值为空，未做服务商认证或付费生成。

参考图放入 `tools/codex-image-blaster/input/`。需要归档到该项目时，从工具仓库运行：

```sh
node .claude/scripts/project/project-state.mjs --world wanxiang-b-standard --stage-input
```

注意该命令会将 input 中的图片移动到项目 source 目录；如需保留原文件，放入副本。

## 验证

- 固定锁文件安装依赖成功。
- TypeScript 类型检查通过。
- 5 个测试文件、16 项测试通过；测试仅使用进程级 dummy 密钥，未写入实际配置。
- 生产构建通过；上游仍存在较大打包体积提示。
- 本地 Vite 预览服务启动成功。
- 验证日志：`work/image-blaster-install-check.log`。

上述检查验证本地安装，不代表已验证付费生成服务或生成资产在 Android 游戏中的性能。
