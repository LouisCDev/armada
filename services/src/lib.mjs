// Shared HTTP handling and Prometheus metrics for every service.
import { createServer } from 'node:http';

export function createService(name, routes, log = console.log) {
  const counts = new Map();
  let seconds = 0;
  let total = 0;
  const custom = new Map();
  const inc = (metric) => custom.set(metric, (custom.get(metric) ?? 0) + 1);

  const metricsText = () => [
    '# TYPE http_requests_total counter',
    ...[...counts].map(([k, v]) => `http_requests_total{service="${name}",${k}} ${v}`),
    '# TYPE http_request_duration_seconds summary',
    `http_request_duration_seconds_sum{service="${name}"} ${seconds}`,
    `http_request_duration_seconds_count{service="${name}"} ${total}`,
    ...[...custom].flatMap(([k, v]) => [`# TYPE ${k} counter`, `${k} ${v}`]),
  ].join('\n') + '\n';

  const server = createServer(async (req, res) => {
    const started = process.hrtime.bigint();
    const path = req.url.split('?')[0];
    const send = (status, body, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    let route = 'other';
    res.on('finish', () => {
      if (path === '/health' || path === '/metrics') return;
      const key = `method="${req.method}",route="${route}",status="${res.statusCode}"`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      seconds += Number(process.hrtime.bigint() - started) / 1e9;
      total += 1;
    });
    try {
      if (path === '/health') return send(200, { status: 'ok', service: name });
      if (path === '/metrics') return send(200, metricsText(), 'text/plain; version=0.0.4');
      for (const [method, pattern, handler] of routes) {
        const match = req.method === method && pattern.exec(path);
        if (!match) continue;
        route = pattern.source.replace(/[\\^$]/g, '');
        let body;
        if (method === 'POST') {
          let raw = '';
          for await (const chunk of req) {
            raw += chunk;
            if (raw.length > 4096) return send(413, { error: 'Too large' });
          }
          try { body = JSON.parse(raw || '{}'); } catch { return send(400, { error: 'Invalid JSON' }); }
        }
        const [status, result, type] = await handler({ params: match.slice(1), body, inc });
        return send(status, result, type);
      }
      return send(404, { error: 'Not found' });
    } catch (error) {
      log(JSON.stringify({ level: 'error', service: name, msg: error.message }));
      return send(502, { error: 'Upstream or internal error' });
    }
  });
  return server;
}
