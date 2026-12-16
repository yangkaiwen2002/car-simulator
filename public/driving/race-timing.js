// Sample race progress at shared timing lines spaced no more than five
// metres apart. The divisions include both sector boundaries and the line.
export function createRaceTiming(length){
  const sectorLines=Math.ceil(length/15),perLap=3*sectorLines;
  const slots=perLap+2;
  const timing={bestSectors:[Infinity,Infinity,Infinity],fastest:null};

  function driver(){
    return {
      times:new Float64Array(slots),latest:-1,
      sectors:[],previous:[],personal:[Infinity,Infinity,Infinity],sectorStart:0,
    };
  }

  function record(car,from,now,dt){
    const data=car.timing;
    if(car.d<=from||car.d<0)return;
    const last=Math.floor(car.d/length*perLap);
    // Only the first forward crossing counts, including after a spin.
    for(let k=data.latest+1;k<=last;k++){
      const distance=k*length/perLap;
      const time=now-dt*(car.d-distance)/(car.d-from);
      data.times[k%slots]=time;
      data.latest=k;
      if(!k||k%sectorLines)continue;
      const i=(k/sectorLines-1)%3;
      const split=time-data.sectorStart;
      data.sectors.push({time:split,improved:split<data.personal[i]});
      data.sectorStart=time;
      data.personal[i]=Math.min(split,data.personal[i]);
      timing.bestSectors[i]=Math.min(split,timing.bestSectors[i]);
      if(i===2){
        data.previous=data.sectors;
        data.sectors=[];
      }
    }
  }

  // Compare the instant both cars passed the same line. After a pass or
  // reversal, fall back to metres until there is a valid shared sample.
  function gap(front,back){
    if(front.finish!==null&&back.finish!==null){
      if(front.completed!==back.completed)return {laps:front.completed-back.completed};
      return {seconds:back.finish-front.finish};
    }
    const distance=Math.max(0,front.d-back.d);
    if(distance>=length)return {laps:Math.floor(distance/length)};
    const a=front.timing,b=back.timing,k=b.latest;
    if(k>=0&&a.latest>=k&&a.latest-k<slots&&back.d>=k*length/perLap-.01){
      const seconds=b.times[k%slots]-a.times[k%slots];
      if(seconds>=0)return {seconds};
    }
    return {metres:distance};
  }

  return Object.assign(timing,{driver,record,gap});
}

export function raceSplits(race){
  const car=race.you,data=car.timing;
  const hold=car.last!==null&&race.elapsed-car.lastCross<4;
  const splits=hold?data.previous:data.sectors;
  return race.timing.bestSectors.map((best,i)=>{
    const split=splits[i];
    if(!split)return {time:null,color:i===splits.length&&!hold?'active':''};
    return {time:split.time,color:split.time<=best?'purple':split.improved?'green':'yellow'};
  });
}

export function formatRaceGap(gap){
  if(gap.laps!==undefined)return '+'+gap.laps+' 圈';
  if(gap.seconds!==undefined)return '+'+gap.seconds.toFixed(3);
  return Math.round(gap.metres)+' m';
}
