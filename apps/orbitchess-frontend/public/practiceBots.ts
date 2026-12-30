// Fictional characters personalize the five existing Stockfish presets.
// Skill and search time are intentionally unchanged.
export const PRACTICE_BOTS = [
 {id:'pip',name:'Pip',title:'The eager rookie',label:'Beginner',skill:0,ms:250,color:'#78efae',bg:'#193b32',description:'A curious little pawn with big dreams.',greeting:'Ready when you are! Every move is a lesson.',thinking:'Hmm… one square at a time!',reply:'Your turn! Show me something new.'},
 {id:'nova',name:'Nova',title:'The space cadet',label:'Easy',skill:5,ms:350,color:'#6ee9ff',bg:'#173746',description:'A fearless explorer of the center.',greeting:'Let’s chart a course through the board.',thinking:'Scanning the star map…',reply:'Your move, captain.'},
 {id:'rook',name:'Rooko',title:'The fortress builder',label:'Intermediate',skill:10,ms:500,color:'#ffb470',bg:'#473327',description:'A sturdy defender who loves open files.',greeting:'My fortress is ready. Can you break through?',thinking:'Inspecting the ramparts…',reply:'The gates are open. Make your move.'},
 {id:'vex',name:'Vex',title:'The silent tactician',label:'Advanced',skill:15,ms:750,color:'#c2a2ff',bg:'#322b49',description:'A masked strategist with a sharp eye.',greeting:'Every square tells a story. Find the twist.',thinking:'Looking between the lines…',reply:'What will your next move reveal?'},
 {id:'prime',name:'Orbit Prime',title:'The cosmic champion',label:'Expert',skill:20,ms:1200,color:'#ffdb78',bg:'#493b25',description:'The final boss of the Orbit galaxy.',greeting:'Welcome to the final orbit. Make it count.',thinking:'Calculating the next orbit…',reply:'The board awaits your answer.'},
] as const;
export type PracticeBot=typeof PRACTICE_BOTS[number];
