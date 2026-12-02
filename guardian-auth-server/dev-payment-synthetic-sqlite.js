'use strict';

const HASH=/^[a-f0-9]{64}$/;
const validHash=value=>typeof value==='string'&&HASH.test(value);

// Dedicated synthetic database handle only. No production connection or
// payment adapter is registered here. SQLite arbitrates all unique keys.
function createSyntheticPaymentSqliteStore({db,mode}={}){
 if(mode!=='TEST_ONLY_SYNTHETIC'||!db||typeof db.prepare!=='function')
  throw Error('SYNTHETIC_PAYMENT_SQLITE_REQUIRED');

 db.exec(`
  CREATE TABLE IF NOT EXISTS synthetic_payment_reservations (
   request_key TEXT PRIMARY KEY NOT NULL,
   application_key TEXT UNIQUE NOT NULL,
   pass_key TEXT UNIQUE NOT NULL,
   reference_key TEXT UNIQUE NOT NULL,
   intent_digest TEXT NOT NULL
  ) STRICT
 `);
 const find=db.prepare('SELECT intent_digest FROM synthetic_payment_reservations WHERE request_key=?');
 const insert=db.prepare(`
  INSERT INTO synthetic_payment_reservations VALUES (?,?,?,?,?)
  ON CONFLICT DO NOTHING
 `);
 return Object.freeze({kind:'SQLITE_DEV_SIMULATION',
  reserve({keys,digest,requestKey}){
   if(!keys||keys.request!==requestKey||
      ![requestKey,keys.application,keys.pass,keys.providerReference,digest].every(validHash))
    throw Error('SYNTHETIC_PAYMENT_RESERVATION_INVALID');
   const written=insert.run(requestKey,keys.application,keys.pass,keys.providerReference,digest);
   if(written.changes===1)return {kind:'SIMULATED_CREATE'};
   const prior=find.get(requestKey);
   return {kind:prior?.intent_digest===digest?'REPLAY':'CONFLICT'};
  }
 });
}

module.exports={createSyntheticPaymentSqliteStore};
