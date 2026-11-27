import { createRequire } from 'node:module'
import { mkdir, writeFile, mkdtemp, readFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'

// 真宿主集成测试。所有会话、profile、缓存均在项目 .local 中隔离。
const project = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const installation = process.env.DSH_INSTALL_DIR
if (!installation) throw new Error('DSH_INSTALL_DIR required')
const req = createRequire(join(installation, 'package.json'))
const load = name => import(pathToFileURL(req.resolve(name)).href)
const mode = process.argv[2]
if (mode === 'writer') {
  const root = process.env.TEST_SESSION_ROOT
  const id = process.env.TEST_SESSION_ID
  if (!root || !id || !root.startsWith(join(project, '.local'))) throw new Error('Unexpected fixture root')
  const { Context } = await load('@deepseek-ai/cordis')
  const persistence = await load('@deepseek-ai/dsh-session-persistence-jsonl')
  const { createUserMessage } = await load('@deepseek-ai/dsh-llm')
  const ctx = new Context()
  const fiber = ctx.plugin(persistence, { root, compression: 'zstd' })
  try {
    await fiber.await()
    const storage = ctx.get('sessionPersistence')
    const creating = process.argv[3] === 'create'
    const time = Number(creating ? process.env.TEST_OLD_TIME : process.env.TEST_NEW_TIME)
    const handle = creating
      ? await storage.create({ version: 4, id, createdAt: time, cwd: project, isSeeded: false, delegationDepth: 0 })
      : await storage.open(id, 'write')
    try {
      const events = (await handle.read()).events
      const seq = events.length
      assert.equal(seq, creating ? 0 : 4)
      const message = createUserMessage({ content: [{ type: 'text', text: '隔离外部进程会话刷新测试，无模型调用。' }], source: { kind: 'user' } })
      const rows = [{ type: 'user/message', surfaceOp: 'append', seq, time, data: message }]
      if (creating) rows.push({ type: 'session/title', seq: 1, time, data: { title: '隔离外部会话', messageSeqs: [], source: { kind: 'user' } } })
      const turnSeq = seq + rows.length
      const turn = creating ? 1 : 2
      rows.push({ type: 'turn/start', seq: turnSeq, time, data: { turn } },
        { type: 'turn/end', seq: turnSeq + 1, time, data: { turn, reason: { kind: 'completed' } } })
      await handle.append(rows)
      await handle.flush()
    } finally { await handle.close() }
  } finally { await fiber.dispose() }
} else {
  await mkdir(join(project, '.local'), { recursive: true })
  const base = await mkdtemp(join(project, '.local', 'host-integration-'))
  const home = join(base, 'home'), profile = join(home, 'profiles', 'integration')
  await mkdir(profile, { recursive: true })
  const oldTime = Date.now() - 86_400_000, newTime = Date.now()
  const env = { ...process.env, DSH_HOME: home, TEST_SESSION_ROOT: join(base, 'sessions'),
    TEST_SESSION_ID: 'isolated-external-fixture', TEST_OLD_TIME: String(oldTime), TEST_NEW_TIME: String(newTime), DSH_TELEMETRY_DISABLED: '1' }
  const script = fileURLToPath(import.meta.url)
  const run = (args, environment) => {
    const child = spawnSync(process.execPath, args, { env: environment, stdio: 'inherit', timeout: 45_000 })
    if (child.error) throw child.error
    assert.equal(child.status, 0, 'isolated child must succeed')
  }
  run([script, 'writer', 'create'], env)
  const controllerFile = req.resolve('@deepseek-ai/dsh-api-session-controller')
  const managerUrl = pathToFileURL(join(dirname(controllerFile), 'types/client/sessions/manager.js')).href
  const runner = join(base, 'runner.mjs')
  await writeFile(runner, `
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createRequire,registerHooks} from 'node:module';
const clientRequire=createRequire(${JSON.stringify(join(project,'.local/client-test/package.json'))});
const clientStoreUrl=new URL('file:///'+clientRequire.resolve('@deepseek-ai/dsh-client-store').replaceAll('\\\\','/')).href;
registerHooks({resolve(specifier,context,next){if(specifier==='@deepseek-ai/dsh-client-store')return{url:clientStoreUrl,shortCircuit:true};return next(specifier,context)}});
const {SessionManager}=await import(${JSON.stringify(managerUrl)});
export const name='integration-runner';export const inject=['sessionController'];
export function apply(ctx){void(async()=>{
 let timer,manager;try{
 await ctx.get('loader').await();
 const rows=await ctx.get('sessionController').list({},new AbortController().signal);
 assert.equal(rows.items[0].updatedAt,${oldTime});
 manager=new SessionManager({session:{list:async()=>({ok:true,value:rows})}});
 await manager.refreshList();
 let done;const received=new Promise(resolve=>{done=resolve});
 ctx.on('api-session/added',summary=>manager.handleSessionAdded(summary));
 ctx.on('api-session/activity',(id,time)=>{manager.handleSessionActivity(id,time);if(time===${newTime})done()});
 const child=spawnSync(process.execPath,[${JSON.stringify(script)},'writer','append'],{env:process.env,stdio:'inherit',timeout:15000});
 assert.equal(child.status,0);
 await Promise.race([received,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No fresh activity event')),12000)})]);
 const item=manager.getListSnapshot().items.find(x=>x.sessionId==='isolated-external-fixture');
 assert(item,'actual DSH client must contain the row');assert.equal(item.updatedAt,${newTime});assert.equal(item.blank,false);
 console.log('REAL_HOST_CLIENT_PASS '+JSON.stringify({oldTime:${oldTime},updatedAt:item.updatedAt,title:item.title,blank:item.blank,modelCalls:0,realProfileChanged:false}));
 ctx.get('appExit')(0);
 }catch(e){console.error(e);ctx.get('appExit')(1)}finally{clearTimeout(timer);await manager?.dispose()}
 })()}
`)
  await writeFile(join(profile, 'package.json'), JSON.stringify({ private: true, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } } }))
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { id: 'hmr', disabled: true }, { id: 'session-telemetry-otel', disabled: true }, { id: 'llm-pi-ai', config: { providers: {} } },
    { id: 'session-persistence-jsonl', config: { root: env.TEST_SESSION_ROOT, compression: 'zstd' } },
    { insert: [{ id: 'receiver', name: pathToFileURL(join(project, 'lib/index.js')).href }, { id: 'integration', name: pathToFileURL(runner).href }] },
  ]))
  run([join(installation, 'lib/bin.js'), '--profile', 'integration', '--port', '0', '--no-open'], env)
}
