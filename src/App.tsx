import { useEffect, useMemo, useState } from 'react'
import { BookOpen, Brain, Plus, Search, Sparkles, Sun, Volume2, ChevronLeft, ChevronRight, Check, X, Trash2, Pencil, Download, Cloud, BookMarked, Layers, Settings, Menu } from 'lucide-react'
import { createClient, SupabaseClient } from '@supabase/supabase-js'

type Mood = 'learned' | 'practice'
type Conjugation = Record<string, Record<string, string>>
type Word = {
  id: string; term: string; kind: string; translation: string; definition: string; sentence: string
  sentenceTranslation: string; ipa: string; gender: string; article: string; notes: string
  conjugation: Conjugation; auxiliary: string; isReflexive: boolean; deck: Mood
  createdAt: string; dueAt: string; lastReviewed?: string
}
const STORAGE='soleil-vocab-words-v1'
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const supabase: SupabaseClient | null = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null

const tenses = ['Présent','Imparfait','Passé composé','Plus-que-parfait','Passé simple','Futur simple','Futur antérieur','Conditionnel présent','Conditionnel passé','Subjonctif présent','Subjonctif passé','Impératif','Infinitif','Participe présent','Participe passé','Gérondif']
const pronouns = ['je','tu','il / elle / on','nous','vous','ils / elles']
const emptyWord = (): Omit<Word,'id'|'createdAt'|'dueAt'> => ({term:'',kind:'',translation:'',definition:'',sentence:'',sentenceTranslation:'',ipa:'',gender:'',article:'',notes:'',conjugation:{},auxiliary:'',isReflexive:false,deck:'practice'})

