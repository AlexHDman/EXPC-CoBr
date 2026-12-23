'use strict';

// Local administration only. No registration, browser command or task text.
const fs=require('node:fs'),path=require('node:path');
const {DatabaseSync,backup}=require('node:sqlite');
const {openStore,profilesFrom,uuid}=require('../agent/bridge');
const {mapProject,catalogRequest,projectList}=require('../agent/catalog');
const {withServer,resume}=require('../agent/codex');
const {desktopCli}=require('../agent/queue');
const root=path.resolve(__dirname,'..'),local=path.join(root,'.local');

async function run(){
  const [mode,threadId,from,to]=process.argv.slice(2);
  const list=mode==='--list' && process.argv.length===3;
  if(!list && (process.argv.length!==6 || !['--check','--apply'].includes(mode) || !uuid.test(threadId)))
    throw Error('Usage: node tools/map-project.js --list | --check/--apply THREAD_ID OLD_DIRECTORY NEW_DIRECTORY');
  const file=path.join(local,'profiles.json');
  const input=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):[];
  const configured=input.length?profilesFrom(input):[];
  const dbFile=path.join(local,'bridge.sqlite');
  const exe=desktopCli();
  const server=fn=>withServer(root,fn,exe,60000,true);
  const db=new DatabaseSync(dbFile,{readOnly:true});
  let plan;
  try{
    if(list){
      await server(async({rpc})=>{
        const projects=await projectList(rpc);
        const view=await catalogRequest(db,configured,{op:'preview',manual:'chat',chat:require('node:crypto').randomUUID(),title:''},rpc,projects);
        for(const t of view.unavailable.filter(x=>x.reason==='DIRECTORY'&&x.cwd)){
          console.log('Unavailable',t.threadId,t.cwd);
          // Hints are never treated as authorization or used for routing.
          const leaf=d=>path.basename(d).toLowerCase().replace(/[\s_.-]/g,'');
          for(const p of projects)for(const d of p.roots)
            if(leaf(t.cwd)===leaf(d)&&fs.existsSync(d)) console.log('  Candidate',p.name,d);
        }
        console.log('Use --check THREAD_ID OLD_DIRECTORY NEW_DIRECTORY, then --apply with the same exact arguments.');
      });
      return;
    }
    plan=await server(({rpc})=>mapProject(db,configured,rpc,threadId,from,to,{checkOnly:true}));
    console.log(plan.already?'Already verified':'Checked',threadId,plan.originalCwd,'->',plan.cwd);
    if(mode==='--check'||plan.already)return;
    const dest=path.join(local,'before-recovery-'+Date.now()+'.sqlite');
    if(fs.existsSync(dest))throw Error('BACKUP_EXISTS');
    await backup(db,dest);
    const copy=new DatabaseSync(dest,{readOnly:true});
    try{
      if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('BACKUP_FAILED');
    }finally{copy.close();}
    console.log('SQLite backup',path.basename(dest));
  }finally{db.close();}
  const store=openStore(dbFile);
  try{
    const result=await server(({rpc})=>mapProject(store,configured,rpc,threadId,from,to,{
      activate:selected=>server(({rpc:writer})=>resume(writer,selected))
    }));
    console.log('Verified',result.threadId,result.cwd,result.changed?'migrated':'unchanged');
  }finally{store.close();}
}
run().catch(err=>{
  console.error(/^(?:[A-Z_]+|RPC_[a-z/]+_-?\d+|Usage: node tools\/map-project.js .+)$/.test(err.message)?err.message:'MAPPING_FAILED');
  process.exitCode=1;
});
