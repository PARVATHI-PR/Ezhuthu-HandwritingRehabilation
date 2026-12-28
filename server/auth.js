import jwt from 'jsonwebtoken';
const secret=()=>process.env.JWT_SECRET;
export function sign(user){ if(!secret()) throw new Error('JWT_SECRET is not configured'); return jwt.sign({sub:user.id,role:user.role},secret(),{expiresIn:'7d'}); }
export function auth(req,res,next){ const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,''); try{ if(!token||!secret()) throw new Error(); req.auth=jwt.verify(token,secret()); next(); }catch{return res.status(401).json({error:'Please sign in again.'});} }
