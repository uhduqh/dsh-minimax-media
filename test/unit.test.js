import assert from 'node:assert/strict';
import { testing } from '../index.js';

const {
  sanitizeBaseUrl,
  normalizeSavedModels,
  isSupportedModel,
  buildImageRequest,
  buildVideoRequest,
  validateH3Size,
  validateLegacySize,
  validateH3Aspect,
  classifyModel,
  videoApiVersion,
  normalizeV2Task,
  normalizeV1Task,
  slugify,
} = testing;

assert.equal(sanitizeBaseUrl('https://api.minimax.cn/'), 'https://api.minimax.cn');
assert.equal(sanitizeBaseUrl('https://api.minimax.cn/v1'), 'https://api.minimax.cn');
assert.equal(sanitizeBaseUrl('https://proxy.example.com/minimax/v1'), 'https://proxy.example.com/minimax');
assert.equal(sanitizeBaseUrl('ftp://x'), null);
assert.equal(sanitizeBaseUrl('not a url'), null);

assert.deepEqual(normalizeSavedModels({ image: ' image-01 ', video: '' }), { image: 'image-01' });
assert.deepEqual(normalizeSavedModels({ image: 42 }), {});
assert.equal(isSupportedModel('image', 'image-01'), true);
assert.equal(isSupportedModel('image', 'MiniMax-H3-Image-Ultra'), false);
assert.equal(isSupportedModel('video', 'MiniMax-Hailuo-02'), true);
assert.equal(isSupportedModel('video', 'MiniMax-H3'), true);

assert.equal(validateH3Size('1024x1536'), '1024x1536');
assert.throws(() => validateH3Size('1024x100'), /total pixels/);
assert.throws(() => validateH3Size('10x10'), /total pixels/);
assert.deepEqual(validateLegacySize('1024x1536'), { width: 1024, height: 1536 });
assert.throws(() => validateLegacySize('1001x1000'), /divisible by 8/);
assert.equal(validateH3Aspect('16:9'), '16:9');
assert.equal(validateH3Aspect(undefined), '1:1');
assert.throws(() => validateH3Aspect('4:1'), /1:3 and 3:1/);

const h3 = buildImageRequest({ prompt: 'a cat', n: 2 });
assert.equal(h3.api, 'h3');
assert.equal(h3.model, 'MiniMax-H3-Image');
assert.equal(h3.body.size, 'auto');
assert.equal(h3.body.aspect_ratio, '1:1');
assert.equal(h3.body.area, '2K');
assert.equal(h3.body.disable_prompt_enhanced, false);
assert.equal(h3.body.response_format, 'url');
assert.equal(h3.body.n, 2);

const sized = buildImageRequest({ prompt: 'a cat', size: '1024x1536', output_format: 'png' });
assert.equal(sized.body.size, '1024x1536');
assert.equal(sized.body.aspect_ratio, undefined);
assert.equal(sized.body.area, undefined);
assert.equal(sized.body.output_compression, undefined);

const legacy = buildImageRequest({ prompt: 'a cat', model: 'image-01', n: 3, aspect_ratio: '16:9' });
assert.equal(legacy.api, 'legacy');
assert.equal(legacy.body.prompt_optimizer, true);
assert.equal(legacy.body.aspect_ratio, '16:9');
assert.equal(legacy.body.n, 3);

const selectedImage = buildImageRequest({ prompt: 'a cat' }, 'image-01');
assert.equal(selectedImage.model, 'image-01');
assert.equal(selectedImage.api, 'legacy');

assert.throws(() => buildImageRequest({ prompt: '' }), /prompt/);
assert.throws(() => buildImageRequest({ prompt: 'x', model: 'nope' }), /Unsupported image model/);
assert.throws(() => buildImageRequest({ prompt: 'x', n: 11 }), /n must be/);
assert.throws(
  () => buildImageRequest({ prompt: 'x', prompt_enhance: false, aspect_ratio: 'auto' }),
  /explicit/,
);

