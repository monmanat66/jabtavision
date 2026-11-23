"""One-time local migration. No public schema or bootstrap endpoint."""
import json
import os
from pathlib import Path
import sqlite3
import time
import auth_mysql
import auth_store

TABLES = {
 'auth_roles': ('id','name','code','permissions','protected'),
 'auth_users': ('id','username','name','password_hash','role_id','camera_ids','enabled','must_change_password','created_at'),
 'auth_login_attempts': ('account','at'),
 'auth_audit': ('id','actor_id','action','target','at'),
}


def migrate():
    source=auth_store.store_path()
    if not source.exists(): raise RuntimeError('SQLite source missing; no changes made')
    backup=source.with_name('auth-before-mariadb-'+str(time.time_ns())+'.sqlite3')
    old=sqlite3.connect('file:'+str(source)+'?mode=ro',uri=True)
    old.row_factory=sqlite3.Row
    with sqlite3.connect(backup) as dest: old.backup(dest)
    os.chmod(backup,0o600)
    raw=auth_mysql.connect(migration=True)
    try:
        schema=Path(__file__).with_name('migrations').joinpath('001_auth.sql').read_text()
        with raw.cursor() as q:
            schema='\n'.join(line for line in schema.splitlines() if not line.lstrip().startswith('--'))
            for statement in schema.split(';'):
                if statement.strip(): q.execute(statement)
        raw.commit()
        raw.begin()
        with raw.cursor() as q:
            q.execute('SELECT id FROM auth_mutex WHERE id=1 FOR UPDATE')
            for table in TABLES:
                q.execute('SELECT COUNT(*) AS n FROM '+table)
                if q.fetchone()['n']: raise RuntimeError('Target auth tables not empty; refusing to overwrite')
            counts={}
            for table, columns in TABLES.items():
                rows=old.execute('SELECT '+','.join(columns)+' FROM '+table).fetchall()
                if rows:
                    q.executemany('INSERT INTO '+table+' ('+','.join(columns)+') VALUES ('+','.join(['%s']*len(columns))+')',[tuple(row[c] for c in columns) for row in rows])
                q.execute('SELECT COUNT(*) AS n FROM '+table)
                if q.fetchone()['n'] != len(rows): raise RuntimeError('Migration verification failed')
                counts[table]=len(rows)
            q.execute('INSERT INTO auth_audit(actor_id,action,target,at) VALUES(NULL,%s,%s,%s)',('migrate_mariadb','local SQLite',int(time.time())))
        raw.commit()
        return counts
    except Exception:
        raw.rollback()
        raise
    finally:
        raw.close()
        old.close()

if __name__=='__main__': print(json.dumps(migrate()))
