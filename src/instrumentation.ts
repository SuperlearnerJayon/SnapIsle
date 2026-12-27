// Next 在每个 Node 服务进程就绪前调用一次；构建和 Edge 不启动建模队列。
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startModelQueue } = await import('@/server/entity-models/start');
    startModelQueue();
  }
}
