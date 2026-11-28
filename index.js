/**
 * Host half of the MiniMax media plugin.
 *
 * Registers four agent tools against the user's own MiniMax account:
 *   - minimax_generate_image  (H3-Image family and legacy image-01)
 *   - minimax_generate_video  (H3 family on the V2 API; Hailuo/T2V/I2V on V1)
 *   - minimax_video_status    (poll + download the finished MP4)
 *   - minimax_list_models     (free model inventory / key check)
 *
 * The client half (./client.js) contributes the settings page. This file is
 * plain ESM with no dependencies so it can run inside the DSH Host as-is.
 */
import { Buffer } from 'node:buffer';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, stat as statFile, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, basename } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const KEY_REF = 'MINIMAX_API_KEY';
const DEFAULT_BASE_URL = 'https://api.minimax.cn';
const REQUEST_TIMEOUT_MS = 660000;
const DEFAULT_TIMEOUT_MS = 120000;
const DOWNLOAD_TIMEOUT_MS = 300000;
const TEST_TIMEOUT_MS = 15000;
const PLUGIN_DATA_VERSION = 1;
const SETTINGS_DIR = 'plugin-data';
const SETTINGS_PLUGIN = 'dsh-minimax-media';

const H3_IMAGE_MODELS = {
  'MiniMax-H3-Image': { maxN: 10, maxPrompt: 32000 },
  'MiniMax-H3-Image-Highspeed': { maxN: 10, maxPrompt: 32000 },
};
const LEGACY_IMAGE_MODEL = 'image-01';
const LEGACY_IMAGE_ASPECTS = ['1:1', '16:9', '4:3', '3:2', '2:3', '3:4', '9:16', '21:9'];

const H3_VIDEO_SPECS = {
  'MiniMax-H3': { resolutions: ['768P', '2K'], minDuration: 4, maxDuration: 15 },
  'MiniMax-H3-Highspeed': { resolutions: ['480P', '768P'], minDuration: 4, maxDuration: 15 },
  'MiniMax-H3-Lite': { resolutions: ['480P', '768P'], minDuration: 4, maxDuration: 15 },
  'MiniMax-H3-Max': { resolutions: ['480P', '768P'], minDuration: 5, maxDuration: 15 },
};
const H3_VIDEO_RATIOS = ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];

const V1_VIDEO_SPECS = {
  'MiniMax-Hailuo-2.3': { resolutions: ['768P', '1080P'], resolution: '768P', durations: [6, 10], duration: 6 },
  'MiniMax-Hailuo-2.3-Fast': { resolutions: ['768P', '1080P'], resolution: '768P', durations: [6, 10], duration: 6 },
  'MiniMax-Hailuo-02': { resolutions: ['512P', '768P', '1080P'], resolution: '768P', durations: [6, 10], duration: 6 },
  'T2V-01': { resolutions: ['720P'], resolution: '720P', durations: [6], duration: 6 },
  'T2V-01-Director': { resolutions: ['720P'], resolution: '720P', durations: [6], duration: 6 },
  'I2V-01': { resolutions: ['720P'], resolution: '720P', durations: [6], duration: 6, needsFirstFrame: true },
  'I2V-01-Director': { resolutions: ['720P'], resolution: '720P', durations: [6], duration: 6, needsFirstFrame: true },
  'I2V-01-live': { resolutions: ['720P'], resolution: '720P', durations: [6], duration: 6, needsFirstFrame: true },
};

const SUPPORTED_MEDIA_MODELS = {
  image: [
    { id: 'MiniMax-H3-Image', api: 'H3 image API' },
    { id: 'MiniMax-H3-Image-Highspeed', api: 'H3 image API' },
    { id: LEGACY_IMAGE_MODEL, api: 'legacy image API' },
  ],
  video: [
    { id: 'MiniMax-H3', api: 'V2 API' },
    { id: 'MiniMax-H3-Highspeed', api: 'V2 API' },
    { id: 'MiniMax-H3-Lite', api: 'V2 API' },
    { id: 'MiniMax-H3-Max', api: 'V2 API' },
    { id: 'MiniMax-Hailuo-2.3', api: 'V1 API' },
    { id: 'MiniMax-Hailuo-2.3-Fast', api: 'V1 API' },
    { id: 'MiniMax-Hailuo-02', api: 'V1 API' },
    { id: 'T2V-01', api: 'V1 API' },
    { id: 'T2V-01-Director', api: 'V1 API' },
    { id: 'I2V-01', api: 'V1 API' },
    { id: 'I2V-01-Director', api: 'V1 API' },
    { id: 'I2V-01-live', api: 'V1 API' },
  ],
};

const PARAM_NOTE =
  'MiniMax bills every generated asset. Generation is not idempotent: after a timeout or network error ' +
  'the request may still finish and be billed, so never retry automatically. Failed calls are reported, not retried.';

let hostCtx;
let pluginConfig = normalizeConfig({});

function service(ctx, name) {
  try {
    return typeof ctx.get === 'function' ? ctx.get(name) : ctx && ctx[name];
  } catch {
    return undefined;
  }
}

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function trimString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Accept `https://api.minimax.cn`, `https://api.minimax.cn/`, or a full
 * `.../v1` endpoint and return the origin plus any proxy path, without the
 * trailing `/v1` or slash. Anything unusable returns null.
 */
function sanitizeBaseUrl(raw) {
  const value = trimString(raw).replace(/\/+$/, '');
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.search || url.hash) return null;
  let path = url.pathname.replace(/\/+$/, '');
  if (path === '/v1' || path.endsWith('/v1')) path = path.slice(0, -3).replace(/\/+$/, '');
  return `${url.origin}${path}`;
}

function normalizeConfig(raw) {
  const input = asObject(raw);
  const baseUrl =
    sanitizeBaseUrl(input.baseUrl) ||
    sanitizeBaseUrl(process.env.MINIMAX_API_BASE) ||
    DEFAULT_BASE_URL;
  return {
    version: PLUGIN_DATA_VERSION,
    baseUrl,
    apiKey: trimString(input.apiKey),
    outputDir: trimString(input.outputDir) || 'minimax',
    imageModel: trimString(input.imageModel) || 'MiniMax-H3-Image',
    videoModel: trimString(input.videoModel) || 'MiniMax-H3',
  };
}

/** Per-user DSH state directory; DSH_HOME keeps portable installs working. */
function dshHomeDir() {
  const fromEnv = trimString(process.env.DSH_HOME);
  return fromEnv || join(homedir(), '.dsh');
}

function settingsFilePath() {
  return join(dshHomeDir(), SETTINGS_DIR, SETTINGS_PLUGIN, 'settings.json');
}

/** Saved model choices; the file only holds preferences, never credentials. */
let savedModels;

function normalizeSavedModels(raw) {
  const value = asObject(raw);
  const result = {};
  const image = trimString(value.image);
  const video = trimString(value.video);
  if (image) result.image = image;
  if (video) result.video = video;
  return result;
}

async function loadSavedModels() {
  if (savedModels) return savedModels;
  try {
    const text = await readFile(settingsFilePath(), 'utf8');
    savedModels = normalizeSavedModels(JSON.parse(text));
  } catch {
    savedModels = {};
  }
  return savedModels;
}

async function saveSavedModels(next) {
  const file = settingsFilePath();
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  await rename(temporary, file);
  savedModels = next;
}

