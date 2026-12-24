/* 대한민국 공휴일·명절. 2024~2027 한국천문연구원 달력자료 + 공휴일 규정 개정/임시공휴일.
   https://astro.kasi.re.kr/life/post/almanac
   https://www.law.go.kr/lsInfoP.do?lsiSeq=285779
   다른 연도는 한국 음력(dangi)과 현행 규칙으로 추정, 임시공휴일은 별도 업데이트 필요. */
(function(DESK){
  'use strict';
  const calendar=new Map();
  const key=d=>d.toISOString().slice(0,10);
  const date=(y,m,d)=>new Date(Date.UTC(y,m-1,d,12));
  const shift=(d,n)=>new Date(d.getTime()+n*86400000);
  const fixed=[['01-01','신정'],['03-01','삼일절'],['05-05','어린이날'],['06-06','현충일'],['08-15','광복절'],['10-03','개천절'],['10-09','한글날'],['12-25','성탄절']];
  // 설날, 석가탄신일, 추석: 확정된 양력 날짜 / 기타 명절.
  const confirmed={
    2024:{lunar:['02-10','05-15','09-17'],extra:[['04-10','국회의원선거'],['10-01','임시공휴일']],folk:['02-24','04-05','06-10','08-10','07-15','07-25','08-14']},
    2025:{lunar:['01-29','05-05','10-06'],extra:[['01-27','임시공휴일'],['06-03','대통령선거']],folk:['02-12','04-05','05-31','08-29','07-20','07-30','08-09']},
    2026:{lunar:['02-17','05-24','09-25'],extra:[['06-03','지방선거']],folk:['03-03','04-06','06-19','08-19','07-15','07-25','08-14']},
    2027:{lunar:['02-07','05-13','09-15'],extra:[],folk:['02-21','04-06','06-09','08-08','07-20','07-30','08-09']}
  };
  const folkNames=['정월대보름','한식','단오','칠석','초복','중복','말복'];
  function year(y){
    if(calendar.has(y))return calendar.get(y);
    const map=new Map(), groups=[];
    const from=s=>new Date(y+'-'+s+'T12:00:00Z');
    const add=(d,name,holiday=true,short=name)=>{
      const k=key(d),entry=map.get(k)||[];
      if(!entry.some(e=>e.name===name))entry.push({name,short,holiday});
      map.set(k,entry);
    };
    const group=(ds,name,weekend='both')=>{
      groups.push({ds,name,weekend});
      ds.forEach((d,i)=>add(d,ds.length===3&&i!==1?name+' 연휴':name,true,ds.length===3&&i!==1?name+'연휴':name==='부처님오신날'?'부처님오신날':name));
    };
    for(const [s,n] of fixed){
      const eligible=n==='신정'||n==='현충일'?'none':n==='성탄절'&&y<2023?'none':y<2021&&n!=='어린이날'?'none':'both';
      group([from(s)],n,eligible);
    }
    if(y>=2026){group([from('05-01')],'노동절');group([from('07-17')],'제헌절');}
    else {add(from('05-01'),'근로자의 날',false,'근로자의날');add(from('07-17'),'제헌절',false);}
    let lunar=confirmed[y]?.lunar.map(from);
    if(!lunar){
      lunar=[];
      try{
        const f=new Intl.DateTimeFormat('en-u-ca-dangi',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric'});
        if(f.resolvedOptions().calendar==='dangi'){
          for(let d=date(y,1,1);d.getUTCFullYear()===y;d=shift(d,1)){
            const parts=f.formatToParts(d),m=parts.find(p=>p.type==='month')?.value,day=parts.find(p=>p.type==='day')?.value;
            if(m==='1'&&day==='1')lunar[0]=d;
            if(m==='4'&&day==='8')lunar[1]=d;
            if(m==='8'&&day==='15')lunar[2]=d;
            if(m==='1'&&day==='15')add(d,'정월대보름',false);
            if(m==='5'&&day==='5')add(d,'단오',false);
            if(m==='7'&&day==='7')add(d,'칠석',false);
          }
        }
      }catch(_){/* Only known solar holidays if the browser lacks Korean lunar calendar. */}
    }
    if(lunar[0])group([-1,0,1].map(n=>shift(lunar[0],n)),'설날',y>=2014?'sun':'none');
    if(lunar[1])group([lunar[1]],'부처님오신날',y>=2023?'both':'none');
    if(lunar[2])group([-1,0,1].map(n=>shift(lunar[2],n)),'추석',y>=2014?'sun':'none');
    for(const [s,n] of confirmed[y]?.extra||[])add(from(s),n);
    confirmed[y]?.folk.forEach((s,i)=>add(from(s),folkNames[i],false));
    // One substitute per holiday group; skip weekends and existing public holidays.
    // A weekday overlap between eligible holidays triggers a substitute, but not two for one overlap.
    const collisions=new Set();
    const publicAt=d=>(map.get(key(d))||[]).filter(e=>e.holiday);
    const pending=[];
    for(const g of groups){
      if(g.weekend==='none')continue;
      const weekend=g.ds.some(d=>d.getUTCDay()===0||(g.weekend==='both'&&d.getUTCDay()===6));
      const overlap=g.ds.find(d=>d.getUTCDay()!==0&&d.getUTCDay()!==6&&publicAt(d).length>1&&!collisions.has(key(d)));
      if(overlap)collisions.add(key(overlap));
      if(weekend||overlap)pending.push(g);
    }
    pending.sort((a,b)=>a.ds.at(-1)-b.ds.at(-1));
    for(const g of pending){
      let d=shift(g.ds.at(-1),1);
      while([0,6].includes(d.getUTCDay())||publicAt(d).length)d=shift(d,1);
      const name=y===2025&&key(d)==='2025-05-06'?'부처님오신날':g.name;
      add(d,'대체공휴일 ('+name+')',true,'대체공휴일');
    }
    calendar.set(y,map);
    return map;
  }
  function onDate(s){const y=Number(s.slice(0,4));return year(y).get(s)||[];}
  DESK.holidays={onDate,isConfirmed:y=>Object.hasOwn(confirmed,y)};
})(window.DESK);
