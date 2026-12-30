import 'dotenv/config';
import { maxFileMB } from './config/uploads';
import express from 'express';
import cors from 'cors';
import {rateLimit} from 'express-rate-limit';
import path from 'node:path';
import {connectDB} from './config/db';
import {Account, auth, hosted, identify, protectedMode, requireAccount} from './auth';
import datasetRoutes from './routes/datasetRoutes';
import analysisRoutes from './routes/analysisRoutes';

export const app = express();
app.disable('x-powered-by');
if (process.env.RENDER === 'true') app.set('trust proxy',1);
if (!hosted) app.use(cors({origin:process.env.CLIENT_ORIGIN || 'http://localhost:3000',credentials:true}));
app.use((_req,res,next)=>{
  res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});
  next();
});
app.get('/health', (_req,res)=>res.json({status:'ok',service:'DataPilot Node Backend API Gateway'}));
if (protectedMode) {
  app.use('/api',(req,res,next)=>{
    // Require a non-simple header for writes. Cross-origin forms cannot set it.
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('X-DataPilot') !== '1') {
      res.status(403).json({error:'Use the DataPilot app to make changes.'});
      return;
    }
    next();
  });
  app.use('/api',rateLimit({windowMs:60000,limit:150,standardHeaders:true,legacyHeaders:false,
    message:{error:'Too many requests. Wait one minute.'}}));
}
app.use(express.json());
app.use('/api',identify);
app.use('/api/auth',auth);
app.use('/api',requireAccount);
if (protectedMode) {
  app.use(['/api/analysis/start','/api/analysis/approve','/api/analysis/benchmark',
    '/api/datasets/upload','/api/datasets/combine'],rateLimit({
    windowMs:60*60_000,limit:40,keyGenerator:(_req,res)=>String(res.locals.user._id),
    message:{error:'Hourly account limit reached. Try again later.'},standardHeaders:true,legacyHeaders:false
  }));
}
app.use('/api/datasets',datasetRoutes);
app.use('/api/analysis',analysisRoutes);
app.use('/api',(_req,res)=>res.sendStatus(404));
if (hosted) app.use(express.static(path.resolve(__dirname,'../../frontend/dist')));
app.use(((err, _req, res, _next) => {
  res.status(400).json({error:err.code === 'LIMIT_FILE_SIZE' ? `Maximum file size is ${maxFileMB} MB.` : 'Invalid request. Check input and file format.'});
}) as express.ErrorRequestHandler);

if (require.main === module) {
  if (hosted && (!process.env.MONGODB_URI || !process.env.UPLOAD_DIR)) throw Error('Set MONGODB_URI and UPLOAD_DIR.');
  connectDB().then(async () => {
    if (protectedMode) await Account.init();
    app.listen(Number(process.env.PORT || 5000),hosted ? '0.0.0.0' : process.env.HOST || '127.0.0.1',()=>{
      console.log('DataPilot gateway ready');
    });
  });
}
