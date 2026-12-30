import path from 'node:path';
import fs from 'node:fs';
export const uploadsDir = path.resolve(process.env.UPLOAD_DIR || path.resolve(__dirname,'../../uploads'));
fs.mkdirSync(uploadsDir,{recursive:true});
