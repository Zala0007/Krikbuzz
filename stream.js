// Keep the public ball self-contained, with an optional full batting card for the UI.
export function packet(b, full = false) {
  if (full || b.type !== 'ball') return JSON.stringify(b)
  const { players, recent, ...score } = b.score
  return JSON.stringify({ ...b, score })
}

export function replayPage(db, cursor, limit = 100) {
  return db.sql
    .exec(
      'SELECT seq,data FROM balls WHERE seq>? ORDER BY seq LIMIT ?',
      cursor,
      limit,
    )
    .toArray()
}

// A pull yields between pages. New deliveries cannot change the response boundary.
export function history(db, since, end) {
  const encoder = new TextEncoder()
  let cursor = since,
    first = true
  return new ReadableStream({
    pull(controller) {
      const rows = replayPage(
        db,
        cursor,
        Math.min(100, Math.max(0, end - cursor)),
      )
      let text = first ? '{"balls":[' : ','
      first = false
      text += rows.map((r) => r.data).join(',')
      cursor = rows.at(-1)?.seq ?? end
      if (cursor >= end) text += ']}'
      controller.enqueue(encoder.encode(text))
      if (cursor >= end) controller.close()
    },
  })
}
