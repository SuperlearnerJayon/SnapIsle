import { createAction } from '../../src/server/actions';
import { createComment } from '../../src/server/archive/comments';
import { publish as publishPhoto } from '../../src/server/archive/contributions';
import { getStore } from '../../src/server/db';
import { requestModel } from '../../src/server/entity-models';
import { publish as exhibit } from '../../src/server/harbor/gallery';
import { keepPublic, saveToIsland, updateCollection } from '../../src/server/island';
import { vote } from '../../src/server/naming';
import { illustration } from './illustration';
import { seed } from './seed';
import { flowerShop, ginkgo } from './story-models';

/** 另行加载可互动的故事，空库和最小接口用例不依赖这些数据。 */
async function story() {
  // 演示模型由本脚本在同一事务内填入，无需联网或启动真实建模服务。
  process.env.SNAPISLE_MODEL3D_WORKER = 'external';
  process.env.SNAPISLE_SUBJECT_CHECK = 'off';
  await seed();
  const store = getStore();
  const { db } = store;
  const grad = 'demo-keeper', lin = 'demo-lin', yu = 'demo-yu';
  const user = db.prepare(`INSERT INTO users (userId,nickname,avatarColor,createdAt) VALUES (?,?,?,?)
    ON CONFLICT(userId) DO NOTHING`);
  user.run(lin,'林晓','#317d75','2024-09-12T09:00:00.000Z');
  user.run(yu,'阿宇','#a95434','2025-02-16T09:00:00.000Z');
  const photo = await illustration('cafeNight');
  const { memory } = await saveToIsland(store,lin,{
    entityId: 'E20', intent: 'BRING_HOME', idempotencyKey: 'demo-cafe-evening',
    takenAt: '2026-11-21T10:30:00.000Z', location: { lat: 30.5367, lng: 114.3662, source: 'MANUAL_ZONE', zoneLabel:'街角花店旁' },
    originalImageDataUrl: `data:image/webp;base64,${photo.toString('base64')}`,
  });
  if (!db.prepare('SELECT 1 FROM contributions WHERE memoryId=?').get(memory.memoryId)) {
    await publishPhoto(store,lin,'E20',{ memoryId: memory.memoryId, caption:'门口加了一排小灯，晚上也开了。' });
  }
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM entityComments WHERE commentId=?').get('demo-cafe-lin')) return;
    vote(store,lin,'E20',{ newName:'花店隔壁' });
    vote(store,yu,'E20',{ newName:'晚自习二楼' });
    vote(store,grad,'E20',{ newName:'花窗咖啡馆' });
    createComment(store,grad,'E20',{body:'以前靠窗那张桌子底下有个插座，写论文的时候我天天坐那儿。'},'demo-cafe-grad');
    createComment(store,lin,'E20',{body:'插座还在！现在桌上还多了根充电线。'},'demo-cafe-lin');
    createComment(store,yu,'E19',{body:'今年比去年晚黄了十天。'},'demo-ginkgo-yu');
    createAction(store,grad,{entityId:'E20',kind:'WISH',title:'能帮我看看窗边的留言本吗？',
      description:'毕业那天我们在第一页画了这扇窗。要是本子还在，想看看封面。', coinAmount:0, idempotencyKey:'demo-window-book'});
    for (const [entityId,creator,model] of [['E20',lin,flowerShop()],['E19',grad,ginkgo()]] as const) {
      if (db.prepare('SELECT 1 FROM entityModels WHERE entityId=?').get(entityId)) continue;
      const job = requestModel(store,creator,entityId);
      db.prepare(`UPDATE entityModels SET status='READY',spec=? WHERE jobId=? AND status='PENDING'`)
        .run(JSON.stringify(model),job.jobId);
      exhibit(store,creator,entityId,true);
      for (const owner of [lin,grad]) {
        const { personalEntity } = keepPublic(store,owner,entityId);
        updateCollection(store,owner,personalEntity.personalEntityId,{onIsland:true});
      }
    }
  }).immediate();
  console.log('花窗咖啡馆：翻看今昔照片、逛岛和 3D 造型橱窗 → /e/E20');
}
story().catch(error => { console.error(error); process.exitCode = 1; });
