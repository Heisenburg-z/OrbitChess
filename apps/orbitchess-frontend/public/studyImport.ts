import {Chess} from 'chess.js';
import {parseGames,type ParseTreeSeparateComments} from '@mliebelt/pgn-parser';
import {MAX_IMPORT_CHARS,MAX_IMPORT_GAMES,MAX_NODES,MAX_DEPTH,MAX_VARIATION_LEVELS,cleanNags,cleanNote,newStudy,safeTags,type Study} from './studyModel';

/** Limit nesting before entering the recursive PGN parser. Parentheses inside
 * comments and escaped tag strings are text, not variation delimiters. */
function preflight(pgn:string){
 if(!pgn.trim())throw Error('Paste a PGN game or choose a PGN file.');
 if(pgn.length>MAX_IMPORT_CHARS)throw Error('PGN is too large (128,000 characters maximum). Split it into smaller files.');
 let depth=0,brace=false,string=false,line=false,escaped=false;
 for(const c of pgn){
  if(line){if(c==='\n'||c==='\r')line=false;continue;}
  if(brace){if(c==='}')brace=false;continue;}
  if(string){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')string=false;continue;}
  if(c==='{')brace=true;else if(c==='"')string=true;else if(c===';')line=true;
  else if(c==='('){if(++depth>MAX_VARIATION_LEVELS)throw Error('PGN variation nesting exceeds 32 levels.');}
  else if(c===')'&&--depth<0)throw Error('Unbalanced PGN variations.');
 }
 if(depth!==0||brace||string)throw Error('PGN has an unclosed variation, comment or tag.');
}
type ParsedMove=ParseTreeSeparateComments['moves'][number];
type Diagram=NonNullable<ParseTreeSeparateComments['gameComment']>[number];
function diagramText(diag:Diagram){return [
 diag.comment,diag.clk&&'[%clk '+diag.clk+']',diag.eval!=null?'[%eval '+diag.eval+']':'',diag.emt&&'[%emt '+diag.emt+']',diag.egt&&'[%egt '+diag.egt+']',diag.mct&&'[%mct '+diag.mct+']',
 diag.colorArrows?.length?'[%cal '+diag.colorArrows.join(',')+']':'',diag.colorFields?.length?'[%csl '+diag.colorFields.join(',')+']':''
].filter(Boolean).join(' ');}
const commentOf=(move:ParsedMove)=>cleanNote([...(move.commentMove??[]),...(move.commentDiag??[]).map(diagramText)].filter(Boolean).join('\n'));
export function importPgn(text:string):Study[]{
 const pgn=text.replace(/^\uFEFF/,'');preflight(pgn);
 let parsed:ParseTreeSeparateComments[];
 try{parsed=parseGames(pgn,{startRule:'games',comments:'separate'});}catch{throw Error('PGN could not be read. Check the game notation, tags and parentheses.');}
 if(!parsed.length)throw Error('No chess games found.');
 if(parsed.length>MAX_IMPORT_GAMES)throw Error('Import up to '+MAX_IMPORT_GAMES+' games at a time.');
 return parsed.map((game,index)=>{
  try{
   const rawTags=(game.tags??{}) as Record<string,unknown>,tags=safeTags(rawTags),title=tags.White||tags.Black?(tags.White||'?')+' vs '+(tags.Black||'?'):tags.Event&&tags.Event!=='?'?tags.Event:'Imported game '+(index+1);
   if(rawTags.SetUp==='1'&&typeof rawTags.FEN!=='string')throw Error('SetUp tag requires a valid FEN.');
   const study=newStudy('import-'+index,title,typeof rawTags.FEN==='string'?rawTags.FEN:undefined,tags);
   study.nodes[0].note=cleanNote((game.gameComment??[]).map(diagramText).filter(Boolean).join('\n'));
   function append(moves:ParsedMove[],base:number,baseFen:string,depth:number){
    const board=new Chess(baseFen);let parent=base;
    for(const move of moves){
     if(study.nodes.length>=MAX_NODES||depth>=MAX_DEPTH)throw Error('Study exceeds the move/variation limit.');
     const before=board.fen(),notation=move.notation.notation;
     let legal;try{legal=board.move(notation);}catch{throw Error('Illegal or unsupported move: '+notation);}
     const id=study.nodes.length;
     study.nodes.push({parent,san:legal.san,note:commentOf(move),nags:cleanNags(move.nag)});
     for(const variation of move.variations)append(variation,parent,before,depth);
     parent=id;depth++;
    }
   }
   append(game.moves,0,study.fen,0);
   if(study.nodes.length===1&&typeof rawTags.FEN!=='string'&&!study.nodes[0].note)throw Error('Game has no moves.');
   return study;
  }catch(e){throw Error('Game '+(index+1)+': '+(e instanceof Error?e.message:'Invalid chess game.'));}
 });
}
