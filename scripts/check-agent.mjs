// Live end-to-end check for the local Ollama Compose stack. Node 22+.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import http from 'node:http';

const api = 'http://127.0.0.1:3000/api/';
async function request(route, options) {
  const res = await fetch(api + route, options);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
function analyze(payload) {
  return new Promise((resolve, reject) => {
    const req = http.request(api + 'analysis/start', {
      method:'POST', headers:{'Content-Type':'application/json'}, timeout:1800000
    }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {body += chunk;});
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) throw new Error(body);
          resolve(JSON.parse(body));
        } catch (error) { reject(error); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Analysis timed out.')));
    req.on('error', reject);
    req.end(JSON.stringify(payload));
  });
}
const engine = await request('analysis/engine');
assert(engine.configured && engine.provider === 'ollama', 'Start the agent Compose stack first.');
const form = new FormData();
form.append('file', new Blob([await readFile(new URL('../datasets/workshop.json', import.meta.url))]), 'check-workshop.json');
const {dataset} = await request('datasets/upload', {method:'POST', body:form});
try {
  const {session} = await analyze({datasetId:dataset._id, enableMl:false,
    notes:'turnaround_min is the repair duration in minutes.',
    userQuestion:'Use query_table with operation mean to calculate average repair duration where bench equals North and shift equals Day. Return one number with a citation.'});
  console.table(session.traceLogs.map(({step, description})=>({step, description})));
  assert(session.traceLogs.some(t=>t.step === 'LLM Analytical Planner'), 'LLM planning failed or fell back.');
  assert(session.traceLogs.some(t=>t.description?.includes('TF-IDF + Ollama embeddings')), 'Check the embedding model.');
  assert(session.sources.includes('Note · 1'), 'Missing field definition.');
  assert(session.observations.some(o=>o.tool_name === 'query_table' && o.output_data?.matched_rows===2 && o.output_data.value===18), 'Expected the mean of 24 and 12.');
  assert.equal(session.finalReport?.generation,'llm', 'Report used fallback.');
  assert(session.finalReport.key_findings.some(f=>/\b18\b/.test(f) && /\[obs-\d+/.test(f)), 'Missing cited result.');
  console.log('Passed. Local retrieval, planning, filtering and reporting returned 18 minutes.');
} finally {
  await request('datasets/'+dataset._id, {method:'DELETE'});
}