assert.equal(videoApiVersion('MiniMax-H3'), 'v2');
assert.equal(videoApiVersion('MiniMax-H3-Max'), 'v2');
assert.equal(videoApiVersion('MiniMax-Hailuo-02'), 'v1');
assert.equal(videoApiVersion('T2V-01'), 'v1');
assert.equal(videoApiVersion('nope'), undefined);

const t2v = await buildVideoRequest({ prompt: 'a boat' }, {});
assert.equal(t2v.version, 'v2');
assert.equal(t2v.body.duration, 6);
assert.equal(t2v.body.resolution, '768P');
assert.equal(t2v.body.ratio, '16:9');
assert.equal(t2v.body.content.length, 1);

const selectedVideo = await buildVideoRequest({ prompt: 'a boat' }, {}, 'MiniMax-Hailuo-02');
assert.equal(selectedVideo.model, 'MiniMax-Hailuo-02');
assert.equal(selectedVideo.version, 'v1');
assert.equal(selectedVideo.body.duration, 6);
assert.equal(selectedVideo.body.resolution, '768P');

await assert.rejects(
  () => buildVideoRequest({ prompt: 'x', model: 'I2V-01' }, {}),
  /requires first_frame/,
);
await assert.rejects(
  () => buildVideoRequest({ prompt: 'x', model: 'MiniMax-Hailuo-02', duration: 8 }, {}),
  /supports duration/,
);
await assert.rejects(
  () => buildVideoRequest({ prompt: 'x', model: 'T2V-01', resolution: '1080P' }, {}),
  /supports resolution/,
);

await assert.rejects(
  () => buildVideoRequest({ prompt: 'a boat', ratio: 'adaptive' }, {}),
  /explicit/,
);

const i2v = await buildVideoRequest(
  { prompt: 'a boat', ratio: '16:9', first_frame: 'data:image/png;base64,AAAA' },
  {},
);
assert.equal(i2v.body.ratio, 'adaptive');
assert.equal(i2v.body.content[1].role, 'first_frame');

const legacyVideo = await buildVideoRequest(
  { prompt: 'a boat', model: 'MiniMax-Hailuo-02', duration: 6 },
  {},
);
assert.equal(legacyVideo.version, 'v1');
assert.equal(legacyVideo.body.prompt_optimizer, true);

await assert.rejects(
  () => buildVideoRequest({ prompt: 'x', model: 'MiniMax-H3-Lite', resolution: '2K' }, {}),
  /supports resolution/,
);
await assert.rejects(
  () => buildVideoRequest({ prompt: 'x', model: 'MiniMax-H3-Max', duration: 4 }, {}),
  /duration/,
);
await assert.rejects(
  () => buildVideoRequest({ prompt: 'x', model: 'MiniMax-H3', prompt_expansion_mode: 'quality' }, {}),
  /H3-Max/,
);

assert.equal(classifyModel('MiniMax-H3-Image'), 'image');
assert.equal(classifyModel('image-01'), 'image');
assert.equal(classifyModel('MiniMax-H3'), 'video');
assert.equal(classifyModel('MiniMax-Hailuo-02'), 'video');
assert.equal(classifyModel('MiniMax-M3'), 'other');

const v2 = normalizeV2Task({ task: { id: '1', status: 'succeeded', content: { url: 'https://x/v.mp4' } } });
assert.equal(v2.succeeded, true);
assert.equal(v2.url, 'https://x/v.mp4');
assert.equal(normalizeV2Task({ status: 'running' }).pending, true);
assert.equal(normalizeV2Task({ status: 'failed', error: { code: '1026', message: 'bad' } }).failed, true);

const v1 = normalizeV1Task({ task_id: '2', status: 'Success', file_id: 99 });
assert.equal(v1.succeeded, true);
assert.equal(v1.fileId, '99');
assert.equal(normalizeV1Task({ status: 'Processing' }).pending, true);
assert.equal(normalizeV1Task({ status: 'Fail' }).failed, true);

assert.equal(slugify('An orange cat, watercolor!'), 'an-orange-cat-watercolor');
assert.equal(slugify('戴帽子的橘猫'), 'media');

console.log('all unit assertions passed');
