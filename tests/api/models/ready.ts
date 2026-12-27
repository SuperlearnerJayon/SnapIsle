import { DemoServer } from '../support/server';
import type { TestContext } from 'node:test';
import { archive, model, until } from './http';
import { draft } from './geometry';
import { startSlowModel, slowModel } from './stub';

export async function modeledIsland(t: TestContext) {
  const stub = await startSlowModel();
  t.after(() => stub.close());
  const server = new DemoServer(stub.url, 'deepseek', slowModel);
  t.after(() => server.stop());
  await server.start();
  const a = server.browser();
  await a.session();
  const { entity, personalEntity } = await archive(a, 'clock');
  const id = entity.entityId;
  await model(a, id, 202);
  await a.error('/api/me/collections/' + personalEntity.personalEntityId, 409, 'CONFLICT', 'PATCH', { onIsland: true });
  server.startWorker();
  (await stub.next()).reply(draft);
  await until(a, id, 'READY');
  await a.json('/api/me/collections/' + personalEntity.personalEntityId, 'PATCH', { onIsland: true });
  return { server, a, id: personalEntity.personalEntityId };
}
