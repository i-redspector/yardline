/* Sample data for the prototype. Company, customers, suppliers, people and figures are invented. */
window.YD = (() => {
const SCENARIO = { label: 'Wed 18 Nov 2026', start: [10, 58, 0], tenant: 'Halvorsen Civil' };

const PROJECTS = [
  { id: 'P-RIV', name: 'Riverside Interchange', customer: 'Valley County Roads', site: 'RIV' },
  { id: 'P-NGT', name: 'Northgate Medical Campus', customer: 'Northgate Health Trust', site: 'NGT' },
  { id: 'P-HBR', name: 'Harbor Road Culvert', customer: 'Port of Halvorsen', site: 'HBR' },
];

const SITES = [
  { id: 'YARD', name: 'Main Yard', kind: 'yard', poly: [[170,560],[350,548],[362,690],[182,702]] },
  { id: 'RIV', name: 'Riverside Interchange', kind: 'jobsite', project: 'P-RIV', poly: [[890,512],[1135,494],[1165,742],[925,772]] },
  { id: 'NGT', name: 'Northgate Medical Campus', kind: 'jobsite', project: 'P-NGT', poly: [[1478,140],[1640,132],[1652,336],[1488,344]] },
  { id: 'HBR', name: 'Harbor Road Culvert', kind: 'jobsite', project: 'P-HBR', poly: [[290,928],[478,918],[486,1074],[300,1082]] },
  { id: 'RDG', name: 'Ridgeway Plant Hire, Eastfield', kind: 'supplier', poly: [[1762,500],[1890,496],[1894,600],[1768,606]] },
  { id: 'ATL', name: 'Atlas Equipment', kind: 'supplier', poly: [[1150,1018],[1262,1014],[1266,1096],[1156,1100]] },
];

const ROADS = [
  { k: 'hwy', name: 'Route 9', p: [[-400,1135],[400,920],[800,735],[1000,642],[1300,505],[1700,320],[2400,155]] },
  { k: 'art', name: 'Harbor Rd', p: [[-400,1000],[300,1000],[700,1000],[1200,990],[1450,980],[2400,990]] },
  { k: 'art', name: 'Mill St', p: [[-400,420],[400,420],[800,424],[1200,420],[1450,420],[2400,410]] },
  { k: 'art', name: 'Station Rd', p: [[620,-400],[620,420],[628,700],[620,1000],[620,1700]] },
  { k: 'art', name: 'Northgate Ave', p: [[1450,-400],[1450,240],[1450,420],[1460,700],[1450,980],[1450,1700]] },
  { k: 'art', name: 'Ridge Rd', p: [[1460,600],[1600,580],[1762,560],[2400,556]] },
  { k: 'loc', name: '', p: [[362,620],[480,620],[628,620]] },
  { k: 'loc', name: '', p: [[1450,240],[1478,240]] },
  { k: 'loc', name: '', p: [[1205,990],[1205,1018]] },
  { k: 'loc', name: 'Elm St', p: [[1000,642],[1040,560],[1130,500],[1200,420]], restricted: 'No HGV' },
];

const RIVER = 'M -400 200 C 300 300, 500 520, 820 560 S 1300 640, 1500 820 S 1850 1010, 2400 1060';
const RAIL = [[-400,805],[600,640],[1100,520],[1450,428],[2400,330]];
const PARKS = [[[700,1090],[860,1080],[880,1250],[720,1262]], [[60,150],[240,140],[250,280],[70,292]]];
const BLOCKS = [[700,110,880,380],[1660,660,1960,900],[300,150,560,380],[800,850,1100,1260],[1520,1060,1900,1300],[60,740,250,880],[1120,110,1400,370],[1700,90,1960,300],[60,400,160,540],[1000,1120,1400,1300],[1250,620,1420,900],[430,460,580,580]];
const LOW_BRIDGES = [{ at: [1446,423], label: 'Rail bridge 4.1 m' }];

// State: working | idle | travel | off | down
const ASSETS = [
  { code:'EX-209', name:'30 t excavator', model:'Komatsu PC290LC-11', cat:'Earthmoving', own:'rented_in', supplier:'Ridgeway Plant Hire', contract:'RC-5547', project:'P-RIV', site:'RIV', task:'02-315 Trenching, Sta 12+40', op:'M. Alvarez', state:'down', at:[1010,690], tel:{rpm:0,cool:108,fuel:41,volt:24.6,hours:6218.4,def:62}, dev:'Teltonika FMC650 + CAN', faults:[['SPN 110 FMI 0','Coolant temperature above normal, most severe','Red stop lamp']] },
  { code:'DZ-07', name:'Dozer', model:'CAT D6 XE', cat:'Earthmoving', own:'owned', project:'P-RIV', site:'RIV', task:'02-110 Clearing, ramp C', op:'R. Okafor', state:'working', at:[960,600], tel:{rpm:1820,cool:88,fuel:58,volt:27.9,hours:4410.2,def:71}, dev:'Teltonika FMC650 + CAN' },
  { code:'L-31', name:'Wheel loader', model:'Volvo L120H', cat:'Earthmoving', own:'owned', project:'P-RIV', site:'RIV', task:'02-220 Backfill', op:'T. Brandt', state:'working', at:[1080,640], tel:{rpm:1450,cool:84,fuel:66,volt:28.1,hours:9871.6,def:55}, dev:'Teltonika FMC650 + CAN' },
  { code:'RL-04', name:'Single-drum roller', model:'Hamm H13i', cat:'Earthmoving', own:'owned', project:'P-RIV', site:'RIV', task:'02-220 Backfill', op:'J. Mensah', state:'working', at:[1040,720], tel:{rpm:null,cool:null,fuel:null,volt:27.2,hours:null,def:null}, dev:'Queclink tracker + CAN tap (CAN lost)', stale:'No CAN data for 26 h' },
  { code:'EX-216', name:'30 t excavator', model:'Hitachi ZX300LC-7', cat:'Earthmoving', own:'rented_in', supplier:'Ridgeway Plant Hire', contract:'RC-5550', project:'P-RIV', site:'RIV', task:'Standby for ramp D', state:'off', at:[1100,560], tel:{rpm:0,cool:null,fuel:88,volt:25.1,hours:2840.5,def:80}, dev:'Teltonika FMC650 + CAN' },
  { code:'LT-05', name:'Light tower', model:'Generac MLT6S', cat:'Lighting', own:'owned', project:'P-RIV', site:'RIV', state:'off', at:[930,700], tel:{rpm:0,cool:null,fuel:72,volt:12.6,hours:2210.0,def:null}, dev:'Battery tracker' },
  { code:'AT-HB2', name:'Hydraulic breaker', model:'Epiroc HB 2500', cat:'Attachment', own:'owned', project:'P-RIV', site:'RIV', state:'off', at:[972,706], tel:{}, dev:'BLE tag, seen by EX-209', parent:'EX-209' },
  { code:'TR-41', name:'Tipper truck', model:'Volvo FMX 8x4', cat:'Vehicle', own:'owned', project:'P-RIV', site:null, task:'Haul spoil to Harbor Rd', op:'D. Kowalski', state:'travel', route:[[1010,660],[1000,642],[800,735],[400,920],[330,990],[392,1000]], tel:{rpm:1380,cool:86,fuel:47,volt:27.8,hours:11880.3,def:38,speed:52}, dev:'Teltonika FMC650 + CAN' },
  { code:'PU-09', name:'Pickup', model:'Ford F-250', cat:'Vehicle', own:'owned', project:'P-NGT', site:null, task:'Site lead vehicle', op:'S. Lindqvist', state:'travel', route:[[300,620],[480,620],[628,620],[620,420],[1200,420],[1450,420],[1450,240],[1490,240]], tel:{rpm:1900,cool:90,fuel:63,volt:14.1,hours:null,def:null,speed:46}, dev:'OBD-II dongle' },
  { code:'C-07', name:'50 t mobile crane', model:'Liebherr LTM 1050-3.1', cat:'Lifting', own:'rented_in', supplier:'Summit Lifting', contract:'RC-5530', project:'P-NGT', site:'NGT', task:'05-120 Steel erection, grid C', op:'A. Haddad', state:'working', at:[1560,210], tel:{rpm:1150,cool:82,fuel:54,volt:27.6,hours:3122.7,def:66}, dev:'Teltonika FMC650 + CAN' },
  { code:'EX-118', name:'21 t excavator', model:'CAT 320', cat:'Earthmoving', own:'owned', project:'P-NGT', site:'NGT', task:'03-210 Footings', op:'P. Nguyen', state:'idle', at:[1520,290], tel:{rpm:780,cool:79,fuel:35,volt:27.7,hours:7724.9,def:48}, dev:'Teltonika FMC650 + CAN' },
  { code:'SK-06', name:'Skid steer', model:'Bobcat S650', cat:'Earthmoving', own:'rented_in', supplier:'Atlas Equipment', contract:'RC-5541', project:'P-NGT', site:'NGT', state:'off', at:[1610,300], tel:{rpm:0,cool:null,fuel:80,volt:12.5,hours:2201.4,def:null}, dev:'Battery tracker' },
  { code:'G-22', name:'100 kVA generator', model:'Atlas Copco QAS 100', cat:'Power', own:'rented_in', supplier:'Ridgeway Plant Hire', contract:'RC-5519', project:'P-NGT', site:'NGT', state:'working', at:[1500,170], tel:{rpm:1500,cool:81,fuel:44,volt:13.4,hours:5480.2,def:null,load:63}, dev:'Teltonika FMB140 + CAN adapter' },
  { code:'TH-12', name:'Telehandler', model:'JCB 540-140', cat:'Lifting', own:'owned', project:'P-NGT', site:'NGT', task:'05-120 Steel erection', op:'K. Reyes', state:'working', at:[1590,250], tel:{rpm:1600,cool:85,fuel:52,volt:13.8,hours:3891.0,def:59}, dev:'Teltonika FMC650 + CAN' },
  { code:'MX-11', name:'Concrete mixer, 8 m³', model:'Metro Ready-Mix truck', cat:'Vehicle', own:'supplier', supplier:'Metro Ready-Mix', project:'P-NGT', site:null, task:'Delivery DL-3405, 8 m³ C32/40', op:'Supplier driver', state:'travel', route:[[1210,1018],[1205,990],[1450,980],[1460,700],[1450,420],[1450,240],[1478,240]], tel:{speed:41}, dev:'Supplier share link' },
  { code:'EX-131', name:'30 t excavator', model:'Komatsu PC290LC-11', cat:'Earthmoving', own:'owned', project:'P-HBR', site:'HBR', task:'03-150 Backfill, low priority', op:'L. Fischer', state:'idle', at:[420,1040], tel:{rpm:800,cool:80,fuel:61,volt:27.5,hours:5102.3,def:57}, dev:'Teltonika FMC650 + CAN' },
  { code:'L-12', name:'Wheel loader', model:'Volvo L90H', cat:'Earthmoving', own:'owned', project:'P-HBR', site:'HBR', task:'03-150 Backfill', op:'G. Silva', state:'working', at:[360,1020], tel:{rpm:1400,cool:83,fuel:57,volt:27.9,hours:8840.1,def:50}, dev:'Teltonika FMC650 + CAN' },
  { code:'LT-06', name:'Light tower', model:'Generac MLT6S', cat:'Lighting', own:'owned', project:'P-HBR', site:null, state:'travel', route:[[392,1060],[392,1000],[700,1000],[1200,990],[1450,980],[1800,986]], tel:{speed:38,volt:12.4}, dev:'Battery tracker, tamper switch' },
  { code:'WP-02', name:'Dewatering pump', model:'Godwin CD150', cat:'Power', own:'owned', project:'P-HBR', site:'HBR', state:'working', at:[330,960], tel:{rpm:1800,cool:78,fuel:39,volt:12.9,hours:1503.7,def:null}, dev:'Teltonika FMB140 + CAN adapter' },
  { code:'BH-03', name:'Backhoe loader', model:'JCB 3CX', cat:'Earthmoving', own:'owned', project:'P-HBR', site:'HBR', state:'off', at:[450,960], tel:{rpm:0,cool:null,fuel:22,volt:12.3,hours:10233.5,def:null}, dev:'OBD-II tracker' },
  { code:'TR-52', name:'Lowboy tractor', model:'Kenworth T880', cat:'Vehicle', own:'owned', project:null, site:'YARD', task:'Available for transport', op:'H. Duarte', state:'off', at:[205,588], tel:{rpm:0,fuel:76,volt:12.7,hours:14022.6,def:63}, dev:'Teltonika FMC650 + CAN' },
  { code:'TL-3', name:'Lowboy trailer 55 t', model:'Talbert 55SA', cat:'Trailer', own:'owned', project:null, site:'YARD', state:'off', at:[252,600], tel:{volt:3.6}, dev:'Battery tracker' },
  { code:'TR-44', name:'Tipper truck', model:'Volvo FMX 8x4', cat:'Vehicle', own:'owned', project:null, site:'YARD', state:'off', at:[312,656], tel:{rpm:0,volt:0,fuel:null,hours:12004.0}, dev:'Teltonika FMC650 (on backup battery)' },
  { code:'PU-15', name:'Pickup', model:'Toyota Hilux', cat:'Vehicle', own:'owned', project:null, site:'YARD', state:'off', at:[318,592], tel:{volt:12.6}, dev:'OBD-II dongle' },
  { code:'CP-01', name:'Plate compactor', model:'Wacker DPU 6555', cat:'Tool', own:'owned', project:null, site:'YARD', state:'off', at:[258,668], tel:{}, dev:'BLE tag' },
  { code:'G-09', name:'20 kVA generator', model:'Atlas Copco QAS 20', cat:'Power', own:'owned', project:null, site:'YARD', state:'down', at:[200,664], tel:{fuel:12,volt:12.1,hours:8811.0}, dev:'Teltonika FMB140', faults:[['WO-2231','In workshop: 1,000 h service and injector replacement','Maintenance']] },
];

const ALERTS = [
  { id:'A-9031', sev:'crit', type:'Engine fault', at:'10:41', asset:'EX-209', project:'P-RIV',
    title:'EX-209 coolant at 108 °C with red stop lamp',
    explain:'Coolant temperature rose from 92 °C to 108 °C in 14 minutes while digging at 1,850 rpm. The engine ECU raised SPN 110 FMI 0 (above normal, most severe) and the red stop lamp. The operator has stopped the machine. EX-209 is rented in from Ridgeway Plant Hire; a breakdown is the supplier’s cost under RC-5547 clause 9.',
    cost:5942, basis:['6-person pipe crew standing: $412/h × 3.5 h to the earliest replacement = $1,442','Trench 02-315 slips one day into float; liquidated damages start Friday: $4,500/day exposure','Rent stops accruing from the breakdown call: −$493/day credit due from supplier'],
    action:'Keep the engine off. Log the breakdown with Ridgeway now so rent stops, then pick a recovery option: moving EX-131 from Harbor Rd gets the crew digging again at about 13:05.', planLink:true,
    steps:[['10:41','Created; push and SMS to site lead S. Lindqvist','done'],['10:41','Delivered to 2 devices in 9 s','done'],['10:51','Escalate to fleet manager J. Ortega if not acknowledged','now'],['11:01','Escalate to operations director and phone call','']] },
  { id:'A-9030', sev:'crit', type:'Security', at:'10:36', asset:'LT-06', project:'P-HBR',
    title:'LT-06 left Harbor Road Culvert without a transfer order',
    explain:'The light tower crossed the site geofence at 10:36 and is moving east on Harbor Rd at 38 km/h. No transfer, delivery or service order covers it, no Halvorsen vehicle is within 50 m of it, and the tamper switch on the tracker enclosure opened at 10:33.',
    cost:14500, basis:['Replacement value of a Generac MLT6S light tower: $14,500','Night works at Harbor Rd need 2 towers from 17:00'],
    action:'Call the site security contact and share the live tracking link. If it is not a mistake, report the theft with the live link; the tracker reports every 30 s while moving.',
    steps:[['10:36','Created; push, SMS and call to site security','done'],['10:37','Call answered by G. Silva','done'],['10:46','Escalate to fleet manager','now']] },
  { id:'A-9029', sev:'high', type:'Operations', at:'10:50', asset:'MX-11', project:'P-NGT',
    title:'Concrete DL-3405 will arrive with 2 min left before discharge deadline',
    explain:'The truck was batched at 09:36; the mix must be discharged by 11:06 (90 min). Current ETA at Northgate pour C3 is 11:04 because of slow traffic on Harbor Rd. The pump crew is set up.',
    cost:1840, basis:['8 m³ of C32/40 at $182/m³ = $1,456 if rejected','Pump and placing crew waiting for a replacement load: 1 h × $384/h'],
    action:'Ask the supplier to add a retarder at the next stop or hold the second truck. The site can take the load at gate 2, which is 4 min closer than gate 1.' },
  { id:'A-9028', sev:'high', type:'Weather', at:'10:05', asset:'C-07', project:'P-NGT',
    title:'Wind gusts of 44 km/h forecast at 13:00, above C-07 lift plan limit',
    explain:'Lift plan LP-118 for steel grid C allows gusts up to 38 km/h for the 6.2 t truss picks. The forecast for the campus shows 44 km/h gusts from 12:45 to 15:30.',
    cost:2310, basis:['Crane at $185/h plus 4-person steel crew at $296/h for 4.8 h of lost lifting'],
    action:'Move the truss picks to 07:00 tomorrow and use the crane this morning for the lighter purlin bundles (1.1 t).' },
  { id:'A-9027', sev:'high', type:'Idle', at:'10:02', asset:'EX-118', project:'P-NGT',
    title:'EX-118 idling for 47 min at Northgate',
    explain:'Engine on at 780 rpm with no hydraulic load since 09:15. Idle rule for excavators: more than 20 min with engine on, less than 10% load and no travel.',
    cost:31, basis:['Fuel 3.1 L/h × $1.45/L + wear $26.50/h ≈ $31 per idle hour','This week: 9.4 idle hours on EX-118 = $291'],
    action:'Ask the operator to shut down while waiting for the footing inspection. Auto-shutdown at 15 min can be enabled on the machine.' },
  { id:'A-9026', sev:'high', type:'Commercial', at:'09:30', asset:'G-22', project:'P-NGT',
    title:'G-22 has used 146 of 160 hours on its 4-week rate',
    explain:'The generator runs 18 h a day for the night pour lighting. At that pace the 160 h allowance runs out on Thursday 19 Nov; the period ends on 22 Nov and every extra hour is overtime at $5.45/h on RC-5519 (half the pro-rata rate of $1,745 / 160 h).',
    cost:425, basis:['Projected 78 overtime hours to the end of the period × $5.45/h'],
    action:'Switch night lighting to the battery light towers LT-05 and LT-07 or move G-22 to a 24-hour rate card; Ridgeway quotes $2,390 per 4 weeks with a 480 h allowance.' },
  { id:'A-9025', sev:'high', type:'Commercial', at:'09:00', asset:'SK-06', project:'P-NGT',
    title:'Rented SK-06 has not run for 3 working days',
    explain:'No ignition since Fri 13 Nov 15:42. The skid steer is on a weekly rate from Atlas Equipment, which keeps accruing.',
    cost:285, basis:['$1,425/week ÷ 5 working days = $285 per idle day'],
    action:'Call it off with Atlas today, or move it to Riverside Interchange where 02-220 backfill is short of a compact machine.' },
  { id:'A-9024', sev:'high', type:'Device health', at:'08:12', asset:'TR-44', project:null,
    title:'TR-44 tracker lost main power',
    explain:'External power dropped from 27.6 V to 0 V at 08:12 with ignition off and the truck in the yard. The tracker is running on its backup battery (76%, about 2 days).',
    cost:0, basis:['No cost yet. Movement without tracking would not be detected after backup runs out.'],
    action:'Check the battery isolator and the tracker fuse during the morning walkaround. If the truck is being serviced, set it to maintenance to suppress this alert.' },
  { id:'A-9023', sev:'high', type:'Commercial', at:'Mon', asset:'EX-214', project:'P-RIV',
    title:'Ridgeway invoice 88412 is $2,085.90 above recorded usage',
    explain:'Rent was billed to 16 Nov although RC-5521 was called off on 13 Nov, overtime was billed at 26 h against 7.5 h recorded, and the damage waiver was computed on the inflated rent.',
    cost:2085.90, basis:['Billed $10,907.38, expected $8,821.48 from the approved hours ledger'],
    action:'Send the dispute with the attached evidence pack. Approval of the invoice is held until it is resolved.', billLink:true },
  { id:'A-9022', sev:'info', type:'Maintenance', at:'07:00', asset:'L-31', project:'P-RIV',
    title:'L-31 500 h service due in 22 engine hours',
    explain:'At the current 8.1 h/day the service falls due on Friday afternoon.', cost:0, basis:[], action:'Book it for Saturday morning in the yard workshop.' },
  { id:'A-9021', sev:'info', type:'Device health', at:'Tue', asset:'RL-04', project:'P-RIV',
    title:'RL-04 has sent no CAN data for 26 hours',
    explain:'Positions and ignition still arrive, so the tracker is alive. The CAN tap or the bus connection is the likely cause. Engine hours for RL-04 are estimated from ignition time until it is fixed.', cost:0, basis:[], action:'Installer to check the CAN-L/CAN-H tap behind the cab panel.' },
  { id:'A-9020', sev:'info', type:'Delivery', at:'09:48', asset:null, project:'P-RIV',
    title:'DL-3398 rebar delivered; 2 bundles rejected', explain:'12.0 t ordered, 11.2 t accepted. Two bundles of 16 mm bar rejected for bent ends; photos attached to the proof of delivery.', cost:0, basis:[], action:'Supplier credit note requested automatically.' },
];

const PLAN = {
  incident:'EX-209 stopped at 10:41 with coolant over-temperature',
  task:'02-315 Trenching, Sta 12+40 to 14+10, 300 mm water main',
  crew:'6-person pipe crew at $412/h. Pipe delivery DL-3392 arrives 13:30. Liquidated damages $4,500/day from Fri 20 Nov; 1 day of float left.',
  options:[
    { id:'A', kind:'Move owned machine', title:'Move EX-131 from Harbor Road Culvert', detail:'Same class (30 t). TR-52 + TL-3 lowboy at yard, available now. 14.2 km via Route 9; avoids the 4.1 m rail bridge on Mill St. Harbor Rd backfill continues with L-12.', resume:[125,125], rental:0, transport:420, idleH:2.4, penalty:0, risk:0.1, fit:1.0 },
    { id:'B', kind:'Supplier replacement', title:'Ridgeway swaps EX-209 under breakdown clause', detail:'Ridgeway has a PC290 at Eastfield. Their low-loader is out until 13:30; delivery at 14:40. No charge for the swap under RC-5547 clause 9.', resume:[222,222], rental:0, transport:0, idleH:4.0, penalty:0, risk:0.2, fit:1.0 },
    { id:'C', kind:'Rent', title:'Rent a 25 t excavator from Atlas Equipment', detail:'In stock, 9 km. Delivered 13:10. $1,050/day + $480 transport. About 15% slower in 3.2 m deep trench.', resume:[132,132], rental:1050, transport:480, idleH:2.5, penalty:0, risk:0.15, fit:0.85 },
    { id:'D', kind:'Field repair', title:'Mechanic repairs EX-209 on site', detail:'Likely blocked radiator core or fan belt. Mechanic on site at 11:40, 1 to 3 h repair. Not our cost, but about 30% of these repairs run past end of shift.', resume:[110,280], rental:0, transport:0, idleH:3.5, penalty:1350, risk:0.55, fit:1.0 },
    { id:'E', kind:'Reschedule', title:'Move the crew to backfill at Sta 9+00 and trench tomorrow', detail:'L-31 can take the crew on 02-220 backfill today. Uses the last day of float, so any further slip hits liquidated damages; DL-3392 pipe goes to the laydown area.', resume:[20,20], rental:0, transport:0, idleH:0.3, penalty:2250, risk:0.6, fit:0.6 },
  ],
};

const BILL = {
  contract:{ id:'RC-5521', asset:'EX-214', name:'30 t excavator', supplier:'Ridgeway Plant Hire', onRent:'2026-11-02', offRent:'2026-11-13', billedTo:'2026-11-16', rates:{daily:1150, weekly:3450, four:9800}, dw:12, transport:770 },
  days:[
    ['2026-11-02',9.6,7.9,1.7],['2026-11-03',10.1,8.4,1.7],['2026-11-04',9.2,7.1,2.1],['2026-11-05',9.8,8.0,1.8],['2026-11-06',8.9,6.6,2.3],['2026-11-07',4.5,3.9,0.6],['2026-11-08',0,0,0],
    ['2026-11-09',9.4,7.5,1.9],['2026-11-10',0.6,0,0.6,'brk'],['2026-11-11',10.3,8.8,1.5],['2026-11-12',9.7,7.8,1.9,'adj'],['2026-11-13',6.0,4.9,1.1],
    ['2026-11-14',0,0,0,'after'],['2026-11-15',0,0,0,'after'],['2026-11-16',0,0,0,'after'],
  ],
  expected:[
    ['RENT','Rent, week rate (11 billable days)','2','week','3,450.00','6,900.00'],
    ['OT','Overtime above 80 h allowance','7.5','h','43.13','323.48'],
    ['BRK','Supplier breakdown 10 Nov, not billable','1','day','0.00','0.00'],
    ['DW','Damage waiver 12% of rent','1','ea','828.00','828.00'],
    ['TRN','Delivery and collection','1','ea','770.00','770.00'],
  ],
  expectedTotal:'8,821.48',
  billed:[
    ['RENT','Rent 02/11–16/11, 2 wk + 1 day','1','ea','8,050.00','8,050.00'],
    ['OT','Overtime hours','26','h','43.13','1,121.38'],
    ['DW','Damage waiver 12%','1','ea','966.00','966.00'],
    ['TRN','Delivery and collection','1','ea','770.00','770.00'],
  ],
  billedTotal:'10,907.38',
  findings:[
    ['RENT','8,050.00','6,900.00','1,150.00','Rent billed to 16 Nov; RC-5521 was called off on 13 Nov (call-off ref RW-CO-20931). 15 days priced as 2 weeks + 1 day instead of 11 billable days at 2 weeks.'],
    ['OT','1,121.38','323.48','797.90','26 h overtime billed. Approved ledger: 87.5 engine hours against an 80 h allowance = 7.5 h. Breakdown-day hours (0.6 h) excluded.'],
    ['DW','966.00','828.00','138.00','Damage waiver computed on $8,050 rent instead of $6,900.'],
  ],
  disputed:'2,085.90',
  ledger:[
    ['L-EX214-2026-11-11','11 Nov','telematics','10.3','8.8','1.5','ok','system','approved'],
    ['L-EX214-2026-11-12','12 Nov','telematics','7.7','6.2','1.5','gap','J. Ortega','approved'],
    ['A-EX214-2026-11-12','12 Nov','adjustment','+2.0','+1.6','+0.4','hour-meter photo 4,812.6 → 4,822.3','J. Ortega','approved'],
    ['L-EX214-2026-11-13','13 Nov','telematics','6.0','4.9','1.1','ok','system','approved'],
  ],
};

const PROJECT_WEEK = {
  id:'P-RIV', range:'Mon 16 – Wed 18 Nov (to 10:58)',
  assets:[
    // code, own, planned h, working h, idle h, idle cost/h, rent/day (rented in)
    ['EX-209','rented_in',27,17.4,4.8,34,493],
    ['DZ-07','owned',27,21.9,3.1,38,0],
    ['L-31','owned',27,19.6,4.2,17,0],
    ['RL-04','owned',18,13.0,1.6,12,0],
    ['TR-41','owned',27,20.8,2.9,24,0],
    ['EX-216','rented_in',18,3.1,2.2,34,493],
    ['LT-05','owned',30,24.0,0,0,0],
  ],
  codes:[['02-315 Trenching',18420,16100],['02-220 Backfill',9310,10400],['02-110 Clearing',6240,6500],['02-410 Subgrade prep',2890,4800]],
};

const DEVICES = [
  ['TR-44','Teltonika FMC650','357544371002144','backup 76%','08:12','—','0.6 / 50 MB','03.27.14','Main power lost'],
  ['RL-04','Queclink CAN tracker','864251020331907','ok','10:58','26 h ago','12.1 / 50 MB','R04A11','No CAN data'],
  ['LT-06','Battery tracker','352094089911320','64%','10:58','—','4.8 / 10 MB','2.1.8','Tamper switch open'],
  ['G-09','Teltonika FMB140','350424063322811','ok','10:57','10:57','9.3 / 20 MB','03.28.06','Firmware update failed twice'],
  ['BH-03','OBD-II tracker','861107035512876','ok','07:40','07:40','48.6 / 50 MB','1.4.2','Data allowance 97%'],
  ['EX-209','Teltonika FMC650','357544371008831','ok','10:58','10:58','21.4 / 50 MB','03.28.06',''],
  ['C-07','Teltonika FMC650','357544371011102','ok','10:58','10:58','18.0 / 50 MB','03.28.06',''],
  ['WP-02','Teltonika FMB140','350424063391720','ok','10:58','10:58','6.2 / 20 MB','03.28.06',''],
];

const CUSTOMER = {
  name:'Northgate Health Trust', project:'P-NGT',
  deliveries:[
    ['DL-3405','8 m³ concrete C32/40, pour C3','En route','11:04','Gate 2'],
    ['DL-3407','Steel trusses T14–T18','Planned','Thu 07:00','Gate 1'],
    ['DL-3399','Formwork panels, 48 pcs','Delivered 08:22','—','Signed by R. Patel'],
  ],
  usage:[['C-07 50 t crane','12.3 h','4.8 h idle'],['TH-12 telehandler','17.6 h','2.0 h idle'],['G-22 generator','54.0 h','—']],
  invoices:[['INV-24-1187','Oct 2026','$48,212.40','Paid'],['INV-24-1213','1–15 Nov','$22,906.10','Due 30 Nov']],
};

return { SCENARIO, PROJECTS, SITES, ROADS, RIVER, RAIL, PARKS, BLOCKS, LOW_BRIDGES, ASSETS, ALERTS, PLAN, BILL, PROJECT_WEEK, DEVICES, CUSTOMER };
})();
