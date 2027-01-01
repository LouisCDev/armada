// The only public service. It serves the page and passes API calls inwards.
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Armada supply</title>
<body style="font:16px/1.6 system-ui;max-width:34rem;margin:3rem auto;padding:0 1rem"><h1>Armada supply</h1>
<form id="f"><select name="item"><option>anchor</option><option>compass</option><option>sextant</option></select>
<input name="quantity" type="number" min="1" max="10" value="1"><button>Order</button></form><pre id="out"></pre>
<script src="/app.js"></script>`;
const script = `document.getElementById('f').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target);
const r = await fetch('/api/orders', { method: 'POST', body: JSON.stringify({ item: f.get('item'), quantity: Number(f.get('quantity')) }) });
document.getElementById('out').textContent = JSON.stringify(await r.json(), null, 2); };`;

export function storefrontRoutes(call) {
  const forward = async (service, path, init) => { const r = await call(service, path, init); return [r.status, r.body]; };
  return [
    ['GET', /^\/$/, async () => [200, page, 'text/html; charset=utf-8']],
    ['GET', /^\/app\.js$/, async () => [200, script, 'text/javascript']],
    ['GET', /^\/api\/stock$/, async () => forward('inventory', '/stock')],
    ['POST', /^\/api\/orders$/, async ({ body }) => forward('orders', '/orders', { method: 'POST', body: JSON.stringify(body) })],
    ['GET', /^\/api\/orders\/([0-9a-f-]{36})$/, async ({ params }) => forward('orders', `/orders/${params[0]}`)],
  ];
}
