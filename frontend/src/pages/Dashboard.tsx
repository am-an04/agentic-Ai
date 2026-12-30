import React from 'react';
import { 
  BarChart3, 
  TrendingUp, 
  ShieldCheck, 
  FileSpreadsheet, 
  ArrowRight, 
  CheckCircle2, 
  Activity,
  Layers,
  Trash2
} from 'lucide-react';
import { Dataset, AnalysisSession } from '../types';

interface DashboardProps {
  datasets: Dataset[];
  sessions: AnalysisSession[];
  onSelectDataset: (dataset: Dataset) => void;
  onAskQuestion: (dataset: Dataset, question: string) => void;
  onViewReport: (session: AnalysisSession) => void;
  onDeleteSession?: (sessionId: string) => void;
  onDeleteAllSessions?: () => void;
  onDeleteDataset?: (datasetId: string) => void;
  onNavigateToUpload?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  datasets,
  sessions,
  onSelectDataset,
  onViewReport,
  onDeleteSession,
  onDeleteAllSessions,
  onDeleteDataset,
  onNavigateToUpload
}) => {
  const completedSessions = sessions.filter(s => s.status === 'completed');
  const validSessions = completedSessions.filter(s => s.validationResult?.overall_valid === true);
  const validationRateText = completedSessions.length > 0 
    ? `${Math.round((validSessions.length / completedSessions.length) * 100)}%` 
    : '—';

  const avgDataQualityText = datasets.length > 0
    ? (datasets.reduce((acc, d) => acc + (d.qualityScore || 0), 0) / datasets.length).toFixed(1)
    : null;

  return (
    <div className="space-y-8 animate-fadeIn">
      <section className="relative overflow-hidden rounded-2xl border border-teal-900 bg-gradient-to-r from-neutral-950 to-teal-950 p-7 sm:p-10">
        <svg aria-hidden="true" className="hidden lg:block absolute right-6 top-8 w-1/3" viewBox="0 0 400 230">
          {Array.from({length:24},(_,i)=><rect key={i} x={i*16} y={190-i*5-30*Math.sin(i*.65)} width="9" height={30+i*5+30*Math.sin(i*.65)} rx="3" fill="#5eead4" opacity=".18"/>)}
          <path d="M0 163 Q48 96 93 132 T190 96 T280 79 T368 22" fill="none" stroke="#5eead4" strokeWidth="3"/>
          <circle cx="368" cy="22" r="7" fill="#99f6e4"/>
        </svg>
        <p className="font-mono text-xs tracking-widest text-teal-300 uppercase mb-4">DataPilot / Overview</p>
        <h1 className="text-3xl sm:text-5xl tracking-tight font-bold">Explore your data</h1>
        <p className="max-w-lg text-neutral-300 mt-4 mb-6">Upload a spreadsheet, ask a question and inspect the evidence behind each finding. Compare predictions in Model lab.</p>
        <button onClick={onNavigateToUpload} className="inline-flex items-center gap-3 rounded-lg bg-teal-300 hover:bg-teal-200 text-black font-semibold px-5 py-3">Upload dataset <ArrowRight size={16}/></button>
      </section>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="glass-panel p-5 rounded-xl border border-neutral-800">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-xs uppercase font-semibold tracking-wider">Available Datasets</span>
            <FileSpreadsheet className="w-4 h-4 text-white" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white">{datasets.length}</div>
          <p className="text-xs text-neutral-500 mt-1">Ready for investigation</p>
        </div>

        <div className="glass-panel p-5 rounded-xl border border-neutral-800">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-xs uppercase font-semibold tracking-wider">Analyses Executed</span>
            <Layers className="w-4 h-4 text-white" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white">{completedSessions.length}</div>
          <p className="text-xs text-neutral-500 mt-1">Completed runs</p>
        </div>

        <div className="glass-panel p-5 rounded-xl border border-neutral-800">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-xs uppercase font-semibold tracking-wider">Validation Rate</span>
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white">{validationRateText}</div>
          <p className="text-xs text-neutral-500 mt-1">
            {completedSessions.length > 0 ? `${validSessions.length} of ${completedSessions.length} grounded` : "No completed sessions"}
          </p>
        </div>

        <div className="glass-panel p-5 rounded-xl border border-neutral-800">
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-xs uppercase font-semibold tracking-wider">Avg Data Quality</span>
            <BarChart3 className="w-4 h-4 text-white" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white">
            {avgDataQualityText !== null ? (
              <>
                {avgDataQualityText}<span className="text-sm font-normal text-neutral-500">/100</span>
              </>
            ) : (
              "—"
            )}
          </div>
          <p className="text-xs text-neutral-500 mt-1">
            {datasets.length > 0 ? "Profiled accuracy" : "No datasets uploaded"}
          </p>
        </div>
      </div>

      {/* Datasets & Past Reports Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Loaded Datasets */}
        <div className="glass-panel p-6 rounded-xl border border-neutral-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-white flex items-center space-x-2">
              <FileSpreadsheet className="w-4 h-4 text-white" />
              <span>Loaded Datasets</span>
            </h3>
            <span className="text-xs text-neutral-400 font-mono">{datasets.length} files</span>
          </div>

          <div className="space-y-3">
            {datasets.length === 0 ? (
              <div className="text-center py-8 text-neutral-500 text-sm space-y-3">
                <p>No datasets loaded yet. Browse and upload a file to begin.</p>
                {onNavigateToUpload && (
                  <button
                    onClick={onNavigateToUpload}
                    className="px-4 py-2 rounded-lg bg-white text-black font-bold text-xs inline-flex items-center space-x-2 hover:bg-neutral-200 transition-colors"
                  >
                    <span>Browse & Upload Dataset</span>
                  </button>
                )}
              </div>
            ) : (
              datasets.map((d) => (
                <div 
                  key={d._id}
                  className="p-4 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-600 transition-colors flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-neutral-100 text-sm">{d.originalName}</div>
                    <div className="text-xs text-neutral-400 mt-0.5 font-mono">
                      {d.rowCount} rows • {d.colCount} cols • Quality: {d.qualityScore}/100
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => onSelectDataset(d)}
                      className="px-3.5 py-1.5 rounded bg-white text-black hover:bg-neutral-200 text-xs font-bold flex items-center space-x-1.5 transition-colors"
                    >
                      <span>Analyze</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    {onDeleteDataset && (
                      <button
                        title="Delete dataset"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Delete dataset "${d.originalName}" and its related analysis?`)) {
                            onDeleteDataset(d._id);
                          }
                        }}
                        className="p-1.5 rounded bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-400 border border-neutral-700 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Analysis Sessions / Analyzed Work */}
        <div className="glass-panel p-6 rounded-xl border border-neutral-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-white flex items-center space-x-2">
              <TrendingUp className="w-4 h-4 text-white" />
              <span>Analysis Reports</span>
            </h3>
            <div className="flex items-center space-x-2">
              {sessions.length > 0 && onDeleteAllSessions && (
                <button
                  onClick={onDeleteAllSessions}
                  className="px-2.5 py-1 rounded bg-neutral-900 border border-neutral-700 hover:border-red-600 text-neutral-400 hover:text-red-400 text-xs font-mono flex items-center space-x-1.5 transition-colors"
                  title="Delete all analyzed work sessions"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete All Work</span>
                </button>
              )}
              <span className="text-xs text-neutral-400 font-mono">{sessions.length} sessions</span>
            </div>
          </div>

          <div className="space-y-3">
            {sessions.length === 0 ? (
              <div className="text-center py-8 text-neutral-500 text-sm">
                No analysis sessions yet. Start an analysis from the Workspace.
              </div>
            ) : (
              sessions.map((s) => (
                <div 
                  key={s._id}
                  onClick={() => onViewReport(s)}
                  className="p-4 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-600 transition-colors flex items-center justify-between cursor-pointer group"
                >
                  <div className="max-w-[70%]">
                    <div className="font-medium text-neutral-200 text-sm truncate">"{s.userQuestion}"</div>
                    <div className="text-xs text-neutral-400 mt-0.5 font-mono flex items-center space-x-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                        s.status === 'completed' ? 'bg-white text-black border-white' : 'bg-neutral-800 text-neutral-300 border-neutral-700'
                      }`}>
                        {s.status}
                      </span>
                      <span>{new Date(s.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    {onDeleteSession && (
                      <button
                        title="Delete this analyzed work"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Delete analysis "${s.userQuestion}"?`)) {
                            onDeleteSession(s._id);
                          }
                        }}
                        className="p-1.5 rounded bg-neutral-800 hover:bg-red-950 text-neutral-400 hover:text-red-400 border border-neutral-700 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <ArrowRight className="w-4 h-4 text-neutral-400 group-hover:text-white transition-colors" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

