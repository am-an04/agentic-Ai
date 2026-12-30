import path from 'node:path';
import fs from 'node:fs';
export const uploadsDir = path.resolve(process.env.UPLOAD_DIR || path.resolve(__dirname,'../../uploads'));
fs.mkdirSync(uploadsDir,{recursive:true});

export const freeDemo = process.env.DATAPILOT_FREE === '1';
export const maxFileMB = freeDemo ? 2 : 50;
export const maxBytes = maxFileMB * 1024 ** 2;
