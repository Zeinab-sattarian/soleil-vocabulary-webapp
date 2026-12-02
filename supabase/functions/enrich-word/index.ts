import { serve } from "https://deno.land/std@0.224.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" }
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  try {
    const auth = req.headers.get("Authorization") || ""
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } })
    const { data: { user }, error } = await supabase.auth.getUser()
    if (error || !user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } })
    const { word, existing = {} } = await req.json()
    if (typeof word !== "string" || !word.trim() || word.length > 100) throw new Error("Please provide one French word (maximum 100 characters).")
    const key = Deno.env.get("OPENAI_API_KEY")
    if (!key) throw new Error("OPENAI_API_KEY is not configured in Supabase secrets.")
    const schema = {
      type: "object", additionalProperties: false,
      properties: {
        kind:{type:"string"},translation:{type:"string"},definition:{type:"string"},sentence:{type:"string"},sentenceTranslation:{type:"string"},
        ipa:{type:"string"},gender:{type:"string"},article:{type:"string"},auxiliary:{type:"string"},isReflexive:{type:"boolean"},
        conjugation:{type:"object",additionalProperties:{type:"object",additionalProperties:{type:"string"}}}
      },
      required:["kind","translation","definition","sentence","sentenceTranslation","ipa","gender","article","auxiliary","isReflexive","conjugation"]
    }
    const prompt = `You are a careful French lexicographer helping an English-speaking learner. Enrich this French dictionary entry: "${word}". Existing user-provided fields: ${JSON.stringify(existing)}. Preserve user-entered content by returning sensible values, but do not contradict it. Output English translations and clear concise English definitions. Give a natural contemporary French example sentence plus its English translation. Provide standard IPA (include liaison only when relevant). For nouns provide grammatical gender and article; for other parts of speech leave those empty. If it is a verb, include complete standard conjugation for these tenses: Présent, Imparfait, Passé composé, Plus-que-parfait, Passé simple, Futur simple, Futur antérieur, Conditionnel présent, Conditionnel passé, Subjonctif présent, Subjonctif passé, Impératif, Infinitif, Participe présent, Participe passé, Gérondif. Use keys je, tu, il / elle / on, nous, vous, ils / elles for six-person tenses; imperative uses tu, nous, vous. For non-verbs, return an empty conjugation object. Do not invent forms: if uncertain, leave the form empty. Identify être/avoir auxiliary and reflexivity.`
    const response = await fetch("https://api.openai.com/v1/responses", {
      method:"POST", headers:{"Authorization":`Bearer ${key}`,"Content-Type":"application/json"},
      body:JSON.stringify({model:"gpt-4.1-mini",input:prompt,text:{format:{type:"json_schema",name:"french_dictionary_entry",strict:true,schema}}})
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error?.message || "AI provider request failed.")
    const output = result.output?.flatMap((x:any)=>x.content||[]).find((x:any)=>x.type==="output_text")?.text
    if (!output) throw new Error("The AI returned no structured entry.")
    return new Response(output, { headers:{...cors,"Content-Type":"application/json"} })
  } catch (e) {
    return new Response(JSON.stringify({error:e instanceof Error?e.message:"Unexpected error"}), {status:400,headers:{...cors,"Content-Type":"application/json"}})
  }
})
