import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

async function run() {
  const tempDir=fs.mkdtempSync(path.join(os.tmpdir(),'apay-games-'));
  process.env.DATABASE_PATH=path.join(tempDir,'games.sqlite');
  const [{runMigrations},{getDatabase},{userRepository},{transactionRepository},{createGamesRouter}]=await Promise.all([
    import('../src/db/migrator.js'),import('../src/db/connection.js'),import('../src/db/repositories/user.repository.js'),import('../src/db/repositories/transaction.repository.js'),import('../src/games/router.js'),
  ]);
  let server: ReturnType<express.Application['listen']>|undefined;
  try {
    runMigrations();
    const player=userRepository.create({email:'player@test.et',password:'secure-password-123',name:'Game Player',merchant_name:'Player account'});
    const admin=userRepository.create({email:'admin-game@test.et',password:'secure-password-123',name:'Game Admin',merchant_name:'A-Pay',role:'admin'});
    const playerToken=userRepository.createSession(player.id); const adminToken=userRepository.createSession(admin.id);
    const now=Math.floor(Date.now()/1000);
    transactionRepository.insert({order_id:'verified-deposit',type:'deposit',payment_system:'telebirr_fast_p2p',amount:500,currency:'ETB',status:'Success',custom_transaction_id:'deposit-1',custom_user_id:player.id,merchant_id:player.id,system_fee:0,net_amount:500,fee_rate:0,created_at:now});
    const requireAuth:express.RequestHandler=(req,res,next)=>{const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');const user=userRepository.validateSession(token);if(!user)return res.status(401).json({message:'unauthorized'});res.locals.authUser=user;next();};
    const requireAdmin:express.RequestHandler=(req,res,next)=>{if(res.locals.authUser?.role!=='admin')return res.status(403).json({message:'forbidden'});next();};
    const app=express();app.use(express.json());app.use('/api/games',createGamesRouter(requireAuth,requireAdmin));
    server=app.listen(0);await new Promise<void>(resolve=>server!.once('listening',resolve));
    const address=server.address();assert(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}`;
    async function request(url:string,token:string,init:RequestInit={}){const response=await fetch(`${base}${url}`,{...init,headers:{Authorization:`Bearer ${token}`,...(init.body?{'Content-Type':'application/json'}:{}),...init.headers}});return {status:response.status,body:await response.json() as any};}

    const draw=await request('/api/games/admin/draws',adminToken,{method:'POST',body:JSON.stringify({title:'Test Lucky Draw',description:'Integration test',entry_fee:25,prize_amount:1000,max_tickets:8,starts_at:now-5,closes_at:now+60})});
    assert.equal(draw.status,201);const drawId=draw.body.id as string;
    const ticketKey=crypto.randomUUID();
    const ticket=await request(`/api/games/draws/${drawId}/tickets`,playerToken,{method:'POST',headers:{'Idempotency-Key':ticketKey}});
    assert.equal(ticket.status,201);assert.match(ticket.body.ticket_number,/^AP-[0-9A-F]+$/);assert.equal(ticket.body.wallet_balance,475);
    const retry=await request(`/api/games/draws/${drawId}/tickets`,playerToken,{method:'POST',headers:{'Idempotency-Key':ticketKey}});
    assert.equal(retry.status,200);assert.equal(retry.body.ticket_number,ticket.body.ticket_number);assert.equal(retry.body.wallet_balance,475);
    const gameTransactions=transactionRepository.findAll({merchant_id:player.id}).filter(tx=>tx.payment_system==='apay_wallet');assert.equal(gameTransactions.length,1);assert.equal(gameTransactions[0].type,'withdrawal');

    getDatabase().prepare('UPDATE lucky_draws SET closes_at=? WHERE id=?').run(now-1,drawId);
    const drawSummary=await request('/api/games/summary',playerToken);const completedDraw=drawSummary.body.draws.find((item:any)=>item.id===drawId);
    assert.equal(completedDraw.status,'completed');assert.equal(completedDraw.winner_name,'Game Player');assert.equal(drawSummary.body.wallet_balance,1475);
    const prizeTx=transactionRepository.findAll({merchant_id:player.id}).find(tx=>tx.custom_transaction_id===`draw_prize:${drawId}`);assert.equal(prizeTx?.type,'deposit');

    const room=await request('/api/games/admin/bingo/rooms',adminToken,{method:'POST',body:JSON.stringify({title:'Test Bingo',entry_fee:20,prize_amount:100,pattern:'horizontal',starts_at:now-5})});
    assert.equal(room.status,201);const roomId=room.body.id as string;
    const join=await request(`/api/games/bingo/rooms/${roomId}/join`,playerToken,{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()}});
    assert.equal(join.status,201);assert.equal(join.body.card.length,25);assert.equal(join.body.card[12],0);assert.equal(join.body.wallet_balance,1455);
    for(let col=0;col<5;col++)for(let row=0;row<5;row++){const value=join.body.card[row*5+col];if(value!==0)assert(value>=col*15+1&&value<=(col+1)*15,`Bingo column ${col} must contain its standard number range`);}
    const startRoom=await request(`/api/games/admin/bingo/rooms/${roomId}/start`,adminToken,{method:'POST'});assert.equal(startRoom.status,200);
    const invalidClaim=await request(`/api/games/bingo/rooms/${roomId}/claim`,playerToken,{method:'POST'});assert.equal(invalidClaim.status,422);
    const targetRow=join.body.card.slice(0,5).filter((n:number)=>n!==0);const calls=new Set<number>();
    for(let i=0;i<75&&!targetRow.every((n:number)=>calls.has(n));i++){const called=await request(`/api/games/admin/bingo/rooms/${roomId}/call`,adminToken,{method:'POST'});assert.equal(called.status,200);calls.add(called.body.number);}
    assert(targetRow.every((n:number)=>calls.has(n)),'server calls must eventually complete the winning row');
    const liveSummary=await request('/api/games/summary',playerToken);const liveRoom=liveSummary.body.rooms.find((item:any)=>item.id===roomId);assert(liveRoom.called_count>=calls.size);assert(liveRoom.last_called>=1&&liveRoom.last_called<=75);
    const claim=await request(`/api/games/bingo/rooms/${roomId}/claim`,playerToken,{method:'POST'});assert.equal(claim.status,200);assert.equal(claim.body.prize,100);assert.equal(claim.body.wallet_balance,1555);
    const duplicateClaim=await request(`/api/games/bingo/rooms/${roomId}/claim`,playerToken,{method:'POST'});assert.equal(duplicateClaim.status,409);
    console.log('✓ Game integration: wallet debit, idempotent ticket, secure draw payout, Bingo validation and prize credit.');
  } finally {
    if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));
    const {closeDatabase}=await import('../src/db/connection.js');closeDatabase();fs.rmSync(tempDir,{recursive:true,force:true});
  }
}

run().catch(error=>{console.error('GAME INTEGRATION TEST FAILED:',error);process.exit(1);});
