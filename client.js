/* Client half of the MiniMax media plugin. Plain browser bundle, no build step. */
window.__ModuleLoader__.load({
  id: 'dsh-minimax-media',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'minimax-media';
    const ROUTE = '/minimax-media/credential';
    let t = (key) => key;

    const EN = {
      title: 'MiniMax media',
      description: 'Generate images and videos with MiniMax models from chat. Save a MiniMax API key below to start.',
      loading: 'Loading credentials...',
      unavailable:
        'Credential settings are unavailable in this client. Set MINIMAX_API_KEY in the environment instead.',
      configured: 'Configured',
      notConfigured: 'Not configured',
      verified: 'API key accepted (free check)',
      unverified: 'Saved (key not checked)',
      sourceStored: 'stored in the DSH credential store',
      sourceEnvironment: 'provided by the environment',
      sourceConfig: 'fixed by the plugin config',
      sourceUnknown: 'configured',
      readonly: 'This key is read-only in the current environment.',
      keyLabel: 'MiniMax API key',
      keyPlaceholder: 'Paste an API key from the MiniMax console',
      keyHelp: 'No key yet? Create one at ',
      keyHelpCn: 'platform.minimaxi.com (China)',
      keyHelpIo: 'platform.minimax.io (International)',
      save: 'Save key',
      saving: 'Saving...',
      remove: 'Remove key',
      removing: 'Removing...',
      test: 'Test key',
      testing: 'Testing...',
      testOk: 'Key accepted',
      testMissing: 'No key saved yet. Enter a key and save it first.',
      testUnauthorized: 'The key was rejected (HTTP 401). Check that it is valid and matches the endpoint region.',
      testFail: 'Key check failed: ',
      savedTestFail: 'Key saved, but the free check failed: ',
      saved: 'Key saved.',
      removed: 'Key removed.',
      empty: 'Enter a key before saving.',
      error: 'Could not update the key: ',
      endpoint: 'Endpoint: ',
      models: 'models reported',
      modelsTitle: 'Default models',
      modelsHint:
        'Used when a tool call does not name a model. A saved choice overrides the plugin-config default; a single call can still pick another model.',
      modelsCaveat:
        'These are the models this plugin supports. Availability and plan limits come from your MiniMax account and region.',
      imageModels: 'Image model',
      videoModels: 'Video model',
      imageModelHint: 'H3 models are current; image-01 is legacy (prompt up to 1500 characters).',
      videoModelHint: 'H3 models use the V2 API; Hailuo/T2V/I2V use V1 and produce silent video.',
      defaultTag: 'Default',
      needsFirstFrame: 'Needs first frame',
      apiH3Image: 'H3 image API',
      apiLegacyImage: 'Legacy image API',
      apiV2: 'V2 API',
      apiV1: 'V1 API',
      modelSaved: 'Default set: ',
      modelError: 'Could not save the model choice: ',
      checkNote:
        'The free check calls only the model-list endpoint. It proves the key is accepted; it does not test ' +
        'image/video access or account balance.',
      region:
        'Keys are region-bound: a key from platform.minimaxi.com works with https://api.minimax.cn, and one ' +
        'from platform.minimax.io with https://api.minimax.io. The endpoint defaults to https://api.minimax.cn; ' +
        'change it with the plugin row config field baseUrl or the MINIMAX_API_BASE environment variable.',
      privacy: 'The key is stored in the DSH credential store. It is never written to plugin config, session logs, or tool output.',
      billing:
        'MiniMax bills every generated image and video. Image generation is synchronous; video generation is a task ' +
        'that keeps running after this conversation ends. Neither endpoint is idempotent: a timeout may still be ' +
        'billed, and the plugin never retries automatically.',
      tools: 'Tools: minimax_generate_image, minimax_generate_video, minimax_video_status, minimax_list_models.',
      firstPrompt:
        'First use: save a key above, open a new chat, then ask “draw an orange cat wearing a hat, watercolor” or ' +
        '“a 6-second video of a paper boat on a pond”.',
    };

    const ZH = {
      title: 'MiniMax 图像与视频',
      description: '在对话里用 MiniMax 模型生成图片和视频。先在下方保存 MiniMax API Key。',
      loading: '正在读取凭证...',
      unavailable: '当前客户端无法管理凭证。请改用环境变量 MINIMAX_API_KEY。',
      configured: '已配置',
      notConfigured: '未配置',
      verified: 'Key 已通过免费检查',
      unverified: '已保存（未检查）',
      sourceStored: '已存入 DSH 凭证库',
      sourceEnvironment: '来自环境变量',
      sourceConfig: '由插件配置固定',
      sourceUnknown: '已配置',
      readonly: '当前环境中的该凭证为只读。',
      keyLabel: 'MiniMax API Key',
      keyPlaceholder: '粘贴 MiniMax 控制台创建的 API Key',
      keyHelp: '还没有 Key？去 ',
      keyHelpCn: 'platform.minimaxi.com（国内站）',
      keyHelpIo: 'platform.minimax.io（国际站）',
      save: '保存 Key',
      saving: '保存中...',
      remove: '移除 Key',
      removing: '移除中...',
      test: '检查 Key',
      testing: '检查中...',
      testOk: 'Key 已通过检查',
      testMissing: '尚未保存 Key，请先输入并保存。',
      testUnauthorized: 'Key 被拒绝（HTTP 401）。请确认它有效且与端点区域一致。',
      testFail: 'Key 检查失败：',
      savedTestFail: 'Key 已保存，但免费检查失败：',
      saved: 'Key 已保存。',
      removed: 'Key 已移除。',
      empty: '请先输入 Key。',
      error: '更新 Key 失败：',
      endpoint: '接口地址：',
      models: '个模型',
      modelsTitle: '默认模型',
      modelsHint: '工具调用没有指定模型时使用这里的选择。这里的选择会覆盖插件配置默认值；单次调用仍可临时换用其他模型。',
      modelsCaveat: '列表是本插件支持的模型；能不能用、有什么额度限制，取决于你的 MiniMax 账号和区域。',
      imageModels: '图片模型',
      videoModels: '视频模型',
      imageModelHint: 'H3 系列是当前模型；image-01 是旧模型（提示词上限 1500 字符）。',
      videoModelHint: 'H3 系列走 V2 接口；Hailuo / T2V / I2V 走 V1 接口，输出无声。',
      defaultTag: '默认',
      needsFirstFrame: '需要首帧',
      apiH3Image: 'H3 图像接口',
      apiLegacyImage: '旧图像接口',
      apiV2: 'V2 接口',
      apiV1: 'V1 接口',
      modelSaved: '已设为默认：',
      modelError: '保存模型选择失败：',
      checkNote: '免费检查只请求模型列表接口，只能证明 Key 被接受，不验证图片 / 视频权限和账户余额。',
      region:
        'Key 与区域绑定：platform.minimaxi.com 的 Key 配 https://api.minimax.cn，platform.minimax.io 的 Key 配 ' +
        'https://api.minimax.io。接口地址默认 https://api.minimax.cn，可用插件配置项 baseUrl 或环境变量 ' +
        'MINIMAX_API_BASE 修改。',
      privacy: 'Key 存在 DSH 凭证库，不会写入插件配置、会话日志或工具输出。',
      billing:
        'MiniMax 按生成的图片和视频计费。生图是同步接口；生视频是异步任务，对话结束后仍会继续。两个接口都不是幂等的：' +
        '超时也可能被计费，插件不会自动重试。',
      tools: '工具：minimax_generate_image、minimax_generate_video、minimax_video_status、minimax_list_models。',
      firstPrompt: '第一次使用：先保存 Key，再开一个新会话说“画一只戴帽子的橘猫，水彩风格”或“生成一段 6 秒的视频：纸船漂过池塘”。',
    };

    const styles = {
      section: {
        display: 'grid',
        gap: '12px',
        maxWidth: '720px',
        color: 'var(--dsw-alias-label-primary, inherit)',
      },
      title: { margin: 0, fontSize: '16px', fontWeight: 500, lineHeight: '24px' },
      description: {
        margin: 0,
        fontSize: '14px',
        lineHeight: '22px',
        color: 'var(--dsw-alias-label-tertiary, #666)',
      },
      card: {
        padding: '12px 14px',
        border: '0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2, rgba(127,127,127,0.25)))',
        borderRadius: 'var(--dsw-radius-xl, 20px)',
        display: 'grid',
        gap: '12px',
        background: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2, transparent))',
      },
      label: { fontSize: '12px', lineHeight: '18px', fontWeight: 500, color: 'var(--dsw-alias-label-secondary, #666)' },
      row: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' },
      input: {
        width: '100%',
        boxSizing: 'border-box',
        height: '32px',
        padding: '0 10px',
        borderRadius: 'var(--dsw-radius-sm, 6px)',
        border: '0.5px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.3))',
        background: 'var(--dsw-alias-bg-module-platform, transparent)',
        color: 'var(--dsw-alias-label-primary, inherit)',
        fontFamily: 'inherit',
        fontSize: '14px',
      },
      button: {
        boxSizing: 'border-box',
        height: '36px',
        padding: '0 14px',
        borderRadius: 'var(--dsw-radius-md, 8px)',
        border: '1px solid transparent',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: '14px',
        lineHeight: '22px',
        fontWeight: 500,
      },
      buttonSecondary: {
        boxSizing: 'border-box',
        height: '36px',
        padding: '0 14px',
        borderRadius: 'var(--dsw-radius-md, 8px)',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: '14px',
        lineHeight: '22px',
        border: '0.5px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35))',
      },
      buttonDisabled: { opacity: 0.4, cursor: 'default' },
      status: { fontSize: '14px', display: 'flex', gap: '6px', alignItems: 'center' },
      dotOk: {
        width: '8px',
        height: '8px',
        borderRadius: '50%',
        background: 'var(--dsw-alias-state-success-primary, #16a34a)',
        display: 'inline-block',
      },
      dotOff: {
        width: '8px',
        height: '8px',
        borderRadius: '50%',
        background: 'var(--dsw-alias-state-idle-primary, #999)',
        display: 'inline-block',
      },
      dotPending: {
        width: '8px',
        height: '8px',
        borderRadius: '50%',
        background: 'var(--dsw-alias-state-warn-primary, #d97706)',
        display: 'inline-block',
      },
      hint: {
        margin: 0,
        fontSize: '13px',
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary, #777)',
      },
      small: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary, #777)' },
      cardTitle: { fontSize: '14px', lineHeight: '22px', fontWeight: 500, color: 'var(--dsw-alias-label-primary, inherit)' },
      modelGroup: { display: 'grid', gap: '6px' },
      groupLabel: { fontSize: '12px', lineHeight: '18px', fontWeight: 500, color: 'var(--dsw-alias-label-secondary, #666)' },
      error: {
        margin: 0,
        fontSize: '13px',
        lineHeight: '20px',
        color: 'var(--dsw-alias-state-error-primary, #c62828)',
      },
      notice: {
        margin: 0,
        fontSize: '13px',
        lineHeight: '20px',
        color: 'var(--dsw-alias-state-success-primary, #15803d)',
      },
      link: { color: 'var(--dsw-alias-link, #2563eb)', textDecoration: 'none' },
    };

    // Component-local chrome the host pattern needs and inline styles cannot
    // express: shared button fills and hover, the focus ring, and the model rows.
    const componentCss = [
      '.mm-media-focus:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));}',
      '.mm-media-primary{background:var(--dsw-alias-button-primary-fill,#2563eb);color:var(--dsw-alias-label-primary-foreground,#fff);}',
      '.mm-media-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);}',
      '.mm-media-secondary{background:transparent;color:var(--dsw-alias-label-primary,inherit);}',
      '.mm-media-secondary:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-solid);}',
      '.mm-media-input::placeholder{color:var(--dsw-alias-label-tertiary);}',
      '.mm-media-model-list{display:grid;gap:6px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));}',
      '.mm-media-model-row{display:flex;align-items:center;gap:8px;padding:8px 10px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);cursor:pointer;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);background:transparent;}',
      '.mm-media-model-row:hover{background:var(--dsw-alias-interactive-bg-hover);}',
      '.mm-media-model-row-active{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-layer-1);}',
      '.mm-media-model-row-active:hover{background:var(--dsw-alias-interactive-bg-hover);}',
      '.mm-media-model-row:has(input:focus-visible){box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));}',
      '.mm-media-radio{flex:none;margin:0;accent-color:var(--dsw-alias-state-business-primary);}',
      '.mm-media-model-text{display:grid;flex:1 1 auto;min-width:0;}',
      '.mm-media-model-name{font-size:13px;line-height:20px;font-weight:500;word-break:break-word;}',
      '.mm-media-model-api{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);}',
      '.mm-media-tag{flex:none;padding:0 6px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xs,4px);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
    ].join('');

    async function post(action, extra) {
      const response = await fetch(ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...(extra || {}) }),
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (!response.ok || !payload || payload.ok !== true) {
        const message =
          payload && typeof payload.error === 'string' ? payload.error : `HTTP ${response.status}`;
        const failure = new Error(message);
        failure.status = response.status;
        throw failure;
      }
      return payload;
    }

    function unavailableStatus(cause) {
      return Boolean(
        cause && (cause.status === 404 || cause.status === 503 || cause.name === 'TypeError'),
      );
    }

    function SettingsSection() {
      const [state, setState] = React.useState({ loading: true, unavailable: false, info: {} });
      const [value, setValue] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [testing, setTesting] = React.useState(false);
      const [verified, setVerified] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [result, setResult] = React.useState(null);
      const [models, setModels] = React.useState({ image: [], video: [] });
      const [selection, setSelection] = React.useState({ image: '', video: '' });
      const [modelBusy, setModelBusy] = React.useState('');
      const [modelError, setModelError] = React.useState('');
      const [modelNotice, setModelNotice] = React.useState('');

      const refresh = React.useCallback(async () => {
        try {
          const payload = await post('describe');
          setState({ loading: false, unavailable: false, info: payload.info || {} });
          setModels({
            image: Array.isArray(payload.models && payload.models.image) ? payload.models.image : [],
            video: Array.isArray(payload.models && payload.models.video) ? payload.models.video : [],
          });
          const next = payload.selection || {};
          setSelection({ image: next.image || '', video: next.video || '' });
          setError('');
        } catch (cause) {
          const unavailable = unavailableStatus(cause);
          setState({ loading: false, unavailable, info: {} });
          if (!unavailable) setError(String((cause && cause.message) || cause));
        }
      }, []);

      React.useEffect(() => {
        refresh();
      }, [refresh]);

      const runTest = async (quiet) => {
        setTesting(true);
        if (!quiet) {
          setError('');
          setNotice('');
        }
        try {
          const payload = await post('test');
          const outcome = payload.result || {};
          setResult(outcome);
          if (outcome.ok === true) {
            setVerified(true);
            const latency = Number.isFinite(outcome.latencyMs) ? `${outcome.latencyMs} ms` : '--';
            setNotice(
              `${quiet ? `${t('saved')} ` : ''}${t('testOk')} · ${latency} · ${outcome.modelCount ?? 0} ${t('models')}`,
            );
          } else {
            setVerified(false);
            const message =
              outcome.reason === 'missing'
                ? t('testMissing')
                : outcome.reason === 'unauthorized'
                  ? t('testUnauthorized')
                  : t('testFail') + String(outcome.message || 'unknown error');
            if (quiet) {
              setNotice(t('saved'));
              setError(t('savedTestFail') + message);
            } else {
              setError(message);
            }
          }
        } catch (cause) {
          setVerified(false);
          if (unavailableStatus(cause)) {
            setState({ loading: false, unavailable: true, info: {} });
            setError(t('unavailable'));
          } else {
            setError(t('testFail') + String((cause && cause.message) || cause));
          }
        } finally {
          setTesting(false);
        }
      };

      const save = async () => {
        const next = value.trim();
        if (!next) {
          setError(t('empty'));
          return;
        }
        setBusy(true);
        setError('');
        setNotice('');
        try {
          await post('set', { value: next });
          setValue('');
          setNotice(t('saved'));
          await refresh();
          await runTest(true);
        } catch (cause) {
          if (unavailableStatus(cause)) {
            setState({ loading: false, unavailable: true, info: {} });
            setError(t('unavailable'));
          } else {
            setError(t('error') + String((cause && cause.message) || cause));
          }
        } finally {
          setBusy(false);
        }
      };

      const remove = async () => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
          await post('unset');
          setVerified(false);
          setResult(null);
          setNotice(t('removed'));
          await refresh();
        } catch (cause) {
          if (unavailableStatus(cause)) {
            setState({ loading: false, unavailable: true, info: {} });
            setError(t('unavailable'));
          } else {
            setError(t('error') + String((cause && cause.message) || cause));
          }
        } finally {
          setBusy(false);
        }
      };

      const info = state.info || {};
      const configured = info.configured === true;
      const writable = info.writable !== false;
      const source =
        info.source === 'config'
          ? t('sourceConfig')
          : info.source === 'environment'
            ? t('sourceEnvironment')
            : info.source === 'file' || info.source === 'stored'
              ? t('sourceStored')
              : info.source
                ? t('sourceUnknown')
                : '';
      const locked = busy || testing;

      const selectModel = async (kind, id) => {
        if (modelBusy) return;
        setModelBusy(kind);
        setModelError('');
        setModelNotice('');
        try {
          const payload = await post('set-model', { kind, value: id });
          const next = payload.selection || {};
          setSelection({
            image: next.image || (kind === 'image' ? id : selection.image),
            video: next.video || (kind === 'video' ? id : selection.video),
          });
          setModelNotice(`${t('modelSaved')}${id}`);
        } catch (cause) {
          setModelError(t('modelError') + String((cause && cause.message) || cause));
        } finally {
          setModelBusy('');
        }
      };

      const apiLabel = (api) => {
        if (api === 'H3 image API') return t('apiH3Image');
        if (api === 'legacy image API') return t('apiLegacyImage');
        if (api === 'V2 API') return t('apiV2');
        if (api === 'V1 API') return t('apiV1');
        return api || '';
      };

      const renderModelGroup = (kind) => {
        const list = models[kind] || [];
        if (list.length === 0) return null;
        const label = kind === 'image' ? t('imageModels') : t('videoModels');
        return h(
          'div',
          { key: kind, style: styles.modelGroup },
          h('div', { style: styles.groupLabel }, `${label} · ${list.length}`),
          h('p', { style: styles.hint }, kind === 'image' ? t('imageModelHint') : t('videoModelHint')),
          h(
            'div',
            {
              className: 'mm-media-model-list',
              role: 'radiogroup',
              'aria-label': label,
              'aria-busy': modelBusy ? 'true' : 'false',
            },
            list.map((model) => {
              const active = selection[kind] === model.id;
              const needsFrame = /^I2V-/i.test(model.id);
              return h(
                'label',
                {
                  key: model.id,
                  className: active ? 'mm-media-model-row mm-media-model-row-active' : 'mm-media-model-row',
                  onClick: (event) => {
                    if (modelBusy) event.preventDefault();
                  },
                },
                h('input', {
                  className: 'mm-media-radio',
                  type: 'radio',
                  name: `mm-media-${kind}-model`,
                  value: model.id,
                  checked: active,
                  onChange: () => selectModel(kind, model.id),
                }),
                h(
                  'span',
                  { className: 'mm-media-model-text' },
                  h('span', { className: 'mm-media-model-name' }, model.id),
                  model.api
                    ? h('span', { className: 'mm-media-model-api' }, apiLabel(model.api))
                    : null,
                ),
                active ? h('span', { className: 'mm-media-tag' }, t('defaultTag')) : null,
                needsFrame ? h('span', { className: 'mm-media-tag' }, t('needsFirstFrame')) : null,
              );
            }),
          ),
        );
      };

      return h(
        'section',
        { style: styles.section },
        h('style', null, componentCss),
        h('h2', { style: styles.title }, t('title')),
        h('p', { style: styles.description }, t('description')),
        h(
          'div',
          { style: styles.card },
          state.loading
            ? h('p', { style: styles.hint }, t('loading'))
            : state.unavailable
              ? h('p', { style: styles.hint }, t('unavailable'))
              : h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    { style: styles.status },
                    h('span', { style: configured ? (verified ? styles.dotOk : styles.dotPending) : styles.dotOff }),
                    h(
                      'span',
                      null,
                      !configured
                        ? t('notConfigured')
                        : verified
                          ? t('verified')
                          : t('unverified'),
                    ),
                    configured && source ? h('span', { style: styles.small }, `(${source})`) : null,
                  ),
                  h('p', { style: styles.hint }, `${t('endpoint')}${info.endpoint || ''}`),
                  !writable ? h('p', { style: styles.hint }, t('readonly')) : null,
                  h('label', { htmlFor: 'minimax-media-key', style: styles.label }, t('keyLabel')),
                  h('input', {
                    id: 'minimax-media-key',
                    className: 'mm-media-input mm-media-focus',
                    type: 'password',
                    autoComplete: 'off',
                    spellCheck: false,
                    value,
                    placeholder: t('keyPlaceholder'),
                    style: styles.input,
                    disabled: locked || !writable,
                    onChange: (event) => setValue(event.target.value),
                  }),
                  h(
                    'p',
                    { style: styles.hint },
                    t('keyHelp'),
                    h(
                      'a',
                      {
                        href: 'https://platform.minimaxi.com/',
                        target: '_blank',
                        rel: 'noreferrer',
                        style: styles.link,
                      },
                      t('keyHelpCn'),
                    ),
                    ' / ',
                    h(
                      'a',
                      {
                        href: 'https://platform.minimax.io/',
                        target: '_blank',
                        rel: 'noreferrer',
                        style: styles.link,
                      },
                      t('keyHelpIo'),
                    ),
                  ),
                  h(
                    'div',
                    { style: styles.row },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'mm-media-primary mm-media-focus',
                        style: { ...styles.button, ...(locked || !writable ? styles.buttonDisabled : {}) },
                        disabled: locked || !writable,
                        onClick: save,
                      },
                      busy ? t('saving') : t('save'),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'mm-media-secondary mm-media-focus',
                        style: { ...styles.buttonSecondary, ...(locked ? styles.buttonDisabled : {}) },
                        disabled: locked,
                        onClick: () => runTest(false),
                      },
                      testing ? t('testing') : t('test'),
                    ),
                    configured && writable
                      ? h(
                          'button',
                          {
                            type: 'button',
                            className: 'mm-media-secondary mm-media-focus',
                            style: { ...styles.buttonSecondary, ...(locked ? styles.buttonDisabled : {}) },
                            disabled: locked,
                            onClick: remove,
                          },
                          busy ? t('removing') : t('remove'),
                        )
                      : null,
                  ),
                  error ? h('p', { role: 'alert', style: styles.error }, error) : null,
                  notice
                    ? h('p', { role: 'status', 'aria-live': 'polite', style: styles.notice }, notice)
                    : null,
                  h(
                    'p',
                    { style: styles.hint },
                    `${t('endpoint')}${(result && result.endpoint) || info.endpoint || ''}` +
                      (result && result.ok ? ` · ${result.modelCount ?? 0} ${t('models')}` : ''),
                  ),
                  h('p', { style: styles.hint }, t('checkNote')),
                ),
        ),
        models.image.length || models.video.length
          ? h(
              'div',
              { style: styles.card },
              h('div', { style: styles.cardTitle }, t('modelsTitle')),
              h('p', { style: styles.hint }, t('modelsHint')),
              h('p', { style: styles.hint }, t('modelsCaveat')),
              modelError ? h('p', { role: 'alert', style: styles.error }, modelError) : null,
              modelNotice
                ? h('p', { role: 'status', 'aria-live': 'polite', style: styles.notice }, modelNotice)
                : null,
              renderModelGroup('image'),
              renderModelGroup('video'),
            )
          : null,
        h('p', { style: styles.hint }, t('region')),
        h('p', { style: styles.hint }, t('privacy')),
        h('p', { style: styles.hint }, t('billing')),
        h('p', { style: styles.hint }, t('tools')),
        h('p', { style: styles.hint }, t('firstPrompt')),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const registerLocale = (locale, dict) => {
          try {
            ctx.locale.register(NS, locale, dict);
          } catch (error) {
            const message = error && error.message ? error.message : String(error);
            if (!message.includes('already has locale')) throw error;
          }
        };
        registerLocale('en', EN);
        registerLocale('zh', ZH);
        t = ctx.locale.bind(NS);

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'minimax-media',
              order: 47,
              label: () => t('title'),
            },
            SettingsSection,
          ),
        );
      },
    };
  },
});
