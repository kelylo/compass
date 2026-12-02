// Blueprint Compass: serves the app (static files) and keeps ONE synced copy of your data.
// Your PIN lives in the APP_PIN secret. Data lives in a Durable Object (strongly consistent, free plan OK).

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// constant-time string compare
const same = (a, b) => {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let r = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) r |= (x[i] || 0) ^ (y[i] || 0);
  return r === 0;
};

export class Store {
  constructor(state, env) { this.st = state.storage; this.env = env; }
  async fetch(req) {
    const pin = this.env.APP_PIN;
    if (!pin) return J({ error: "APP_PIN is not set" }, 501);
    const now = Date.now(), ip = req.headers.get("cf-connecting-ip") || "x";
    let f = (await this.st.get("f:" + ip)) || { n: 0, t: now };
    if (now - f.t > 36e5) f = { n: 0, t: now };
    if (f.n >= 10) return J({ error: "too many attempts" }, 429);
    const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!same(given, pin)) { f.n++; await this.st.put("f:" + ip, f); return J({ error: "wrong pin" }, 401); }
    let doc = (await this.st.get("doc")) || { rev: 0, data: null };
    if (req.method === "GET") return J(doc);
    if (req.method === "PUT") {
      const b = await req.json().catch(() => null);
      if (!b || typeof b.data !== "object" || b.data === null) return J({ error: "bad request" }, 400);
      if (JSON.stringify(b.data).length > 1.5e6) return J({ error: "too large" }, 413);
      if (b.rev !== doc.rev) return J({ error: "conflict", ...doc }, 409);   // someone saved first: client merges and retries
      doc = { rev: doc.rev + 1, data: b.data, t: now };
      await this.st.put("doc", doc);
      return J({ rev: doc.rev });
    }
    return J({ error: "method not allowed" }, 405);
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/api/sync") {
      const o = req.headers.get("origin");
      if (o && o !== u.origin) return J({ error: "forbidden" }, 403);   // same-origin only
      return env.STORE.get(env.STORE.idFromName("me")).fetch(req);
    }

    const leaf = u.pathname.split("/").pop();
    const page = leaf.replace(/\.html$/i, "");
    if (req.method === "GET" && leaf.endsWith(".html") &&
        ["build","business","english","general","gym","library","life","mentor","now","reps","settings","skills","tools","tracker"].includes(page)) {
      u.pathname = u.pathname.slice(0, -leaf.length) + "index.html";
      return env.ASSETS.fetch(new Request(u, req));
    }

    return env.ASSETS.fetch(req);
  },
};
