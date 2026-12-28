import { readFile, writeFile } from 'node:fs/promises';

const file = new URL('../src/main.jsx', import.meta.url);
let source = await readFile(file, 'utf8');
function replaceOnce(from, to, label) {
  const index = source.indexOf(from);
  if (index < 0) throw new Error(`Could not find ${label} to update.`);
  source = source.slice(0, index) + to + source.slice(index + from.length);
}

replaceOnce("import'./style.css';", "import'./style.css';\nimport { localRehabApi } from './core/local-rehab-store.js';\nimport { compareFeatures } from '../core/handwriting.js';", 'stylesheet import');
const apiStart = source.indexOf('const api=async(');
const apiEnd = source.indexOf(';const fmt=', apiStart);
if (apiStart < 0 || apiEnd < 0) throw new Error('Could not locate the API helper.');
source = source.slice(0, apiStart) + `const api=async(path,options={})=>{if(localStorage.getItem('ezhuthuLocalMode')==='1')return localRehabApi(path,options);let token=localStorage.getItem('strokeToken');const r=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{}),...options.headers}});const j=await r.json();if(!r.ok)throw Error(j.error||'Something went wrong');return j}` + source.slice(apiEnd);

replaceOnce("const[token,setToken]=useState(localStorage.getItem('strokeToken')), [user,setUser]", "const[token,setToken]=useState(localStorage.getItem('strokeToken')),[local,setLocal]=useState(localStorage.getItem('ezhuthuLocalMode')==='1'), [user,setUser]", 'App local mode state');
replaceOnce('useEffect(()=>{if(token)load()},[token])', 'useEffect(()=>{if(token||local)load()},[token,local])', 'App dashboard loader');
replaceOnce("const login=(d)=>{localStorage.setItem('strokeToken',d.token);setToken(d.token);setUser(d.user)}", "const login=(d)=>{localStorage.removeItem('ezhuthuLocalMode');setLocal(false);localStorage.setItem('strokeToken',d.token);setToken(d.token);setUser(d.user)}", 'login state');
replaceOnce("const logout=()=>{localStorage.removeItem('strokeToken');setToken(null);setUser(null);setPage('dashboard')}", "const logout=()=>{localStorage.removeItem('strokeToken');localStorage.removeItem('ezhuthuLocalMode');setLocal(false);setToken(null);setUser(null);setPage('dashboard')}", 'logout state');
replaceOnce('if(!token)return <Auth onLogin={login}/>;', "if(!token&&!local)return <Auth onLogin={login} onLocal={()=>{localStorage.setItem('ezhuthuLocalMode','1');setLocal(true)}}/>", 'auth gate');
replaceOnce('<Results sample={data.samples[0]} setPage={setPage}/ >', '<Results sample={data.samples[0]} previous={data.samples.find((item,index)=>index>0&&item.language===data.samples[0]?.language)} setPage={setPage}/ >', 'assessment result props');
replaceOnce('function Auth({onLogin})', 'function Auth({onLogin,onLocal})', 'auth props');
replaceOnce('<div className="privacy-foot"><ShieldCheck', '<button type="button" className="local-mode-button" onClick={onLocal}>Continue in local practice mode</button><div className="privacy-foot"><ShieldCheck', 'local mode button');
replaceOnce("onClick={()=>setPrompt(prompts[0])}>தமிழ்", "onClick={()=>onLanguage?.('Tamil')}>தமிழ்", 'Tamil tab');
replaceOnce("pressure:e.pressure}};const down=e=>", "pressure:e.pointerType==='pen'?e.pressure:null,pointerType:e.pointerType}};const down=e=>", 'assessment pressure handling');
replaceOnce("pressure:e.pressure}};const down=e=>", "pressure:e.pointerType==='pen'?e.pressure:null,pointerType:e.pointerType}};const down=e=>", 'exercise pressure handling');

