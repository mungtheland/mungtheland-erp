'use strict';

const ID=/^[A-Za-z0-9._:-]{1,120}$/;
const valid=value=>typeof value==='string'&&ID.test(value);
const options={
 meal:['완료','일부 섭취','안 먹음','해당 없음'],
 stool:['정상','무름','특이사항','확인 안 됨'],
 condition:['좋음','보통','주의 필요']
};
const activities=['실내놀이','야외놀이','휴식'];
const unavailable=()=>({status:'UNAVAILABLE'});

function createManualOpeningDiary({ledger,authenticateStaff,authenticateGuardian,readBooking,now=()=>new Date().toISOString()}={}){
 if(ledger?.kind!=='LOCAL_MANUAL_OPENING_REVIEW'||
    ![authenticateStaff,authenticateGuardian,readBooking,now].every(port=>typeof port==='function'))
  throw Error('MANUAL_DIARY_TRUSTED_PORTS_REQUIRED');

 return Object.freeze({
  async publish(token,{bookingId,checklist}={}){
   if(typeof token!=='string'||!token||!valid(bookingId))return unavailable();
   try{
    const staff=await authenticateStaff(token);
    if(staff?.status!=='active'||staff.role!=='staff'||!valid(staff.staffId))return unavailable();
    if(!checklist||Object.keys(checklist).length!==4||
       !Object.entries(options).every(([key,values])=>values.includes(checklist[key]))||
       !Array.isArray(checklist.activities)||checklist.activities.length>activities.length||
       new Set(checklist.activities).size!==checklist.activities.length||
       !checklist.activities.every(value=>activities.includes(value)))return {status:'INVALID_CHECKLIST'};
    const booking=await readBooking(bookingId);
    if(booking?.bookingId!==bookingId||booking.state!=='하원 완료'||!valid(booking.customerId)||
       !Number.isFinite(Date.parse(booking.checkInAt))||!Number.isFinite(Date.parse(booking.checkOutAt))||
       Date.parse(booking.checkOutAt)<Date.parse(booking.checkInAt))return unavailable();
    const publishedAt=now();
    if(!Number.isFinite(Date.parse(publishedAt)))return unavailable();
    const report={
     checkInAt:booking.checkInAt,checkOutAt:booking.checkOutAt,
     meal:checklist.meal,stool:checklist.stool,condition:checklist.condition,
     activities:activities.filter(value=>checklist.activities.includes(value))
    };
    return {status:ledger.publishDiary({bookingId,customerId:booking.customerId,
     staffId:staff.staffId,report,publishedAt})};
   }catch(_){return {status:'REVIEW_REQUIRED'};}
  },

  async read(token,{bookingId}={}){
   if(typeof token!=='string'||!token||!valid(bookingId))return unavailable();
   try{
    const guardian=await authenticateGuardian(token);
    if(guardian?.role!=='guardian'||!valid(guardian.customerId))return unavailable();
    const current=await readBooking(bookingId);
    if(current?.bookingId!==bookingId||current.customerId!==guardian.customerId||
       current.state!=='하원 완료')return unavailable();
    const report=ledger.getDiary(bookingId,guardian.customerId);
    return report?{status:'PUBLISHED',report}:unavailable();
   }catch(_){return unavailable();}
  }
 });
}
module.exports={createManualOpeningDiary};