async function effectiveSelection() {
  const saved = await loadSavedModels();
  return {
    image:
      saved.image && isSupportedModel('image', saved.image)
        ? saved.image
        : pluginConfig.imageModel,
    video:
      saved.video && isSupportedModel('video', saved.video)
        ? saved.video
        : pluginConfig.videoModel,
  };
}

async function resolveImageModel(explicit) {
  const value = trimString(explicit);
  if (value) return value;
  return (await effectiveSelection()).image;
}

async function resolveVideoModel(explicit) {
  const value = trimString(explicit);
  if (value) return value;
  return (await effectiveSelection()).video;
}

function isSupportedModel(kind, id) {
  const list = SUPPORTED_MEDIA_MODELS[kind];
  return Boolean(list && list.some((model) => model.id === id));
}

function envApiKey() {
  return trimString(process.env.MINIMAX_API_KEY);
}

async function readApiKey() {
  if (pluginConfig.apiKey) return pluginConfig.apiKey;
  const credentials = service(hostCtx, 'credentials');
  if (credentials && typeof credentials.resolve === 'function') {
    try {
      const resolved = await credentials.resolve(KEY_REF);
      const value = resolved && typeof resolved.value === 'string' ? resolved.value.trim() : '';
      if (value) return value;
    } catch {
      // Fall through to the environment; the settings page reports a missing
      // credential separately.
    }
  }
  const fromEnv = envApiKey();
  if (fromEnv) return fromEnv;
  throw new Error(
    'MiniMax API key is not configured. Open Settings > MiniMax media and save a key, ' +
      'or set MINIMAX_API_KEY in the environment.',
  );
}

function endpoint(path) {
  return `${pluginConfig.baseUrl}${path}`;
}

function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function firstLine(text) {
  const value = trimString(text);
  if (!value) return '';
  return value.split(/\r?\n/, 1)[0].slice(0, 300);
}

function deadlineSignal(parent, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('request timed out'));
  }, Math.max(1, timeoutMs));
  const onAbort = () => controller.abort(parent && parent.reason);
  if (parent) {
    if (parent.aborted) controller.abort(parent.reason);
    else parent.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer);
      if (parent) parent.removeEventListener('abort', onAbort);
    },
  };
}

const STATUS_HINTS = {
  400: 'check the request parameters',
  401: 'check the API key and that it belongs to this endpoint region',
  402: 'the MiniMax account balance or plan quota is insufficient',
  422: 'the prompt or the output was blocked by content safety',
  429: 'rate limit reached; wait before trying again',
  500: 'MiniMax server error; the request may still be billed',
  529: 'MiniMax is overloaded; try again later',
};

const CODE_HINTS = {
  1002: 'rate limit reached; wait before trying again',
  1004: 'check the API key and that it belongs to this endpoint region',
  1008: 'the MiniMax account balance or plan quota is insufficient',
  1013: 'MiniMax internal service error',
  1026: 'the prompt was blocked by content safety',
  1027: 'the generated content was blocked by content safety',
  2049: 'the API key is invalid; check the key and its region',
};

function hintFor(status, code) {
  return STATUS_HINTS[status] || CODE_HINTS[code] || CODE_HINTS[Number(code)] || '';
}

function apiFailure(operation, response, payload, text) {
  const status = response.status;
  const base = payload && payload.base_resp;
  const code =
    base && base.status_code !== undefined
      ? base.status_code
      : payload && payload.error && payload.error.code !== undefined
        ? payload.error.code
        : undefined;
  const detail =
    (payload && payload.error && payload.error.message) ||
    (payload && base && base.status_msg) ||
    firstLine(text) ||
    response.statusText ||
    'unknown error';
  const requestId = (payload && (payload.request_id || payload.id)) || undefined;
  const hint = hintFor(status, code);
  const error = new Error(
    `MiniMax ${operation} failed: HTTP ${status}${code !== undefined ? ` code ${code}` : ''}: ${detail}` +
      `${hint ? ` (${hint})` : ''}${requestId ? ` [request ${requestId}]` : ''}`,
  );
  error.status = status;
  error.code = code;
  error.requestId = requestId;
  return error;
}

function baseRespFailure(operation, base) {
  const code = base.status_code;
  const mapped =
    code === 1004 || code === 2049
      ? 401
      : code === 1008
        ? 402
        : code === 1026 || code === 1027
          ? 422
          : code === 1002
            ? 429
            : undefined;
  const hint = hintFor(mapped, code);
  const error = new Error(
    `MiniMax ${operation} failed: code ${code}: ${base.status_msg || 'unknown error'}${hint ? ` (${hint})` : ''}`,
  );
  error.code = code;
  if (mapped) error.status = mapped;
  return error;
}

async function apiRequest(apiKey, method, path, options = {}) {
  const operation = options.operation || 'request';
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const deadline = deadlineSignal(options.signal, timeoutMs);
  try {
    let response;
    try {
      response = await fetch(endpoint(path), {
        method,
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: deadline.signal,
      });
    } catch (error) {
      if (options.signal && options.signal.aborted) throw error;
      if (deadline.signal.aborted) {
        throw new Error(
          `MiniMax ${operation} timed out after ${Math.round(timeoutMs / 1000)}s. The request may still ` +
            'finish and be billed — check the MiniMax console before retrying.',
        );
      }
      throw new Error(
        `MiniMax ${operation} could not reach ${pluginConfig.baseUrl}: ` +
          `${error && error.message ? error.message : String(error)}`,
      );
    }
    const text = await response.text();
    const payload = parseJson(text);
    if (!response.ok) throw apiFailure(operation, response, payload, text);
    if (payload && payload.base_resp && payload.base_resp.status_code !== 0) {
      throw baseRespFailure(operation, payload.base_resp);
    }
    return {
      payload,
      requestId: (payload && (payload.request_id || payload.id)) || undefined,
    };
  } finally {
    deadline.dispose();
  }
}

