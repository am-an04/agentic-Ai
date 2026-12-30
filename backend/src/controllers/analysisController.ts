import { Request, Response } from 'express';
import axios from 'axios';
import Dataset from '../models/Dataset';
import AnalysisSession from '../models/AnalysisSession';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';

export const startAnalysis = async (req: Request, res: Response) => {
  try {
    const { datasetId, userQuestion, enableMl, notes = "" } = req.body;

    if (typeof notes !== "string" || notes.length > 6000 || !datasetId || typeof userQuestion !== 'string' || !userQuestion.trim() || userQuestion.length > 2000) {
      return res.status(400).json({ error: "'datasetId' and 'userQuestion' are required." });
    }

    const dataset = await Dataset.findById(datasetId);
    if (!dataset) {
      return res.status(404).json({ error: "Dataset not found." });
    }

    const session = new AnalysisSession({
      datasetId: dataset._id,
      userQuestion,
      status: 'running'
    });
    await session.save();

    // Call Python AI microservice
    try {
      const aiResponse = await axios.post(`${AI_SERVICE_URL}/api/analyze`, {
        dataset_path: dataset.filePath,
        user_question: userQuestion,
        notes,
        session_id: session._id.toString(),
        enable_ml: enableMl ?? true
      });

      const data = aiResponse.data;
      session.status = data.completed ? 'completed' : (data.requires_human_approval ? 'approval_required' : 'running');
      session.approvalPrompt = data.approval_prompt;
      session.plan = data.plan;
      session.observations = data.observations || [];
      session.charts = data.charts || [];
      session.validationResult = data.validation_result;
      session.finalReport = data.final_report;
      if (session.finalReport?.dataset_overview) {
        session.finalReport.dataset_overview.dataset_name = dataset.originalName;
      }
      session.traceLogs = data.trace_logs || [];
      session.sources = data.sources || [];
      session.updatedAt = new Date();

      await session.save();

      return res.json({
        sessionId: session._id,
        status: session.status,
        session
      });
    } catch (aiErr: any) {
      session.status = 'failed';
      session.traceLogs.push({ step: 'Error', description: aiErr.message, timestamp: Date.now() });
      await session.save();
      return res.status(500).json({ error: `AI microservice error: ${aiErr.message}`, session });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

const deciding = new Set<string>();

export const approveAction = async (req: Request, res: Response) => {
  const { sessionId, approved } = req.body;
  if (typeof sessionId !== 'string' || !/^[a-f0-9]{24}$/.test(sessionId) || typeof approved !== 'boolean') {
    return res.status(400).json({error: 'Invalid decision.'});
  }
  if (deciding.has(sessionId)) {
    return res.status(409).json({error: 'Already processing this decision. Wait for the report.'});
  }
  deciding.add(sessionId);
  try {
    const session = await AnalysisSession.findById(sessionId);
    if (!session) return res.status(404).json({error: 'Session deleted. Start a new analysis.'});
    if (session.status === 'completed' && session.isApproved === approved) {
      return res.json({sessionId, status: session.status, session});
    }
    if (session.status !== 'approval_required') {
      return res.status(409).json({error: 'No pending decision. Refresh the dashboard.', session});
    }
    const dataset = await Dataset.findById(session.datasetId);
    if (!dataset) return res.status(404).json({error: 'Dataset no longer exists.'});
    // Only the server can supply the saved plan and file path.
    const {data} = await axios.post(`${AI_SERVICE_URL}/api/approve`, {
      session_id: sessionId, approved,
      saved: {dataset_path: dataset.filePath, user_question: session.userQuestion,
              plan: session.plan, observations: session.observations, charts: session.charts,
              trace_logs: session.traceLogs, sources: session.sources || []}
    });
    if (!data.completed) throw new Error('Analysis did not finish');
    if (data.final_report?.dataset_overview) data.final_report.dataset_overview.dataset_name = dataset.originalName;
    const updated = await AnalysisSession.findOneAndUpdate(
      {_id:sessionId, status:'approval_required'},
      {$set: {status:'completed', plan:data.plan, isApproved:approved, observations:data.observations,
              charts:data.charts, validationResult:data.validation_result, finalReport:data.final_report,
              traceLogs:data.trace_logs, sources:data.sources, updatedAt:new Date()},
       $unset:{approvalPrompt:1}}, {new:true});
    if (!updated) return res.status(409).json({error:'Session changed. Refresh the dashboard.'});
    return res.json({sessionId, status:updated.status, session:updated});
  } catch (err: any) {
    const status = err.response?.status;
    const detail = err.response?.data?.detail;
    if ([400,409].includes(status) && typeof detail === 'string') {
      return res.status(status).json({error: detail});
    }
    return res.status(503).json({error:'Could not resume analysis. Check the service log before retrying.'});
  } finally {
    deciding.delete(sessionId);
  }
};

export const getSessionById = async (req: Request, res: Response) => {
  try {
    const session = await AnalysisSession.findById(req.params.id).populate('datasetId');
    if (!session) {
      return res.status(404).json({ error: "Session not found." });
    }
    return res.json(session);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const listSessions = async (req: Request, res: Response) => {
  try {
    const sessions = await AnalysisSession.find().sort({ createdAt: -1 }).populate('datasetId');
    return res.json(sessions);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const deleteSession = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const session = await AnalysisSession.findByIdAndDelete(id);
    if (!session) {
      return res.status(404).json({ error: "Session not found." });
    }
    // Clean up microservice state if present
    try {
      await axios.delete(`${AI_SERVICE_URL}/api/session/${id}`).catch(() => {});
    } catch (_) {}
    return res.json({ message: "Analysis session deleted successfully.", id });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};

export const deleteAllSessions = async (_req: Request, res: Response) => {
  try {
    const result = await AnalysisSession.deleteMany({});
    // Clean up microservice states
    try {
      await axios.delete(`${AI_SERVICE_URL}/api/sessions`).catch(() => {});
    } catch (_) {}
    return res.json({ message: "All analyzed sessions deleted successfully.", deletedCount: result.deletedCount });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
};


export const compareModels = async (req: Request, res: Response) => {
  const { datasetId, target, task, exclude = [] } = req.body;
  if (!/^[a-f0-9]{24}$/i.test(datasetId) || !Array.isArray(exclude)) {
    return res.status(400).json({ error: 'Invalid dataset or exclusions.' });
  }
  try {
    const dataset = await Dataset.findById(datasetId);
    if (!dataset) return res.status(404).json({ error: 'Dataset not found.' });
    const response = await axios.post(`${AI_SERVICE_URL}/api/benchmark`, {
      dataset_path: dataset.filePath, target, task, exclude
    }, { timeout: 120000 });
    return res.json(response.data);
  } catch (err: any) {
    const detail = err.response?.data?.detail;
    return res.status(err.response?.status === 422 ? 422 : 503).json({
      error: typeof detail === 'string' ? detail : 'Unable to compare models. Check inputs and service availability.'
    });
  }
};

export const engine = async (_req: Request, res: Response) => {
  try {
    const { data } = await axios.get(AI_SERVICE_URL + '/health', { timeout: 4000 });
    return res.json(data);
  } catch {
    return res.status(503).json({ error: 'Analysis service unavailable.' });
  }
};
