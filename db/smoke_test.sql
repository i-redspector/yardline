-- Ledger rules smoke test. Statements marked "expect failure" must raise.
\set ON_ERROR_STOP 0
insert into plan values ('fleet','Fleet',490,25,9,'{}');
insert into tenant (id,name,plan_id) values ('00000000-0000-0000-0000-000000000001','Demo','fleet');
set app.tenant_id = '00000000-0000-0000-0000-000000000001';
insert into asset_class (id,tenant_id,code,name,category) values ('00000000-0000-0000-0000-0000000000c1',null,'EXC-30T','30 t excavator','earthmoving');
insert into asset (id,tenant_id,code,class_id,name,ownership) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','EX-214','00000000-0000-0000-0000-0000000000c1','Excavator','rented_in');
insert into hours_ledger (id,tenant_id,asset_id,day,engine_hours,productive_hours,idle_hours,source,quality,rule_version,author_id,idempotency_key)
 values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1','2026-11-12',7.7,6.2,1.5,'telematics','gap',3,'00000000-0000-0000-0000-00000000000f','k1');
insert into hours_ledger (id,tenant_id,asset_id,day,engine_hours,productive_hours,idle_hours,source,adjusts,reason,rule_version,author_id,idempotency_key)
 values ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1','2026-11-12',2.0,1.6,0.4,'adjustment','00000000-0000-0000-0000-0000000000e1','tracker gap',3,'00000000-0000-0000-0000-0000000000b1','k2');
insert into ledger_decision values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-000000000001','approved','00000000-0000-0000-0000-0000000000b2');
-- expect failure: author approves own adjustment
insert into ledger_decision values ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-000000000001','approved','00000000-0000-0000-0000-0000000000b1');
insert into ledger_decision values ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-000000000001','approved','00000000-0000-0000-0000-0000000000b2');
select day, engine_hours, productive_hours, idle_hours, cardinality(entry_ids) n from ledger_effective;
-- expect failure: mutate ledger
update hours_ledger set engine_hours = 9 where id='00000000-0000-0000-0000-0000000000e1';
-- expect failure: bad split
insert into hours_ledger (tenant_id,asset_id,day,engine_hours,productive_hours,idle_hours,source,rule_version,author_id,idempotency_key)
 values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1','2026-11-13',6,5,2,'telematics',3,'00000000-0000-0000-0000-00000000000f','k3');
select count(*) policies from pg_policies;
