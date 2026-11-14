import {saveAndroidFile} from './android-bridge.js';

export async function exportPerformanceReport(report,{nativeRequired=false,nativeSave=saveAndroidFile,downloadURLs,document=globalThis.document,now=()=>new Date()}={}){
 if(!report||report.schema!=='wanxiang-performance-v1'||!(report.totalFrames>0))throw new Error('还没有战场采样，请先开始采样并复现卡顿');
 const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),name=`wanxiang-performance-${now().toISOString().replace(/[:.]/g,'-')}.json`;
 if(await nativeSave(blob,name))return{started:true,method:'native',name};
 if(nativeRequired)throw new Error('系统保存窗口未启动，请稍后重试');
 const url=downloadURLs.create(blob,30000),anchor=document.createElement('a');anchor.href=url;anchor.download=name;document.body.append(anchor);try{anchor.click();}finally{anchor.remove();}return{started:true,method:'download',name};
}
