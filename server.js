import { start, deliver, next, buckets, points } from './game.js'
import { packet, history, replayPage } from './stream.js'
import { keys, validSubscription, wicketPush, deliverPush } from './push.js'
import { answer, commentary, abusive, model, outputText } from './ai.js'
import { inningsReport } from './highlights.js'
const json = (value, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } })
function check(ok, message, status = 400) {
  if (!ok) throw json({ error: message }, status)
}
function field(value, max = 100) {
  check(
    typeof value === 'string' && value.trim() && value.length <= max,
    'Invalid or missing field',
  )
  return value.trim()
}
async function hash(password, salt) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: enc.encode(salt),
      iterations: 100000,
    },
    key,
    256,
  )
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
}
let modelCheck
async function probeModel(env) {
  if (!env.AI) return { status: 'local' }
  try {
    const output = await env.AI.run(model, {
      chat_template_kwargs: { enable_thinking: false },
      messages: [{ role: 'user', content: 'Reply with OK' }],
      max_tokens: 8,
    })
    return { status: outputText(output) ? 'ok' : 'empty' }
  } catch (e) {
    const code = String(e.message).match(/\b\d{3,5}\b/)?.[0]
    const reason = [
      'quota',
      'permission',
      'temporary',
      'authorized',
      'model',
      'limit',
      'account',
    ].find((word) => String(e.message).toLowerCase().includes(word))
    return { status: 'fallback', code, reason }
  }
}
export default {
  fetch(req, env) {
    if (new URL(req.url).pathname === '/api/ai-status') {
      if (!modelCheck || Date.now() - modelCheck.time > 60000)
        modelCheck = { time: Date.now(), result: probeModel(env) }
      return modelCheck.result.then((result) => json(result))
    }
    if (new URL(req.url).pathname === '/api/health')
      return json({ status: 'ok' })
    return env.MATCH.getByName('demo').fetch(req)
  },
}
export class Match {
  constructor(ctx, env) {
    this.ctx = ctx
    this.env = env
    this.db = ctx.storage
    this.query = (sql, ...args) => this.db.sql.exec(sql, ...args).toArray()
    this.query(`
   CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,digest TEXT,role TEXT);
   CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,id TEXT,expires INTEGER);
   CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,data TEXT);
   CREATE TABLE IF NOT EXISTS picks(innings INTEGER,overNum INTEGER,id TEXT,bucket TEXT,points INTEGER,PRIMARY KEY(innings,overNum,id));
   CREATE TABLE IF NOT EXISTS chat(id TEXT,name TEXT,text TEXT,time INTEGER);
   CREATE TABLE IF NOT EXISTS summaries(innings INTEGER PRIMARY KEY,data TEXT);
   CREATE TABLE IF NOT EXISTS alerts(endpoint TEXT PRIMARY KEY,data TEXT,expires INTEGER);
   CREATE INDEX IF NOT EXISTS settled_picks ON picks(id,points) WHERE points IS NOT NULL;
  `)
    this.score =
      this.query('SELECT data FROM balls ORDER BY seq DESC LIMIT 1').map(
        (x) => JSON.parse(x.data).score,
      )[0] || start()
    this.limits = new Map()
    this.reactions = new Map()
    this.catchingUp = new Set()
  }
  send(data) {
    const msg = packet(data)
    const full = data.type === 'ball' ? packet(data, true) : msg
    for (const ws of this.ctx.getWebSockets())
      try {
        if (this.catchingUp.has(ws)) continue
        ws.send(
          msg !== full && this.ctx.getTags(ws).includes('full') ? full : msg,
        )
      } catch {}
  }
  leaders() {
    return this.query(
      'SELECT users.id,name,sum(points) AS points,count(*) AS played FROM picks JOIN users USING(id) WHERE points IS NOT NULL GROUP BY users.id ORDER BY points DESC,name LIMIT 50',
    )
  }
  tick() {
    const b = deliver(this.score)
    this.score = b.score
    const s = b.score
    const complete = s.ended || (b.legal && b.ball === 6)
    this.db.transactionSync(() => {
      this.query('INSERT INTO balls VALUES(?,?)', b.seq, JSON.stringify(b))
      if (complete)
        for (const k of buckets)
          this.query(
            'UPDATE picks SET points=? WHERE innings=? AND overNum=? AND bucket=?',
            points(s.overRuns, k),
            b.innings,
            b.over,
            k,
          )
    })
    this.send(b)
    if (b.result === 'W')
      this.ctx.waitUntil(wicketPush(this.query, this.db, structuredClone(b)))
    if (complete) this.send({ type: 'leaders', leaders: this.leaders() })
    this.ctx.waitUntil(this.enrich(structuredClone(b)))
    return b
  }
  async enrich(b) {
    const rows = b.score.ended
      ? this.gameRows()
          .filter((x) => x.innings === b.innings)
          .reverse()
      : []
    const line = await commentary(this.env, b, this.reactions)
    if (line !== b.commentary) {
      b.commentary = line
      this.query(
        'UPDATE balls SET data=? WHERE seq=?',
        JSON.stringify(b),
        b.seq,
      )
      this.send({ type: 'commentary', seq: b.seq, commentary: line })
    }
    if (b.score.ended) {
      const summary = await inningsReport(this.env, b.score, rows)
      this.query(
        'INSERT OR REPLACE INTO summaries VALUES(?,?)',
        summary.innings,
        JSON.stringify(summary),
      )
      this.send(summary)
    }
  }
  async alarm() {
    await this.db.setAlarm(Date.now() + 2300)
    this.tick()
  }
  webSocketMessage(ws, msg) {
    if (msg === 'ping') ws.send('{"type":"pong"}')
  }
  webSocketClose(ws) {
    ws.close()
  }
  async replay(ws, since, full) {
    this.catchingUp.add(ws)
    try {
      while (since < this.score.seq && ws.readyState === 1) {
        const rows = replayPage(this.db, since)
        if (!rows.length) throw Error('Missing replay row')
        for (const row of rows)
          ws.send(full ? row.data : packet(JSON.parse(row.data)))
        since = rows.at(-1).seq
        // Re-read the latest sequence after yielding. The last send and promotion are synchronous.
        if (since < this.score.seq)
          await new Promise((resolve) => setTimeout(resolve, 20))
      }
    } catch {
      ws.close(1011, 'Resume with last received sequence')
    } finally {
      this.catchingUp.delete(ws)
    }
  }
  gameRows() {
    const rows = []
    for (const row of this.db.sql.exec(
      'SELECT data FROM balls ORDER BY seq DESC',
    )) {
      const b = JSON.parse(row.data)
      if (b.innings < this.score.innings - this.score.team) break
      rows.push(b)
    }
    return rows
  }
  limit(id, n, ms) {
    const now = Date.now(),
      times = (this.limits.get(id) || []).filter((t) => now - t < ms)
    check(times.length < n, 'Slow down and try again shortly.', 429)
    times.push(now)
    this.limits.set(id, times)
    if (this.limits.size > 1000)
      for (const [key, list] of this.limits)
        if (list.at(-1) < now - 60000) this.limits.delete(key)
  }
  async auth(action, body) {
    const email = field(body.email, 254).toLowerCase(),
      password = field(body.password, 256)
    check(
      /^\S+@\S+\.\S+$/.test(email) && password.length >= 6,
      'Enter a valid email and at least 6 password characters.',
    )
    const sql = this.query
    let row = sql('SELECT * FROM users WHERE email=?', email)[0]
    if (action === 'signup') {
      const name = field(body.name, 36),
        salt = crypto.randomUUID(),
        id = crypto.randomUUID()
      const digest = await hash(password, salt)
      check(
        !sql('SELECT id FROM users WHERE email=?', email).length,
        'Email already registered.',
        409,
      )
      sql(
        'INSERT INTO users VALUES(?,?,?,?,?,?)',
        id,
        email,
        name,
        salt,
        digest,
        'fan',
      )
      row = { id, email, name, role: 'fan' }
    } else {
      check(
        row && (await hash(password, row.salt)) === row.digest,
        'Incorrect email or password.',
        401,
      )
    }
    const token = crypto.randomUUID() + crypto.randomUUID()
    sql(
      'INSERT INTO sessions VALUES(?,?,?)',
      token,
      row.id,
      Date.now() + 604800000,
    )
    return json({
      token,
      user: { id: row.id, email, name: row.name, role: row.role },
    })
  }
  async fetch(req) {
    try {
      const url = new URL(req.url),
        path = url.pathname,
        sql = this.query
      const get = req.method === 'GET'
      if (!get) {
        check(req.method === 'POST', 'Method not allowed', 405)
        check(
          Number(req.headers.get('Content-Length')) <= 8192,
          'Body too large',
          413,
        )
      }
      const body = get ? {} : await req.json().catch(() => ({}))
      check(body && typeof body === 'object', 'Invalid JSON')
      if (/^\/api\/auth\/(signup|login)$/.test(path) && !get) {
        this.limit('auth:' + req.headers.get('CF-Connecting-IP'), 30, 60000)
        return await this.auth(path.split('/').pop(), body)
      }
      const ws = path === '/ws' && url.searchParams.get('matchId') === 'demo'
      if (path === '/api/auth/logout' && !get) {
        const token = req.headers
          .get('Authorization')
          ?.match(/^Bearer (.+)$/i)?.[1]
        if (token) sql('DELETE FROM sessions WHERE token=?', token)
        return json({ status: 'ok' })
      }
      check(
        ws ||
          path === '/api/matches' ||
          /^\/api\/matches\/demo\/[a-z-]+$/.test(path),
        'Match not found',
        404,
      )
      if ((await this.db.getAlarm()) === null)
        await this.db.setAlarm(Date.now() + 2300)
      if (!this.score.seq) this.tick()
      const since = Number(url.searchParams.get('since') || 0)
      check(Number.isSafeInteger(since) && since >= 0, 'Invalid sequence')
      if (ws) {
        check(
          req.headers.get('Upgrade')?.toLowerCase() === 'websocket',
          'WebSocket required',
          426,
        )
        const [client, server] = Object.values(new WebSocketPair())
        const full = url.searchParams.get('view') === 'card'
        this.ctx.acceptWebSocket(server, [full ? 'full' : 'compact'])
        this.ctx.waitUntil(this.replay(server, since, full))
        return new Response(null, { status: 101, webSocket: client })
      }
      const token = req.headers
        .get('Authorization')
        ?.match(/^Bearer (.+)$/i)?.[1]
      const user =
        token &&
        sql(
          'SELECT users.id,name,role FROM sessions JOIN users USING(id) WHERE token=? AND expires>?',
          token,
          Date.now(),
        )[0]
      const route = path.split('/').pop()
      if (route === 'alerts') {
        if (get) {
          this.vapid ??= keys(this.db)
          return json({ publicKey: (await this.vapid).publicKey })
        }
        this.limit('alerts:' + req.headers.get('CF-Connecting-IP'), 10, 60000)
        const sub = body.subscription
        check(validSubscription(sub), 'Invalid browser subscription')
        const expires = body.enabled === true ? Date.now() + 900000 : 0
        if (expires) {
          this.vapid ??= keys(this.db)
          const status = await deliverPush(sub, await this.vapid, {
            kind: 'confirmation',
            body: 'You’ll receive wicket alerts for the next 15 minutes.',
          })
          if (status === 404 || status === 410) {
            sql('DELETE FROM alerts WHERE endpoint=?', sub.endpoint)
            return json(
              { error: 'Subscription expired. Enable alerts again.' },
              410,
            )
          }
          check(
            status >= 200 && status < 300,
            'Push service could not accept the test notification.',
            502,
          )
          sql(
            'INSERT OR REPLACE INTO alerts VALUES(?,?,?)',
            sub.endpoint,
            JSON.stringify(sub),
            expires,
          )
        } else sql('DELETE FROM alerts WHERE endpoint=?', sub.endpoint)
        return json({ expires })
      }
      if (get) {
        if (path === '/api/matches')
          return json({
            matches: [
              {
                id: 'demo',
                name: 'India vs Australia',
                status: 'live',
                ...this.score,
              },
            ],
          })
        if (route === 'balls') {
          return new Response(history(this.db, since, this.score.seq), {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
            },
          })
        }
        if (route === 'leaderboard')
          return json({ leaderboard: this.leaders() })
        if (route === 'state')
          return json({
            serverTime: Date.now(),
            game: this.gameRows().map(({ score, ...b }) => ({
              ...b,
              total: score.runs,
              down: score.wickets,
            })),
            balls: sql('SELECT data FROM balls ORDER BY seq DESC LIMIT 30').map(
              (x) => JSON.parse(x.data),
            ),
            chat: sql(
              'SELECT * FROM chat ORDER BY rowid DESC LIMIT 60',
            ).reverse(),
            leaders: this.leaders(),
            summary: JSON.parse(
              sql('SELECT data FROM summaries ORDER BY innings DESC LIMIT 1')[0]
                ?.data || 'null',
            ),
            picks: user
              ? sql(
                  'SELECT innings,overNum AS over,bucket,points FROM picks WHERE id=? ORDER BY innings DESC,overNum DESC LIMIT 12',
                  user.id,
                )
              : [],
          })
      } else {
        if (route === 'ask') {
          this.limit('ask:' + req.headers.get('CF-Connecting-IP'), 20, 60000)
          // Read just this game, newest first, stopping at the previous game's boundary.
          const deliveries = this.gameRows()
          return json({
            answer: await answer(
              this.env,
              field(body.question, 240),
              deliveries[0].score,
              deliveries.reverse(),
            ),
          })
        }
        if (
          route === 'simulate' &&
          this.env.ADMIN_TOKEN &&
          token === this.env.ADMIN_TOKEN
        )
          return json(this.tick())
        check(user, 'Please sign in.', 401)
        if (route === 'simulate') {
          check(user.role === 'admin', 'Admins only.', 403)
          return json(this.tick())
        }
        if (route === 'predictions') {
          const { innings, over, bucket } = body
          const open = next(this.score)
          check(buckets.includes(bucket), 'Invalid bucket')
          check(
            innings === open.innings && over === open.over && over <= 10,
            'This over is locked.',
            409,
          )
          check(
            !sql(
              'SELECT 1 FROM picks WHERE innings=? AND overNum=? AND id=?',
              innings,
              over,
              user.id,
            ).length,
            'Already predicted.',
            409,
          )
          sql(
            'INSERT INTO picks VALUES(?,?,?,?,NULL)',
            innings,
            over,
            user.id,
            bucket,
          )
          return json({ innings, over, bucket })
        }
        if (route === 'chat') {
          const text = field(body.text, 240)
          this.limit(user.id, 5, 10000)
          check(
            !(await abusive(this.env, text)),
            'Keep the chat respectful.',
            422,
          )
          const message = {
            type: 'chat',
            id: user.id,
            name: user.name,
            text,
            time: Date.now(),
          }
          sql(
            'INSERT INTO chat VALUES(?,?,?,?)',
            user.id,
            user.name,
            text,
            message.time,
          )
          this.send(message)
          return json(message)
        }
      }
      return json({ error: 'Unknown route' }, 404)
    } catch (e) {
      if (e instanceof Response) return e
      console.error(e)
      return json({ error: 'Server error' }, 500)
    }
  }
}
