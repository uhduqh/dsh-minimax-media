# MiniMax media

Connects MiniMax image and video generation to DeepSeek Harness: ask in chat, and the agent calls the matching tool and saves the result in the current workspace.

## Tools

| Tool | Purpose |
| --- | --- |
| `minimax_generate_image` | Text to image. H3-Image models (synchronous) or the legacy `image-01`. |
| `minimax_generate_video` | Creates an asynchronous video task. H3 models use the V2 API; Hailuo / T2V / I2V use V1. |
| `minimax_video_status` | Reads task progress and downloads the finished MP4 into the workspace. |
| `minimax_list_models` | Free key check: lists the models MiniMax reports, plus the media models this plugin supports. |

## Configure the key

1. Open **Settings → MiniMax media**.
2. Create an API key in the [MiniMax console](https://platform.minimaxi.com/) (mainland China) or the [international console](https://platform.minimax.io/), and add credit.
3. Paste the key and save. The plugin immediately runs a free check against the model-list endpoint.
4. The key is stored in the DSH credential store as `MINIMAX_API_KEY`; it is never written to plugin config, session logs, or tool output.

Keys are region-bound: a key from platform.minimaxi.com works with `https://api.minimax.cn`, and one from platform.minimax.io with `https://api.minimax.io`. The endpoint defaults to the mainland one and can be changed with the plugin config field `baseUrl` or the `MINIMAX_API_BASE` environment variable.

The free check only proves that the key is accepted by the model-list endpoint; it does not test image/video access or account balance.

## Choose the default models

The settings page lists every supported model, one group for images and one for video. Click a row to make it the default; the current one carries a **Default** tag.

- The choice is saved in `<DSH home>/plugin-data/dsh-minimax-media/settings.json`, survives restarts, and holds no credentials.
- Precedence: a tool call's `model` argument > the settings choice > the config fields `imageModel` / `videoModel` > the built-in default.
- A single call can still name another model; the list only sets the default.

## Configuration

Add a `config` block to the plugin row in the profile's `cordis.patch.yml`:

```yaml
- id: minimax-media
  name: 'dsh-minimax-media'
  config:
    baseUrl: 'https://api.minimax.io'
    outputDir: 'minimax'
    imageModel: 'MiniMax-H3-Image'
    videoModel: 'MiniMax-H3'
```

| Field | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | `https://api.minimax.cn` | API endpoint; a trailing `/v1` is accepted. |
| `apiKey` | empty | Pins the key directly; when empty the credential store or `MINIMAX_API_KEY` is used. |
| `outputDir` | `minimax` | Output subdirectory, relative to the workspace, or an absolute path. |
| `imageModel` | `MiniMax-H3-Image` | Used when the settings page has no image choice. |
| `videoModel` | `MiniMax-H3` | Used when the settings page has no video choice. |

## Usage

- "Draw an orange cat wearing a hat, watercolor."
- "Generate four 1:1 minimalist avatars."
- "Use this image as the first frame for a 6-second video, slow push in."
- "Which video models can my key use?"

## Models

Images: `MiniMax-H3-Image`, `MiniMax-H3-Image-Highspeed`, `image-01`.

Video (V2): `MiniMax-H3`, `MiniMax-H3-Highspeed`, `MiniMax-H3-Lite`, `MiniMax-H3-Max`.

Video (V1): `MiniMax-Hailuo-2.3`, `MiniMax-Hailuo-2.3-Fast`, `MiniMax-Hailuo-02`, `T2V-01`, `T2V-01-Director`, `I2V-01`, `I2V-01-Director`, `I2V-01-live`.

MiniMax adds and retires models; use `minimax_list_models` to see what the plugin can call. MiniMax's model-list endpoint mostly reports language models, and image/video models use separate endpoints, so `minimax_list_models` also lists this plugin's supported media models.

## Outputs

- Images: `<workspace>/minimax/images/<timestamp>-<prompt>-<index>.<format>`
- Videos: `<workspace>/minimax/videos/<timestamp>-<task_id>.mp4`

`outputDir` changes that subdirectory. Images are also attached to the session, so they render in chat; videos are saved as files and returned by path, ready for the `present` tool or the workspace file panel.

## Limits and billing

- MiniMax bills every generated image and video. Image generation is synchronous; video generation is a task that keeps running after the conversation ends.
- The endpoints are not idempotent: after a timeout or network error the request may still finish and be billed. The plugin never retries automatically.
- H3 images: prompt up to 32,000 characters, `n` 1-10, `size` total area 655,360-20,000,000 px and ratio within 1:3-3:1.
- `image-01`: prompt up to 1,500 characters, `n` 1-9, each side 512-2048 px and divisible by 8.
- H3 video: prompt up to 7,000 characters, 4-15 seconds (`MiniMax-H3-Max`: 5-15), 2K only on `MiniMax-H3`.
- V1 video: prompt up to 2,000 characters, output is silent; I2V models require `first_frame`.
- First/last-frame images can be a local path, a public URL, or a data URI. Local files are uploaded as data URIs; V2 accepts up to 30 MB, V1 up to 20 MB.

## Troubleshooting

| Symptom | Meaning |
| --- | --- |
| HTTP 401 | Invalid key, or the key and endpoint are in different regions |
| HTTP 402 / code 1008 | Balance or plan quota is insufficient |
| HTTP 422 / code 1026 / 1027 | The prompt or generated content was blocked by content safety |
| HTTP 429 / code 1002 | Rate limit; try again later |
| "Video task ... queued/running" | The task is still running on MiniMax; call `minimax_video_status` again |
| Settings shows "Not configured" after saving | Refresh the page; if it persists, use the `MINIMAX_API_KEY` environment variable |

## Development

The package is plain ESM with no dependencies and no build step.

```sh
npm test          # unit assertions for request building and model defaults
```

The host half is `index.js`; the settings page is `client.js`; the bundle row is `cordis.patch.yml`. Installing a local checkout links it into the profile, so edits take effect after restarting DSH.
