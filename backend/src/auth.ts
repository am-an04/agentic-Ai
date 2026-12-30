import { Router, RequestHandler, Response } from 'express';
import { maxFileMB } from './config/uploads';
import { parse } from 'cookie';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';

export const hosted = process.env.RENDER === 'true' || process.env.DATAPILOT_HOSTED === '1';
export const protectedMode = hosted || process.env.DATAPILOT_AUTH === '1';
const secret = process.env.JWT_SECRET || '';
if (protectedMode && Buffer.byteLength(secret) < 32) throw Error('Configure a random JWT_SECRET of at least 32 bytes.');
const cookie = hosted ? '__Host-datapilot' : 'datapilot';
const options = { httpOnly: true, secure: hosted, sameSite: 'strict' as const, path: '/' };
export const Account = mongoose.model('Account', new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  version: { type: Number, default: 0 }
}, {timestamps:true}));

// Ownerless records belong only to the original offline workspace.
export function scope(res: Response) {
  if (protectedMode && !res.locals.user) throw Error('Missing authenticated user');
  return {owner: protectedMode ? res.locals.user._id : null};
}

export const identify: RequestHandler = async (req,res,next) => {
  res.set('Cache-Control','no-store');
  const token = parse(req.headers.cookie || '')[cookie];
  if (protectedMode && token) {
    let payload;
    try { payload = jwt.verify(token,secret,{algorithms:['HS256'],issuer:'datapilot'}); }
    catch { return next(); }
    if (typeof payload !== 'string' && payload.sub) {
      try {
        res.locals.user = await Account.findOne({_id:payload.sub,version:payload.version}).select('email');
      } catch { res.status(503).json({error:'Account service unavailable.'}); return; }
    }
  }
  next();
};
export const requireAccount: RequestHandler = (_req,res,next) => {
  if (protectedMode && !res.locals.user) { res.status(401).json({error:'Sign in to continue.'}); return; }
  next();
};

export const auth = Router();
auth.get('/me', (_req,res) => res.json({enabled:protectedMode, maxFileMB, email:res.locals.user?.email,
  inviteRequired:Boolean(process.env.SIGNUP_CODE)}));
auth.post('/logout', async (_req,res) => {
  try {
    if (res.locals.user) await Account.updateOne({_id:res.locals.user._id},{$inc:{version:1}});
    res.clearCookie(cookie,options).sendStatus(204);
  } catch { res.status(503).json({error:'Sign out failed. Try again.'}); }
});
auth.use(rateLimit({windowMs:15*60_000,limit:15,standardHeaders:true,legacyHeaders:false,
  message:{error:'Too many attempts. Try again in 15 minutes.'}}));
auth.post(['/login','/register'],async (req,res) => {
  if (!protectedMode) return res.sendStatus(404);
  const {email:raw,password,invite} = req.body || {};
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 ||
      typeof password !== 'string' || password.length<10 || Buffer.byteLength(password)>72) {
    return res.status(400).json({error:'Enter a valid email and a password of at least 10 characters (72 bytes maximum).'});
  }
  try {
    let user;
    if (req.path === '/register') {
      if (process.env.SIGNUP_CODE && invite !== process.env.SIGNUP_CODE)
        return res.status(403).json({error:'Check the invitation code.'});
      user = await Account.create({email,passwordHash:await bcrypt.hash(password,12)});
    } else {
      user = await Account.findOne({email});
      if (!user || !await bcrypt.compare(password,user.passwordHash))
        return res.status(401).json({error:'Invalid email or password.'});
    }
    const token = jwt.sign({version:user.version},secret,{subject:String(user._id),issuer:'datapilot',expiresIn:'8h'});
    return res.cookie(cookie,token,{...options,maxAge:8*3600_000}).json({email});
  } catch (err:any) {
    if (err.code===11000) return res.status(409).json({error:'Account already exists. Sign in instead.'});
    return res.status(503).json({error:'Account service unavailable.'});
  }
});
