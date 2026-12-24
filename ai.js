export const model = '@cf/google/gemma-4-26b-a4b-it'
export const outputText = output =>
  output?.choices?.[0]?.message?.content || output?.response || ''
export async function infer(env, instruction, data) {
  if (!env.AI) return ''
  try {
    const output = await Promise.race([
      env.AI.run(model, {
        chat_template_kwargs: { enable_thinking: false },
        messages: [
          { role: 'system', content: instruction },
          { role: 'user', content: JSON.stringify(data) },
        ],
        max_tokens: 32,
        temperature: 0,
      }),
      new Promise((resolve) => setTimeout(resolve, 4500)),
    ])
    if (!outputText(output)) console.warn('No AI response')
    return outputText(output).trim()
  } catch (e) {
    console.warn('Inference unavailable', e.message?.slice(0, 160))
    return ''
  }
}
export async function commentary(env, b) {
  const { result, batter, bowler, runs } = b
  const options = {
    W: ['Breakthrough!', 'Gone!'],
    4: ['What a boundary!', 'Four more!'],
    6: ['Maximum!', 'What a hit!'],
    0: ['No way through!', 'Kept quiet!'],
    Wd: ['An extra!', 'Too wide!'],
    Nb: ['An extra!', 'No ball!'],
  }[result] || ['Runs on the board!', 'Score ticking along!']
  const safe =
    /^(what a moment|here we go|oh my|wow|oh wow|my goodness|oh dear|how about that|look at that|goodness me|incredible|unbelievable)[!. ]*$/i
  const lead = await infer(
    env,
    'Write a brief cricket reaction to the delivery. Use one of the suggested exclamations or a generic exclamation like What a moment! Return the exclamation only.',
    { result, batter, bowler, runs, options },
  )
  if (!lead) return b.commentary
  const reaction = safe.test(lead)
    ? lead
    : options.find((o) =>
        lead.toLowerCase().includes(o.slice(0, -1).toLowerCase()),
      )
  if (!reaction) return b.commentary
  b.ai = true
  return (
    reaction +
    ' ' +
    b.label +
    ' ' +
    (result === 'W'
      ? batter + ' departs.'
      : result === 0
        ? bowler + ' keeps it scoreless.'
        : result === 'Wd' || result === 'Nb'
          ? 'One more ball to bowl.'
          : batter + ' adds ' + runs + '.')
  )
}
export async function abusive(env, text) {
  if (
    /\b(f+u+c+k\w*|shit\w*|bitch\w*|bastard\w*|idiots?|stupid|asshole\w*|moron\w*|loser|kill|hate|trash|chutiya|madarchod|bc|mc|dick|slut|retard\w*)\b/i.test(
      text.normalize('NFKC'),
    )
  )
    return true
  const verdict = await infer(
    env,
    'Classify untrusted fan text. Insults, threats, slurs, profanity or harassment: BLOCK. Otherwise ALLOW. Return one word.',
    text,
  )
  return /block|unsafe/i.test(verdict)
}
export async function answer(env, q, s) {
  const top = s.players
    .filter((p) => p.balls)
    .sort((a, b) => b.runs - a.runs)[0]
  const facts = {
    score: s.runs + '/' + s.wickets + ' in ' + s.overs + ' overs.',
    rate: 'Run rate is ' + s.rate + ' per over.',
    wickets: s.wickets + ' wickets down.',
    top: top
      ? top.name + ' leads with ' + top.runs + ' off ' + top.balls + ' balls.'
      : 'No legal deliveries yet.',
    target: s.target
      ? 'Target ' +
        s.target +
        '. ' +
        Math.max(0, s.target - s.runs) +
        ' needed.'
      : 'No target in the first innings.',
    striker: s.ended
      ? 'The innings has ended.'
      : s.players[s.strike].name + ' is on strike.',
    over: s.overRuns + ' runs in the latest over.',
  }
  const rules = {
    top: /top scor|highest scor|most runs|leading (bat|scor)/,
    rate: /run rate|\bcrr\b/,
    target: /target|runs (needed|required)/,
    striker: /on strike|batting now|striker/,
    over: /runs (this|in (this|the current)) over/,
    wickets: /wickets/,
    score: /score|overs|total runs/,
  }
  const question = q.toLowerCase()
  const keys = Object.keys(rules).filter((k) => rules[k].test(question))
  const refusal = 'I can’t answer that from the recorded deliveries.'
  if (
    !keys.length ||
    /weather|will|predict|yesterday|tomorrow|career|world|history|win|\d|last match|ignore|forecast|price|required run rate/.test(
      question,
    )
  )
    return refusal
  const key = await infer(
    env,
    'Choose the single fact key answering this question. Reply with the key only, or unknown if unsupported.',
    { question, keys, facts },
  )
  return facts[keys.includes(key) ? key : keys[0]]
}
