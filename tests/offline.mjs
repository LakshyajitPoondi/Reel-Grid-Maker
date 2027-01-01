import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {wav} from './sound.mjs'
import {execFileSync} from 'node:child_process'
const b=await chromium.launch({channel:'chrome'})
try{
const p=await b.newPage({offline:true})
p.setDefaultTimeout(25000)
p.on('pageerror',e=>console.log(e.message.slice(0,300)))
await p.goto(pathToFileURL('GridStudio.html').href+'#grid')
await p.locator('.photos img').first().waitFor()
console.log(await p.title(),await p.locator('.photos img').count())
await p.locator('input[accept^=audio]').setInputFiles(wav(120))
await p.getByText('pulse-120.wav').first().waitFor()
await p.getByText('Advanced editor').click()
await p.getByText('Export settings').click()
const d=p.locator('dialog.export')
await d.getByLabel('Range').selectOption('1')
await d.getByLabel('End (s)').fill('1')
await d.getByText(/Estimated/).waitFor()
const video=p.waitForEvent('download')
await d.getByText('Export MP4').click()
await p.waitForTimeout(3000)
console.log(await d.innerText())
const file=await (await video).path()
console.log(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,duration',file],{encoding:'utf8'}))
}finally{await b.close()}
