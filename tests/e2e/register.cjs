const { randomUUID } = require('node:crypto');

/** 在隔离服务走真实注册流程；旧测试的后续 /session 调用只读取已登录账号。 */
module.exports = async function register(client) {
  const result = await client.post('/api/session/account', {
    data: { action: 'register', username: randomUUID().slice(0, 24), password: randomUUID() },
    failOnStatusCode: true,
  });
  return (await result.json()).user;
};
