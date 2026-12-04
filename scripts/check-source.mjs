import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const files=['server.mjs','public/app.js',...fs.readdirSync(path.join(root,'lib')).filter(n=>n.endsWith('.mjs')).map(n=>'lib/'+n)];
for(const file of files){const r=spawnSync(process.execPath,['--check',path.join(root,file)],{stdio:'inherit'});if(r.status!==0)process.exit(r.status||1);}
console.log(`已通过 ${files.length} 个 JavaScript 文件的离线语法检查；未请求任何外部服务。`);
