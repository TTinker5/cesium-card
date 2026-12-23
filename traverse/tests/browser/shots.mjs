// Pictures of the opening replay at chosen seconds: node shots.mjs 1,9,30,56  ->  out/desktop-0.png, out/phone-0.png ...
import {start} from './browser.mjs';import fs from 'fs';fs.mkdirSync('out',{recursive:true});
const T=(process.argv[2]||'1,9,16,30,46,56').split(',').map(Number);
for(const o of [{w:1440,h:900,n:'desktop'},{w:393,h:760,phone:true,dpr:2,n:'phone'}]){const {b,p}=await start(o);await p.waitForTimeout(9000);let i=0;for(const t of T){await p.evaluate(t=>traverse.view.film().seek(t),t);await p.waitForTimeout(3000);await p.screenshot({path:`out/${o.n}-${i++}.png`})}await b.close()}
process.exit();
