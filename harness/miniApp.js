'use strict';
// STUB (do not edit). A tiny, dependency-free stand-in for the web framework: the same route API the route module uses
// (app.get/put/post/patch/delete(path, ...handlers), app.use(fn), req.query/params/headers/body/user, res.status/json/send/
// setHeader/getHeader, next()) plus `inject()` to call a route in-process without any network. Contract: contracts/webApp.md
function compile(path) {
  const keys = [];
  const re = new RegExp('^' + path.replace(/\/+$/, '').replace(/:([A-Za-z0-9_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  return { re, keys };
}
function createApp() {
  const stack = []; // { method|null, match|null, handlers }
  const add = method => (path, ...handlers) => { stack.push({ method, path, match: compile(path), handlers: handlers.flat() }); return app; };
  const app = {
    routes: () => stack.filter(l => l.method).map(l => `${l.method} ${l.path}`),
    use(fn) { stack.push({ method: null, path: null, match: null, handlers: [fn] }); return app; },
    get: add('GET'), put: add('PUT'), post: add('POST'), patch: add('PATCH'), delete: add('DELETE'),
    inject({ method = 'GET', url, headers = {}, body } = {}) {
      return new Promise(resolve => {
        const u = new URL(url, 'http://local.invalid');
        const query = {}; for (const [k, v] of u.searchParams) query[k] = v;
        const h = {}; for (const k of Object.keys(headers)) h[k.toLowerCase()] = headers[k];
        const req = { method: method.toUpperCase(), url, path: u.pathname, query, params: {}, headers: h, body: body === undefined ? {} : body };
        const outHeaders = {}; let done = false;
        const res = {
          statusCode: 200,
          status(c) { res.statusCode = c; return res; },
          setHeader(k, v) { outHeaders[k.toLowerCase()] = String(v); },
          getHeader(k) { return outHeaders[k.toLowerCase()]; },
          json(o) { if (!outHeaders['content-type']) outHeaders['content-type'] = 'application/json; charset=utf-8'; return res.end(JSON.stringify(o)); },
          send(s) { if (typeof s === 'object' && s !== null) return res.json(s); if (!outHeaders['content-type']) outHeaders['content-type'] = 'text/html; charset=utf-8'; return res.end(String(s)); },
          end(text) {
            if (done) return res; done = true;
            let json; try { json = JSON.parse(text); } catch (e) { json = undefined; }
            resolve({ status: res.statusCode, headers: outHeaders, text: text === undefined ? '' : String(text), json });
            return res;
          }
        };
        // flatten into one chain of (layer, handler) in registration order, the way the framework walks it
        let i = -1, j = 0, layer = null;
        const next = err => {
          if (done) return;
          if (err) { res.status(500).json({ error: String(err && err.message || err) }); return; }
          if (layer && j < layer.handlers.length) { const fn = layer.handlers[j++]; return run(fn); }
          for (i++; i < stack.length; i++) {
            const l = stack[i];
            if (l.method && l.method !== req.method) continue;
            if (l.match) { const m = req.path.match(l.match.re); if (!m) continue; req.params = {}; l.match.keys.forEach((k, n) => { req.params[k] = decodeURIComponent(m[n + 1]); }); }
            layer = l; j = 0; return next();
          }
          res.status(404).json({ error: 'Not found' });
        };
        const run = fn => { try { const r = fn(req, res, next); if (r && typeof r.catch === 'function') r.catch(e => next(e)); } catch (e) { next(e); } };
        next();
      });
    }
  };
  return app;
}
module.exports = { createApp };
