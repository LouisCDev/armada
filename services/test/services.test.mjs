import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/lib.mjs';
import { inventoryRoutes } from '../src/inventory.mjs';
import { memoryOrders, orderRoutes } from '../src/orders.mjs';
import { storefrontRoutes } from '../src/storefront.mjs';

async function listen(t, server) {
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}
const call = (urls) => async (service, path, init) => { const r = await fetch(urls[service] + path, init); return { status: r.status, body: await r.json() }; };

test('an order flows through all three services', async (t) => {
  const urls = {};
  urls.inventory = await listen(t, createService('inventory', inventoryRoutes({ anchor: 2 })));
  urls.orders = await listen(t, createService('orders', orderRoutes(memoryOrders(), (body) => call(urls)('inventory', '/reserve', { method: 'POST', body: JSON.stringify(body) }))));
  const front = await listen(t, createService('storefront', storefrontRoutes(call(urls))));
  const order = (quantity) => fetch(`${front}/api/orders`, { method: 'POST', body: JSON.stringify({ item: 'anchor', quantity }) });

  const first = await order(2);
  assert.equal(first.status, 201);
  const { id } = await first.json();
  assert.equal((await (await fetch(`${front}/api/orders/${id}`)).json()).status, 'accepted');
  assert.equal((await order(1)).status, 409);
  assert.equal((await order(99)).status, 400);
  assert.match(await (await fetch(`${urls.orders}/metrics`)).text(), /armada_orders_total 1/);
});

test('bad input and unknown paths are refused', async (t) => {
  const base = await listen(t, createService('inventory', inventoryRoutes()));
  assert.equal((await fetch(`${base}/reserve`, { method: 'POST', body: '{' })).status, 400);
  assert.equal((await fetch(`${base}/reserve`, { method: 'POST', body: JSON.stringify({ item: '__proto__', quantity: 1 }) })).status, 400);
  assert.equal((await fetch(`${base}/admin`)).status, 404);
});
