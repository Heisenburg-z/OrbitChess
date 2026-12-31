import {importPgn} from './studyImport';
const scope=globalThis as unknown as {onmessage:(event:MessageEvent<string>)=>void;postMessage:(message:unknown)=>void};
scope.onmessage=event=>{
 try{scope.postMessage({studies:importPgn(event.data)});}catch(error){scope.postMessage({error:error instanceof Error?error.message:'PGN import failed.'});}
};
