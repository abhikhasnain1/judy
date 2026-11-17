import {build} from 'esbuild';
import {copyFile} from 'node:fs/promises';
process.chdir(import.meta.dirname);
await build({entryPoints:['entry.js'],bundle:true,minify:true,format:'iife',target:'chrome110',outfile:'../ui/vendor/frameworks.js'});
await copyFile('node_modules/gridstack/dist/gridstack.min.css','../ui/vendor/gridstack.min.css');
await copyFile('node_modules/@shoelace-style/shoelace/dist/themes/light.css','../ui/vendor/shoelace-light.css');
