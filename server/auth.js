import jwt from 'jsonwebtoken';
const secret=()=>process.env.JWT_SECRET;
export function sign(user){ if(!secret()||secret().length<32) throw new Error('JWT_SECRET must contain at least 32 characters.'); return jwt.sign({sub:user.id,role:user.role},secret(),{algorithm:'HS256',expiresIn:'7d',issuer:'ezhuthu-api',audience:'ezhuthu-client'}); }
export function auth(req,res,next){ const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,''); try{ if(!token||!secret()||secret().length<32) throw new Error(); req.auth=jwt.verify(token,secret(),{algorithms:['HS256'],issuer:'ezhuthu-api',audience:'ezhuthu-client'}); next(); }catch{return res.status(401).json({error:'Please sign in again.'});} }