const resultsStart = source.indexOf('function Results(');
const resultsEnd = source.indexOf('function Exercise(', resultsStart);
if (resultsStart < 0 || resultsEnd < 0) throw new Error('Could not locate the assessment results component.');
const results = `function Results({sample,previous,setPage}){if(!sample)return <><Header eyebrow="YOUR RESULTS" title="Your first sample is waiting." desc="Write a sample to see measured practice results."/><button className="btn-primary" onClick={()=>setPage('assessment')}>Start assessment <ArrowRight size={15}/></button></>;const m=sample.metrics||{},comparison=compareFeatures(m,previous?.metrics);const rows=[['Sharp reversals',m.reversalsPer100Px===null||m.reversalsPer100Px===undefined?'Not enough data':m.reversalsPer100Px+' / 100 px','Direction reversals measured along your captured path.'],['Drawing pace',m.speedPxPerSecond===null||m.speedPxPerSecond===undefined?'Not enough data':m.speedPxPerSecond+' px/s','Canvas pixels per second; not physical pen speed.'],['Pace variation',m.withinStrokeSpeedCv===null||m.withinStrokeSpeedCv===undefined?'Not enough data':m.withinStrokeSpeedCv+' CV','Variation in pointer speed within captured strokes.'],['Accuracy','Not measured','A verified stroke template or handwriting recognizer is not configured.']];return <><Header eyebrow="YOUR WRITING, TODAY" title={<>A first look at <em>your sample.</em></>} desc="These are measurements from the strokes you captured. Unavailable measures stay blank." action={<button className="btn-primary" onClick={()=>setPage('exercise')}>See a practice for me <ArrowRight size={15}/></button>}/><div className="result-grid">{rows.map(([label,value,detail])=><div className="result-metric" key={label}><div className="mini-eyebrow">{label.toUpperCase()}</div><div className="result-value result-value-small">{value}</div><p>{detail}</p></div>)}</div>{!m.sufficient&&<div className="panel quality-panel"><div className="mini-eyebrow">SAMPLE QUALITY</div><h3>We need a little more writing to measure this reliably.</h3><ul>{(m.qualityIssues||[]).map((issue)=><li key={issue}>{issue}</li>)}</ul></div>}<div className="result-bottom"><div className="panel ai-panel"><div className="panel-head"><div><div className="mini-eyebrow">ATTEMPT COMPARISON</div><h3><Activity size={17}/> Your movement over time</h3></div></div>{comparison.available?<div className="ai-observations">{Object.entries(comparison).filter(([key])=>key!=='available').map(([key,value])=>value&&<div key={key}><Check size={15}/>{key}: {value.direction.replace('_',' ')} ({value.change>0?'+':''}{value.change})</div>)}</div>:<p>{previous?comparison.reason:'Complete another adequate attempt to compare your measured movement.'}</p>}<p className="caution">This is a writing measurement comparison. It is not a medical or recovery assessment.</p></div><div className="panel sample-preview"><div className="mini-eyebrow">YOUR SAVED SAMPLE</div><div className="preview-prompt">{sample.prompt||'Writing sample'}</div><span>{sample.language} · {fmt(sample.created_at)}</span><div className="pressure-box"><Activity size={16}/>{m.pressureAvailable?`Stylus pressure captured (${m.pressureSampleCount} points)`:'Pressure unavailable for this input'}</div></div></div><p className="gentle-note"><Heart size={15}/> A first sample establishes a baseline. Later attempts make personal comparisons possible.</p></>}`;
source = source.slice(0, resultsStart) + results + source.slice(resultsEnd);

const exerciseStart = source.indexOf('async function finish(){', source.indexOf('function Exercise('));
const exerciseEnd = source.indexOf('return <><Header', exerciseStart);
if (exerciseStart < 0 || exerciseEnd < 0) throw new Error('Could not locate exercise completion logic.');
source = source.slice(0, exerciseStart) + `async function finish(){setSaving(true);try{const session=await api('/sessions',{method:'POST',body:JSON.stringify({language,category:ex.category,difficulty:ex.difficulty,target:ex.target,repetitions:ex.repetitions,strokes:strokes.current,reason:ex.reason})});setMetrics(session.metrics);setFinished(true);done()}catch(e){setMsg(e.message)}finally{setSaving(false)}}` + source.slice(exerciseEnd);
replaceOnce('Your measured stroke steadiness for this session was <b>{sampleMetrics.score}/100</b>.', 'Captured movement data was {sampleMetrics?.sufficient?`${sampleMetrics.reversalsPer100Px} sharp reversals per 100 px`:\'not sufficient for a reliable measurement\'}.', 'exercise measurement feedback');

await writeFile(file, source, 'utf8');
console.log('Local handwriting workflow wired into the existing UI.');