function integerArg(value, fallback, min, max, name) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}.`);
  }
  return number;
}

function parsePixelSize(raw, label) {
  const value = trimString(raw);
  const match = /^(\d+)\s*[x×X]\s*(\d+)$/.exec(value);
  if (!match) throw new Error(`${label} must look like "1024x1536".`);
  const width = Number(match[1]);
  const height = Number(match[2]);
  return { width, height };
}

function validateH3Size(raw) {
  const { width, height } = parsePixelSize(raw, 'size');
  const area = width * height;
  const ratio = width / height;
  if (area < 655360 || area > 20000000) {
    throw new Error('size total pixels must be between 655,360 and 20,000,000.');
  }
  if (ratio < 1 / 3 - 1e-9 || ratio > 3 + 1e-9) {
    throw new Error('size aspect ratio must stay within 1:3 and 3:1.');
  }
  return `${width}x${height}`;
}

function validateLegacySize(raw) {
  const { width, height } = parsePixelSize(raw, 'size');
  for (const [label, value] of [
    ['width', width],
    ['height', height],
  ]) {
    if (value < 512 || value > 2048 || value % 8 !== 0) {
      throw new Error(`image-01 ${label} must be 512-2048 px and divisible by 8.`);
    }
  }
  return { width, height };
}

function validateH3Aspect(raw) {
  const value = trimString(raw) || '1:1';
  if (value === 'auto') return value;
  const match = /^(\d+):(\d+)$/.exec(value);
  if (!match) throw new Error('aspect_ratio must be "auto" or "X:Y", e.g. "16:9".');
  const x = Number(match[1]);
  const y = Number(match[2]);
  if (x < 1 || y < 1 || x > 300 || y > 300) {
    throw new Error('aspect_ratio terms must be integers from 1 to 300.');
  }
  const ratio = x / y;
  if (ratio < 1 / 3 - 1e-9 || ratio > 3 + 1e-9) {
    throw new Error('aspect_ratio must stay within 1:3 and 3:1.');
  }
  return value;
}

function validateLegacyAspect(raw) {
  const value = trimString(raw) || '1:1';
  if (!LEGACY_IMAGE_ASPECTS.includes(value)) {
    throw new Error(`image-01 aspect_ratio must be one of ${LEGACY_IMAGE_ASPECTS.join(', ')}.`);
  }
  return value;
}

function validateArea(raw) {
  const value = (trimString(raw) || '2K').toUpperCase();
  if (value !== '1K' && value !== '2K' && value !== '4K') {
    throw new Error('area must be 1K, 2K, or 4K.');
  }
  return value;
}

function validateImageFormat(raw) {
  const value = (trimString(raw) || 'jpeg').toLowerCase();
  const normalized = value === 'jpg' ? 'jpeg' : value;
  if (normalized !== 'jpeg' && normalized !== 'png' && normalized !== 'webp') {
    throw new Error('output_format must be jpeg, png, or webp.');
  }
  return normalized;
}

function mediaTypeForFormat(format) {
  if (format === 'png') return 'image/png';
  if (format === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function extensionForMediaType(mediaType) {
  if (mediaType === 'image/png') return 'png';
  if (mediaType === 'image/webp') return 'webp';
  if (mediaType === 'image/gif') return 'gif';
  return 'jpg';
}

function sniffImageMediaType(buffer) {
  if (!buffer || buffer.length < 4) return undefined;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  return undefined;
}

function sniffImageMediaTypeFromContentType(value, fallback) {
  const type = trimString(value).toLowerCase().split(';', 1)[0];
  if (type === 'image/png' || type === 'image/jpeg' || type === 'image/webp' || type === 'image/gif') {
    return type;
  }
  return fallback;
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '');
}

function slugify(text) {
  const ascii = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return ascii || 'media';
}

async function workspaceDirectory(exec) {
  const workingDirectory = service(hostCtx, 'workingDirectory');
  if (workingDirectory && exec && exec.agent) {
    try {
      if (typeof workingDirectory.ensure === 'function') {
        return await workingDirectory.ensure(exec.agent, exec.signal);
      }
    } catch {
      // Fall back to the deployment default below.
    }
  }
  if (workingDirectory && typeof workingDirectory.defaultDirectory === 'string') {
    return workingDirectory.defaultDirectory;
  }
  return process.cwd();
}

async function outputRoot(exec) {
  const workspace = await workspaceDirectory(exec);
  return isAbsolute(pluginConfig.outputDir)
    ? pluginConfig.outputDir
    : join(workspace, pluginConfig.outputDir);
}

async function downloadBytes(url, signal, operation) {
  const deadline = deadlineSignal(signal, DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: 'GET', redirect: 'follow', signal: deadline.signal });
    if (!response.ok) {
      throw new Error(`MiniMax ${operation} download failed: HTTP ${response.status}`);
    }
    return {
      data: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || '',
    };
  } catch (error) {
    if (signal && signal.aborted) throw error;
    throw new Error(
      `MiniMax ${operation} download failed: ${error && error.message ? error.message : String(error)}`,
    );
  } finally {
    deadline.dispose();
  }
}

async function downloadToFile(url, target, signal, operation) {
  const deadline = deadlineSignal(signal, DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: 'GET', redirect: 'follow', signal: deadline.signal });
    if (!response.ok) {
      throw new Error(`MiniMax ${operation} download failed: HTTP ${response.status}`);
    }
    if (!response.body) {
      const data = Buffer.from(await response.arrayBuffer());
      await writeFile(target, data);
      return data.byteLength;
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
    const info = await statFile(target);
    return info.size;
  } catch (error) {
    try {
      await unlink(target);
    } catch {
      // The partial file may not exist.
    }
    if (signal && signal.aborted) throw error;
    throw new Error(
      `MiniMax ${operation} download failed: ${error && error.message ? error.message : String(error)}`,
    );
  } finally {
    deadline.dispose();
  }
}

async function persistAttachment(attachments, data, mediaType, name) {
  if (!attachments || typeof attachments.saveImage !== 'function') return undefined;
  try {
    return await attachments.saveImage({ data, mediaType, name });
  } catch {
    return undefined;
  }
}

function withoutUndefined(value) {
  const result = {};
  for (const [key, entry] of Object.entries(value || {})) {
    if (entry !== undefined) result[key] = entry;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

function imageModelSpec(model) {
  const spec = H3_IMAGE_MODELS[model];
  if (spec) return { ...spec, api: 'h3' };
  if (model === LEGACY_IMAGE_MODEL) return { api: 'legacy', maxN: 9, maxPrompt: 1500 };
  return undefined;
}

function buildImageRequest(args, defaultModel = pluginConfig.imageModel) {
  const prompt = trimString(args.prompt);
  if (!prompt) throw new Error('prompt must not be empty.');
  const model = trimString(args.model) || defaultModel;
  const spec = imageModelSpec(model);
  if (!spec) {
    throw new Error(
      `Unsupported image model "${model}". Supported models: ${Object.keys(H3_IMAGE_MODELS).join(', ')}, ${LEGACY_IMAGE_MODEL}.`,
    );
  }
  if (prompt.length > spec.maxPrompt) {
    throw new Error(`prompt must be at most ${spec.maxPrompt} characters for ${model}.`);
  }
  const n = integerArg(args.n, 1, 1, spec.maxN, 'n');
  const seed =
    args.seed === undefined || args.seed === null || args.seed === ''
      ? undefined
      : integerArg(args.seed, undefined, 0, 2147483647, 'seed');
  const promptEnhance = args.prompt_enhance !== false;

  if (spec.api === 'legacy') {
    const body = {
      model,
      prompt,
      n,
      aspect_ratio: validateLegacyAspect(args.aspect_ratio),
      response_format: 'url',
      prompt_optimizer: promptEnhance,
    };
    if (seed !== undefined) body.seed = seed;
    if (args.size !== undefined && args.size !== null && trimString(args.size)) {
      const { width, height } = validateLegacySize(args.size);
      body.width = width;
      body.height = height;
    }
    return { api: 'legacy', model, body, n, outputFormat: 'auto' };
  }

  const outputFormat = validateImageFormat(args.output_format);
  const explicitSize =
    args.size === undefined || args.size === null || trimString(args.size) === ''
      ? undefined
      : validateH3Size(args.size);
  let aspectRatio;
  let area;
  if (!explicitSize) {
    aspectRatio = validateH3Aspect(args.aspect_ratio);
    area = validateArea(args.area);
    if (!promptEnhance && aspectRatio === 'auto') {
      throw new Error('aspect_ratio must be explicit when prompt_enhance is false.');
    }
  }
  const body = {
    model,
    prompt,
    n,
    response_format: 'url',
    stream: false,
    output_format: outputFormat,
    disable_prompt_enhanced: !promptEnhance,
    aigc_watermark: args.aigc_watermark === true,
  };
  if (explicitSize) {
    body.size = explicitSize;
  } else {
    body.size = 'auto';
    body.aspect_ratio = aspectRatio;
    body.area = area;
  }
  if (outputFormat !== 'png') body.output_compression = 95;
  if (seed !== undefined) body.seed = seed;
  return { api: 'h3', model, body, n, outputFormat };
}

async function collectImageItems(payload, api) {
  const items = [];
  const failures = [];
  if (api === 'h3') {
    const data = Array.isArray(payload && payload.data) ? payload.data : [];
    data.forEach((item, index) => {
      const value = asObject(item);
      if (value.error) {
        failures.push({
          index,
          code: String((value.error && value.error.code) || ''),
          message: String((value.error && value.error.message) || 'image failed'),
        });
        return;
      }
      if (!value.url && !value.b64_json) {
        failures.push({ index, code: 'NO_IMAGE_DATA', message: 'the response contains neither url nor b64_json' });
        return;
      }
      items.push({
        index,
        url: value.url,
        b64: value.b64_json,
        size: value.size,
        revisedPrompt: value.revised_prompt,
      });
    });
  } else {
    const urls = Array.isArray(payload && payload.data && payload.data.image_urls)
      ? payload.data.image_urls
      : [];
    urls.forEach((url, index) => items.push({ index, url }));
  }
  return { items, failures };
}

async function loadImageBytes(item, outputFormat, signal) {
  if (item.b64) {
    const data = Buffer.from(item.b64, 'base64');
    return {
      data,
      mediaType: sniffImageMediaType(data) || mediaTypeForFormat(outputFormat),
    };
  }
  if (!item.url) throw new Error('the response item contains neither url nor b64_json');
  const { data, contentType } = await downloadBytes(item.url, signal, 'image');
  return {
    data,
    mediaType:
      sniffImageMediaType(data) ||
      sniffImageMediaTypeFromContentType(contentType, mediaTypeForFormat(outputFormat)),
  };
}

async function generateImage(args, exec) {
  const request = buildImageRequest(args, await resolveImageModel(args.model));
  const apiKey = await readApiKey();
  const attachments = service(hostCtx, 'attachments');
  const path =
    request.api === 'h3' ? '/v1/images/generations' : '/v1/image_generation';
  const { payload, requestId } = await apiRequest(apiKey, 'POST', path, {
    body: request.body,
    signal: exec.signal,
    timeoutMs: REQUEST_TIMEOUT_MS,
    operation: 'image generation',
  });

  const { items, failures } = await collectImageItems(payload, request.api);
  const images = [];
  const warnings = [];
  const root = await outputRoot(exec);
  const directory = join(root, 'images');
  await mkdir(directory, { recursive: true });
  const slug = slugify(request.body.prompt);
  const stamp = timestamp();

  for (const item of items) {
    let loaded;
    try {
      loaded = await loadImageBytes(item, request.outputFormat, exec.signal);
    } catch (error) {
      failures.push({
        index: item.index,
        code: 'DOWNLOAD_FAILED',
        message: error && error.message ? error.message : String(error),
      });
      continue;
    }
    const extension = extensionForMediaType(loaded.mediaType);
    const file = join(directory, `${stamp}-${slug}-${item.index + 1}.${extension}`);
    await writeFile(file, loaded.data);
    const attachment = await persistAttachment(
      attachments,
      loaded.data,
      loaded.mediaType,
      basename(file),
    );
    if (!attachment) {
      warnings.push(
        `image ${item.index + 1} could not be attached to the conversation; open the file at its path`,
      );
    }
    images.push(
      withoutUndefined({
        index: item.index,
        path: file,
        url: item.url,
        size: item.size,
        mediaType: loaded.mediaType,
        bytes: loaded.data.byteLength,
        width: attachment && attachment.width,
        height: attachment && attachment.height,
        revised_prompt: item.revisedPrompt,
        attachment,
      }),
    );
  }

  if (images.length === 0 && failures.length > 0) {
    const summary = failures
      .map((failure) => `${failure.code || 'ERROR'}: ${failure.message}`)
      .join('; ');
    throw new Error(`MiniMax returned no usable image. ${summary}`);
  }

  return withoutUndefined({
    model: request.model,
    requested: request.n,
    outputFormat: request.outputFormat === 'auto' ? undefined : request.outputFormat,
    requestId,
    images,
    failures,
    warnings,
  });
}

function renderImageResult(_args, value) {
  const lines = [
    `Generated ${value.images.length} of ${value.requested} image(s) with ${value.model}.`,
  ];
  if (value.requestId) lines.push(`request_id: ${value.requestId}`);
  for (const image of value.images) {
    const dimensions =
      image.width && image.height ? `, ${image.width}x${image.height}` : '';
    lines.push(`image ${image.index + 1}: ${image.path}${dimensions}`);
  }
  for (const failure of value.failures || []) {
    lines.push(`failed image ${failure.index + 1}: ${failure.code || 'ERROR'} - ${failure.message}`);
  }
  for (const warning of value.warnings || []) lines.push(`note: ${warning}`);
  const blocks = [{ type: 'text', text: lines.join('\n') }];
  for (const image of value.images) {
    if (image.attachment) blocks.push({ type: 'image', attachment: image.attachment });
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// Video
// ---------------------------------------------------------------------------

function videoApiVersion(model) {
  if (/^MiniMax-H3/i.test(model)) return 'v2';
  if (/^(MiniMax-Hailuo|T2V-|I2V-|S2V-)/i.test(model)) return 'v1';
  return undefined;
}

async function resolveImageInput(value, exec, maxBytes) {
  const raw = trimString(value);
  if (!raw) return undefined;
  if (/^https?:\/\//i.test(raw) || /^data:/i.test(raw)) return raw;
  const workspace = await workspaceDirectory(exec);
  const file = isAbsolute(raw) ? raw : join(workspace, raw);
  let data;
  try {
    data = await readFile(file);
  } catch (error) {
    throw new Error(
      `could not read reference image ${raw}: ${error && error.message ? error.message : String(error)}`,
    );
  }
  if (data.byteLength > maxBytes) {
    throw new Error(`reference image ${raw} is larger than the ${Math.round(maxBytes / 1048576)} MB limit.`);
  }
  const mediaType = sniffImageMediaType(data);
  if (!mediaType) throw new Error(`reference image ${raw} is not a PNG, JPEG, WebP, or GIF file.`);
  return `data:${mediaType};base64,${data.toString('base64')}`;
}

function validateVideoRatio(raw) {
  const value = trimString(raw) || 'adaptive';
  if (!H3_VIDEO_RATIOS.includes(value)) {
    throw new Error(`ratio must be one of ${H3_VIDEO_RATIOS.join(', ')}.`);
  }
  return value;
}

async function buildVideoRequest(args, exec, defaultModel = pluginConfig.videoModel) {
  const prompt = trimString(args.prompt);
  if (!prompt) throw new Error('prompt must not be empty.');
  const model = trimString(args.model) || defaultModel;
  const version = videoApiVersion(model);
  if (!version) {
    throw new Error(
      `Unsupported video model "${model}". Use an H3 model (MiniMax-H3, MiniMax-H3-Highspeed, ` +
        'MiniMax-H3-Lite, MiniMax-H3-Max) or a Hailuo/T2V/I2V model such as MiniMax-Hailuo-02.',
    );
  }
  const first = await resolveImageInput(args.first_frame, exec, version === 'v1' ? 20 * 1024 * 1024 : 30 * 1024 * 1024);
  const last = await resolveImageInput(args.last_frame, exec, version === 'v1' ? 20 * 1024 * 1024 : 30 * 1024 * 1024);
  if (last && !first) {
    throw new Error('last_frame requires first_frame for start/end-frame generation.');
  }

  if (version === 'v2') {
    if (prompt.length > 7000) throw new Error('prompt must be at most 7000 characters for H3 models.');
    const spec = H3_VIDEO_SPECS[model] || { resolutions: ['480P', '768P', '2K'], minDuration: 4, maxDuration: 15 };
    const resolution = (trimString(args.resolution) || '768P').toUpperCase();
    if (!spec.resolutions.includes(resolution)) {
      throw new Error(`${model} supports resolution ${spec.resolutions.join(' or ')}.`);
    }
    const duration = integerArg(args.duration, 6, spec.minDuration, spec.maxDuration, 'duration');
    const hasFrame = Boolean(first || last);
    const requestedRatio = validateVideoRatio(
      trimString(args.ratio) || (hasFrame ? 'adaptive' : '16:9'),
    );
    if (!hasFrame && requestedRatio === 'adaptive') {
      throw new Error('ratio must be explicit for text-to-video (for example "16:9").');
    }
    const ratio = hasFrame ? 'adaptive' : requestedRatio;

    const content = [{ type: 'text', text: prompt }];
    if (first) content.push({ type: 'image_url', image_url: { url: first }, role: 'first_frame' });
    if (last) content.push({ type: 'image_url', image_url: { url: last }, role: 'last_frame' });
    const body = { model, content, duration, resolution, ratio };
    if (args.generate_audio !== undefined) body.generate_audio = args.generate_audio === true;
    if (args.aigc_watermark === true) body.aigc_watermark = true;
    const expansion = trimString(args.prompt_expansion_mode);
    if (expansion) {
      if (!/H3-Max/i.test(model)) {
        throw new Error('prompt_expansion_mode is only supported by MiniMax-H3-Max.');
      }
      if (!['disabled', 'balanced', 'quality'].includes(expansion)) {
        throw new Error('prompt_expansion_mode must be disabled, balanced, or quality.');
      }
      body.extra = { prompt_expansion_mode: expansion };
    }
    return { version, model, body, prompt, duration, resolution, ratio };
  }

  if (prompt.length > 2000) throw new Error('prompt must be at most 2000 characters for V1 models.');
  const spec = V1_VIDEO_SPECS[model];
  if (spec && spec.needsFirstFrame && !first) {
    throw new Error(`${model} is image-to-video and requires first_frame.`);
  }
  const body = { model, prompt };
  const requestedDuration =
    args.duration === undefined
      ? spec && spec.duration
      : integerArg(args.duration, spec ? spec.duration : 6, 1, 20, 'duration');
  if (requestedDuration !== undefined) {
    if (spec && !spec.durations.includes(requestedDuration)) {
      throw new Error(`${model} supports duration ${spec.durations.join(' or ')}s.`);
    }
    body.duration = requestedDuration;
  }
  const requestedResolution = trimString(args.resolution);
  let resolution;
  if (requestedResolution) {
    resolution = requestedResolution.toUpperCase();
    if (!['480P', '512P', '720P', '768P', '1080P'].includes(resolution)) {
      throw new Error('resolution must be 480P, 512P, 720P, 768P, or 1080P for V1 models.');
    }
    if (spec && !spec.resolutions.includes(resolution)) {
      throw new Error(`${model} supports resolution ${spec.resolutions.join(' or ')}.`);
    }
  } else if (spec) {
    resolution = spec.resolution;
  }
  if (resolution) body.resolution = resolution;
  if (first) body.first_frame_image = first;
  if (last) body.last_frame_image = last;
  body.prompt_optimizer = args.prompt_enhance !== false;
  if (args.aigc_watermark === true) body.aigc_watermark = true;
  return { version, model, body, prompt, duration: body.duration, resolution: body.resolution };
}

async function generateVideo(args, exec) {
  const request = await buildVideoRequest(args, exec, await resolveVideoModel(args.model));
  const apiKey = await readApiKey();
  const path = request.version === 'v2' ? '/v2/video_generation' : '/v1/video_generation';
  const { payload } = await apiRequest(apiKey, 'POST', path, {
    body: request.body,
    signal: exec.signal,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    operation: 'video task creation',
  });
  const taskId = trimString(payload && payload.task_id);
  if (!taskId) throw new Error('MiniMax accepted the request but returned no task_id.');
  return withoutUndefined({
    taskId,
    apiVersion: request.version,
    model: request.model,
    status: 'queued',
    prompt: request.prompt,
    duration: request.duration,
    resolution: request.resolution,
    ratio: request.ratio,
  });
}

function renderVideoResult(_args, value) {
  const lines = [
    `MiniMax video task created with ${value.model}.`,
    `task_id: ${value.taskId}`,
    `api_version: ${value.apiVersion}`,
  ];
  if (value.duration) lines.push(`duration: ${value.duration}s`);
  if (value.resolution) lines.push(`resolution: ${value.resolution}`);
  if (value.ratio) lines.push(`ratio: ${value.ratio}`);
  lines.push(
    `Call minimax_video_status with task_id "${value.taskId}" and api_version "${value.apiVersion}" to read ` +
      'progress; it downloads the MP4 into the workspace when the task succeeds. The task keeps running on ' +
      'MiniMax even if this conversation ends.',
  );
  return [{ type: 'text', text: lines.join('\n') }];
}

function normalizeV2Task(payload) {
  const envelope = asObject(payload);
  const nested = asObject(envelope.task);
  const task = Object.keys(nested).length > 0 ? nested : envelope;
  const status = trimString(task.status).toLowerCase();
  const result = {
    apiVersion: 'v2',
    status: status || 'unknown',
    taskId: trimString(task.id),
    model: trimString(task.model),
    resolution: trimString(task.resolution),
    duration: task.duration,
    ratio: trimString(task.ratio),
    url: task.content && trimString(task.content.url) ? trimString(task.content.url) : undefined,
    error: task.error
      ? {
          code: String(task.error.code || ''),
          message: String(task.error.message || ''),
        }
      : undefined,
  };
  result.pending = status === 'queued' || status === 'running' || status === 'pending';
  result.succeeded = status === 'succeeded' || status === 'success';
  result.failed = status === 'failed' || status === 'cancelled';
  return result;
}

function normalizeV1Task(payload) {
  const value = asObject(payload);
  const rawStatus = trimString(value.status).toLowerCase();
  let status = 'unknown';
  if (rawStatus === 'success') status = 'succeeded';
  else if (rawStatus === 'fail' || rawStatus === 'failed') status = 'failed';
  else if (rawStatus) status = rawStatus;
  const result = {
    apiVersion: 'v1',
    status,
    taskId: trimString(value.task_id),
    fileId: value.file_id === undefined ? undefined : String(value.file_id),
  };
  result.pending = ['preparing', 'queueing', 'processing', 'queued', 'running', 'pending'].includes(status);
  result.succeeded = status === 'succeeded';
  result.failed = status === 'failed';
  return result;
}

async function queryVideoTask(apiKey, version, taskId, signal) {
  if (version === 'v2') {
    const { payload } = await apiRequest(
      apiKey,
      'GET',
      `/v2/query/video_generation/${encodeURIComponent(taskId)}`,
      { signal, timeoutMs: 30000, operation: 'video task query' },
    );
    return normalizeV2Task(payload);
  }
  const { payload } = await apiRequest(
    apiKey,
    'GET',
    `/v1/query/video_generation?task_id=${encodeURIComponent(taskId)}`,
    { signal, timeoutMs: 30000, operation: 'video task query' },
  );
  return normalizeV1Task(payload);
}

async function resolveV1VideoUrl(apiKey, task, signal) {
  if (!task.fileId) throw new Error('the task succeeded but returned no file_id.');
  const { payload } = await apiRequest(
    apiKey,
    'GET',
    `/v1/files/retrieve?file_id=${encodeURIComponent(task.fileId)}`,
    { signal, timeoutMs: 30000, operation: 'video file retrieval' },
  );
  const file = asObject(asObject(payload).file);
  const url = trimString(file.download_url);
  if (!url) throw new Error('MiniMax returned no download URL for the finished video.');
  if (/^\//.test(url)) return `${pluginConfig.baseUrl}${url}`;
  return url;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(finish, ms);
    function cleanup() {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
    function finish() {
      cleanup();
      resolve();
    }
    function onAbort() {
      cleanup();
      reject((signal && signal.reason) || new Error('cancelled'));
    }
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

async function videoStatus(args, exec) {
  const taskId = trimString(args.task_id);
  if (!taskId) throw new Error('task_id must not be empty.');
  const requestedVersion = trimString(args.api_version).toLowerCase();
  if (requestedVersion && requestedVersion !== 'v2' && requestedVersion !== 'v1') {
    throw new Error('api_version must be "v2" or "v1".');
  }
  const waitSeconds = integerArg(args.wait_seconds, 0, 0, 180, 'wait_seconds');
  const download = args.download !== false;
  const deadline = Date.now() + waitSeconds * 1000;
  const apiKey = await readApiKey();

  let version = requestedVersion;
  let task;
  for (;;) {
    if (version) {
      task = await queryVideoTask(apiKey, version, taskId, exec.signal);
    } else {
      try {
        task = await queryVideoTask(apiKey, 'v2', taskId, exec.signal);
        version = 'v2';
      } catch (error) {
        if (error && (error.status === 400 || error.status === 404)) {
          task = await queryVideoTask(apiKey, 'v1', taskId, exec.signal);
          version = 'v1';
        } else {
          throw error;
        }
      }
    }
    if (!task.pending) break;
    if (Date.now() >= deadline) break;
    await sleep(Math.min(3000, Math.max(250, deadline - Date.now())), exec.signal);
  }

  const value = withoutUndefined({
    apiVersion: version,
    taskId: task.taskId || taskId,
    status: task.status,
    pending: task.pending,
    model: task.model,
    resolution: task.resolution,
    duration: task.duration,
    ratio: task.ratio,
    error: task.error,
  });

  if (task.succeeded && download) {
    const url = version === 'v2' ? task.url : await resolveV1VideoUrl(apiKey, task, exec.signal);
    if (!url) throw new Error('the task succeeded but returned no video URL.');
    const root = await outputRoot(exec);
    const directory = join(root, 'videos');
    await mkdir(directory, { recursive: true });
    const file = join(directory, `${timestamp()}-${slugify(taskId)}.mp4`);
    const bytes = await downloadToFile(url, file, exec.signal, 'video');
    value.path = file;
    value.bytes = bytes;
  } else if (task.succeeded) {
    value.url = version === 'v2' ? task.url : await resolveV1VideoUrl(apiKey, task, exec.signal);
  }
  if (task.error) value.error = task.error;
  return value;
}

function renderVideoStatus(_args, value) {
  const lines = [`MiniMax video task ${value.taskId}: ${value.status}.`];
  if (value.error) {
    lines.push(`error: ${value.error.code || 'ERROR'} - ${value.error.message || 'failed'}`);
  }
  if (value.path) {
    lines.push(`video saved to: ${value.path} (${value.bytes} bytes)`);
    lines.push('Show it to the user with the present tool when available.');
  } else if (value.url) lines.push(`download url: ${value.url}`);
  else if (value.pending) {
    lines.push('The task is still running on MiniMax. Call minimax_video_status again in about 30 seconds.');
  }
  return [{ type: 'text', text: lines.join('\n') }];
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

function classifyModel(id) {
  if (/image/i.test(id)) return 'image';
  if (/^MiniMax-H3$/i.test(id)) return 'video';
  if (/video|hailuo|^T2V|^I2V|^S2V/i.test(id)) return 'video';
  return 'other';
}

async function listModels(args, exec) {
  const kind = trimString(args.kind).toLowerCase() || 'all';
  if (!['all', 'image', 'video'].includes(kind)) {
    throw new Error('kind must be all, image, or video.');
  }
  const apiKey = await readApiKey();
  const { payload } = await apiRequest(apiKey, 'GET', '/v1/models', {
    signal: exec.signal,
    timeoutMs: TEST_TIMEOUT_MS,
    operation: 'model list',
  });
  const data = Array.isArray(payload && payload.data) ? payload.data : [];
  const reported = data
    .map((entry) => trimString(asObject(entry).id))
    .filter(Boolean)
    .map((id) => ({ id, kind: classifyModel(id) }))
    .filter((entry) => kind === 'all' || entry.kind === kind);
  const supported = {};
  for (const family of ['image', 'video']) {
    if (kind === 'all' || kind === family) supported[family] = SUPPORTED_MEDIA_MODELS[family];
  }
  return {
    count: reported.length,
    reported: reported.slice(0, 200),
    truncated: reported.length > 200,
    supported,
  };
}

function renderModels(_args, value) {
  const lines = [
    `MiniMax reports ${value.count} model(s) for this key. The model list covers language models; image and ` +
      'video models are reachable through their own endpoints and may not appear here.',
  ];
  for (const model of value.reported) lines.push(`- ${model.id} (${model.kind})`);
  if (value.truncated) lines.push('(list truncated at 200 entries)');
  for (const family of ['image', 'video']) {
    const list = value.supported && value.supported[family];
    if (!list) continue;
    lines.push(`Media models this plugin supports (${family}):`);
    for (const model of list) lines.push(`- ${model.id} — ${model.api}`);
  }
  return [{ type: 'text', text: lines.join('\n') }];
}

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

const IMAGE_MODEL_DESCRIPTION =
  'Image model. Default: the model selected in Settings > MiniMax media (initially MiniMax-H3-Image). ' +
  'MiniMax-H3-Image and MiniMax-H3-Image-Highspeed use MiniMax\'s current image API; image-01 is the ' +
  'legacy model (prompt up to 1500 characters, n up to 9).';

const imageTool = {
  name: 'minimax_generate_image',
  description:
    'Generate images from text with MiniMax image models and save them into the workspace. ' +
    'Use it when the user asks for a picture, illustration, poster, avatar, or any raster image. ' +
    'Results are saved under the plugin output folder and also attached so they render in chat. ' +
    'A call is synchronous and usually takes 10-60 seconds, but can take several minutes; no progress is streamed. ' +
    PARAM_NOTE,
  parameters: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'Text description of the image. Up to 32000 characters for H3 models, 1500 for image-01.',
      },
      model: { type: 'string', description: IMAGE_MODEL_DESCRIPTION },
      size: {
        type: 'string',
        description:
          'Exact output size as "WxH" pixels, e.g. "1024x1536". H3: total 655,360-20,000,000 px, ratio within 1:3-3:1. ' +
          'image-01: each side 512-2048 px and divisible by 8. Overrides aspect_ratio and area.',
      },
      aspect_ratio: {
        type: 'string',
        description:
          'Output aspect ratio. H3: "auto" or "X:Y" within 1:3-3:1 (default "1:1"). ' +
          'image-01: one of 1:1, 16:9, 4:3, 3:2, 2:3, 3:4, 9:16, 21:9 (default "1:1").',
      },
      area: {
        type: 'string',
        description: 'H3 output area tier: 1K, 2K, or 4K. Default 2K. Ignored when size is set.',
        enum: ['1K', '2K', '4K'],
      },
      n: {
        type: 'integer',
        description: 'Number of images, 1-10 for H3 or 1-9 for image-01. Default 1. Each image is billed.',
      },
      output_format: {
        type: 'string',
        description: 'H3 output format: jpeg, png, or webp. Default jpeg. Ignored by image-01.',
        enum: ['jpeg', 'png', 'webp'],
      },
      prompt_enhance: {
        type: 'boolean',
        description:
          'Let MiniMax expand the prompt. Default true. When false for H3, aspect_ratio must be explicit and not "auto".',
      },
      seed: { type: 'integer', description: 'Optional random seed for reproducible output.' },
      aigc_watermark: {
        type: 'boolean',
        description: 'Add a visible AIGC watermark. Default false; implicit AIGC metadata is always written.',
      },
    },
    required: ['prompt'],
  },
  output: { schema: { type: 'object' }, render: renderImageResult },
  timeoutMs: REQUEST_TIMEOUT_MS,
  isConcurrencySafe: () => false,
  async execute(args, exec) {
    return await generateImage(asObject(args), exec);
  },
};

const videoTool = {
  name: 'minimax_generate_video',
  description:
    'Create an asynchronous MiniMax video generation task from text, optionally with a first and/or last frame ' +
    'image. Returns a task_id immediately; call minimax_video_status to poll and download the MP4. ' +
    'H3 models use the V2 API (text-to-video, image-to-video, start/end frames). Hailuo/T2V/I2V models use the ' +
    'V1 API. ' +
    PARAM_NOTE,
  parameters: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description:
          'What the video shows. H3 models up to 7000 characters, V1 models up to 2000. Camera commands like ' +
          '"at the beginning ... [Push in]" are supported by H3 and Hailuo/ Director models.',
      },
      model: {
        type: 'string',
        description:
          'Video model. Default: the model selected in Settings > MiniMax media (initially MiniMax-H3). ' +
          'H3 family: MiniMax-H3, MiniMax-H3-Highspeed, ' +
          'MiniMax-H3-Lite, MiniMax-H3-Max. V1 family: MiniMax-Hailuo-2.3, MiniMax-Hailuo-2.3-Fast, ' +
          'MiniMax-Hailuo-02, T2V-01, T2V-01-Director, I2V-01, I2V-01-Director, I2V-01-live.',
      },
      duration: {
        type: 'integer',
        description: 'Video length in seconds. H3: 4-15 (MiniMax-H3-Max: 5-15). V1: usually 6 or 10. Default 6.',
      },
      resolution: {
        type: 'string',
        description:
          'H3: 768P (default) or 2K for MiniMax-H3; 480P or 768P for the other H3 models. V1: 512P/720P/768P/1080P, ' +
          'model-dependent.',
      },
      ratio: {
        type: 'string',
        description:
          'H3 aspect ratio: adaptive, 21:9, 16:9, 4:3, 1:1, 3:4, 9:16. Required (not adaptive) for text-to-video; ' +
          'defaults to 16:9 without frames and adaptive with frames. Ignored by V1 models.',
        enum: ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
      },
      first_frame: {
        type: 'string',
        description:
          'Optional first-frame image: a workspace-relative or absolute file path, an http(s) URL, or a data URI.',
      },
      last_frame: {
        type: 'string',
        description: 'Optional last-frame image for start/end-frame generation; requires first_frame.',
      },
      generate_audio: {
        type: 'boolean',
        description: 'H3 only: include audio in the generated video. Default true. V1 output is silent.',
      },
      prompt_enhance: {
        type: 'boolean',
        description: 'V1 only: let MiniMax optimize the prompt. Default true. H3 models always use their own expansion.',
      },
      prompt_expansion_mode: {
        type: 'string',
        description:
          'MiniMax-H3-Max only: prompt expansion mode. disabled, balanced, or quality. Default balanced.',
        enum: ['disabled', 'balanced', 'quality'],
      },
      aigc_watermark: { type: 'boolean', description: 'Add a visible AIGC watermark. Default false.' },
    },
    required: ['prompt'],
  },
  output: { schema: { type: 'object' }, render: renderVideoResult },
  timeoutMs: DEFAULT_TIMEOUT_MS,
  isConcurrencySafe: () => false,
  async execute(args, exec) {
    return await generateVideo(asObject(args), exec);
  },
};

const videoStatusTool = {
  name: 'minimax_video_status',
  description:
    'Check a MiniMax video task and download the finished MP4 into the workspace. Call it after ' +
    'minimax_generate_video returns a task_id, and again while the status is queued or running. ' +
    'Pass wait_seconds to block briefly instead of polling immediately.',
  parameters: {
    type: 'object',
    properties: {
      task_id: { type: 'string', description: 'Task id returned by minimax_generate_video.' },
      api_version: {
        type: 'string',
        description: 'API generation that created the task. Usually returned by minimax_generate_video; omit to auto-detect.',
        enum: ['v2', 'v1'],
      },
      wait_seconds: {
        type: 'integer',
        description: 'Block up to this many seconds while the task is still running. 0-180. Default 0.',
      },
      download: {
        type: 'boolean',
        description: 'Download the MP4 to the workspace when the task has succeeded. Default true.',
      },
    },
    required: ['task_id'],
  },
  output: { schema: { type: 'object' }, render: renderVideoStatus },
  timeoutMs: 600000,
  isConcurrencySafe: () => false,
  async execute(args, exec) {
    return await videoStatus(asObject(args), exec);
  },
};

const modelsTool = {
  name: 'minimax_list_models',
  description:
    'Check the configured MiniMax API key for free and list the models MiniMax reports, plus the image and video ' +
    'models this plugin can call. Image and video models use separate endpoints and may not appear in the model list.',
  parameters: {
    type: 'object',
    properties: {
      kind: {
        type: 'string',
        description: 'Which reported models to list, and which supported media families to show. Default all.',
        enum: ['all', 'image', 'video'],
      },
    },
  },
  output: { schema: { type: 'object' }, render: renderModels },
  timeoutMs: 30000,
  isConcurrencySafe: () => true,
  async execute(args, exec) {
    return await listModels(asObject(args), exec);
  },
};

// ---------------------------------------------------------------------------
// Settings route (client half stores the key in the DSH credential store)
// ---------------------------------------------------------------------------

const CREDENTIAL_PATH = '/minimax-media/credential';
const MAX_CREDENTIAL_BODY = 8192;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readCredentialBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_CREDENTIAL_BODY) {
      const error = new Error('request body too large');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const error = new Error('invalid JSON body');
    error.statusCode = 400;
    throw error;
  }
}

async function describeCredential() {
  if (pluginConfig.apiKey) {
    return { configured: true, source: 'config', writable: false, endpoint: pluginConfig.baseUrl };
  }
  const credentials = service(hostCtx, 'credentials');
  if (!credentials) {
    const fromEnv = envApiKey();
    return {
      configured: Boolean(fromEnv),
      source: fromEnv ? 'environment' : undefined,
      writable: false,
      endpoint: pluginConfig.baseUrl,
    };
  }
  let info = {};
  try {
    info = asObject(await credentials.describe(KEY_REF));
  } catch {
    info = {};
  }
  if (typeof info.configured !== 'boolean') {
    let configured = Boolean(envApiKey());
    if (!configured && typeof credentials.resolve === 'function') {
      try {
        const resolved = await credentials.resolve(KEY_REF);
        configured = Boolean(resolved && typeof resolved.value === 'string' && resolved.value.trim());
      } catch {
        configured = false;
      }
    }
    info = { ...info, configured };
  }
  return { ...info, endpoint: pluginConfig.baseUrl };
}

async function testConnection() {
  const startedAt = Date.now();
  let apiKey;
  try {
    apiKey = await readApiKey();
  } catch (error) {
    return {
      ok: false,
      reason: 'missing',
      endpoint: `${pluginConfig.baseUrl}/v1/models`,
      message: error && error.message ? error.message : String(error),
    };
  }
  try {
    const { payload } = await apiRequest(apiKey, 'GET', '/v1/models', {
      timeoutMs: TEST_TIMEOUT_MS,
      operation: 'connection test',
    });
    const models = (Array.isArray(payload && payload.data) ? payload.data : [])
      .map((entry) => trimString(asObject(entry).id))
      .filter(Boolean);
    return {
      ok: true,
      reason: 'ok',
      endpoint: `${pluginConfig.baseUrl}/v1/models`,
      latencyMs: Date.now() - startedAt,
      modelCount: models.length,
    };
  } catch (error) {
    return {
      ok: false,
      reason: error && error.status === 401 ? 'unauthorized' : 'error',
      status: error && error.status,
      code: error && error.code,
      endpoint: `${pluginConfig.baseUrl}/v1/models`,
      latencyMs: Date.now() - startedAt,
      message: error && error.message ? error.message : String(error),
    };
  }
}

async function handleCredentialRequest(req, res) {
  const headers = req.headers || {};
  const origin = String(headers.origin || '');
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = '';
    }
    if (originHost !== String(headers.host || '')) {
      return sendJson(res, 403, { ok: false, error: 'forbidden origin' });
    }
  }
  if (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin') {
    return sendJson(res, 403, { ok: false, error: 'forbidden request site' });
  }
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'method not allowed' });
  }
  const contentType = String(headers['content-type'] || '').toLowerCase();
  if (!contentType.startsWith('application/json')) {
    return sendJson(res, 415, { ok: false, error: 'application/json required' });
  }

  let body;
  try {
    body = await readCredentialBody(req);
  } catch (error) {
    return sendJson(res, error.statusCode || 400, {
      ok: false,
      error: error && error.message ? error.message : 'invalid request body',
    });
  }

  const credentials = service(hostCtx, 'credentials');
  const action = body && body.action;
  try {
    if (action === 'describe') {
      return sendJson(res, 200, {
        ok: true,
        info: await describeCredential(),
        models: SUPPORTED_MEDIA_MODELS,
        selection: await effectiveSelection(),
      });
    }
    if (action === 'set-model') {
      const kind = body && body.kind;
      const value = body && typeof body.value === 'string' ? body.value.trim() : '';
      if (kind !== 'image' && kind !== 'video') {
        return sendJson(res, 400, { ok: false, error: 'kind must be image or video' });
      }
      if (!isSupportedModel(kind, value)) {
        return sendJson(res, 400, { ok: false, error: `unsupported ${kind} model` });
      }
      const current = await loadSavedModels();
      await saveSavedModels({ ...current, [kind]: value });
      return sendJson(res, 200, { ok: true, selection: await effectiveSelection() });
    }
    if (action === 'set') {
      if (pluginConfig.apiKey) {
        return sendJson(res, 409, {
          ok: false,
          error: 'the API key is fixed by the plugin config; remove config.apiKey to manage it here',
        });
      }
      const value = body && typeof body.value === 'string' ? body.value.trim() : '';
      if (!value) return sendJson(res, 400, { ok: false, error: 'value is required' });
      if (!credentials || typeof credentials.set !== 'function') {
        return sendJson(res, 503, { ok: false, error: 'credentials service unavailable' });
      }
      await credentials.set(KEY_REF, value);
      return sendJson(res, 200, { ok: true });
    }
    if (action === 'unset') {
      if (!credentials || typeof credentials.unset !== 'function') {
        return sendJson(res, 503, { ok: false, error: 'credentials service unavailable' });
      }
      await credentials.unset(KEY_REF);
      return sendJson(res, 200, { ok: true });
    }
    if (action === 'test') {
      return sendJson(res, 200, { ok: true, result: await testConnection() });
    }
    return sendJson(res, 400, { ok: false, error: 'unknown action' });
  } catch (error) {
    return sendJson(res, error.statusCode || 500, {
      ok: false,
      error: error && error.message ? error.message : 'credential update failed',
    });
  }
}

export const inject = ['tools'];

export function apply(ctx, config) {
  hostCtx = ctx;
  pluginConfig = normalizeConfig(config);

  ctx.tools.register(imageTool);
  ctx.tools.register(videoTool);
  ctx.tools.register(videoStatusTool);
  ctx.tools.register(modelsTool);

  const mountSettingsRoute = (webCtx) => {
    const server = (webCtx && webCtx.webServer) || service(webCtx || ctx, 'webServer');
    if (!server || typeof server.register !== 'function') return;
    const register = () =>
      server.register({
        kind: 'exact',
        path: CREDENTIAL_PATH,
        handler: (req, res) => handleCredentialRequest(req, res),
      });
    if (webCtx && typeof webCtx.effect === 'function') {
      webCtx.effect(register, 'minimax-media-credential-route');
    } else {
      register();
    }
  };

  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['webServer'], mountSettingsRoute);
    } catch {
      mountSettingsRoute(ctx);
    }
  } else {
    mountSettingsRoute(ctx);
  }
}

/** Pure helpers exposed for tests; the Host only consumes `apply` and `inject`. */
export const testing = {
  sanitizeBaseUrl,
  normalizeConfig,
  normalizeSavedModels,
  isSupportedModel,
  buildImageRequest,
  buildVideoRequest,
  validateH3Size,
  validateLegacySize,
  validateH3Aspect,
  validateLegacyAspect,
  classifyModel,
  videoApiVersion,
  normalizeV2Task,
  normalizeV1Task,
  slugify,
  timestamp,
};
