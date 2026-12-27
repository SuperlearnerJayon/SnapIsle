/** 路由和数据照常加载。浏览器支持时，用旧画面衔接实景镜头，连点时立即让出控制权。 */
let crossing: ViewTransition | undefined;
export function travel(navigate: () => void, destination: string) {
  if (typeof document.startViewTransition !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    navigate();
    return;
  }
  crossing?.skipTransition();
  const current = document.startViewTransition(() => new Promise<void>((resolve) => {
    const finish = () => {
      observer.disconnect();
      clearTimeout(limit);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (document.querySelector(destination)) finish();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    // 慢网仍正常显示路由的加载/错误状态，不把上一张图锁在屏幕上。
    const limit = setTimeout(finish, 480);
    navigate();
  }));
  crossing = current;
  void current.finished.finally(() => { if (crossing === current) crossing = undefined; });
}
