// Run from the deployment root. Credentials remain in the child environment.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
require('dotenv').config({quiet:true});
process.umask(0o077);
const base = '/var/backups/fiscalstack-payroll';
fs.mkdirSync(base, {recursive:true, mode:0o700});
const stamp = new Date().toISOString().replace(/[:.]/g,'-');
const stage = path.join(base, '.partial-' + stamp);
fs.mkdirSync(stage, {mode:0o700});
try {
 if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing');
 // Pass the connection string directly. This preserves encoded credentials and
 // all provider options (including SSL settings) without exposing them in a
 // process environment or trying to reassemble the URL by hand.
 execFileSync('pg_dump',[process.env.DATABASE_URL,'--format=custom','--file',path.join(stage,'database.dump')],{stdio:['ignore','ignore','pipe']});
 execFileSync('pg_restore',['--list',path.join(stage,'database.dump')],{stdio:['ignore','ignore','pipe']});
 const uploads = ['uploads','attached_assets'].filter(p => fs.existsSync(p));
 if (uploads.length) execFileSync('tar',['-czf',path.join(stage,'files.tgz'),...uploads],{stdio:['ignore','ignore','pipe']});
 fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify({createdAt:new Date().toISOString(),archiveChecked:true,uploads,environmentExcluded:true},null,2));
 fs.renameSync(stage,path.join(base,stamp));
 const complete=fs.readdirSync(base).filter(n=>/^\d{4}-/.test(n)).sort().reverse();
 for (const old of complete.slice(14)) fs.rmSync(path.join(base,old),{recursive:true});
 console.log('Payroll backup completed and archive listing verified: '+stamp);
} catch (error) {
 // Never print connection details or database payloads.
 console.error('Payroll backup failed: '+(error.code || error.status || 'check configuration'));
 process.exitCode=1;
}
