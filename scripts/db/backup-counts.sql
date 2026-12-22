-- 備份與還原時列出各表筆數（只有筆數，不含任何內容），用來比對備份是否完整。
-- 用法：psql <連線字串> -At -f scripts/db/backup-counts.sql
select t.schema_name || '.' || t.table_name || ' ' ||
       (xpath('/row/c/text()',
              query_to_xml(format('select count(*) as c from %I.%I', t.schema_name, t.table_name),
                           false, true, '')))[1]::text
from (
  select table_schema as schema_name, table_name
  from information_schema.tables
  where table_type = 'BASE TABLE'
    and (table_schema = 'journal' or (table_schema = 'auth' and table_name in ('users', 'identities')))
) t
order by 1;
