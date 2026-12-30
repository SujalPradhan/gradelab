// Where the assistant's server lives. It holds the AI Pipe key and the rate limits (see api/grade.js and the README).
// On the server's own host the page uses it directly; on GitHub Pages it uses the address below. Leave it empty to switch the assistant off.
const SERVER='';
export const PROXY=typeof location==='undefined'?'':location.hostname.endsWith('.vercel.app')?'/api/grade':SERVER;
