import { localPath } from '../restore';
import { readFile } from 'node:fs/promises';
import { uploadsDir, freeDemo, maxBytes } from '../config/uploads';
import { scope } from '../auth';
import { randomUUID } from "node:crypto";
import { rm, writeFile } from 'node:fs/promises';
import { Request, Response } from 'express';
import axios from 'axios';
import path from 'path';
import Dataset from '../models/Dataset';
import AnalysisSession from '../models/AnalysisSession';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';

export const uploadDataset = async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No dataset file provided.' });
    }

    return saveTable(req.file, res);
  } catch (err: any) {
    return res.status(500).json({error: "Request failed. Check the selected record."});
  }
};

type TableFile = Pick<Express.Multer.File, 'path' | 'filename' | 'originalname' | 'size' | 'mimetype'>;

async function saveTable(file: TableFile, res: Response, matches: number[] = []) {
  try {
    const filePath = path.resolve(file.path);
    
    // Call Python AI microservice to profile dataset
    let profileData: any = {};
    try {
      const response = await axios.post(`${AI_SERVICE_URL}/api/profile`, { dataset_path: filePath });
      profileData = response.data;
    } catch (aiErr: any) {
      await rm(filePath, { force: true });
      if (aiErr.response?.status === 422) {
        return res.status(422).json({ error: 'Cannot read file. Check format, headers and table size.' });
      }
      return res.status(503).json({ error: 'Profiling service unavailable. Retry the upload.' });
    }

    const dataset = new Dataset({
      ...scope(res),
      filename: file.filename,
      originalName: file.originalname,
      filePath: filePath,
      fileSize: file.size,
      mimeType: file.mimetype,
      rowCount: profileData.row_count || 0,
      colCount: profileData.col_count || 0,
      qualityScore: profileData.data_quality_score ?? 0,
      columns: profileData.columns || [],
      numericalColumns: profileData.numerical_columns || [],
      categoricalColumns: profileData.categorical_columns || [],
      dateColumns: profileData.date_columns || [],
      profileSummary: profileData
    });

    try {
      if (freeDemo) dataset.uploadBytes = await readFile(filePath);
      await dataset.save();
    } catch (error) {
      await rm(filePath, { force: true });
      throw error;
    }

    return res.status(201).json({
      message: 'Dataset uploaded and profiled successfully.',
      dataset, matches
    });
  } catch (err: any) {
    return res.status(500).json({ error: "Request failed. Check the selected record." });
  }
};

export const listDatasets = async (req: Request, res: Response) => {
  try {
    const datasets = await Dataset.find(scope(res)).sort({ createdAt: -1 });
    return res.json(datasets);
  } catch (err: any) {
    return res.status(500).json({ error: "Request failed. Check the selected record." });
  }
};

export const getDatasetById = async (req: Request, res: Response) => {
  try {
    const dataset = await Dataset.findOne({...scope(res), _id: req.params.id});
    if (!dataset) {
      return res.status(404).json({ error: 'Dataset not found.' });
    }
    return res.json(dataset);
  } catch (err: any) {
    return res.status(500).json({ error: "Request failed. Check the selected record." });
  }
};

export const deleteDataset = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const dataset = await Dataset.findOneAndDelete({...scope(res), _id:id});
    if (!dataset) {
      return res.status(404).json({ error: 'Dataset not found.' });
    }
    await rm(dataset.filePath, { force: true });
    const pending = await AnalysisSession.find({ ...scope(res), datasetId: id, status: 'approval_required' }).select('_id');
    await Promise.allSettled(pending.map(s => axios.delete(`${AI_SERVICE_URL}/api/session/${s._id}`)));
    await AnalysisSession.deleteMany({ ...scope(res), datasetId: id });
    return res.json({ message: 'Dataset and associated analysis deleted successfully.', id });
  } catch (err: any) {
    return res.status(500).json({ error: "Request failed. Check the selected record." });
  }
};

export const combineDatasets = async (req: Request, res: Response) => {
  const { ids, mode, key } = req.body || {};
  if (!Array.isArray(ids) || ids.length < 2 || ids.length > 8 ||
      ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) ||
      new Set(ids).size !== ids.length || !['join', 'stack'].includes(mode) ||
      (mode === 'join' && (typeof key !== 'string' || !key.trim()))) {
    return res.status(400).json({ error: 'Choose 2–8 distinct tables and a combination method.' });
  }
  try {
    const tables = await Promise.all(ids.map(id => Dataset.findOne({...scope(res), _id: id}).orFail()));
    const names = tables.map(t => t.originalName);
    const { data, headers } = await axios.post(AI_SERVICE_URL + '/api/combine', {
      paths: await Promise.all(tables.map(localPath)), names, mode, key: mode === 'join' ? key : null
    }, { responseType: 'arraybuffer', maxContentLength: maxBytes, timeout: 120000 });
    const matches = headers['x-matches'] ? String(headers['x-matches']).split(',').map(Number) : [];
    const filename = randomUUID() + '.csv';
    const target = path.resolve(uploadsDir, filename);
    const originalname = (mode === 'stack' ? 'Stack' : 'Join on ' + key) + ' — ' + names.join(' + ').slice(0, 120) + '.csv';
    try {
      await writeFile(target, data, {flag:'wx'});
    } catch (err: any) {
      if (err.code !== 'EEXIST') await rm(target, {force:true});
      throw err;
    }
    return saveTable({path: target, filename, originalname, size: data.length, mimetype:'text/csv'}, res, matches);
  } catch (err: any) {
    if (err.name === 'DocumentNotFoundError') return res.status(404).json({error:'A selected dataset no longer exists.'});
    if (err.response?.status === 422) {
      try {
        const detail = JSON.parse(err.response.data.toString()).detail;
        if (typeof detail === 'string') return res.status(422).json({error:detail});
      } catch { /* Return the generic error below. */ }
    }
    return res.status(503).json({error:'Could not combine files. Check the data and AI service.'});
  }
};
