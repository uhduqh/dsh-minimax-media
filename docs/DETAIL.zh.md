# MiniMax 图像与视频

把 MiniMax 的图片生成和视频生成接进 DSH：在对话里说一句话，agent 就会调用对应工具，产物保存到当前工作区。

**English summary:** this plugin adds four tools — `minimax_generate_image`, `minimax_generate_video`, `minimax_video_status`, and `minimax_list_models`. Save a MiniMax API key in **Settings → MiniMax media** (or set `MINIMAX_API_KEY`). Images are synchronous and are attached to the chat; videos are asynchronous tasks that `minimax_video_status` polls and downloads to `<workspace>/minimax/videos/`. MiniMax bills every generated asset and does not make these calls idempotent, so the plugin never retries automatically. Keys are region-bound: a key from platform.minimaxi.com needs `https://api.minimax.cn`, one from platform.minimax.io needs `https://api.minimax.io`.

## 工具

| 工具 | 作用 |
| --- | --- |
| `minimax_generate_image` | 文生图。H3-Image 系列（同步返回）或 `image-01`（旧模型）。 |
| `minimax_generate_video` | 创建视频任务（异步）。H3 系列走 V2 接口，Hailuo / T2V / I2V 走 V1 接口。 |
| `minimax_video_status` | 查询任务状态；成功时把 MP4 下载到工作区。 |
| `minimax_list_models` | 免费检查 Key，列出平台返回的模型，以及本插件支持的图片 / 视频模型。 |

## 配置 Key

1. 打开 **设置 → MiniMax 图像与视频**。
2. 到 [MiniMax 开放平台](https://platform.minimaxi.com/)（国内站）或 [MiniMax 国际站](https://platform.minimax.io/) 注册、充值、创建 API Key。
3. 把 Key 粘贴到设置页保存。保存后会自动跑一次免费检查（只请求模型列表接口）；它只证明 Key 被接受，不代表图片 / 视频权限和余额一定正常。
4. Key 存在 DSH 凭证库（`MINIMAX_API_KEY`），不会写入插件配置、会话日志或工具输出。

Key 与区域绑定：国内站（platform.minimaxi.com）的 Key 配 `https://api.minimax.cn`；国际站（platform.minimax.io）的 Key 配 `https://api.minimax.io`。接口地址默认国内站，可以在 profile 的 `cordis.patch.yml` 里给 `minimax-media` 行加 `config.baseUrl`，或用环境变量 `MINIMAX_API_BASE` 修改。

也可以不用设置页：把 `MINIMAX_API_KEY` 设为环境变量，或在本插件配置里写 `apiKey`（此时以配置为准，设置页里的输入框会变成只读）。

## 选择默认模型

设置页的「默认模型」会把插件支持的每个模型以列表列出：图片模型一组、视频模型一组，点一下即切换，当前项带「当前」标记。

- 选择保存在 `<DSH 主目录>/plugin-data/dsh-minimax-media/settings.json`，重启保留，只存偏好，不存 Key。
- 优先级：工具调用里的 `model` 参数 > 设置页选择 > 配置项 `imageModel` / `videoModel` > 内置默认。
- 单次调用仍可临时指定其他模型；列表里的模型只是默认值，不会限制对话里换模型。

## 配置项

在 profile 的 `cordis.patch.yml` 里给插件行加 `config`，例如：

```yaml
- id: minimax-media
  name: 'dsh-minimax-media'
  config:
    baseUrl: 'https://api.minimax.io'
    outputDir: 'minimax'
    imageModel: 'MiniMax-H3-Image'
    videoModel: 'MiniMax-H3'
```

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `baseUrl` | `https://api.minimax.cn` | 接口地址，可写 `.../v1` 结尾。 |
| `apiKey` | 空 | 直接固定 Key；留空则用凭证库 / `MINIMAX_API_KEY`。 |
| `outputDir` | `minimax` | 产物子目录，相对工作区，也可以写绝对路径。 |
| `imageModel` | `MiniMax-H3-Image` | 设置页没有选择图片模型时使用。 |
| `videoModel` | `MiniMax-H3` | 设置页没有选择视频模型时使用。 |

## 用法示例

- 「画一只戴帽子的橘猫，水彩风格」
- 「生成 4 张 1:1 的极简头像」
- 「用这张图做首帧，生成一段 6 秒的视频，镜头慢慢推进」
- 「看看我这个 Key 能用哪些视频模型」

## 模型

图片：`MiniMax-H3-Image`、`MiniMax-H3-Image-Highspeed`、`image-01`。

视频（V2）：`MiniMax-H3`、`MiniMax-H3-Highspeed`、`MiniMax-H3-Lite`、`MiniMax-H3-Max`。

视频（V1）：`MiniMax-Hailuo-2.3`、`MiniMax-Hailuo-2.3-Fast`、`MiniMax-Hailuo-02`、`T2V-01`、`T2V-01-Director`、`I2V-01`、`I2V-01-Director`、`I2V-01-live`。

平台会更新模型列表，以 `minimax_list_models` 返回的结果为准。注意：MiniMax 的模型列表接口主要返回语言模型，图片 / 视频模型走各自独立的接口，不一定会出现在列表里；`minimax_list_models` 会同时列出本插件支持的多媒体模型。

## 产物位置

- 图片：`<工作区>/minimax/images/<时间戳>-<提示词>-<序号>.<格式>`
- 视频：`<工作区>/minimax/videos/<时间戳>-<task_id>.mp4`

`outputDir` 配置可以改这个子目录（相对工作区），也可以写绝对路径。图片还会作为会话附件返回，所以在聊天里能直接看到；视频以文件形式保存并返回路径，可以让助手用 `present` 打开，或在文件面板里打开。

## 限制与计费

- MiniMax 按生成的图片和视频计费。生图是同步接口（H3 最长等待约 10 分钟）；生视频是异步任务，创建后即使对话结束也会继续跑。
- 接口不是幂等的：超时或断网后请求可能仍会完成并扣费。插件不会自动重试，失败信息会原样返回。
- H3 图片：prompt ≤ 32000 字符，n 1-10，`size` 总像素 655,360-20,000,000、比例 1:3-3:1。
- image-01：prompt ≤ 1500 字符，n 1-9，边框 512-2048 且能被 8 整除。
- H3 视频：prompt ≤ 7000 字符，时长 4-15 秒（Max 为 5-15），2K 只有 `MiniMax-H3` 支持。
- V1 视频：prompt ≤ 2000 字符，输出默认无声；I2V 系列是图生视频，必须提供 `first_frame`。
- 首帧 / 尾帧图片可以是本地路径、公网 URL 或 data URI；本地文件会读出来转成 data URI 上传。V2（H3）单张上限 30 MB，V1 单张上限 20 MB。

## 排查

| 现象 | 含义 |
| --- | --- |
| HTTP 401 | Key 无效，或 Key 与接口地址不在同一区域 |
| HTTP 402 / code 1008 | 余额或套餐额度不足 |
| HTTP 422 / code 1026 / 1027 | 提示词或生成内容触发内容安全 |
| HTTP 429 / code 1002 | 触发限流，稍后再试 |
| 「Video task ... queued/running」 | 任务还在 MiniMax 侧排队或生成，继续查 `minimax_video_status` |
| 设置页显示「未配置」但已保存 | 刷新页面；仍不显示就用 `MINIMAX_API_KEY` 环境变量 |
