import "dotenv/config";
import express from 'express';
import cors from 'cors';
import { connectDB } from './config/db';
import datasetRoutes from './routes/datasetRoutes';
import analysisRoutes from './routes/analysisRoutes';


const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:3000" }));
app.use(express.json());

// Mount API routes
app.use('/api/datasets', datasetRoutes);
app.use('/api/analysis', analysisRoutes);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'DataPilot Node Backend API Gateway' });
});

app.use(((err, _req, res, _next) => {
  res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Maximum file size is 50 MB." : "Invalid request. Upload a CSV, TSV, XLSX, JSON or JSONL file." });
}) as express.ErrorRequestHandler);

connectDB().then(() => {
  app.listen(Number(PORT), process.env.HOST || "127.0.0.1", () => {
    console.log(`[Backend API Gateway] Server running on http://localhost:${PORT}`);
  });
});
