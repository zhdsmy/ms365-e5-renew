-- Round results used to name the Graph path of every request; they now carry
-- the endpoint ID instead. Older per-request rows are dropped; round and daily
-- counters stay. migrate() runs VACUUM afterwards so the dropped rows leave
-- the database file.
UPDATE rounds SET results = '[]';
