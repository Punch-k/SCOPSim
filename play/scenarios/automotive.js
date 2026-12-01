/* SCOPSim industry scenario pack: automotive parts manufacturing.
   Pure data: markets and demand, seasonality, products and bills of materials, suppliers, freight tables,
   the city network, starting stock and rivals. The engine (../engine.js) reads only what is returned here,
   so a new industry is a new file with the same shape. */
(globalThis.SCOPSIM_PACKS = globalThis.SCOPSIM_PACKS || {}).automotive = (() => {
    // ---------- Core data ----------
    const DEMAND = {1:188,2:135,3:113,4:135,5:120,6:143,7:128,8:135,9:210,10:165,11:195,12:165,13:120,14:180,15:105,16:98,17:128,18:165,19:195,20:165,21:180,22:105,23:195,24:150,25:165,26:135,27:120,28:150,29:168,30:105,31:173,32:165,33:135,34:128,35:158,36:180};
    const SEASON = [0,1.0,0.95,0.9,0.85,0.9,1.0,1.05,1.1,1.15,1.1,1.0,1.0];
    const WEEKS = 12;
    const NAME = {sp:"Apex",wo:"Volt"}; // premium / value product lines
    const MATS = ["polymer","steel","rubber","aluminum"];
    const MAT_STD = {polymer:0.9,steel:0.5,rubber:2.35,aluminum:4.75};
    const BOM = {sp:{polymer:6,steel:8,rubber:6,aluminum:4,hrs:5,std:100,w:25,ref:400},
                 wo:{polymer:10,steel:12,rubber:0,aluminum:4,hrs:4,std:80,w:20,ref:200}};
    const SUPPLIERS = [
     {id:1,name:"Meridian Polymers",mat:"polymer",p1:1.05,brk:30000,p2:0.90},
     {id:2,name:"Cascade Polymers",mat:"polymer",p1:1.10,brk:20000,p2:0.95},
     {id:3,name:"Ironline Steel",mat:"steel",p1:0.60,brk:20000,p2:0.55},
     {id:4,name:"Foundry Steelworks",mat:"steel",p1:0.60,brk:50000,p2:0.50},
     {id:5,name:"Halcyon Rubber",mat:"rubber",p1:2.50,brk:12000,p2:2.35},
     {id:6,name:"Argent Aluminum",mat:"aluminum",p1:5.00,brk:12000,p2:4.75},
    ];
    const IN_FREIGHT = {
     1:{rail:[7.30,4.75],cheap:[6.40,5.30],rel:[7.10,6.50]},
     2:{rail:[6.90,3.00],cheap:[6.20,5.15],rel:[6.80,6.00]},
     3:{rail:[7.50,3.70],cheap:[6.30,5.90],rel:[7.00,6.40]},
     4:{rail:[7.10,4.40],cheap:[6.10,5.65],rel:[6.90,6.00]},
     5:{rail:[11.75,4.50],cheap:[9.20,7.50],rel:[11.35,9.80]},
     6:{rail:[13.05,5.25],cheap:[11.25,8.75],rel:[12.20,10.10]},
    };
    const IN_TRANSIT = {
     1:{rail:[1,2],cheap:[2,1],rel:[1,1]}, 2:{rail:[2,2],cheap:[1,1],rel:[1,1]},
     3:{rail:[2,3],cheap:[3,2],rel:[1,1]}, 4:{rail:[1,3],cheap:[2,2],rel:[1,1]},
     5:{rail:[2,4],cheap:[2,1],rel:[1,1]}, 6:{rail:[2,4],cheap:[2,2],rel:[1,1]},
    };
    const IN_REL = {rail:[.94,.03,.03,0],cheap:[.88,.06,.05,.01],rel:[.96,.02,.02,0]};
    const FG_FREIGHT = {
     cheap:{L:[4.80,5.20,6.32,6.64,7.20,7.52],T:[3.00,3.56,3.88,4.04,4.48,4.64]},
     rel:{L:[5.20,5.68,6.52,7.12,7.65,8.00],T:[3.20,3.68,4.08,4.56,4.88,5.52]},
     prem:{L:[7.12,7.36,8.40,9.16,9.60,10.48],T:[6.40,7.20,8.00,8.60,8.96,9.68]},
    };
    const FG_REL = {cheap:[.88,.06,.05,.01],rel:[.96,.02,.02,0],prem:[.99,.01,0,0]};
    const CUST_RATE = [4,13,21,27,33,36,39];
    const UTIL_PTS = [[0,300000],[50,75000],[75,18750],[90,3000],[100,0],[115,6750],[120,12000]];

    // ---------- Network map: real major US logistics/distribution hub cities ----------
    // HQ (id 37) sits at Kansas City, MO — the geographic/logistics center of the continental US.
    // Region (ring) 1/2/3 = closest/mid/farthest tiers by actual distance from HQ, driving pricing regions.
    const CITY = {
     1:{name:"Chicago",state:"IL",x:162,y:-83,ring:1}, 2:{name:"Atlanta",state:"GA",x:238,y:161,ring:2},
     3:{name:"Dallas",state:"TX",x:-52,y:190,ring:1}, 4:{name:"Memphis",state:"TN",x:106,y:119,ring:1},
     5:{name:"Los Angeles",state:"CA",x:-551,y:152,ring:3}, 6:{name:"Columbus",state:"OH",x:280,y:-70,ring:2},
     7:{name:"Indianapolis",state:"IN",x:170,y:-60,ring:2}, 8:{name:"Louisville",state:"KY",x:150,y:40,ring:2},
     9:{name:"Charlotte",state:"NC",x:350,y:140,ring:3}, 10:{name:"Nashville",state:"TN",x:182,y:88,ring:2},
     11:{name:"Houston",state:"TX",x:-18,y:280,ring:2}, 12:{name:"Phoenix",state:"AZ",x:-408,y:170,ring:3},
     13:{name:"Denver",state:"CO",x:-243,y:-19,ring:2}, 14:{name:"Seattle",state:"WA",x:-647,y:-255,ring:3},
     15:{name:"Portland",state:"OR",x:-655,y:-193,ring:3}, 16:{name:"Salt Lake City",state:"UT",x:-403,y:-50,ring:3},
     17:{name:"Minneapolis",state:"MN",x:31,y:-176,ring:1}, 18:{name:"St. Louis",state:"MO",x:102,y:14,ring:1},
     19:{name:"Cincinnati",state:"OH",x:220,y:10,ring:2}, 20:{name:"Detroit",state:"MI",x:260,y:-160,ring:2},
     21:{name:"Cleveland",state:"OH",x:330,y:-130,ring:2}, 22:{name:"Pittsburgh",state:"PA",x:390,y:-90,ring:3},
     23:{name:"Philadelphia",state:"PA",x:470,y:-50,ring:3}, 24:{name:"New York",state:"NY",x:500,y:-110,ring:3},
     25:{name:"Buffalo",state:"NY",x:420,y:-180,ring:3}, 26:{name:"Baltimore",state:"MD",x:430,y:20,ring:3},
     27:{name:"Norfolk",state:"VA",x:426,y:68,ring:3}, 28:{name:"Savannah",state:"GA",x:314,y:211,ring:3},
     29:{name:"Jacksonville",state:"FL",x:301,y:263,ring:3}, 30:{name:"Miami",state:"FL",x:335,y:400,ring:3},
     31:{name:"Tampa",state:"FL",x:283,y:335,ring:3}, 32:{name:"New Orleans",state:"LA",x:105,y:275,ring:2},
     33:{name:"Oklahoma City",state:"OK",x:-69,y:109,ring:1}, 34:{name:"San Antonio",state:"TX",x:-91,y:290,ring:2},
     35:{name:"Las Vegas",state:"NV",x:-479,y:88,ring:3}, 36:{name:"Sacramento",state:"CA",x:-627,y:16,ring:3},
     37:{name:"Kansas City",state:"MO",x:0,y:0,ring:0},
    };
    const REGION_NAME={1:"Central hub belt",2:"Secondary markets",3:"Coastal & distant"};

    const START = {
     capacity:10000,
     mat:{polymer:14000,steel:12000,rubber:5500,aluminum:10000},
     matOpen:[
      {mat:"polymer",qty:15000,arrive:1},{mat:"steel",qty:10000,arrive:1},{mat:"rubber",qty:6000,arrive:1},{mat:"aluminum",qty:10000,arrive:1},
      {mat:"polymer",qty:10000,arrive:2},{mat:"steel",qty:10000,arrive:2},{mat:"rubber",qty:6000,arrive:2},{mat:"aluminum",qty:10000,arrive:2},
      {mat:"steel",qty:10000,arrive:3},{mat:"rubber",qty:6000,arrive:3},{mat:"aluminum",qty:10000,arrive:3},
      {mat:"rubber",qty:7500,arrive:4},{mat:"aluminum",qty:10000,arrive:4},{mat:"aluminum",qty:10000,arrive:5}],
     schedule:{1:{sp:900,wo:900},2:{sp:900,wo:900}},
     svc:{1:0.95,2:0.95,3:0.95},
     rivals:["Northline Industrial","Vector Components","Atlas Manufacturing"],
    };

    return {id:"automotive",name:"Automotive parts manufacturing",HQ:37,
     DEMAND, SEASON, WEEKS, NAME, MATS, MAT_STD, BOM, SUPPLIERS, IN_FREIGHT, IN_TRANSIT, IN_REL, FG_FREIGHT, FG_REL, CUST_RATE, UTIL_PTS, CITY, REGION_NAME, START};
})();
