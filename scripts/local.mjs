import {spawn} from 'node:child_process';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {resolve,join} from 'node:path';

export async function scratch(name) {
  await mkdir('work',{recursive:true});
  return mkdtemp(resolve('work',name+'-'));
}

export function node(cwd,args,{capture = false, env = {}}={}) {
  return new Promise((resolve,reject) => {
    const child = spawn(process.execPath,args,{
      cwd, windowsHide:true, stdio: capture ? ['ignore','pipe','inherit'] : 'inherit',
      env:{...process.env,NODE_PATH:'',npm_config_update_notifier:'false',npm_config_audit:'false',
        npm_config_fund:'false',...env},
    });
    let output='';
    if (capture) child.stdout.setEncoding('utf8').on('data', text=> {output+=text;});
    child.on('error',reject);
    child.on('close',(code,signal) => code===0 ? resolve(output) : reject(new Error(
      'Local command failed (' + (signal ?? code) + '). ' + output.slice(-1200))));
  });
}

export async function npm(cwd,args,options) {
  if (!process.env.npm_execpath) throw Error('Use npm run for this check.');
  return node(cwd,[process.env.npm_execpath,'--prefix',cwd,...args],options);
}

export function install(cwd, packages) {
  return npm(cwd,['install','--ignore-scripts','--offline','--no-fund','--no-audit',
    '--save-exact','--loglevel=error',...packages]);
}
export const tsc = resolve(join('node_modules','typescript','bin','tsc'));
