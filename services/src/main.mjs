import { createService } from './lib.mjs';
import { inventoryRoutes } from './inventory.mjs';
import { awsOrders, memoryOrders, orderRoutes } from './orders.mjs';
import { storefrontRoutes } from './storefront.mjs';

const env = process.env;
const urls = { inventory: env.INVENTORY_URL ?? 'http://inventory:8080', orders: env.ORDERS_URL ?? 'http://orders:8080' };
const call = async (service, path, init) => {
  const r = await fetch(urls[service] + path, { ...init, signal: AbortSignal.timeout(3000), headers: { 'content-type': 'application/json' } });
  return { status: r.status, body: await r.json() };
};

const routes = {
  storefront: async () => storefrontRoutes(call),
  inventory: async () => inventoryRoutes(),
  orders: async () => orderRoutes(
    env.TABLE ? await awsOrders({ table: env.TABLE, queueUrl: env.QUEUE_URL }) : memoryOrders(),
    (request) => call('inventory', '/reserve', { method: 'POST', body: JSON.stringify(request) }),
  ),
};

if (!routes[env.SERVICE]) throw new Error('SERVICE must be storefront, orders or inventory');
const server = createService(env.SERVICE, await routes[env.SERVICE]());
server.listen(Number(env.PORT ?? 8080));
process.once('SIGTERM', () => setTimeout(() => { server.close(() => process.exit(0)); server.closeIdleConnections(); }, 5000));
