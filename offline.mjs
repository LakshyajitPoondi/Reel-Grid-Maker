import {build} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
const {output}=await build({
  publicDir:false,
  plugins:[{name:'inline-grid-workers',enforce:'pre',transform(code,id){
    if(!id.endsWith('/export/run.ts')&&!id.endsWith('/engine/worker.ts'))return
    const worker=id.endsWith('/export/run.ts')?'./worker.ts':'./detect.worker.ts'
    return 'import LocalWorker from "'+worker+'?worker&inline";\n'+code.replace(/new Worker\(new URL\([^)]+\),\s*\{[^}]*\}\)/,'new LocalWorker()')
  }}],
  build:{assetsInlineLimit:100000,write:false,cssCodeSplit:false,modulePreload:false,rollupOptions:{input:'src/main.tsx',output:{inlineDynamicImports:true}}}
})
const asset=(path,type)=>'data:'+type+';base64,'+readFileSync('public/'+path).toString('base64')
const inline=(js,[path,type])=>js.replaceAll('/'+path,asset(path,type))
const js=[['samples.png','image/png'],...['grid','year-recap'].flatMap(id=>[['previews/'+id+'.mp4','video/mp4'],['previews/'+id+'.jpg','image/jpeg']])].reduce(inline,output.find(x=>x.type==='chunk').code).replace(/<\/script/gi,'<\\/script')
const css=output.find(x=>x.fileName.endsWith('.css')).source
const html=readFileSync('index.html','utf8').replace('/grid.svg',asset('grid.svg','image/svg+xml')).replace('</head>',()=>'<style>'+css+'</style></head>').replace(/<script.*<\/script>/,()=>'<script type="module">'+js+'</script>')
writeFileSync('GridStudio.html',html)
