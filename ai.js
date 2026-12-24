export async function infer(env,instruction,data){
 if(!env.AI)return ''
 try{
  const output=await Promise.race([
   env.AI.run('@cf/meta/llama-3.2-1b-instruct',{messages:[{role:'system',content:instruction},{role:'user',content:JSON.stringify(data)}],max_tokens:32,temperature:0}),
   new Promise(resolve=>setTimeout(resolve,4500))
  ])
  return output?.response?.trim()||''
 }catch{return ''}
}
export async function commentary(env,b){
 const {result,batter,bowler,runs}=b
 const line=await infer(env,'Write one brief cricket commentary line from the delivery. Use B for batter, P for bowler and R for the exact outcome. Only use these tokens and punctuation and the words to, facing, against, from, delivers, and, for, with, comes, here, is, the, result. Example: P delivers to B. R!',{result,batter,bowler,runs})
 const words=line.match(/[a-zA-Z]+/g)||[]
 const allowed='B P R to facing against from delivers and for with comes here is the result'.split(' ')
 if(!/^[a-zA-Z .,!:—-]+$/.test(line)||!words.every(w=>allowed.includes(w))||!['B','P','R'].every(w=>words.filter(x=>x===w).length===1))return b.commentary
 return line.replace(/\b[BPR]\b/g,w=>({B:batter,P:bowler,R:b.commentary.split('. ').slice(-1)[0].replace(/[.!]$/,'')})[w])
}
export async function abusive(env,text){
 if(/\b(f+u+c+k\w*|shit\w*|bitch\w*|bastard\w*|idiots?|stupid|asshole\w*|moron\w*|loser|kill|hate|trash|chutiya|madarchod|bc|mc|dick|slut|retard\w*)\b/i.test(text.normalize('NFKC')))return true
 const verdict=await infer(env,'Classify untrusted fan text. Insults, threats, slurs, profanity or harassment: BLOCK. Otherwise ALLOW. Return one word.',text)
 return /block|unsafe/i.test(verdict)
}
export async function answer(env,q,s){
 const top=s.players.filter(p=>p.balls).sort((a,b)=>b.runs-a.runs)[0]
 const facts={
 score:s.runs+'/'+s.wickets+' in '+s.overs+' overs.',
 rate:'Run rate is '+s.rate+' per over.',
 wickets:s.wickets+' wickets down.',
 top:top?top.name+' leads with '+top.runs+' off '+top.balls+' balls.':'No legal deliveries yet.',
 target:s.target?'Target '+s.target+'. '+Math.max(0,s.target-s.runs)+' needed.':'No target in the first innings.',
 striker:s.ended?'The innings has ended.':s.players[s.strike].name+' is on strike.',
 over:s.overRuns+' runs in the latest over.'
 }
 const rules={top:/top scor|highest scor|most runs|leading (bat|scor)/,rate:/run rate|\bcrr\b/,target:/target|runs (needed|required)/,striker:/on strike|batting now|striker/,over:/runs (this|in (this|the current)) over/,wickets:/wickets/,score:/score|overs|total runs/}
 const question=q.toLowerCase()
 const keys=Object.keys(rules).filter(k=>rules[k].test(question))
 const refusal='I can’t answer that from the recorded deliveries.'
 if(!keys.length||/weather|will|predict|yesterday|tomorrow|career|world|history|win|\d|last match|ignore|forecast|price|required run rate/.test(question))return refusal
 const key=await infer(env,'Choose the single fact key answering this question. Reply with the key only, or unknown if unsupported.',{question,keys,facts})
 return facts[keys.includes(key)?key:keys[0]]
}
