/* SCOPSim core engine: one weekly tick shared by every industry and stream.
   Loads after a scenario pack (scenarios/*.js). Defines the game's globals for the page script:
   constants from the active pack, helpers, initGame(setup), advanceWeek(game, decisions) for solo play and
   advanceAll(games, decisions) for a shared game of up to five players.
   Deterministic: the seeded generator's state is stored on the game (game.seed). Tests: tests/engine.test.js */
    // ---------- Layer registries (see ARCHITECTURE.md): industry scenario packs and functional streams ----------
    const SCENARIOS={
     automotive:{id:"automotive",name:"Automotive parts manufacturing",status:"available"},
     fmcg:{id:"fmcg",name:"FMCG baby products",status:"in development"},
     datacenter:{id:"datacenter",name:"Data center energy",status:"in development"},
    };
    const STREAMS={
     ops:{id:"ops",name:"Logistics and operations",status:"available"},
     marketing:{id:"marketing",name:"Marketing",status:"in development"},
     finance:{id:"finance",name:"Finance",status:"planned"},people:{id:"people",name:"People",status:"planned"},
     product:{id:"product",name:"Product development",status:"planned"},gm:{id:"gm",name:"General management",status:"planned"},
    };
    const ACTIVE_SCENARIO="automotive", ACTIVE_STREAM="ops";
    const PACK = globalThis.SCOPSIM_PACKS[ACTIVE_SCENARIO];
    const {DEMAND,SEASON,WEEKS,NAME,MATS,MAT_STD,BOM,SUPPLIERS,IN_FREIGHT,IN_TRANSIT,IN_REL,FG_FREIGHT,FG_REL,CUST_RATE,UTIL_PTS,CITY,REGION_NAME,START} = PACK;
    const COORDS=CITY;
    const loc=(id)=>`${CITY[id].name}, ${CITY[id].state}`;
    const dist=(a,b)=>Math.hypot(COORDS[a].x-COORDS[b].x,COORDS[a].y-COORDS[b].y);
    const bucket=(mi)=>Math.min(5,Math.max(0,Math.ceil(mi/200)-1));
    const custRate=(mi)=>mi<=50?CUST_RATE[0]:CUST_RATE[Math.min(6,Math.ceil(mi/200))];
    const REGION_OF=(m)=>COORDS[m].ring;

    const fmt=(n)=>Math.round(n).toLocaleString();
    const money=(n)=>(n<0?"-$":"$")+Math.abs(Math.round(n)).toLocaleString();
    let seed=42; const rnd=()=>{seed=(seed*1103515245+12345)%2147483648; return seed/2147483648;};
    const delayPick=(p)=>{const r=rnd();let a=0;for(let i=0;i<4;i++){a+=p[i];if(r<=a)return i;}return 0;};
    const utilCharge=(pct)=>{if(pct<=0)return UTIL_PTS[0][1];
     for(let i=1;i<UTIL_PTS.length;i++){const[a,ca]=UTIL_PTS[i-1],[b,cb]=UTIL_PTS[i];
      if(pct<=b)return ca+(cb-ca)*(pct-a)/(b-a);}
     return 12000+(pct-120)*900;};
    const truckSplit=(lbs)=>{let tl=Math.floor(lbs/11000),rem=lbs-tl*11000;if(rem>=9000){tl++;rem=0;}return{tl,rem};};
    const inFreightCost=(sup,mode,lbs)=>{const[l,t]=IN_FREIGHT[sup][mode];const{tl,rem}=truckSplit(lbs);return(tl*11000*t+rem*l)/100+50;};
    const fgFreightCost=(mode,mi,lbs)=>{const b=bucket(Math.max(200,mi));const T=FG_FREIGHT[mode].T[b],L=FG_FREIGHT[mode].L[b];const{tl,rem}=truckSplit(lbs);return(tl*11000*T+rem*L)/100+50;};

    const clone=(o)=>JSON.parse(JSON.stringify(o));
    const initGame=(dcs)=>({
     phase:"play",week:1,capacity:PACK.START.capacity,capPending:[],scenario:ACTIVE_SCENARIO,stream:ACTIVE_STREAM,
     mat:clone(PACK.START.mat),
     matOpen:clone(PACK.START.matOpen),
     plant:{sp:dcs.plantSp,wo:dcs.plantWo},
     schedule:clone(PACK.START.schedule),
     dcs:dcs.list.map(d=>({...d,inbound:[]})),
     svc:clone(PACK.START.svc),
     share:{},
     ai:PACK.START.rivals.map(name=>({name,svc:0.95,ytdVar:0,ytdShare:0.25})),
     ytd:{variance:0,revenue:0,sold:0,industry:0},
     history:[],
     seed:1+Math.floor(Math.random()*2147483000),   // own random stream per game (shared games override with the match seed)
    });

    // ---------- Weekly tick ----------
    // advanceAll runs one week for every human firm in a game (1 in solo play, up to 5 in a shared game):
    //   1. each firm's own operations: capacity, materials, production, shipments (its own random transit draws)
    //   2. one shared market: every firm's price, promotion and service level compete for the same customers
    //   3. each firm's costs, budget variance and history
    // Computer rivals (game.ai) fill the market up to four firms. With one player the random draws happen in
    // exactly the original order, so solo seasons are unchanged (tests/golden-automotive-seed42.json).
    function opsPhase(g,d,w){
     const E={expedite:0,orderPlace:0,ppv:0,inbound:0,matCarry:0,matFixed:900,matHandle:0,matDemur:0,
              orderProc:0,fgCarry:0,custFreight:0,fgFixedPlant:2500,fgFixedDC:0,fgHandle:0,fgDemur:0,capChg:0,util:0};
     const ng=JSON.parse(JSON.stringify(g));

     ng.capPending=ng.capPending.filter(c=>{if(c.week<=w){ng.capacity=Math.min(14000,ng.capacity+c.hrs);return false;}return true;});
     if(d.capChange){const hrs=Math.max(-5000,Math.min(14000-ng.capacity,d.capChange));
       if(hrs!==0){E.capChg+=Math.abs(hrs)*50;ng.capPending.push({week:w+2,hrs});}}

     ng.matOpen=ng.matOpen.filter(o=>{if(o.arrive<=w){ng.mat[o.mat]+=o.qty;return false;}return true;});

     d.orders.slice(0,6).forEach(o=>{
      if(!o.qty||o.qty<=0)return;
      const sup=SUPPLIERS.find(s=>s.id===o.sup); if(!sup)return;
      const unit=o.qty>=sup.brk?sup.p2:sup.p1;
      E.orderPlace+=50;
      E.ppv+=(unit-MAT_STD[sup.mat])*o.qty;
      E.inbound+=inFreightCost(sup.id,o.mode,o.qty);
      const tt=IN_TRANSIT[sup.id][o.mode][o.qty>=9000?1:0];
      ng.matOpen.push({mat:sup.mat,qty:o.qty,arrive:w+tt+delayPick(IN_REL[o.mode])});
     });

     const addSched=(wk,sp,wo)=>{if(!ng.schedule[wk])ng.schedule[wk]={sp:0,wo:0};
       ng.schedule[wk].sp=Math.max(0,ng.schedule[wk].sp+sp);ng.schedule[wk].wo=Math.max(0,ng.schedule[wk].wo+wo);};
     addSched(w+2,d.reg.sp,d.reg.wo);
     if(d.exp.sp||d.exp.wo){addSched(w+1,d.exp.sp,d.exp.wo);E.expedite+=2*(Math.abs(d.exp.sp)+Math.abs(d.exp.wo));}
     if(d.rush.sp||d.rush.wo){addSched(w,d.rush.sp,d.rush.wo);E.expedite+=3.5*(Math.abs(d.rush.sp)+Math.abs(d.rush.wo));}
     let plan={...(ng.schedule[w]||{sp:0,wo:0})};
     const maxHrs=ng.capacity*1.2;
     let hrs=plan.sp*5+plan.wo*4;
     if(hrs>maxHrs){const k=maxHrs/hrs;plan.sp=Math.floor(plan.sp*k);plan.wo=Math.floor(plan.wo*k);}
     let scale=1;
     MATS.forEach(m=>{const need=plan.sp*BOM.sp[m]+plan.wo*BOM.wo[m];
       if(need>0&&need>ng.mat[m])scale=Math.min(scale,ng.mat[m]/need);});
     if(scale<1){const cutS=plan.sp-Math.floor(plan.sp*scale),cutW=plan.wo-Math.floor(plan.wo*scale);
       plan.sp-=cutS;plan.wo-=cutW;E.expedite+=3.5*(cutS+cutW);}
     let matUsed=0;
     MATS.forEach(m=>{const use=plan.sp*BOM.sp[m]+plan.wo*BOM.wo[m];ng.mat[m]-=use;matUsed+=use;});
     E.matHandle+=matUsed*0.06;
     ng.plant.sp+=plan.sp; ng.plant.wo+=plan.wo;
     hrs=plan.sp*5+plan.wo*4;
     E.util+=utilCharge(100*hrs/ng.capacity);
     const stdProd=plan.sp*100+plan.wo*80;

     d.ships.slice(0,6).forEach(s=>{
      const dc=ng.dcs[s.dc]; if(!dc)return;
      const sp=Math.min(s.sp||0,ng.plant.sp), wo=Math.min(s.wo||0,ng.plant.wo);
      if(sp+wo<=0)return;
      ng.plant.sp-=sp; ng.plant.wo-=wo;
      const lbs=sp*25+wo*20;
      E.orderProc+=fgFreightCost(s.mode,dist(37,dc.market),lbs);
      E.fgHandle+=(sp+wo)*1.5;
      const delay=delayPick(FG_REL[s.mode]);
      if(s.mode==="prem"&&delay===0){dc.sp+=sp;dc.wo+=wo;}
      else dc.inbound.push({arrive:w+Math.max(1,(s.mode==="prem"?0:1)+delay),sp,wo});
     });

     ng.dcs.forEach(dc=>{dc.inbound=dc.inbound.filter(sh=>{if(sh.arrive<=w){dc.sp+=sh.sp;dc.wo+=sh.wo;return false;}return true;});});

     // which DC serves each market (nearest), and each DC's markets nearest-first
     const assign={};
     Object.keys(DEMAND).forEach(m=>{let best=-1,bd=1e9;
       ng.dcs.forEach((dc,i)=>{const dd=dist(+m,dc.market);if(dd<bd){bd=dd;best=i;}});assign[m]=best;});
     const dcMarkets=ng.dcs.map((dc,i)=>Object.keys(DEMAND).filter(m=>assign[m]===i)
       .sort((a,b)=>dist(+a,dc.market)-dist(+b,dc.market)));
     return {ng,d,E,plan,hrs,stdProd,dcMarkets,revenue:0,sold:0,industry:0,
       regionSales:{1:{sp:0,wo:0},2:{sp:0,wo:0},3:{sp:0,wo:0}},regionDemand:{1:0,2:0,3:0},marketsServed:new Set(),lostDC:ng.dcs.map(()=>0)};
    }

    function advanceAll(gs,ds){
     const n=gs.length, w=gs[0].week, S=SEASON[w];
     seed = gs[0].seed ?? 42;   // the random stream continues where this game left off (reloads replay identically)
     const ai=JSON.parse(JSON.stringify(gs[0].ai||[]));   // computer rivals, shared by every player
     const F=gs.map((g,k)=>opsPhase(g,ds[k],w));

     const aiPrices={};
     ai.forEach((a,i)=>{aiPrices[i]={sp:Math.round(400*(0.93+rnd()*0.14)),wo:Math.round(200*(0.93+rnd()*0.14))};});
     const firms=n+ai.length;
     const marketScale=Math.max(1,firms/4);   // more firms, bigger market: each firm still has a fair volume
     let industry=0;
     ["sp","wo"].forEach(P=>{
      const elast=P==="sp"?2.2:4.0, ref=BOM[P].ref;
      [1,2,3].forEach(r=>{
       const myP=F.map(f=>Math.max(50,Math.min(999,f.d.prices[r][P]||ref)));
       const promo=F.map(f=>w>=3?(f.d.promo[r]||0):0);
       const all=[...myP,...ai.map((a,i)=>aiPrices[i][P])];
       const indAvg=all.reduce((a,b)=>a+b,0)/all.length;
       const indFactor=Math.max(0.6,Math.min(1.6,Math.pow(ref/indAvg,0.7)));
       const key=r+P;
       const humanScores=F.map((f,k)=>Math.pow(ref/myP[k],elast)*(1+0.18*Math.sqrt(promo[k]/12000))*f.ng.svc[r]);
       const scores=[...humanScores,...ai.map((a,i)=>Math.pow(ref/aiPrices[i][P],elast)*1.05*a.svc)];
       const tot=scores.reduce((a,b)=>a+b,0);
       const prior=F.map(f=>f.ng.share[key]??0.25);
       let shares=F.map((f,k)=>0.4*prior[k]+0.6*(humanScores[k]/tot));
       if(n>1){const sum=shares.reduce((a,b)=>a+b,0);if(sum>0.98)shares=shares.map(x=>x*0.98/sum);}
       let demandR=0;
       Object.keys(DEMAND).forEach(m=>{if(REGION_OF(+m)!==r)return;
         demandR+=Math.round(DEMAND[m]*S*indFactor*marketScale);});
       industry+=demandR;
       F.forEach((f,k)=>{
        const ng=f.ng,myShare=shares[k];let soldR=0;
        ng.dcs.forEach((dc,i)=>{
         f.dcMarkets[i].forEach(m=>{if(REGION_OF(+m)!==r)return;
          const md=Math.round(DEMAND[m]*S*indFactor*marketScale);
          const want=Math.round(md*myShare);
          const got=Math.min(want,dc[P]);
          if(want>got)f.lostDC[i]+=want-got;
          if(got>0){dc[P]-=got;soldR+=got;f.revenue+=got*myP[k];
            f.E.custFreight+=got*BOM[P].w/100*custRate(dist(+m,dc.market));
            f.marketsServed.add(m);
            f.E.fgHandle+=got*1.5;}
         });});
        f.sold+=soldR; f.regionSales[r][P]+=soldR; f.regionDemand[r]+=demandR;
        const fill=demandR>0?soldR/Math.max(1,Math.round(demandR*myShare)):1;
        ng.svc[r]=Math.max(0.6,Math.min(1.05,0.85*ng.svc[r]+0.15*(0.9+0.15*Math.min(1,fill))));
        ng.share[key]=demandR>0?Math.max(0.02,soldR/demandR):prior[k];
       });
      });
     });
     ai.forEach(a=>{a.svc=Math.max(0.85,Math.min(1.02,a.svc+(rnd()-0.5)*0.04));});

     let humanShare=0,humanRevenue=0;
     F.forEach(f=>{
      const {ng,E,d,plan,hrs,stdProd}=f, revenue=f.revenue, sold=f.sold;
      E.custFreight+=f.marketsServed.size*50;
      const matVal=MATS.reduce((a,m)=>a+ng.mat[m]*MAT_STD[m],0);
      E.matCarry=matVal*0.20/52;
      const matTot=MATS.reduce((a,m)=>a+ng.mat[m],0);
      if(matTot>45000)E.matDemur=(matTot-45000)*0.16;
      let fgVal=ng.plant.sp*100+ng.plant.wo*80;
      ng.dcs.forEach(dc=>{fgVal+=dc.sp*100+dc.wo*80+dc.inbound.reduce((a,s)=>a+s.sp*100+s.wo*80,0);
        E.fgFixedDC+=dc.cap*0.5;
        const over=dc.sp+dc.wo-dc.cap; if(over>0)E.fgDemur+=over*6.4;});
      const plantOver=ng.plant.sp+ng.plant.wo-5000; if(plantOver>0)E.fgDemur+=plantOver*6.4;
      E.fgCarry=fgVal*0.30/52;

      const promoTotal=w>=3?[1,2,3].reduce((a,r)=>a+(d.promo[r]||0),0):0;
      const grossProfit=revenue-stdProd-E.capChg-promoTotal;
      const budget=0.4*grossProfit;
      const logistics=Object.keys(E).reduce((a,k)=>k==="capChg"?a:a+E[k],0);
      const variance=budget-logistics;
      const wkShare=industry>0?sold/industry:0;
      ng.ytd.variance+=variance; ng.ytd.revenue+=revenue; ng.ytd.sold+=sold; ng.ytd.industry+=industry;
      humanShare+=wkShare; humanRevenue+=revenue;
      f.hist={week:w,revenue,stdProd,promoTotal,grossProfit,budget,expenses:E,logistics,variance,
        sold,industry,share:wkShare,produced:plan,regionSales:f.regionSales,regionDemand:f.regionDemand,
        util:ng.capacity>0?100*hrs/ng.capacity:0, capacity:ng.capacity, lost:f.lostDC.reduce((a,b)=>a+b,0), lostDC:f.lostDC,
        inv:{plant:ng.plant.sp+ng.plant.wo, dcs:ng.dcs.map(dc=>dc.sp+dc.wo), mat:matTot}};
     });
     ai.forEach((a)=>{const aShare=Math.max(0,1-humanShare)/ai.length*(0.9+rnd()*0.2);
       a.ytdShare=(a.ytdShare*(w-1)+aShare)/w;
       a.ytdVar+=humanRevenue/n*(0.35+rnd()*0.25)*(0.08+rnd()*0.06);});
     return F.map(f=>{const ng=f.ng;
      ng.ai=JSON.parse(JSON.stringify(ai));
      ng.history.push(f.hist);
      ng.seed=seed;
      ng.week=w+1;
      if(ng.week>WEEKS)ng.phase="end";
      return ng;});
    }
    function advanceWeek(g,d){ return advanceAll([g],[d])[0]; }

    // A shared game: computer rivals fill the market up to four firms (none when five people play)
    const rivalsFor=(players)=>PACK.START.rivals.slice(0,Math.max(0,4-players)).map(name=>({name,svc:0.95,ytdVar:0,ytdShare:0.25}));
