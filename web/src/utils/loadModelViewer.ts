let loading: Promise<void> | null = null;

export function loadModelViewer(): Promise<void> {
  if (typeof window === 'undefined' || customElements.get('model-viewer')) {
    return Promise.resolve();
  }
  if (loading) return loading;

  loading = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-ich-model-viewer]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          loading = null;
          reject(new Error('三维模型组件加载失败'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.type = 'module';
    script.async = true;
    script.dataset.ichModelViewer = '1';
    script.src = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/vendor/model-viewer.min.js`;
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener(
      'error',
      () => {
        loading = null;
        reject(new Error('三维模型组件加载失败'));
      },
      { once: true },
    );
    document.head.appendChild(script);
  });
  return loading;
}
