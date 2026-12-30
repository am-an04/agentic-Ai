import {FileLimit} from '../components/AccountGate';
import React, { useState } from 'react';
import { UploadCloud, FileSpreadsheet, ArrowRight, AlertTriangle } from 'lucide-react';
import { Dataset } from '../types';
import { api } from '../services/api';

interface DatasetUploadProps {
  datasets: Dataset[];
  onDatasetUploaded: (dataset: Dataset) => void;
  onProceedToWorkspace: (dataset: Dataset) => void;
}

export const DatasetUpload: React.FC<DatasetUploadProps> = ({
  datasets, onDatasetUploaded,
  onProceedToWorkspace
}) => {
  const maxMB = React.useContext(FileLimit);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedDataset, setSelectedDataset] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [ids, setIds] = useState<string[]>([]);
  const [mode, setMode] = useState('stack');
  const [key, setKey] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const tables = ids.map(id => datasets.find(d => d._id === id)).filter((d): d is Dataset => !!d);
  const shared = (tables[0]?.columns || []).filter(c => tables.every(t => t.columns.includes(c)));
  const compatible = tables.every(t => t.columns.length === shared.length);
  const resetResult = () => {
    setNotice('');
    setError(null);
    setSelectedDataset(null);
    setKey('');
  };

  const upload = async (list: FileList) => {
    const files = Array.from(list);
    if (uploading || !files.length) return;
    if (files.length > 8 || files.some(f => !/\.(csv|xlsx|tsv|json|jsonl)$/i.test(f.name) || f.size > maxMB*1024**2)) {
      setError('Choose up to 8 supported files, each no larger than ' + maxMB + ' MB.');
      return;
    }
    resetResult();
    setUploading(true);
    const saved: Dataset[] = [];
    const failures: string[] = [];
    for (const file of files) {
      setBusy('Profiling ' + (saved.length + failures.length + 1) + ' of ' + files.length + ' · ' + file.name);
      try {
        const {dataset} = await api.uploadDataset(file);
        saved.push(dataset);
        onDatasetUploaded(dataset);
      } catch (err: any) {
        failures.push(file.name + ' — ' + (err.response?.data?.error || err.message));
      }
    }
    setIds(saved.map(d => d._id));
    if (saved.length === 1) setSelectedDataset(saved[0]);
    if (failures.length) setError(failures.join(' · '));
    setUploading(false);
  };

  async function combine() {
    setBusy('Combining tables…');
    setUploading(true);
    setNotice('');
    setError(null);
    setSelectedDataset(null);
    try {
      const {dataset, matches} = await api.combineDatasets(ids, mode, key);
      setSelectedDataset(dataset);
      onDatasetUploaded(dataset);
      setNotice(mode === 'stack' ? 'Rows stacked. Group by source_file to compare files.' :
        matches.map((n, i) => tables[i+1].originalName + ' matched ' + n + ' of ' + dataset.rowCount + ' rows').join(' · '));
    } catch (err: any) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setUploading(false);
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    upload(e.dataTransfer.files);
  };

  return (
    <div className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">Dataset Ingestion & Profiling</h1>
        <p className="text-neutral-400 text-sm mt-1">
          Profile a single table or select several files together to combine them for analysis.
        </p>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`glass-panel border-2 border-dashed rounded-2xl p-10 text-center transition-all duration-200 ${
          isDragging 
            ? 'border-white bg-neutral-900' 
            : 'border-neutral-800 hover:border-neutral-600'
        }`}
      >
        <div className="w-16 h-16 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-white mx-auto mb-4">
          <UploadCloud className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-white mb-1">
          {uploading ? busy : "Drop one or more datasets here"}
        </h3>
        <p className="text-xs text-neutral-400 max-w-sm mx-auto mb-6">
          CSV, TSV, XLSX, JSON or JSONL · Up to 8 files · {maxMB} MB each · One flat table per file {maxMB === 2 && '· 100,000 cells per table'}
        </p>

        <label className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-lg bg-white text-black font-bold text-sm cursor-pointer hover:bg-neutral-200 transition-colors">
          <span>Browse Files</span>
          <input
            type="file"
            accept=".csv,.xlsx,.json,.jsonl,.tsv"
            multiple onChange={e => { if (e.target.files) upload(e.target.files); e.target.value = ""; }}
            className="hidden"
            disabled={uploading}
          />
        </label>
      </div>



      {datasets.length > 1 && (
        <fieldset disabled={uploading} className="glass-panel rounded-xl p-6 space-y-4 text-sm text-neutral-300">
          <h2 className="text-lg font-bold text-white">Combine datasets · {ids.length} selected</h2>
          <p>Choose 2–8 saved tables. The originals stay available. A new upload starts a fresh selection.</p>
          <div className="max-h-48 overflow-auto divide-y divide-neutral-800">
            {datasets.map(d => <label key={d._id} className="flex items-center gap-3 py-2 cursor-pointer">
              <input type="checkbox" checked={ids.includes(d._id)} disabled={ids.length >= 8 && !ids.includes(d._id)}
                onChange={e => {resetResult(); setIds(e.target.checked ? [...ids,d._id] : ids.filter(x => x !== d._id));}} />
              <span className="break-all">{d.originalName}</span>
              <span className="ml-auto whitespace-nowrap text-xs">{d.rowCount} rows · {d.colCount} columns</span>
            </label>)}
          </div>
          {tables.length >= 2 && <>
            <div className="flex flex-wrap gap-3">
              <select aria-label="Combination method" className="bg-black border border-neutral-700 rounded-lg p-3" value={mode}
                onChange={e => { resetResult(); setMode(e.target.value); }}>
                <option value="stack">Stack rows</option><option value="join">Join by column</option>
              </select>
              {mode === 'join' && <>
                <select aria-label="First table" className="bg-black border border-neutral-700 rounded-lg p-3 max-w-full" value={ids[0]}
                  onChange={e => {resetResult(); setIds([e.target.value,...ids.filter(id => id !== e.target.value)]);}}>
                  {tables.map(t => <option key={t._id} value={t._id}>Keep all rows from {t.originalName}</option>)}
                </select>
                <select aria-label="Join column" className="bg-black border border-neutral-700 rounded-lg p-3" value={key}
                  onChange={e => {resetResult(); setKey(e.target.value);}}>
                  <option value="">Choose shared column</option>
                  {shared.map(c => <option key={c}>{c}</option>)}
                </select>
              </>}
            </div>
            <p className="text-teal-300">{mode === 'stack' ? compatible ?
              'Expected rows · ' + tables.reduce((n,t) => n+t.rowCount,0) + ' · Adds source_file to identify each original table.' :
              'Column names differ. Try Join by column for related tables.' :
              shared.length ? 'Keeps ' + tables[0].rowCount + ' rows. Other tables need unique keys. Unmatched values stay blank. Duplicate columns get a table suffix.' :
              'No shared column. Rename a common key in your files before uploading.'}</p>
            <ol>{tables.map((t,i) => <li key={t._id} className="break-all">Table {i+1} · {t.originalName}</li>)}</ol>
            <button disabled={mode === 'stack' ? !compatible : !shared.includes(key)} onClick={combine}
              className="rounded-lg bg-white text-black font-bold px-5 py-3 disabled:opacity-40">Create combined dataset</button>
          </>}
          {notice && <p role="status" className="text-teal-300">{notice}</p>}
        </fieldset>
      )}

      {error && (
        <div className="p-4 rounded-lg bg-neutral-900 border border-neutral-700 text-neutral-200 text-sm flex items-center space-x-2">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 text-white" />
          <span>{error}</span>
        </div>
      )}

      {/* Profile Overview Card (If dataset is active) */}
      {selectedDataset && (
        <div className="glass-panel p-6 sm:p-8 rounded-xl border border-neutral-800 space-y-6 animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-neutral-800 gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-white">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">{selectedDataset.originalName}</h3>
                <p className="text-xs text-neutral-400 font-mono mt-0.5">
                  {(selectedDataset.fileSize / 1024).toFixed(1)} KB • Ingested Successfully
                </p>
              </div>
            </div>

            <button
              onClick={() => onProceedToWorkspace(selectedDataset)}
              className="px-5 py-2.5 rounded-lg bg-white text-black hover:bg-neutral-200 font-bold text-sm flex items-center justify-center space-x-2 transition-colors"
            >
              <span>Open Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-lg bg-black border border-neutral-800">
              <span className="text-xs text-neutral-400 font-mono uppercase">Rows</span>
              <div className="text-2xl font-extrabold text-white mt-1">{selectedDataset.rowCount}</div>
            </div>
            <div className="p-4 rounded-lg bg-black border border-neutral-800">
              <span className="text-xs text-neutral-400 font-mono uppercase">Columns</span>
              <div className="text-2xl font-extrabold text-white mt-1">{selectedDataset.colCount}</div>
            </div>
            <div className="p-4 rounded-lg bg-black border border-neutral-800">
              <span className="text-xs text-neutral-400 font-mono uppercase">Data Quality</span>
              <div className="text-2xl font-extrabold text-white mt-1">{selectedDataset.qualityScore}/100</div>
            </div>
            <div className="p-4 rounded-lg bg-black border border-neutral-800">
              <span className="text-xs text-neutral-400 font-mono uppercase">Numerical Features</span>
              <div className="text-2xl font-extrabold text-white mt-1">{selectedDataset.numericalColumns.length}</div>
            </div>
          </div>

          {/* Column Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
            <div className="p-4 rounded-lg bg-black border border-neutral-800 space-y-2">
              <div className="text-neutral-400 font-semibold uppercase tracking-wider flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-white" />
                <span>Numerical ({selectedDataset.numericalColumns.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedDataset.numericalColumns.map((c, i) => (
                  <span key={i} className="px-2 py-1 rounded bg-neutral-900 text-neutral-200 border border-neutral-800">{c}</span>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-black border border-neutral-800 space-y-2">
              <div className="text-neutral-400 font-semibold uppercase tracking-wider flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-neutral-400" />
                <span>Categorical ({selectedDataset.categoricalColumns.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedDataset.categoricalColumns.map((c, i) => (
                  <span key={i} className="px-2 py-1 rounded bg-neutral-900 text-neutral-200 border border-neutral-800">{c}</span>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-black border border-neutral-800 space-y-2">
              <div className="text-neutral-400 font-semibold uppercase tracking-wider flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-neutral-600" />
                <span>Date Columns ({selectedDataset.dateColumns.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedDataset.dateColumns.length > 0 ? (
                  selectedDataset.dateColumns.map((c, i) => (
                    <span key={i} className="px-2 py-1 rounded bg-neutral-900 text-neutral-200 border border-neutral-800">{c}</span>
                  ))
                ) : (
                  <span className="text-neutral-500">None detected</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

