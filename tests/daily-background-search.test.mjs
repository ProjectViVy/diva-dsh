import test from 'node:test'
import assert from 'node:assert/strict'
import {createBackgroundSearch} from '../plugins/dsh-daily/background-search.js'

function fixture({provider='deepseek-official',account=true}={}) {
  const calls=[]
  let values={web:{searchProvider:provider},'web-search-deepseek':{baseURL:'https://account.test/v1',model:'search-model',maxTokens:256,maxUses:2,apiKeyEnv:'SEARCH_KEY'},'web-deepseek-api':{baseURL:'https://account.test/tools',count:3,apiKeyEnv:'SEARCH_KEY'}}
  class Provider {
    constructor(options){this.options=options}
    async search(request,signal){
      /* Mirror DSH 0.2.2-rc.5, where the two providers differ: the Messages one
         reads a flat resolver pair, the Search API one reads an ordered
         auth.sources list. Accept whichever shape this call supplied. */
      const o=this.options()
      const endpoint=o.baseURL+(o.count?'/search':'/messages')
      let token,key
      if(o.auth?.sources){
        for(const source of o.auth.sources){
          if(source.kind==='account'){token=await source.resolveToken(endpoint);if(token)break}
          if(source.kind==='api-key'){
            key=typeof source.key==='string'?source.key:await source.key.resolve(endpoint)
            if(key)break
          }
        }
      } else {
        token=await o.resolveAccountToken?.(endpoint)
        key=token?undefined:await o.resolveApiKey?.()
      }
      calls.push({request,signal,options:o,token,key})
      return {sources:[{title:'A',url:'https://example.com'}],truncated:false}
    }
  }
  const modules={DeepSeekSearchProvider:Provider,DeepSeekSearchApiProvider:Provider,DEEPSEEK_DEFAULT_BASE_URL:'https://account.test/v1',DEEPSEEK_DEFAULT_MODEL:'default',DEEPSEEK_DEFAULT_API_VERSION:'2023-06-01',DEEPSEEK_DEFAULT_MAX_TOKENS:4096,DEEPSEEK_DEFAULT_MAX_USES:5,DEEPSEEK_WEB_API_BASE_URL:'https://account.test/tools',DEEPSEEK_DEFAULT_COUNT:10}
  const ctx={get(name){return {
    web:{search:async()=>{calls.push({delegated:true});return {sources:[]}}},
    settings:{describe:()=>Object.entries(values).map(([ns,value])=>({ns,value}))},
    deepseekAccount:account?{resolveToken:async endpoint=>{calls.push({accountEndpoint:endpoint});return endpoint.startsWith('https://account.test/')?'account-token':undefined}}:undefined,
    credentials:{resolve:async ref=>{calls.push({credentialRef:ref});return {value:'api-key'}}},
  }[name]}}
  return {calls,ctx,values,search:createBackgroundSearch(ctx,{loadProvider:async()=>modules})}
}

test('background Messages search uses signed-in account without a live agent, forwarding cancellation and result cap',async()=>{
 const f=fixture();const signal=AbortSignal.timeout(10000)
 const result=await f.search({query:'release',maxResults:1},signal)
 assert.equal(result.sources.length,1)
 const call=f.calls.find(x=>x.request)
 assert.equal(call.token,'account-token');assert.equal(call.signal,signal);assert.equal(call.request.maxResults,1)
 assert.equal(call.options.model,'search-model');assert.equal(call.options.maxUses,2)
 assert.equal(f.calls.some(x=>x.credentialRef),false)
 assert.deepEqual(f.calls[0],{accountEndpoint:'https://account.test/v1/messages'})
})

test('Search API switch and live settings are honored on the next invocation',async()=>{
 const f=fixture({provider:'deepseek-search-api'})
 await f.search({query:'first',maxResults:2})
 assert.equal(f.calls.find(x=>x.request).options.count,3)
 f.values['web-deepseek-api'].count=7
 await f.search({query:'second',maxResults:2})
 assert.equal(f.calls.filter(x=>x.request).at(-1).options.count,7)
 assert.equal(f.calls[0].accountEndpoint,'https://account.test/tools/search')
})

test('signed-out search keeps normal credential fallback; unapproved endpoints never receive account tokens',async()=>{
 for(const signedOut of [true,false]){
  const f=fixture({account:!signedOut})
  if(!signedOut) f.values['web-search-deepseek'].baseURL='https://custom.test/v1'
  await f.search({query:'test'})
  const call=f.calls.find(x=>x.request)
  assert.equal(call.token,undefined);assert.equal(call.key,'api-key')
  assert.ok(f.calls.some(x=>x.credentialRef==='SEARCH_KEY'))
 }
})

test('non-DeepSeek providers retain the registered web service path',async()=>{
 const f=fixture({provider:'exa'})
 await f.search({query:'test'})
 assert.deepEqual(f.calls,[{delegated:true}])
})

test('native DSH providers send account auth and keep their protocol/result mapping', async t=>{
 const calls=[]
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  calls.push({url:String(url),headers:init.headers,body:JSON.parse(init.body)})
  return String(url).endsWith('/messages')
   ? Response.json({content:[{type:'web_search_tool_result',content:[{type:'web_search_result',url:'https://example.com/a',title:'A'},{type:'web_search_result',url:'https://example.com/b',title:'B'}]}]})
   : Response.json({results:[{url:'https://example.com/a',title:'A',snippet:'A result',date:null}]})
 })
 for(const provider of ['deepseek-official','deepseek-search-api']) {
  const f=fixture({provider})
  const search=createBackgroundSearch(f.ctx,{loadProvider:kind=>import(new URL('../deepseek-harness/packages/web/'+(kind==='messages'?'web-search-deepseek':'web-deepseek-api')+'/lib/index.js',import.meta.url))})
  const result=await search({query:'release',maxResults:1},AbortSignal.timeout(10000))
  assert.equal(result.sources.length,1)
  assert.equal(result.sources[0].url,'https://example.com/a')
  const sent=calls.at(-1)
  assert.equal(sent.headers['x-dsh-auth-token'],'account-token')
  assert.equal(sent.headers['authorization'],undefined)
  if(provider==='deepseek-official') {
   assert.equal(sent.body.model,'search-model')
   assert.equal(result.truncated,true)
  } else assert.equal(sent.body.count,1)
 }
})
