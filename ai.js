export const model = '@cf/google/gemma-4-26b-a4b-it'
export const outputText = (output) =>
  output?.choices?.[0]?.message?.content || output?.response || ''
export async function infer(env, instruction, data) {
  if (!env.AI) return ''
  let timeout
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
      new Promise((resolve) => {
        timeout = setTimeout(resolve, 4500)
      }),
    ])
    if (!outputText(output)) console.warn('No AI response')
    return outputText(output).trim()
  } catch (e) {
    console.warn('Inference unavailable', e.message?.slice(0, 160))
    return ''
  } finally {
    clearTimeout(timeout)
  }
}
export async function commentary(env, b, cache) {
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
  const fresh = safe.test(lead)
    ? lead
    : options.find((o) =>
        lead.toLowerCase().includes(o.slice(0, -1).toLowerCase()),
      )
  if (fresh) cache?.set(result, fresh)
  const reaction = fresh || cache?.get(result)
  if (!reaction) return b.commentary
  b.reactionSource = fresh ? 'model' : 'cached'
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
import { matchAnswer } from './questions.js'
export function answer(env, question, score, deliveries = []) {
  return matchAnswer(question, score, deliveries, (prompt, data) =>
    infer(env, prompt, data),
  )
}
