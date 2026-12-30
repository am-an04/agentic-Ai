import { useState } from 'react';
import axios from 'axios';
import { Dataset } from '../types';

type Result = {
  task: string; target: string; rows: number; dropped: number; features: string[];
  removed: Record<string, string>; models: {name: string; metrics: Record<string, number>}[];
};

export function ModelLab({datasets, active, upload}: {
  datasets: Dataset[]; active: Dataset | null; upload: () => void
}) {
  const [id, setId] = useState(active?._id || datasets[0]?._id);
  const data = datasets.find(d => d._id === id);
  return <section className="space-y-6">
    <header>
      <p className="text-teal-300 text-xs uppercase tracking-widest font-mono">Model lab / 5-fold evaluation</p>
      <h1 className="text-3xl font-bold mt-2">Compare predictive models</h1>
      <p className="text-neutral-400 mt-2">Check whether a model beats a simple prediction on unseen rows.</p>
    </header>
    {data ? <>
      <select aria-label="Dataset" className="bg-neutral-900 rounded-lg px-4 py-3 max-w-full" value={id} onChange={e=>setId(e.target.value)}>
        {datasets.map(d=><option key={d._id} value={d._id}>{d.originalName} · {d.rowCount} rows</option>)}
      </select>
      <Experiment key={id} data={data}/>
    </> : <button className="bg-teal-300 text-black p-3 rounded-lg" onClick={upload}>Upload a dataset</button>}
  </section>
}

function Experiment({data}: {data: Dataset}) {
  const [target, setTarget] = useState(data.columns.find(c=>/churn|target|label/i.test(c)) || data.columns[data.columns.length-1]);
  const [task, setTask] = useState('classification');
  const [exclude, setExclude] = useState<string[]>(data.dateColumns);
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clear = () => {setResult(undefined); setError('')};
  async function run() {
    clear();
    setBusy(true);
    try {
      const {data: response} = await axios.post<Result>('/api/analysis/benchmark', {datasetId:data._id, task, target, exclude});
      setResult(response);
    } catch (e: any) {
      setError(e.response?.data?.error || 'Could not run the comparison.');
    } finally {setBusy(false)}
  }
  const field = 'w-full bg-black rounded-lg border border-neutral-700 p-3 mt-2';
  return <div className="grid lg:grid-cols-[320px_1fr] gap-6">
    <fieldset disabled={busy} className="min-w-0 glass-panel p-6 rounded-xl space-y-5 text-sm">
      <label className="block">Prediction target
        <select className={field} value={target} onChange={e=>{clear();setTarget(e.target.value)}}>
          {data.columns.map(c=><option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="block">Task
        <select className={field} value={task} onChange={e=>{clear();setTask(e.target.value)}}>
          <option value="classification">Classification · category</option>
          <option value="regression">Regression · number</option>
        </select>
      </label>
      <details><summary className="cursor-pointer">Exclude predictors</summary>
        <p className="text-neutral-400 my-3">Check fields unavailable at prediction time.</p>
        {data.columns.filter(c=>c!==target).map(c=><label className="block py-1 break-all" key={c}>
          <input type="checkbox" checked={exclude.includes(c)} onChange={e=>{clear();setExclude(e.target.checked?[...exclude,c]:exclude.filter(x=>x!==c))}}/> {c}
        </label>)}
      </details>
      <button onClick={run} className="w-full py-3 text-black bg-teal-300 rounded-lg font-bold disabled:opacity-60">{busy?'Evaluating…':'Train & compare'}</button>
      {error && <p role="alert" className="text-amber-300">{error}</p>}
    </fieldset>
    <div aria-live="polite" className="min-w-0 glass-panel p-6 rounded-xl space-y-5">
      {result ? <Scores result={result} filename={data.originalName}/> : <>
        <h2 className="font-semibold text-xl">{busy?'Fitting models across five folds…':'How the comparison works'}</h2>
        {['Split labeled rows into five groups. Each row is tested once.',
          'Fit missing-value handling, scaling and encoding on training rows only.',
          task==='classification'?'Compare majority class, logistic regression and random forest by macro F1.':'Compare median, Ridge and random forest by mean absolute error.'
        ].map((line,i)=><p key={i} className="flex gap-4 text-neutral-300"><span className="font-mono text-teal-300">0{i+1}</span>{line}</p>)}
      </>}
      <p className="text-xs text-neutral-400 leading-relaxed">Use independent rows. Repeated customers or time-ordered events need a different split. Confirm model selection on a separate test set.</p>
    </div>
  </div>
}

function Scores({result, filename}:{result:Result; filename:string}) {
  const classification = result.task === 'classification';
  const key = classification?'Macro F1':'MAE';
  const sorted = [...result.models].sort((a,b)=>(classification?-1:1)*(a.metrics[key]-b.metrics[key]));
  const best = sorted[0].metrics[key];
  return <>
    <h2 className="text-xl font-semibold">Out-of-fold scores</h2>
    <p className="text-sm text-neutral-400">{result.rows} rows evaluated · {result.dropped} dropped · {result.features.length} predictors</p>
    <div className="overflow-x-auto"><table className="w-full text-sm text-right whitespace-nowrap">
      <thead><tr><th className="text-left">Model</th>{Object.keys(sorted[0].metrics).map(m=><th className="pl-4" key={m}>{m}</th>)}</tr></thead>
      <tbody>{sorted.map(m=><tr key={m.name} className={'border-t border-neutral-800 '+(m.metrics[key]===best?'text-teal-300':'')}>
        <td className="py-4 text-left">{m.name}</td>{Object.entries(m.metrics).map(([k,v])=><td key={k} className="font-mono pl-4">{v.toFixed(5)}</td>)}
      </tr>)}</tbody>
    </table></div>
    <p className="text-sm">{classification?'Higher macro F1 is better. Each class counts equally.':'Lower MAE is better. Error is measured in target units.'} The baseline is {result.models[0].name.toLowerCase()}.</p>
    <details className="text-sm break-words"><summary className="cursor-pointer">Review predictors</summary>
      <p className="my-3">{result.features.join(', ')}</p>
      {Object.entries(result.removed).map(([c,r])=><div key={c} className="text-neutral-400">{c} — {r}</div>)}
    </details>
    <a className="inline-block text-teal-300 underline underline-offset-4" download="comparison.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({filename,...result},null,2))}>Download results (JSON)</a>
  </>
}