function loadWords(): Word[] {
  try { return JSON.parse(localStorage.getItem(STORAGE) || '[]') as Word[] } catch { return [] }
}
function exportWords(words: Word[]) {
  const blob = new Blob([JSON.stringify(words,null,2)], {type:'application/json'})
  const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='soleil-vocabulary-backup.json'; a.click(); URL.revokeObjectURL(url)
}
function App() {
  const [words,setWords]=useState<Word[]>(loadWords)
  const [page,setPage]=useState<'home'|'dictionary'|'add'|'review'|'settings'>('home')
  const [query,setQuery]=useState('')
  const [deck,setDeck]=useState<Mood>('practice')
  const [editing,setEditing]=useState<string|null>(null)
  const [draft,setDraft]=useState(emptyWord())
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [cardIndex,setCardIndex]=useState(0)
  const [flipped,setFlipped]=useState(false)
  const [showConjugation,setShowConjugation]=useState(false)
  const [syncReady,setSyncReady]=useState(false)

  useEffect(()=>{ localStorage.setItem(STORAGE,JSON.stringify(words)) },[words])
  useEffect(()=>{ if(!supabase) return; let active=true; (async()=>{ const {data:{user}}=await supabase.auth.getUser(); if(!user){setSyncReady(true);return} const {data,error}=await supabase.from('words').select('data'); if(!error&&data&&active&&data.length){setWords(data.map(x=>x.data as Word))} if(active)setSyncReady(true) })(); return()=>{active=false} },[])
  const counts=useMemo(()=>({learned:words.filter(w=>w.deck==='learned').length,practice:words.filter(w=>w.deck==='practice').length}),[words])
  const filtered=useMemo(()=>words.filter(w=>(w.term+' '+w.translation+' '+w.definition).toLowerCase().includes(query.toLowerCase())),[words,query])
  const reviewWords=useMemo(()=>words.filter(w=>w.deck===deck),[words,deck])
  const current=reviewWords.length?reviewWords[cardIndex%reviewWords.length]:null

  function startAdd(){setEditing(null);setDraft(emptyWord());setPage('add')}
  function editWord(w:Word){setEditing(w.id);setDraft({...w});setPage('add')}
  async function requestAI(source: typeof draft) {
    if(!supabase) throw new Error('Configure Supabase to enable AI enrichment. Your word can still be saved locally.')
    const {data:{session}}=await supabase.auth.getSession()
    if(!session) throw new Error('Sign in to your Soleil account first to use AI enrichment.')
    const res=await fetch(`${supabaseUrl}/functions/v1/enrich-word`,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${session.access_token}`,'apikey':supabaseKey!},body:JSON.stringify({word:source.term,existing:source})})
    if(!res.ok) throw new Error((await res.text())||'AI enrichment failed.')
    return await res.json()
  }
  async function enrich() {
    if(!draft.term.trim()){setNotice('Enter a French word first.');return}
    setBusy(true);setNotice('')
    try {
      const result=await requestAI(draft)
      setDraft(d=>({...d,...result,term:d.term,notes:d.notes,deck:d.deck}))
      setNotice('Missing fields filled. Review the suggestions before saving.')
    } catch(e) {setNotice(e instanceof Error?e.message:'Could not enrich this word.')}
    finally{setBusy(false)}
  }
  async function saveWord() {
    if(!draft.term.trim()){setNotice('Please enter a word.');return}
    let finalDraft={...draft}
    const needsAI=!finalDraft.translation||!finalDraft.definition||!finalDraft.sentence||!finalDraft.ipa||(finalDraft.kind==='verb'&&!Object.keys(finalDraft.conjugation||{}).length)||(finalDraft.kind==='noun'&&!finalDraft.gender)
    if(needsAI && supabase){setBusy(true);try{const result=await requestAI(finalDraft);finalDraft={...finalDraft,...result,term:finalDraft.term,notes:finalDraft.notes,deck:finalDraft.deck};setDraft(finalDraft)}catch(e){setNotice((e instanceof Error?e.message:'AI completion failed.')+' You can still save the word and complete it later.')}finally{setBusy(false)}}
    const now=new Date().toISOString()
    const saved:Word={...finalDraft,id:editing||crypto.randomUUID(),createdAt:editing?(words.find(w=>w.id===editing)?.createdAt||now):now,dueAt:now}
    setWords(old=>editing?old.map(w=>w.id===editing?saved:w):[saved,...old])
    if(supabase){const {data:{user}}=await supabase.auth.getUser(); if(user){await supabase.from('words').upsert({id:saved.id,user_id:user.id,data:saved})}}
    setPage('dictionary')
  }
  function moveCard(mood:Mood){if(!current)return;setWords(old=>old.map(w=>w.id===current.id?{...w,deck:mood,lastReviewed:new Date().toISOString(),dueAt:new Date(Date.now()+(mood==='learned'?3:0)*86400000).toISOString()}:w));setFlipped(false);setCardIndex(i=>i+1)}
  function removeWord(id:string){if(!confirm('Delete this word permanently?'))return;setWords(old=>old.filter(w=>w.id!==id));if(supabase)supabase.from('words').delete().eq('id',id)}
  async function signIn(){if(!supabase){setNotice('Add your Supabase project URL and anon key to .env to enable sync.');return}const email=prompt('Enter your email for a sign-in link');if(!email)return;const {error}=await supabase.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin}});setNotice(error?.message||'Check your email for your sign-in link.')}
  const setField=(key:keyof typeof draft,value:any)=>setDraft(d=>({...d,[key]:value}))
  const nav=[{id:'home',label:'Home',icon:Sun},{id:'dictionary',label:'My words',icon:BookOpen},{id:'review',label:'Flashcards',icon:Layers},{id:'settings',label:'Settings',icon:Settings}] as const

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Sun size={23}/></div><div><b>soleil</b><small>MON CARNET DE MOTS</small></div></div>
      <div className="side-label">YOUR SPACE</div>
      {nav.map(n=><button key={n.id} className={`nav-item ${page===n.id?'active':''}`} onClick={()=>setPage(n.id)}><n.icon size={18}/>{n.label}{n.id==='review'&&<span className="nav-count">{counts.practice}</span>}</button>)}
      <div className="sidebar-bottom"><div className="sun-card"><div className="sun-orb">☀</div><b>Petit à petit...</b><p>Every new word brings you closer to fluency.</p></div><div className="sync-label"><span className={`dot ${supabase?'green':''}`}></span>{supabase?'Cloud sync available':'Saved on this device'}</div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="mobile-brand"><Sun size={20}/> soleil</div><div className="breadcrumb">MY FRENCH NOTEBOOK <span>/</span> {page.toUpperCase()}</div><button className="avatar" onClick={()=>setPage('settings')}>Z</button></header>
      {page==='home'&&<section className="content">
        <div className="hero"><div><div className="eyebrow">MON PETIT UNIVERS FRANÇAIS</div><h1>Bonjour, <em>word lover.</em></h1><p>Your personal space to collect, understand and remember French.</p><button className="primary" onClick={startAdd}><Plus size={17}/> Add a new word</button></div><div className="hero-art"><div className="sun-large"></div><div className="hill hill-one"></div><div className="hill hill-two"></div><span className="sparkle s1">✦</span><span className="sparkle s2">✧</span></div></div>
        <div className="stats-grid"><Stat icon={<BookOpen/>} label="Total vocabulary" value={words.length} sub="Words in your notebook"/><Stat icon={<Check/>} label="Learned" value={counts.learned} sub="Ready to maintain"/><Stat icon={<Brain/>} label="Extra practice" value={counts.practice} sub="Keep working on these"/></div>
        <div className="section-heading"><div><div className="eyebrow">YOUR DAILY RITUAL</div><h2>Ready for a little revision?</h2></div><button className="text-button" onClick={()=>setPage('review')}>Open flashcards <ChevronRight size={16}/></button></div>
        <div className="review-banner"><div className="review-icon"><Layers size={23}/></div><div className="review-copy"><b>Your vocabulary is waiting</b><p>{words.length?`${counts.practice} words in extra practice · ${counts.learned} learned`:'Add your first word to start building your decks.'}</p></div><button className="secondary" onClick={()=>setPage('review')}>Start reviewing <ChevronRight size={16}/></button></div>
        <div className="section-heading recent-heading"><div><div className="eyebrow">FRESHLY COLLECTED</div><h2>Recently added</h2></div><button className="text-button" onClick={()=>setPage('dictionary')}>See all <ChevronRight size={16}/></button></div>
        {words.length?<div className="word-list">{words.slice(0,4).map(w=><WordRow key={w.id} word={w} onEdit={()=>editWord(w)}/>)}</div>:<div className="empty-state"><div className="empty-icon">✿</div><b>Your notebook is a blank page.</b><p>Add a French word you recently discovered.</p><button className="secondary" onClick={startAdd}><Plus size={16}/> Add your first word</button></div>}
      </section>}
      {page==='dictionary'&&<section className="content">
        <div className="page-intro"><div className="eyebrow">YOUR COLLECTION</div><h1>My <em>dictionary.</em></h1><p>Every word you've decided to keep.</p></div>
        <div className="search-bar"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search in French or English..."/><button className="primary small" onClick={startAdd}><Plus size={16}/> Add word</button></div>
        <div className="dictionary-meta">{filtered.length} {filtered.length===1?'word':'words'} <span>·</span> {counts.learned} learned <span>·</span> {counts.practice} to practise</div>
        {filtered.length?<div className="word-list">{filtered.map(w=><WordRow key={w.id} word={w} onEdit={()=>editWord(w)} onDelete={()=>removeWord(w.id)} onOpen={()=>{setDraft({...w});setShowConjugation(true)}}/>)}</div>:<div className="empty-state"><div className="empty-icon">⌕</div><b>No words found</b><p>Try another search, or add a new word.</p></div>}
        {showConjugation&&draft.term&&<div className="modal-backdrop" onClick={()=>setShowConjugation(false)}><div className="modal conjugation-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowConjugation(false)}><X/></button><div className="eyebrow">VERB REFERENCE</div><h2>{draft.term}</h2><p>{draft.translation}</p>{draft.auxiliary&&<span className="tag">Auxiliary: {draft.auxiliary}</span>}{tenses.map(t=>draft.conjugation[t]&&<div className="tense-block" key={t}><b>{t}</b><div className="conj-grid">{pronouns.map(p=><div key={p}><small>{p}</small><span>{draft.conjugation[t][p]||'—'}</span></div>)}</div></div>)}</div></div>}
      </section>}
      {page==='add'&&<section className="content form-content">
        <button className="back-link" onClick={()=>setPage('dictionary')}><ChevronLeft size={16}/> Back to dictionary</button><div className="page-intro"><div className="eyebrow">{editing?'EDIT YOUR ENTRY':'GROW YOUR VOCABULARY'}</div><h1>{editing?'Refine your':'A new'} <em>word.</em></h1><p>Write what you know. Soleil can complete the rest.</p></div>
        <div className="form-card"><div className="form-section"><label>French word <span>*</span></label><input className="big-input" value={draft.term} onChange={e=>setField('term',e.target.value)} placeholder="e.g. s'épanouir"/><div className="hint">Enter a word in its dictionary form (infinitive for verbs).</div></div>
          <div className="form-two"><div className="form-section"><label>Word type</label><select value={draft.kind} onChange={e=>setField('kind',e.target.value)}><option value="">Let AI detect it</option>{['verb','noun','adjective','adverb','expression','pronoun','preposition','other'].map(x=><option key={x} value={x}>{x[0].toUpperCase()+x.slice(1)}</option>)}</select></div><div className="form-section"><label>Translation</label><input value={draft.translation} onChange={e=>setField('translation',e.target.value)} placeholder="English meaning"/></div></div>
          <div className="form-section"><label>Your description <span className="optional">OPTIONAL</span></label><textarea value={draft.definition} onChange={e=>setField('definition',e.target.value)} placeholder="Explain the meaning in your own words, or leave blank for AI..."/></div>
          <div className="form-section"><label>Example sentence <span className="optional">OPTIONAL</span></label><textarea value={draft.sentence} onChange={e=>setField('sentence',e.target.value)} placeholder="A sentence where you saw or used this word..."/>{draft.sentenceTranslation&&<div className="hint">Translation: {draft.sentenceTranslation}</div>}</div>
          <div className="form-divider"></div><div className="ai-panel"><div className="ai-icon"><Sparkles size={18}/></div><div><b>Let Soleil fill in the blanks</b><p>AI can suggest a definition, translation, example, pronunciation, gender and full verb conjugation. Your own text is preserved.</p></div><button className="ai-button" onClick={enrich} disabled={busy}>{busy?'Working…':<><Sparkles size={15}/> Complete with AI</>}</button></div>
          {(draft.ipa||draft.gender||draft.auxiliary)&&<div className="generated-fields"><div className="form-two"><div className="form-section"><label>IPA pronunciation</label><input value={draft.ipa} onChange={e=>setField('ipa',e.target.value)} placeholder="/.../"/></div><div className="form-section"><label>Gender / article</label><input value={draft.gender} onChange={e=>setField('gender',e.target.value)} placeholder="masculin / féminin"/></div></div><div className="form-two"><div className="form-section"><label>Article</label><input value={draft.article} onChange={e=>setField('article',e.target.value)} placeholder="le / la / l'"/></div><div className="form-section"><label>Auxiliary (verbs)</label><input value={draft.auxiliary} onChange={e=>setField('auxiliary',e.target.value)} placeholder="avoir / être"/></div></div></div>}
          {draft.conjugation&&Object.keys(draft.conjugation).length>0&&<div className="conj-preview"><div className="section-heading"><b>Conjugation generated</b><span className="tag">{Object.keys(draft.conjugation).length} tenses</span></div><button className="text-button" onClick={()=>setShowConjugation(!showConjugation)}>{showConjugation?'Hide':'Preview'} conjugations</button>{showConjugation&&tenses.map(t=>draft.conjugation[t]&&<div className="tense-block" key={t}><b>{t}</b><div className="conj-grid">{pronouns.map(p=><div key={p}><small>{p}</small><span>{draft.conjugation[t][p]||'—'}</span></div>)}</div></div>)}</div>}
          <div className="form-section"><label>Personal notes</label><textarea value={draft.notes} onChange={e=>setField('notes',e.target.value)} placeholder="Memory tricks, context, where you found it..."/></div>
          <div className="form-section"><label>Put this word in</label><div className="deck-choice"><button className={draft.deck==='practice'?'selected':''} onClick={()=>setField('deck','practice')}><Brain size={17}/><span><b>Extra practice</b><small>Still learning this word</small></span></button><button className={draft.deck==='learned'?'selected':''} onClick={()=>setField('deck','learned')}><BookMarked size={17}/><span><b>Learned</b><small>Comfortable remembering it</small></span></button></div></div>
          {notice&&<div className="notice">{notice}</div>}<div className="form-actions"><button className="secondary" onClick={()=>setPage('dictionary')}>Cancel</button><button className="primary" onClick={saveWord}><Check size={17}/> Save word</button></div>
        </div>
      </section>}
      {page==='review'&&<section className="content review-page">
        <div className="page-intro"><div className="eyebrow">A MOMENT FOR YOURSELF</div><h1>Time to <em>remember.</em></h1><p>Little by little, words become part of you.</p></div>
        <div className="deck-tabs"><button className={deck==='practice'?'active':''} onClick={()=>{setDeck('practice');setCardIndex(0);setFlipped(false)}}><Brain size={17}/> Extra practice <span>{counts.practice}</span></button><button className={deck==='learned'?'active':''} onClick={()=>{setDeck('learned');setCardIndex(0);setFlipped(false)}}><BookMarked size={17}/> Learned <span>{counts.learned}</span></button></div>
        {current?<><div className="card-progress"><span>Card {((cardIndex)%reviewWords.length)+1} of {reviewWords.length}</span><span>{deck==='practice'?'KEEP PRACTISING':'KEEP IT FRESH'}</span></div><div className={`flashcard ${flipped?'flipped':''}`} onClick={()=>setFlipped(v=>!v)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setFlipped(v=>!v)}}}><div className="card-top"><span className="tag">{current.kind||'VOCABULARY'}</span><span className="card-sun">☼</span></div>{!flipped?<div className="card-face"><div className="card-overline">HOW DO YOU SAY...</div><h2>{current.term}</h2>{current.ipa&&<span className="ipa">{current.ipa}</span>}<p>Tap to reveal the meaning</p></div>:<div className="card-face back"><div className="card-overline">THE MEANING</div><h2>{current.translation||'Translation not added'}</h2><p>{current.definition}</p>{current.sentence&&<blockquote>{current.sentence}<small>{current.sentenceTranslation}</small></blockquote>}{current.gender&&<span className="tag">{current.article} · {current.gender}</span>}</div>}<div className="card-bottom"><span>SOLEIL · FRENCH VOCABULARY</span><span>{flipped?'TAP TO FLIP BACK':'TAP TO TURN'}</span></div></div><div className="review-actions"><button className="missed" onClick={()=>moveCard('practice')}><X size={18}/> Still tricky</button><button className="known" onClick={()=>moveCard('learned')}><Check size={18}/> I knew it</button></div><div className="review-navigation"><button onClick={()=>{setCardIndex(i=>Math.max(0,i-1));setFlipped(false)}} disabled={cardIndex===0}><ChevronLeft size={17}/> Previous</button><button onClick={()=>{setCardIndex(i=>(i+1)%reviewWords.length);setFlipped(false)}}>Next <ChevronRight size={17}/></button></div></>:<div className="empty-state"><div className="empty-icon">☀</div><b>{deck==='practice'?'Nothing to practise here.':'Your learned deck is waiting.'}</b><p>{deck==='practice'?'Add a word and put it in Extra Practice.':'Move a word here when you feel confident with it.'}</p><button className="secondary" onClick={startAdd}><Plus size={16}/> Add a word</button></div>}
      </section>}
      {page==='settings'&&<section className="content"><div className="page-intro"><div className="eyebrow">YOUR NOTEBOOK</div><h1>Little <em>settings.</em></h1><p>Keep your vocabulary safe and available wherever you go.</p></div><div className="settings-card"><div className="setting-row"><div className="setting-icon"><Cloud/></div><div><b>Cloud sync</b><p>{supabase?'Connect your account to sync across devices.':'Not configured yet. Local storage is active on this device.'}</p></div><button className="secondary" onClick={signIn}>{supabase?'Sign in':'Setup guide'}</button></div><div className="setting-row"><div className="setting-icon"><Download/></div><div><b>Export your vocabulary</b><p>Download a JSON backup of all your words and conjugations.</p></div><button className="secondary" onClick={()=>exportWords(words)}>Export</button></div><div className="setting-row"><div className="setting-icon"><BookOpen/></div><div><b>Your vocabulary</b><p>{words.length} words · {counts.learned} learned · {counts.practice} extra practice</p></div></div></div><div className="setup-note"><b>About syncing</b><p>For private, cross-device sync, create a free Supabase project, run the included database schema, and add your project keys to the app's environment file. AI enrichment uses a server-side function so your OpenAI key is never exposed in the browser. See README.md for setup.</p></div></section>}
      <footer className="footer">MADE WITH ☀ AND A LITTLE FRENCH AMBITION</footer>
    </main>
    <button className="mobile-add" onClick={startAdd}><Plus size={22}/></button>
  </div>
}
function Stat({icon,label,value,sub}:{icon:React.ReactNode,label:string,value:number,sub:string}){return <div className="stat-card"><div className="stat-icon">{icon}</div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-sub">{sub}</div></div>}
function WordRow({word,onEdit,onDelete,onOpen}:{word:Word,onEdit:()=>void,onDelete?:()=>void,onOpen?:()=>void}){return <div className="word-row"><div className="word-symbol">{word.kind==='verb'?'↗':word.kind==='noun'?'◌':'✳'}</div><div className="word-main"><b>{word.term}</b><span>{word.translation||word.definition||'No definition yet'}</span></div><div className="word-detail">{word.ipa||word.gender||word.kind}</div><span className={`deck-pill ${word.deck}`}>{word.deck==='learned'?'Learned':'Practice'}</span><div className="row-actions">{onOpen&&word.kind==='verb'&&<button title="Conjugation" onClick={onOpen}><BookOpen size={16}/></button>}<button title="Edit" onClick={onEdit}><Pencil size={16}/></button>{onDelete&&<button title="Delete" onClick={onDelete}><Trash2 size={16}/></button>}</div></div>}
export default App
