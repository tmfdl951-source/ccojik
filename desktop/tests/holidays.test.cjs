const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const desk={};vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../desk/js/holidays.js'),'utf8'),{window:{DESK:desk}});
const names=s=>Array.from(desk.holidays.onDate(s),x=>x.name);
const publicDay=s=>desk.holidays.onDate(s).some(x=>x.holiday);
test('Korean official holiday tables and annual rule changes',()=>{
 for(const [day,label] of Object.entries({
  '2024-02-12':'대체공휴일 (설날)','2024-10-01':'임시공휴일','2025-01-27':'임시공휴일','2025-05-06':'대체공휴일 (부처님오신날)','2025-06-03':'대통령선거','2025-10-08':'대체공휴일 (추석)',
  '2026-02-17':'설날','2026-03-02':'대체공휴일 (삼일절)','2026-05-01':'노동절','2026-05-25':'대체공휴일 (부처님오신날)','2026-07-17':'제헌절','2026-09-25':'추석','2026-12-25':'성탄절',
  '2027-02-09':'대체공휴일 (설날)','2027-05-03':'대체공휴일 (노동절)','2027-05-13':'부처님오신날','2027-07-19':'대체공휴일 (제헌절)','2027-09-15':'추석','2027-10-11':'대체공휴일 (한글날)','2027-12-27':'대체공휴일 (성탄절)'
 })){assert(names(day).includes(label),day+': '+names(day));assert(publicDay(day));}
 assert(!publicDay('2026-09-28'),'Saturday-only overlap of Chuseok does not create substitute');
 assert(!publicDay('2027-06-07'),'Memorial Day has no substitute');
 assert(!publicDay('2025-07-17'));assert(!publicDay('2025-05-01'));
 assert.equal(names('2025-05-05').length,2);
 assert(!publicDay('2026-03-03'));assert(names('2026-03-03').includes('정월대보름'));
 assert(desk.holidays.isConfirmed(2027));assert(!desk.holidays.isConfirmed(2028));assert(publicDay('2028-12-25'));
});
