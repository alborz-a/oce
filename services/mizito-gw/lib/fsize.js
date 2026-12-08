// Sizes of imported files. The gateway never touches the rclone photo mount: a lookup there can hang for many minutes
// in uninterruptible sleep, which also blocks a restart. Sizes come from a local index of the bucket listing,
// written by `alb prj oce file-sizes`. A missing index or key shows size 0.
const fs=require('fs'),path=require('path');
const FILE=process.env.MIZITO_FILE_SIZES||path.join(__dirname,'..','..','data','file-sizes.json');
let map={};try{map=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch(e){console.log('WARN file sizes unavailable',e.code||e.message)}
module.exports={get:k=>map[k.replace(/^mizito\//,'')]||0};
