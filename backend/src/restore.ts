import {access, rename, rm, writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import Dataset, {IDataset} from './models/Dataset';
import {freeDemo, uploadsDir} from './config/uploads';

// Read bytes only after the controller has selected the owner's dataset.
// A private temporary file prevents another request reading a partial restore.
export async function localPath(table: IDataset) {
  if (!freeDemo) return table.filePath;
  const target = path.join(uploadsDir, path.basename(table.filename));
  try {
    await access(target);
    return target;
  } catch (err:any) {
    if (err.code !== 'ENOENT') throw err;
  }
  const saved = await Dataset.findOne({_id:table._id,owner:table.owner}).select('+uploadBytes');
  if (!saved?.uploadBytes) throw Error('Upload unavailable. Please upload this table again.');
  const temp = target + '.' + randomUUID();
  try {
    await writeFile(temp,saved.uploadBytes,{mode:0o600,flag:'wx'});
    await rename(temp,target);
  } finally {
    await rm(temp,{force:true});
  }
  return target;
}
